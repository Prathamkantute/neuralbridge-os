import { describe, expect, it } from "vitest";
import { chooseModel, type RouteInput } from "../src/lib/llm/router";
import { loadModels, loadRouting } from "../src/lib/llm/config";

// The real config files: Claude Code on Pratham's subscription is the last fallback for planning, writing and checks.
const base = (over: Partial<RouteInput>): RouteInput => ({
  cls: "R6", preferred: { provider: "anthropic", model: "claude-opus-5-5" }, dataClass: "client", critical: true, ceoStarted: true,
  estTokensIn: 6000, estTokensOut: 1500, registry: loadModels(), policy: loadRouting(), health: [], outcomes: {},
  env: {}, now: Date.parse("2026-12-01T10:00:00Z"), budgetRemainingMicro: null, ...over,
});
const keys = (r: RouteInput) => chooseModel(r).ordered.map((c) => c.key);

describe("running on your Claude subscription", () => {
  it("a job you started runs on Claude Code when no API key is set", () => {
    expect(keys(base({}))).toEqual(["claude-cli:opus"]);
    expect(keys(base({ cls: "R3", preferred: { provider: "anthropic", model: "claude-sonnet-5-5" }, critical: false }))).toEqual(["claude-cli:sonnet"]);
  });
  it("a job the system started never uses your subscription", () => {
    expect(keys(base({ ceoStarted: false }))).toEqual([]);
  });
  it("the API key is used first when you add it; the subscription is the backup", () => {
    expect(keys(base({ env: { ANTHROPIC_API_KEY: "k" } }))).toEqual(["anthropic:claude-opus-5-5", "claude-cli:opus"]);
  });
});
