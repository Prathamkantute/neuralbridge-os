/** Each agent's robot colour. Agents added later get a steady colour from their name. */
const COLORS: Record<string, string> = {
  orchestrator: "#3d4f8a",
  drafter: "#e07a5f",
  checker: "#5fa37f",
  cross_checker: "#3f9c9a",
  researcher: "#e3a93b",
  coder: "#8a76c7",
  local_helper: "#5a9bd8",
  quick_helper: "#ec7f93",
};
const PALETTE = ["#d9895b", "#6aa6a0", "#b07cc6", "#7f9c4f", "#d4708f", "#5f86c4", "#c99a3d", "#4f9e86"];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function agentColor(name: string): string {
  return COLORS[name] ?? PALETTE[hash(name) % PALETTE.length];
}
