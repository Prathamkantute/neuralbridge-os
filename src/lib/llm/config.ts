import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CONFIG_DIR } from "../paths";
import { REQUIRED_AGENTS, type AgentConfig, type AgentName } from "./types";
import { PROVIDER_IDS, type ProviderId } from "./catalog";
import { chooseModel, ROUTING_CLASSES, type ModelRow, type RoutingPolicy } from "./router";

const CliSchema = z.object({
  allowed_tools: z.string().min(1),
  permission_mode: z.enum(["acceptEdits", "dontAsk", "manual", "plan", "auto"]),
  timeout_minutes: z.number().positive().max(120),
});

const AgentSchema = z.object({
  description: z.string().min(1),
  label: z.string().max(40).optional(),
  provider: z.enum(PROVIDER_IDS as [ProviderId, ...ProviderId[]]),
  model: z.string().min(1).nullable(),
  max_tokens: z.number().int().positive().optional(),
  prompt: z.string().min(1),
  cli: CliSchema.optional(),
  route: z.enum(ROUTING_CLASSES).optional(),
  critical: z.boolean().optional(),
});

const PriceSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  in: z.number().nonnegative(),
  out: z.number().nonnegative(),
  longOver: z.number().int().positive().optional(),
  inLong: z.number().nonnegative().optional(),
  outLong: z.number().nonnegative().optional(),
});

const ModelsSchema = z.object({
  models: z.array(
    z.object({
      key: z.string().min(3),
      provider: z.enum(PROVIDER_IDS as [ProviderId, ...ProviderId[]]),
      model: z.string().min(1),
      tier: z.number().int().min(1).max(5),
      ctx: z.number().int().positive().nullable(),
      status: z.enum(["active", "candidate", "retired"]),
      prices: z.array(PriceSchema).min(1),
      source: z.string().min(1),
      verified: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
  ),
});

const ClassSchema = z.object({
  label: z.string().optional(),
  candidates: z.array(z.string()),
  publicExtra: z.array(z.string()).optional(),
  minTierCritical: z.number().int().min(1).max(5),
});

const RoutingSchema = z.object({
  minSamplesToReorder: z.number().int().positive(),
  classes: z.object(Object.fromEntries(ROUTING_CLASSES.map((c) => [c, ClassSchema])) as Record<(typeof ROUTING_CLASSES)[number], typeof ClassSchema>),
});

function readJson(file: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, file), "utf8"));
}

/** config/models.json: verified models and prices. Read fresh on every call, like agents.json. */
export function loadModels(): ModelRow[] {
  const parsed = ModelsSchema.safeParse(readJson("models.json"));
  if (!parsed.success) throw new Error("config/models.json is invalid: " + parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  for (const m of parsed.data.models) {
    if (m.key !== `${m.provider}:${m.model}`) throw new Error(`config/models.json: key "${m.key}" must be "${m.provider}:${m.model}".`);
  }
  return parsed.data.models;
}

/** config/routing.json: which models each routing class may fall back to. Every listed key must exist in models.json. */
export function loadRouting(): RoutingPolicy {
  const parsed = RoutingSchema.safeParse(readJson("routing.json"));
  if (!parsed.success) throw new Error("config/routing.json is invalid: " + parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const keys = new Set(loadModels().map((m) => m.key));
  for (const [cls, p] of Object.entries(parsed.data.classes)) {
    for (const k of [...p.candidates, ...(p.publicExtra ?? [])]) {
      if (!keys.has(k)) throw new Error(`config/routing.json: ${cls} lists "${k}", which is not in config/models.json.`);
    }
  }
  return parsed.data as RoutingPolicy;
}

const ConfigSchema = z.object({
  agents: z
    .record(z.string().regex(/^[a-z][a-z0-9_]{0,40}$/, "Agent names use lowercase letters, numbers and underscores"), AgentSchema)
    .refine((a) => REQUIRED_AGENTS.every((k) => k in a), { message: `orchestrator, drafter and checker must exist` }),
  pricing_usd_per_million_tokens: z.record(z.string(), z.object({ input: z.number().nonnegative(), output: z.number().nonnegative() })),
});

export type AgentsFile = z.infer<typeof ConfigSchema>;

/** Read config/agents.json fresh on every call so edits apply without a restart. */
export function loadAgentsFile(): AgentsFile {
  const raw = fs.readFileSync(path.join(CONFIG_DIR, "agents.json"), "utf8");
  const parsed = ConfigSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) {
    throw new Error("config/agents.json is invalid: " + parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
  for (const [name, a] of Object.entries(parsed.data.agents)) {
    if (a.provider === "claude-cli" && !a.cli) throw new Error(`config/agents.json: agent "${name}" uses claude-cli but has no "cli" block.`);
  }
  return parsed.data;
}

export function agentConfig(name: AgentName): AgentConfig {
  const cfg = loadAgentsFile().agents[name] as AgentConfig | undefined;
  if (!cfg) throw new Error(`No agent called "${name}" in config/agents.json.`);
  return cfg;
}

/**
 * Agents the orchestrator may assign task steps to: every agent except the orchestrator itself
 * and except agents that cannot run right now (no key, no model, or not cleared for client information).
 */
export function workerAgents(): { name: string; description: string }[] {
  return Object.entries(loadAgentsFile().agents)
    .filter(([n, a]) => n !== "orchestrator" && !agentBlocker(a as AgentConfig))
    .map(([name, a]) => ({ name, description: a.description }));
}

export function agentNames(): string[] {
  try {
    return Object.keys(loadAgentsFile().agents);
  } catch {
    return [...REQUIRED_AGENTS];
  }
}

/** Shared rules first, then the agent's own prompt. Every agent gets the same non-negotiables. */
export function agentPrompt(cfg: AgentConfig): string {
  const file = path.resolve(CONFIG_DIR, cfg.prompt);
  if (!file.startsWith(CONFIG_DIR + path.sep)) throw new Error("Prompt path must stay inside the config folder.");
  const rules = fs.readFileSync(path.join(CONFIG_DIR, "prompts", "_rules.md"), "utf8");
  let own = fs.readFileSync(file, "utf8");
  if (own.includes("{{AGENTS}}")) {
    own = own.replace("{{AGENTS}}", workerAgents().map((w) => `- "${w.name}": ${w.description}`).join("\n"));
  }
  return `${rules}\n\n${own}`;
}

/** Cost only from prices you entered. Never a guess. */
export function priceFor(model: string | null, tokensIn: number | null, tokensOut: number | null): number | null {
  if (!model || tokensIn == null || tokensOut == null) return null;
  const p = loadAgentsFile().pricing_usd_per_million_tokens[model];
  if (!p) return null;
  return (tokensIn * p.input + tokensOut * p.output) / 1_000_000;
}

export function isMockMode(): boolean {
  return process.env.NB_MOCK_LLM === "1";
}

/**
 * Why an agent cannot run right now, or null if it can: its own model or, for a routed agent, any fallback.
 * Ignores temporary rest periods (those are checked at call time). Assumes client information, the strictest
 * normal case, and that you started the job (Claude Code agents still refuse automatic work at call time).
 */
export function agentBlocker(cfg: AgentConfig): string | null {
  if (isMockMode()) return null;
  const plan = chooseModel({
    cls: cfg.route ?? null,
    preferred: { provider: cfg.provider, model: cfg.model },
    dataClass: "client",
    critical: cfg.critical ?? false,
    ceoStarted: true,
    estTokensIn: 0,
    estTokensOut: 0,
    registry: cfg.route ? loadModels() : [],
    policy: cfg.route ? loadRouting() : ({ minSamplesToReorder: 1, classes: {} } as unknown as RoutingPolicy),
    health: [],
    outcomes: {},
    env: process.env as Record<string, string | undefined>,
    now: Date.now(),
    budgetRemainingMicro: null,
  });
  return plan.ordered.length ? null : stripKeys(plan);
}

/** For a single-model agent, keep the old plain message (no "anthropic:claude-…:" prefix). */
function stripKeys(plan: ReturnType<typeof chooseModel>): string {
  if (plan.considered.length === 1) return plan.considered[0].reason;
  return plan.escalate ?? "No model is available.";
}
