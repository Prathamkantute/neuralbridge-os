import Anthropic from "@anthropic-ai/sdk";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { parseStreamLine, type CliResult, mainModel } from "./cli-stream";
import type { AgentConfig, CallInput, CallResult } from "./types";
import { PROVIDERS, type ProviderId } from "./catalog";
import { ProviderError, parseRetryAfter } from "./router";
import { assertComplete, assertGeminiComplete, feedGeminiLine, feedStreamLine, newStreamState, readLines } from "./openai-stream";

// ---------- Anthropic API ----------

export async function callAnthropic(cfg: AgentConfig, input: CallInput): Promise<CallResult> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  // Streaming avoids the SDK's timeout limit on long outputs; we still wait for the full message.
  const stream = client.messages.stream({
    model: cfg.model!,
    max_tokens: cfg.max_tokens ?? 4000,
    system: input.system,
    messages: [{ role: "user", content: input.user }],
  });
  if (input.onProgress) stream.on("text", (t) => input.onProgress!({ kind: "text", text: t }));
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "max_tokens") {
    throw new Error(`Output was cut off at max_tokens (${cfg.max_tokens}). Raise max_tokens for this agent in config/agents.json.`);
  }
  if (msg.stop_reason === "refusal") throw new Error("The model declined this request.");
  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return {
    text,
    provider: "anthropic",
    model: msg.model,
    tokensIn: msg.usage.input_tokens,
    tokensOut: msg.usage.output_tokens,
    reportedCostUsd: null,
  };
}

// ---------- OpenAI-style chat completions (Ollama, Groq, OpenRouter, Mistral, OpenAI) ----------

/** Streams so long local generations never hit the 5-minute "no response yet" limit, and the floor shows real progress. */
export async function callOpenAICompatible(provider: ProviderId, cfg: AgentConfig, input: CallInput): Promise<CallResult> {
  const info = PROVIDERS[provider];
  if (!info.baseUrl) throw new Error(`${info.label} does not use the OpenAI-style API.`);
  const env = process.env as Record<string, string | undefined>;
  const url = `${info.baseUrl(env)}/chat/completions`;
  const key = info.keyEnv ? env[info.keyEnv] ?? "" : "ollama";
  const headers: Record<string, string> = { "content-type": "application/json", authorization: `Bearer ${key}` };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = "http://127.0.0.1:3000";
    headers["X-Title"] = "NeuralBridge OS";
  }
  const body: Record<string, unknown> = {
    model: cfg.model,
    max_tokens: cfg.max_tokens ?? 4000,
    stream: true,
    messages: [
      { role: "system", content: input.system },
      { role: "user", content: input.user },
    ],
  };
  if (info.streamUsage) body.stream_options = { include_usage: true };
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
  } catch (e) {
    const hint = provider === "ollama" ? " Is Ollama running? Open the Ollama app or run: ollama serve" : "";
    throw new Error(`Could not reach ${info.label} at ${url}.${hint} (${e instanceof Error ? e.message : String(e)})`);
  }
  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => "");
    let msg = text.slice(0, 300);
    try {
      const j = JSON.parse(text);
      msg = j?.error?.message ?? j?.message ?? msg;
    } catch {
      /* plain text error */
    }
    const hint = res.status === 404 && provider === "ollama" ? ` Is the model downloaded? Run: ollama pull ${cfg.model}` : "";
    throw new ProviderError(`${info.label} error ${res.status}: ${msg}${hint}`, res.status, parseRetryAfter(res.headers.get("retry-after")));
  }
  const state = newStreamState();
  await readLines(res.body, (line) => {
    const added = feedStreamLine(state, line);
    if (added) input.onProgress?.({ kind: "text", text: added });
  });
  assertComplete(state);
  return {
    text: state.text,
    provider,
    model: state.model ?? cfg.model,
    tokensIn: state.tokensIn,
    tokensOut: state.tokensOut,
    reportedCostUsd: null,
  };
}

// ---------- Google Gemini API ----------

export async function callGemini(cfg: AgentConfig, input: CallInput): Promise<CallResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model!)}:streamGenerateContent?alt=sse`;
  const res = await fetch(url, {
    method: "POST",
    // Key goes in a header, never in the URL.
    headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: input.system }] },
      contents: [{ role: "user", parts: [{ text: input.user }] }],
      generationConfig: { maxOutputTokens: cfg.max_tokens ?? 4000 },
    }),
  });
  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => "");
    let msg = text.slice(0, 300);
    try {
      msg = JSON.parse(text)?.error?.message ?? msg;
    } catch {
      /* plain text error */
    }
    throw new ProviderError(`Gemini error ${res.status}: ${msg}`, res.status, parseRetryAfter(res.headers.get("retry-after")));
  }
  const state = newStreamState();
  await readLines(res.body, (line) => {
    const added = feedGeminiLine(state, line);
    if (added) input.onProgress?.({ kind: "text", text: added });
  });
  assertGeminiComplete(state);
  return {
    text: state.text,
    provider: "gemini",
    model: state.model ?? cfg.model,
    tokensIn: state.tokensIn,
    tokensOut: state.tokensOut,
    reportedCostUsd: null,
  };
}

// ---------- Claude Code CLI (uses your logged-in Claude Code) ----------

export async function callClaudeCli(cfg: AgentConfig, input: CallInput): Promise<CallResult> {
  if (!cfg.cli) throw new Error("claude-cli agent has no cli settings.");
  if (!input.cwd) throw new Error("claude-cli agent needs a working folder.");
  const bin = process.env.NB_CLAUDE_BIN || "claude";
  // System prompt goes through a file so no shell quoting can mangle it.
  const systemFile = path.join(os.tmpdir(), `nb-system-${randomUUID()}.md`);
  fs.writeFileSync(systemFile, input.system, "utf8");
  const cleanup = () => fs.rmSync(systemFile, { force: true });
  const args = [
    "-p",
    "--output-format", "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--permission-mode", cfg.cli.permission_mode,
    "--permission-prompts", "none",
    "--allowedTools", cfg.cli.allowed_tools,
    "--append-system-prompt-file", systemFile,
    "--no-session-persistence",
  ];
  if (cfg.model) args.push("--model", cfg.model);

  return new Promise<CallResult>((resolve, reject) => {
    const child = spawn(/*turbopackIgnore: true*/ bin, args, {
      cwd: input.cwd,
      // The native install is an .exe and needs no shell. Only an npm .cmd shim does.
      shell: /\.(cmd|bat)$/i.test(bin),
      env: process.env,
      windowsHide: true,
    });
    let buffer = "";
    let err = "";
    let parsed: CliResult | null = null;
    const feed = (line: string) => {
      const r = parseStreamLine(line);
      if (r.result) parsed = r.result;
      for (const p of r.progress) input.onProgress?.(p);
    };
    const timer = setTimeout(() => {
      child.kill("SIGINT");
      reject(new Error(`Claude Code did not finish within ${cfg.cli!.timeout_minutes} minutes and was stopped.`));
    }, cfg.cli!.timeout_minutes * 60_000);
    child.stdout.on("data", (d) => {
      buffer += d.toString();
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const l of lines) feed(l);
    });
    child.stderr.on("data", (d) => (err += d.toString()));
    child.on("error", (e) => {
      clearTimeout(timer);
      cleanup();
      reject(new Error(`Could not start Claude Code ("${bin}"). Is it installed and on PATH? ${e.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      cleanup();
      if (buffer) feed(buffer);
      const result = parsed as CliResult | null;
      if (!result) {
        reject(new Error(`Claude Code exited with code ${code} and no readable result. ${err.slice(0, 500)}`));
        return;
      }
      if (result.is_error || code !== 0) {
        const why = (result.result ?? err).slice(0, 800);
        // A signed-out Claude Code is the most common failure; say how to fix it in plain words.
        // Your Claude plan ran out for now: say so plainly, with the reset time Claude Code gives.
        if (/hit your .*limit|usage limit|out of usage credits/i.test(why)) {
          const reset = /resets ([^·\n]+)/i.exec(why)?.[1]?.trim();
          reject(new Error(`Your Claude plan usage limit was reached${reset ? `; it resets ${reset}` : ""}. Press Resume on the task after that. Finished steps are kept.`));
          return;
        }
        if (/authenticat|oauth|log ?in|sign ?in/i.test(why)) {
          reject(new Error(`Claude Code is signed out on this laptop. Open a terminal, run "claude", sign in with your Claude account, then try again. (${why.slice(0, 200)})`));
          return;
        }
        reject(new Error(`Claude Code reported an error: ${why}`));
        return;
      }
      resolve({
        text: result.result ?? "",
        provider: "claude-cli",
        model: mainModel(result.modelUsage) ?? cfg.model,
        tokensIn: result.usage
          ? (result.usage.input_tokens ?? 0) + (result.usage.cache_creation_input_tokens ?? 0) + (result.usage.cache_read_input_tokens ?? 0)
          : null,
        tokensOut: result.usage?.output_tokens ?? null,
        reportedCostUsd: typeof result.total_cost_usd === "number" ? result.total_cost_usd : null,
      });
    });
    // Prompt goes over stdin: no command-line length limit and no shell quoting problems on Windows.
    child.stdin.write(input.user);
    child.stdin.end();
  });
}
