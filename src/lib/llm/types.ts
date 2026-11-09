import type { ProviderId } from "./catalog";

export type ProviderName = ProviderId | "mock";

/** Any agent defined in config/agents.json. orchestrator, drafter and checker are required; the rest are task workers. */
export type AgentName = string;

export const REQUIRED_AGENTS = ["orchestrator", "drafter", "checker"] as const;

export type CliOptions = {
  allowed_tools: string;
  permission_mode: string;
  timeout_minutes: number;
};

export type AgentConfig = {
  description: string;
  /** Short name shown on the Agent Floor, e.g. "Tally specialist". Defaults from the key. */
  label?: string;
  provider: Exclude<ProviderName, "mock">;
  model: string | null;
  max_tokens?: number;
  prompt: string;
  cli?: CliOptions;
};

export type Progress = { kind: "text"; text: string } | { kind: "tool"; text: string };

export type CallInput = {
  system: string;
  user: string;
  /** Working folder for claude-cli agents. */
  cwd?: string;
  /** Called as output streams in, so the Agent Floor can show real progress. */
  onProgress?: (p: Progress) => void;
};

export type CallResult = {
  text: string;
  provider: ProviderName;
  model: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  /** Cost reported by the provider itself (Claude Code CLI estimate), if any. */
  reportedCostUsd: number | null;
};
