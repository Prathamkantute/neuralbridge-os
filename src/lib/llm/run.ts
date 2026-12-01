import fs from "node:fs";
import path from "node:path";
import { run, newId, now, all } from "../db";
import { ensureDir } from "../paths";
import { agentConfig, agentPrompt, isMockMode, loadModels, loadRouting, priceFor } from "./config";
import { callAnthropic, callClaudeCli, callGemini, callOpenAICompatible } from "./providers";
import { callMock, mockDelayMs } from "./mock";
import { emit } from "../events";
import type { AgentConfig, AgentName, CallInput, CallResult, Progress } from "./types";
import { chooseModel, modelKey, tryInOrder, type DataClass, type RoutePlan, type RoutingPolicy } from "./router";
import { logRoute, recentHealth, recordHealth } from "./health";
import { staffFor } from "../org-store";
import { currentBudget } from "../budget";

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
  /** How sensitive the input is. Default: client when it belongs to a project, otherwise internal (never public by default). */
  dataClass?: DataClass;
  /** "ceo" only when you started this job yourself. Claude Code on your login is never used for "system" work. */
  startedBy?: "ceo" | "system";
  /** Test connection: this agent's own model only, ignoring rest periods. */
  test?: boolean;
  /** The HQ employee doing this work (config/org.json). Default: the agent's primary employee. */
  employee?: string;
};

/** Claude Code settings for an agent that is not a Claude Code agent but falls back to it: it may read, never edit. */
const TEXT_ONLY_CLI = { allowed_tools: "Read,Glob,Grep", permission_mode: "dontAsk", timeout_minutes: 20 } as const;

function callProvider(cfg: AgentConfig, input: CallInput): Promise<CallResult> {
  if (cfg.provider === "anthropic") return callAnthropic(cfg, input);
  if (cfg.provider === "gemini") return callGemini(cfg, input);
  if (cfg.provider === "claude-cli") return callClaudeCli(cfg.cli ? cfg : { ...cfg, cli: { ...TEXT_ONLY_CLI } }, input);
  return callOpenAICompatible(cfg.provider, cfg, input);
}

/** Which models this call may use, best first, from the router (src/lib/llm/router.ts). */
async function planRoute(cfg: AgentConfig, system: string, user: string, ctx: RunContext) {
  const dataClass: DataClass = ctx.dataClass ?? (ctx.projectId || ctx.taskId || ctx.documentId ? "client" : "internal");
  const startedBy = ctx.startedBy ?? "system";
  const cls = ctx.test ? null : (cfg.route ?? null);
  const policy = cls ? loadRouting() : null;
  const extra = policy && cls ? [...policy.classes[cls].candidates, ...(policy.classes[cls].publicExtra ?? [])] : [];
  // Spending limits (config/budget.json). A limit that cannot be checked stops the call (fail closed).
  const budget = ctx.test ? null : await currentBudget(ctx.taskId ?? null);
  if (budget?.block) throw new Error(`The ${cfg.label ?? "AI"} agent cannot run: ${budget.block}`);
  const plan = chooseModel({
    cls,
    preferred: { provider: cfg.provider, model: cfg.model },
    dataClass,
    critical: cfg.critical ?? false,
    ceoStarted: startedBy === "ceo",
    // About 4 characters per token: a rough estimate, used only for context-window and budget checks.
    estTokensIn: Math.ceil((system.length + user.length) / 4),
    estTokensOut: cfg.max_tokens ?? 4000,
    registry: loadModels(),
    policy: policy ?? ({ minSamplesToReorder: 1, classes: {} } as unknown as RoutingPolicy),
    health: ctx.test ? [] : await recentHealth([modelKey(cfg.provider, cfg.model), ...extra]),
    outcomes: {},
    env: process.env as Record<string, string | undefined>,
    now: Date.now(),
    budgetRemainingMicro: budget?.remainingMicro ?? null,
  });
  return { plan, dataClass, startedBy, cls };
}

function firstSentence(s: string | null): string {
  return (s ?? "").split(/(?<=[.!?])\s/)[0].slice(0, 120);
}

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
 * Run one agent once. The router decides which models may be used; the next one is tried only when a model is
 * busy, down or has a key problem. Every call is logged: input file, output file, model, tokens, cost basis,
 * time, error, health, and the routing decision with its reasons. Fails loudly; never returns a half answer.
 */
export async function callAgent(
  agent: AgentName,
  user: string,
  ctx: RunContext,
): Promise<CallResult & { runId: string; outputPath: string; downgraded: boolean }> {
  const cfg = agentConfig(agent);
  // You can pause an employee on the Company page; a paused employee takes no new work. If the company
  // file cannot be read, nothing runs (fail closed) rather than ignoring a pause.
  let staff: Awaited<ReturnType<typeof staffFor>>;
  try {
    staff = await staffFor(agent, ctx.employee ?? null);
  } catch (e) {
    throw new Error(`The ${agent} agent cannot run: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (ctx.employee && !staff) throw new Error(`The ${agent} agent cannot run: there is no employee "${ctx.employee}" in config/org.json.`);
  if (staff?.paused) throw new Error(`The ${agent} agent cannot run: ${staff.title} is paused by you. Resume them on the Company page.`);
  const system = agentPrompt(cfg) + (ctx.extraSystem ? `\n\n${ctx.extraSystem}` : "");
  const mock = isMockMode();
  const route = mock
    ? {
        plan: { ordered: [{ provider: cfg.provider, model: cfg.model, key: "mock", tier: null, estCostMicro: null }], considered: [], escalate: null } as RoutePlan,
        dataClass: ctx.dataClass ?? "client",
        startedBy: ctx.startedBy ?? "system",
        cls: cfg.route ?? null,
      }
    : await planRoute(cfg, system, user, ctx);
  const logBase = { agent, cls: route.cls, dataClass: route.dataClass, critical: cfg.critical ?? false, startedBy: route.startedBy, plan: route.plan };
  if (!route.plan.ordered.length) {
    await logRoute({ ...logBase, runId: null, used: null, fallbacks: 0, downgraded: false });
    throw new Error(`The ${agent} agent cannot run: ${route.plan.escalate}`);
  }
  const first = route.plan.ordered[0];

  const id = newId();
  const stamp = now().replace(/[:.]/g, "-");
  ensureDir(ctx.logDir);
  const inputPath = path.join(ctx.logDir, `${stamp}-${agent}-input.md`);
  const outputPath = path.join(ctx.logDir, `${stamp}-${agent}-output.md`);
  fs.writeFileSync(inputPath, `# SYSTEM\n\n${system}\n\n# USER\n\n${user}\n`, "utf8");

  const provider = mock ? "mock" : first.provider;
  const model = mock ? "mock" : first.model;
  await run(
    `INSERT INTO agent_runs (id, project_id, task_id, document_id, step_index, agent, provider, model, status, input_path, created_at)
     VALUES (?,?,?,?,?,?,?,?, 'running', ?, ?)`,
    [id, ctx.projectId ?? null, ctx.taskId ?? null, ctx.documentId ?? null, ctx.stepIndex ?? null, agent, provider, model, inputPath, now()],
  );

  const base = { agent, runId: id, taskId: ctx.taskId ?? null, documentId: ctx.documentId ?? null, projectId: ctx.projectId ?? null };
  await emit({ ...base, type: "run_started", detail: { provider, model, label: ctx.label ?? "", step: ctx.stepIndex ?? null, employee: staff?.id ?? null } });
  const progress = progressEmitter({ ...base, type: "output_chunk" });

  const started = Date.now();
  let fallbacks = 0;
  try {
    // Claude Code needs a folder to work in; agents without one run inside their own log folder.
    const input = { system, user, cwd: ctx.cwd ?? ctx.logDir, onProgress: progress.onProgress };
    const out = await tryInOrder(
      route.plan.ordered,
      async (c, index, lastFailure) => {
        if (index > 0) {
          fallbacks = index;
          // A real switch, recorded and shown on the floor, never hidden.
          await emit({ ...base, type: "fallback", detail: { provider: c.provider, model: c.model, text: `Switched to ${c.key}. ${firstSentence(lastFailure)}` } });
        }
        const r = mock ? await mockWithProgress(agent, input) : await callProvider({ ...cfg, provider: c.provider, model: c.model }, input);
        if (!r.text.trim()) throw new Error("The model returned an empty answer.");
        return r;
      },
      async (c, kind, retryAfter, message) => {
        if (!mock) await recordHealth(c.key, kind, retryAfter, message);
      },
    );
    const result = out.value;
    if (!mock) await recordHealth(out.used.key, "ok", null);
    progress.done();
    fs.writeFileSync(outputPath, result.text, "utf8");

    const priced = priceFor(result.model, result.tokensIn, result.tokensOut);
    const cost = result.reportedCostUsd ?? priced;
    const basis = result.reportedCostUsd != null ? "Claude Code estimate" : priced != null ? "your prices in agents.json" : "price not set";
    await run(
      `UPDATE agent_runs SET status='done', provider=?, model=?, output_path=?, tokens_in=?, tokens_out=?, cost_usd=?, cost_basis=?, duration_ms=? WHERE id=?`,
      [mock ? "mock" : out.used.provider, result.model, outputPath, result.tokensIn, result.tokensOut, cost, basis, Date.now() - started, id],
    );
    await emit({ ...base, type: "run_finished", detail: { tokensIn: result.tokensIn, tokensOut: result.tokensOut, durationMs: Date.now() - started, model: result.model } });
    const downgraded = out.index > 0 && out.used.tier != null && first.tier != null && out.used.tier < first.tier;
    await logRoute({ ...logBase, runId: id, used: out.used, fallbacks, downgraded });
    return { ...result, runId: id, outputPath, downgraded };
  } catch (e) {
    progress.done();
    const msg = e instanceof Error ? e.message : String(e);
    await run("UPDATE agent_runs SET status='failed', error=?, duration_ms=? WHERE id=?", [msg, Date.now() - started, id]);
    await emit({ ...base, type: "run_failed", detail: { error: msg.slice(0, 400) } });
    await logRoute({ ...logBase, runId: id, used: null, fallbacks, downgraded: false });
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
