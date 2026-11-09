import { loadAgentsFile } from "./llm/config";
import { DEFAULT_AGENTS, displayName } from "./floor-state";
import type { AgentMeta } from "@/components/AgentFloor";

/** Every agent in config/agents.json, orchestrator first, with its role line and model. */
export function floorAgents(): AgentMeta[] {
  try {
    const cfg = loadAgentsFile();
    const names = ["orchestrator", ...Object.keys(cfg.agents).filter((n) => n !== "orchestrator")];
    return names.map((name) => {
      const a = cfg.agents[name];
      return {
        name,
        label: a.label || displayName(name),
        role: a.description.split(/(?<=\.)\s/)[0].slice(0, 90),
        provider: a.provider,
        model: a.model,
      };
    });
  } catch {
    return DEFAULT_AGENTS.map((name) => ({ name, label: displayName(name), role: "", provider: "not configured", model: null }));
  }
}
