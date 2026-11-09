import fs from "node:fs";
import path from "node:path";
import { run, newId, now, all } from "../db";
import { ensureDir } from "../paths";
import { agentBlocker, agentConfig, agentPrompt, isMockMode, priceFor } from "./config";
import { callAnthropic, callClaudeCli, callGemini, callOpenAICompatible } from "./providers";
import { callMock, mockDelayMs } from "./mock";
import { emit } from "../events";
import type { AgentName, CallResult, Progress } from "./types";

export type RunContext = {
  projectId?: string | null;
  taskId?: string | null;
  documentId?: string | null;
  stepIndex?: number | null;
  /** Folder where this run's input and output files are kept. */
  logDir: string;
  /** Working folder for claude-cli agents. */
  cwd?: string;
  /** Extra system instructions added after the agent's own prompt. */
  extraSystem?: string;
  /** Short plain-English description of this run, shown on the Agent Floor. */
  label?: string;
};

/**
 * Turns a fast stream of progress into at most one event every 500ms, carrying the tail of the output.
 * Real output only: if nothing streams, nothing is emitted.
 */
function progressEmitter(base: Parameters<typeof emit>[0]) {
  let tail = "";
  let pendingText = false;
  let last = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    timer = null;
    if (!pendingText) return;
    pendingText = false;
    last = Date.now();
    void emit({ ...base, type: "output_chunk", detail: { text: tail.replace(/\s+/g, " ").trim().slice(-200) } });
  };
  return {
    onProgress(p: Progress) {
      if (p.kind === "tool") {
        void emit({ ...base, type: "tool_use", detail: { text: p.text } });
        return;
      }
      tail = (tail + p.text).slice(-400);
      pendingText = true;
      const wait = 500 - (Date.now() - last);
      if (wait <= 0) flush();
      else if (!timer) timer = setTimeout(flush, wait);
    },
    done() {
      if (timer) clearTimeout(timer);
      timer = null;
      flush();
    },
  };
}

export type AgentRun = {
  id: string;
  project_id: string | null;
  task_id: string | null;
  document_id: string | null;
  step_index: number | null;
  agent: string;
  provider: string;
  model: string | null;
  status: string;
  input_path: string | null;
  output_path: string | null;
  tokens_in: number | null;
  tokens_out: number | null;
  cost_usd: number | null;
  cost_basis: string | null;
  duration_ms: number | null;
  error: string | null;
  created_at: string;
};

/**
 * Run one agent once. Every call is logged: input file, output file, model, tokens, cost basis, time, error.
 * Fails loudly; never returns a half answer as if it were complete.
 */
export async function callAgent(agent: AgentName, user: string, ctx: RunContext): Promise<CallResult & { runId: string; outputPath: string }> {
  const cfg = agentConfig(agent);
  const blocker = agentBlocker(cfg);
  if (blocker) throw new Error(`The ${agent} agent cannot run: ${blocker}`);

  const system = agentPrompt(cfg) + (ctx.extraSystem ? `\n\n${ctx.extraSystem}` : "");
  const id = newId();
  const stamp = now().replace(/[:.]/g, "-");
  ensureDir(ctx.logDir);
  const inputPath = path.join(ctx.logDir, `${stamp}-${agent}-input.md`);
  const outputPath = path.join(ctx.logDir, `${stamp}-${agent}-output.md`);
  fs.writeFileSync(inputPath, `# SYSTEM\n\n${system}\n\n# USER\n\n${user}\n`, "utf8");

  const provider = isMockMode() ? "mock" : cfg.provider;
  const model = isMockMode() ? "mock" : cfg.model;
  await run(
    `INSERT INTO agent_runs (id, project_id, task_id, document_id, step_index, agent, provider, model, status, input_path, created_at)
     VALUES (?,?,?,?,?,?,?,?, 'running', ?, ?)`,
    [id, ctx.projectId ?? null, ctx.taskId ?? null, ctx.documentId ?? null, ctx.stepIndex ?? null, agent, provider, model, inputPath, now()],
  );

  const base = { agent, runId: id, taskId: ctx.taskId ?? null, documentId: ctx.documentId ?? null, projectId: ctx.projectId ?? null };
  await emit({ ...base, type: "run_started", detail: { provider, model, label: ctx.label ?? "", step: ctx.stepIndex ?? null } });
  const progress = progressEmitter({ ...base, type: "output_chunk" });

  const started = Date.now();
  try {
    let result: CallResult;
    // Claude Code needs a folder to work in; agents without one run inside their own log folder.
    const input = { system, user, cwd: ctx.cwd ?? ctx.logDir, onProgress: progress.onProgress };
    if (isMockMode()) result = await mockWithProgress(agent, input);
    else if (cfg.provider === "anthropic") result = await callAnthropic(cfg, input);
    else if (cfg.provider === "gemini") result = await callGemini(cfg, input);
    else if (cfg.provider === "claude-cli") result = await callClaudeCli(cfg, input);
    else result = await callOpenAICompatible(cfg.provider, cfg, input);

    progress.done();
    if (!result.text.trim()) throw new Error("The model returned an empty answer.");
    fs.writeFileSync(outputPath, result.text, "utf8");

    const priced = priceFor(result.model, result.tokensIn, result.tokensOut);
    const cost = result.reportedCostUsd ?? priced;
    const basis = result.reportedCostUsd != null ? "Claude Code estimate" : priced != null ? "your prices in agents.json" : "price not set";
    await run(
      `UPDATE agent_runs SET status='done', model=?, output_path=?, tokens_in=?, tokens_out=?, cost_usd=?, cost_basis=?, duration_ms=? WHERE id=?`,
      [result.model, outputPath, result.tokensIn, result.tokensOut, cost, basis, Date.now() - started, id],
    );
    await emit({ ...base, type: "run_finished", detail: { tokensIn: result.tokensIn, tokensOut: result.tokensOut, durationMs: Date.now() - started, model: result.model } });
    return { ...result, runId: id, outputPath };
  } catch (e) {
    progress.done();
    const msg = e instanceof Error ? e.message : String(e);
    await run("UPDATE agent_runs SET status='failed', error=?, duration_ms=? WHERE id=?", [msg, Date.now() - started, id]);
    await emit({ ...base, type: "run_failed", detail: { error: msg.slice(0, 400) } });
    throw new Error(`${agent} failed: ${msg}`);
  }
}

/** Mock runs stream fake text slowly when NB_MOCK_DELAY_MS is set, so the floor can be demonstrated. Always labelled MOCK. */
async function mockWithProgress(agent: AgentName, input: { system: string; user: string; onProgress?: (p: Progress) => void }): Promise<CallResult> {
  const delay = mockDelayMs();
  if (delay > 0) {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    if (agent === "researcher") input.onProgress?.({ kind: "tool", text: "MOCK: pretending to search the web" });
    if (agent === "coder") input.onProgress?.({ kind: "tool", text: "MOCK: pretending to edit a file" });
    for (const word of ["MOCK output. ", "No real model ", "is being called. "]) {
      await sleep(delay / 3);
      input.onProgress?.({ kind: "text", text: word });
    }
  }
  return callMock(agent, input);
}

export async function listRuns(filter: { projectId?: string; taskId?: string; documentId?: string }, limit = 100): Promise<AgentRun[]> {
  if (filter.taskId) return all<AgentRun>("SELECT * FROM agent_runs WHERE task_id=? ORDER BY created_at", [filter.taskId]);
  if (filter.documentId) return all<AgentRun>("SELECT * FROM agent_runs WHERE document_id=? ORDER BY created_at DESC", [filter.documentId]);
  if (filter.projectId) return all<AgentRun>("SELECT * FROM agent_runs WHERE project_id=? ORDER BY created_at DESC LIMIT ?", [filter.projectId, limit]);
  return all<AgentRun>("SELECT * FROM agent_runs ORDER BY created_at DESC LIMIT ?", [limit]);
}
