import type { AgentName, CallInput, CallResult } from "./types";

/** Milliseconds each mock run takes, for demonstrating the Agent Floor. 0 = instant. */
export function mockDelayMs(): number {
  const n = Number(process.env.NB_MOCK_DELAY_MS ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 20000) : 0;
}

/**
 * Fake model used only when NB_MOCK_LLM=1, to click through the app without API keys.
 * Every output says MOCK on it, and the whole UI shows a red banner, so it can never pass as real work.
 */
export function callMock(agent: AgentName, input: CallInput): CallResult {
  const base = { provider: "mock" as const, model: "mock", tokensIn: 0, tokensOut: 0, reportedCostUsd: null };
  const firstCode = input.user.match(/\[((?:CF|OBS|AS|OD|DEP|RISK)-\d{2,})\]/)?.[1];
  const cite = firstCode ? ` [${firstCode}]` : "";

  if (agent === "orchestrator") {
    return {
      ...base,
      text: JSON.stringify({
        summary: "MOCK PLAN: research, draft, then check.",
        questions: ["MOCK: this plan is fake. Turn off NB_MOCK_LLM for real planning."],
        steps: [
          { agent: "researcher", title: "Look up background", instruction: "MOCK research step.", uses: [] },
          { agent: "drafter", title: "Write the summary", instruction: "MOCK drafting step.", uses: [1] },
          { agent: "checker", title: "Check the summary", instruction: "MOCK checking step.", uses: [2] },
        ],
      }),
    };
  }

  if ((agent === "checker" || agent === "cross_checker") && input.user.includes("DRAFT TO CHECK")) {
    return { ...base, text: JSON.stringify({ summary: "MOCK CHECK: no real review was done.", issues: [] }) };
  }

  if (agent === "drafter" && input.user.includes("SECTIONS TO WRITE")) {
    const title = input.user.match(/DOCUMENT TITLE: (.+)/)?.[1] ?? "Mock document";
    const list = input.user.match(/SECTIONS TO WRITE[^\n]*\n([\s\S]*?)\nEND OF SECTION LIST/)?.[1] ?? "";
    const headings = [...list.matchAll(/^## .+$/gm)].map((m) => m[0]);
    const unique = [...new Set(headings)];
    const body = unique.map((h) => `${h}\n\nMOCK TEXT. This section was not written by a real model${cite}.\n\n[TO CONFIRM: real content]`).join("\n\n");
    return { ...base, text: `# ${title}\n\n${body.replace(/MOCK TEXT\./g, "MOCK OUTPUT: not written by a real model.")}\n` };
  }

  return { ...base, text: `MOCK OUTPUT from the ${agent} agent. No real model was called.${cite}` };
}
