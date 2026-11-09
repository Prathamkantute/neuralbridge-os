import fs from "node:fs";
import path from "node:path";
import { CONFIG_DIR } from "../paths";
import { loadAgentsFile } from "./config";
import { REQUIRED_AGENTS } from "./types";
import { audit, operator } from "../audit";
import { PROVIDER_IDS, type ProviderId } from "./catalog";

export type NewAgent = {
  name: string;
  label: string;
  description: string;
  provider: ProviderId;
  model: string;
  prompt: string;
  tools: string;
};

const NAME_RE = /^[a-z][a-z0-9_]{1,40}$/;
const SAFE_TOOLS = new Set(["Read", "Glob", "Grep", "WebSearch", "WebFetch", "Edit", "Write"]);

/**
 * Add an agent to config/agents.json with its own prompt file.
 * The whole file is validated after the change; if anything is wrong, nothing is written.
 */
export function addAgent(a: NewAgent): void {
  const name = a.name.trim();
  if (!NAME_RE.test(name)) throw new Error("Name: lowercase letters, numbers and underscores, e.g. tally_specialist.");
  if (!a.description.trim()) throw new Error("Describe what this agent does. The orchestrator reads this to decide when to use it.");
  if (!a.prompt.trim()) throw new Error("Write the agent's instructions.");
  const file = path.join(CONFIG_DIR, "agents.json");
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  if (raw.agents?.[name]) throw new Error(`An agent called "${name}" already exists.`);
  if ((REQUIRED_AGENTS as readonly string[]).includes(name)) throw new Error("That name is reserved.");

  if (!PROVIDER_IDS.includes(a.provider)) throw new Error("Pick a provider from the list.");
  const model = a.model.trim() || null;
  if (a.provider !== "claude-cli" && !model) throw new Error("API agents need the exact model id from the provider's documentation.");
  const tools = a.tools.split(/[,\s]+/).filter(Boolean);
  for (const t of tools) if (!SAFE_TOOLS.has(t)) throw new Error(`Tool "${t}" is not allowed. Allowed: ${[...SAFE_TOOLS].join(", ")}. Shell access is never given.`);

  const promptRel = `prompts/${name}.md`;
  const entry: Record<string, unknown> = {
    description: a.description.trim(),
    label: a.label.trim() || undefined,
    provider: a.provider,
    model,
    prompt: promptRel,
  };
  if (a.provider === "claude-cli") {
    const writes = tools.some((t) => t === "Edit" || t === "Write");
    entry.cli = { allowed_tools: (tools.length ? tools : ["Read", "Glob", "Grep"]).join(","), permission_mode: writes ? "acceptEdits" : "dontAsk", timeout_minutes: 20 };
  } else {
    entry.max_tokens = 8000;
  }

  const before = fs.readFileSync(file, "utf8");
  const promptFile = path.join(CONFIG_DIR, promptRel);
  raw.agents[name] = entry;
  fs.writeFileSync(promptFile, a.prompt.trim() + "\n", "utf8");
  fs.writeFileSync(file, JSON.stringify(raw, null, 2) + "\n", "utf8");
  try {
    loadAgentsFile();
  } catch (e) {
    fs.writeFileSync(file, before, "utf8");
    fs.rmSync(promptFile, { force: true });
    throw e;
  }
  void audit({ actor: operator(), action: "agent.add", entity: "agent", entityId: name, detail: { provider: a.provider, model, tools } });
}
