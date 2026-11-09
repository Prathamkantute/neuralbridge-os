import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CONFIG_DIR } from "../paths";
import { REQUIRED_AGENTS, type AgentConfig, type AgentName } from "./types";
import { PROVIDER_IDS, providerBlocker, type ProviderId } from "./catalog";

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
});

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

/** Why an agent cannot run right now, or null if it can. */
export function agentBlocker(cfg: AgentConfig): string | null {
  if (isMockMode()) return null;
  return providerBlocker(cfg.provider, cfg.model, process.env as Record<string, string | undefined>);
}
