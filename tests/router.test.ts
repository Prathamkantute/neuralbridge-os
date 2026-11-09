import { describe, expect, it } from "vitest";
import {
  chooseModel, circuit, classifyError, estimateCostMicro, parseRetryAfter, priceAt, ProviderError, tryInOrder,
  type Candidate, type HealthEvent, type ModelRow, type RouteInput, type RoutingPolicy,
} from "../src/lib/llm/router";
import { loadModels, loadRouting } from "../src/lib/llm/config";

const T0 = Date.parse("2026-11-10T10:00:00Z");

const row = (key: string, tier: number, price: [number, number], extra: Partial<ModelRow> = {}): ModelRow => {
  const [provider, ...rest] = key.split(":");
  return {
    key, provider: provider as ModelRow["provider"], model: rest.join(":"), tier, ctx: 131072, status: "active",
    prices: [{ from: null, in: price[0], out: price[1] }], source: "test", verified: "2026-11-10", ...extra,
  };
};

const REGISTRY: ModelRow[] = [
  row("anthropic:claude-opus-5-5", 5, [4, 20]),
  row("anthropic:claude-sonnet-5-5", 4, [2, 10]),
  row("anthropic:claude-haiku-5-5", 2, [0.1, 0.5]),
  row("groq:openai/gpt-oss-120b", 3, [0.15, 0.6]),
  row("gemini:gemini-3.1-flash-lite", 2, [0.25, 1.5]),
  row("gemini:gemini-3.8-flash", 3, [0.75, 3.75]),
  row("ollama:qwen3:4b", 1, [0, 0], { status: "candidate" }),
];

const POLICY = {
  minSamplesToReorder: 10,
  classes: {
    R2: { candidates: ["anthropic:claude-haiku-5-5", "groq:openai/gpt-oss-120b"], publicExtra: ["gemini:gemini-3.1-flash-lite"], minTierCritical: 2 },
    R3: { candidates: ["anthropic:claude-sonnet-5-5", "gemini:gemini-3.8-flash"], minTierCritical: 3 },
    R6: { candidates: ["anthropic:claude-opus-5-5"], minTierCritical: 5 },
  },
} as unknown as RoutingPolicy;

const ALL_KEYS = { ANTHROPIC_API_KEY: "k", GROQ_API_KEY: "k", GEMINI_API_KEY: "k" };

function input(over: Partial<RouteInput> = {}): RouteInput {
  return {
    cls: "R2", preferred: null, dataClass: "client", critical: false, ceoStarted: false, estTokensIn: 6000, estTokensOut: 1500,
    registry: REGISTRY, policy: POLICY, health: [], outcomes: {}, env: ALL_KEYS, now: T0, budgetRemainingMicro: null, ...over,
  };
}
const keys = (p: { ordered: Candidate[] }) => p.ordered.map((c) => c.key);

describe("data class decides providers first", () => {
  it("restricted data never goes to any model", () => {
    const p = chooseModel(input({ dataClass: "restricted" }));
    expect(p.ordered).toEqual([]);
    expect(p.escalate).toMatch(/never goes to an AI model/);
  });
  it("client data never reaches a provider that may train on it (free Gemini)", () => {
    const p = chooseModel(input({ cls: "R3" }));
    expect(keys(p)).toEqual(["anthropic:claude-sonnet-5-5"]);
    expect(p.considered.find((c) => c.key === "gemini:gemini-3.8-flash")?.reason).toMatch(/Not cleared for client/);
  });
  it("paid Gemini is allowed for client data once you confirm billing", () => {
    const p = chooseModel(input({ cls: "R3", env: { ...ALL_KEYS, GEMINI_PAID: "1" } }));
    expect(keys(p)).toEqual(["anthropic:claude-sonnet-5-5", "gemini:gemini-3.8-flash"]);
  });
  it("free tiers are added only for public work", () => {
    expect(keys(chooseModel(input()))).not.toContain("gemini:gemini-3.1-flash-lite");
    expect(keys(chooseModel(input({ dataClass: "public" })))).toContain("gemini:gemini-3.1-flash-lite");
  });
});

describe("Claude Code on your login", () => {
  const cli = { provider: "claude-cli" as const, model: null };
  it("is never used for work the system started", () => {
    const p = chooseModel(input({ cls: null, preferred: cli, ceoStarted: false }));
    expect(p.ordered).toEqual([]);
    expect(p.escalate).toMatch(/only for jobs you start yourself/);
  });
  it("is used for a job you started", () => {
    expect(keys(chooseModel(input({ cls: null, preferred: cli, ceoStarted: true })))).toEqual(["claude-cli:default"]);
  });
});

describe("order and fallback", () => {
  it("tries the agent's own model first, then the class list, at most 3", () => {
    const p = chooseModel(input({ cls: "R3", preferred: { provider: "anthropic", model: "claude-opus-5-5" }, env: { ...ALL_KEYS, GEMINI_PAID: "1" } }));
    expect(keys(p)).toEqual(["anthropic:claude-opus-5-5", "anthropic:claude-sonnet-5-5", "gemini:gemini-3.8-flash"]);
  });
  it("routine work still runs with Claude switched off", () => {
    const p = chooseModel(input({ env: { GROQ_API_KEY: "k" } }));
    expect(keys(p)).toEqual(["groq:openai/gpt-oss-120b"]);
    expect(p.considered.find((c) => c.key === "anthropic:claude-haiku-5-5")?.reason).toMatch(/ANTHROPIC_API_KEY/);
  });
  it("candidates wait for evaluation unless you pinned them", () => {
    const pol = { ...POLICY, classes: { ...POLICY.classes, R1: { candidates: ["ollama:qwen3:4b"], minTierCritical: 1 } } } as RoutingPolicy;
    expect(chooseModel(input({ cls: "R1", policy: pol })).ordered).toEqual([]);
    expect(keys(chooseModel(input({ cls: "R1", policy: pol, preferred: { provider: "ollama", model: "qwen3:4b" } })))).toEqual(["ollama:qwen3:4b"]);
  });
  it("critical work never falls below the class tier and escalates instead", () => {
    const p = chooseModel(input({ cls: "R3", critical: true, preferred: { provider: "anthropic", model: "claude-haiku-5-5" }, env: { ...ALL_KEYS, GEMINI_PAID: "1" } }));
    expect(keys(p)).toEqual(["anthropic:claude-haiku-5-5", "anthropic:claude-sonnet-5-5", "gemini:gemini-3.8-flash"]);
    const tight = { ...POLICY, classes: { ...POLICY.classes, R3: { candidates: ["anthropic:claude-haiku-5-5"], minTierCritical: 3 } } } as RoutingPolicy;
    expect(chooseModel(input({ cls: "R3", critical: true, policy: tight })).considered[0].reason).toMatch(/Below the tier needed/);
    const none = chooseModel(input({ cls: "R6", critical: true, env: {} }));
    expect(none.escalate).toMatch(/critical work, so it needs you/);
  });
  it("drops a model whose context window is too small", () => {
    const p = chooseModel(input({ estTokensIn: 200_000 }));
    expect(p.ordered).toEqual([]);
    expect(p.considered.every((c) => !c.kept && /context window/.test(c.reason))).toBe(true);
  });
  it("respects the budget, and refuses unknown prices when a budget is set", () => {
    expect(keys(chooseModel(input({ budgetRemainingMicro: 1500 })))).toEqual(["anthropic:claude-haiku-5-5"]);
    const pinned = chooseModel(input({ cls: null, preferred: { provider: "groq", model: "not-listed" }, budgetRemainingMicro: 1_000_000 }));
    expect(pinned.considered[0].reason).toMatch(/price is not known/);
  });
  it("reorders by cost per accepted result once every model has enough reviewed results", () => {
    const outcomes = { "anthropic:claude-haiku-5-5": { accepted: 2, attempts: 20 }, "groq:openai/gpt-oss-120b": { accepted: 19, attempts: 20 } };
    expect(keys(chooseModel(input({ outcomes })))).toEqual(["groq:openai/gpt-oss-120b", "anthropic:claude-haiku-5-5"]);
    const few = { ...outcomes, "anthropic:claude-haiku-5-5": { accepted: 0, attempts: 3 } };
    expect(keys(chooseModel(input({ outcomes: few })))).toEqual(["anthropic:claude-haiku-5-5", "groq:openai/gpt-oss-120b"]);
  });
});

describe("rest periods (circuit)", () => {
  const ev = (kind: HealthEvent["kind"], secondsAgo: number, retryAfterSeconds?: number): HealthEvent => ({ key: "k", at: T0 - secondsAgo * 1000, kind, retryAfterSeconds });
  it("honours retry-after on a rate limit", () => {
    expect(circuit([ev("rate_limit", 10, 30)], T0).open).toBe(true);
    expect(circuit([ev("rate_limit", 31, 30)], T0).open).toBe(false);
  });
  it("backs off 60s, then doubles, up to 1 hour", () => {
    expect(circuit([ev("rate_limit", 59)], T0).open).toBe(true);
    expect(circuit([ev("rate_limit", 61)], T0).open).toBe(false);
    expect(circuit([ev("rate_limit", 200), ev("rate_limit", 100)], T0).open).toBe(true); // second limit in a row: 120s
    const many = Array.from({ length: 12 }, (_, i) => ev("rate_limit", 4000 - i));
    expect(circuit(many, T0).open).toBe(false); // capped at 3600s
  });
  it("rests 5 minutes after 3 failures in a row, and a success resets it", () => {
    expect(circuit([ev("server", 30), ev("network", 20)], T0).open).toBe(false);
    expect(circuit([ev("server", 30), ev("network", 20), ev("server", 10)], T0).open).toBe(true);
    expect(circuit([ev("server", 30), ev("network", 20), ev("server", 10), ev("ok", 5)], T0).open).toBe(false);
  });
  it("a rejected key stays off until a call succeeds again", () => {
    expect(circuit([ev("auth", 999_999)], T0).open).toBe(true);
    expect(circuit([ev("auth", 50), ev("ok", 1)], T0).open).toBe(false);
  });
  it("an open circuit drops the model from routing", () => {
    const health = [{ key: "anthropic:claude-haiku-5-5", at: T0 - 1000, kind: "rate_limit" as const, retryAfterSeconds: 60 }];
    expect(keys(chooseModel(input({ health })))).toEqual(["groq:openai/gpt-oss-120b"]);
  });
});

describe("prices and cost", () => {
  it("computes whole micro-USD from per-million prices", () => {
    expect(estimateCostMicro(REGISTRY[2], 6000, 1500, T0)).toBe(1350); // $0.00135, docs/hq 01-research section 3
    expect(estimateCostMicro(REGISTRY[1], 30000, 6000, T0)).toBe(120000); // $0.12
  });
  it("uses the long-prompt price above its threshold", () => {
    const haiku = row("anthropic:claude-haiku-5-5", 2, [0.1, 0.5], { prices: [{ from: null, in: 0.1, out: 0.5, longOver: 100000, inLong: 0.5, outLong: 2.5 }] });
    expect(estimateCostMicro(haiku, 150000, 1000, T0)).toBe(77500);
  });
  it("switches to announced prices on their start date", () => {
    const flash = { prices: [{ from: null, in: 0.75, out: 3.75 }, { from: "2027-01-01", in: 1.5, out: 7.5 }] };
    expect(priceAt(flash, Date.parse("2026-12-31T23:00:00Z"))?.in).toBe(0.75);
    expect(priceAt(flash, Date.parse("2027-01-01T00:00:00Z"))?.in).toBe(1.5);
  });
});

describe("failures", () => {
  it("classifies provider errors", () => {
    expect(classifyError(new ProviderError("Groq error 429: slow down", 429, 12))).toEqual({ kind: "rate_limit", retryAfterSeconds: 12 });
    expect(classifyError(new ProviderError("Gemini error 429: Quota exceeded", 429)).kind).toBe("quota");
    expect(classifyError(Object.assign(new Error("401 invalid x-api-key"), { status: 401 })).kind).toBe("auth");
    expect(classifyError(Object.assign(new Error("Overloaded"), { status: 529, headers: { "retry-after": "20" } }))).toEqual({ kind: "server", retryAfterSeconds: 20 });
    expect(classifyError(new Error("Could not reach Ollama at http://127.0.0.1:11434/v1.")).kind).toBe("network");
    expect(classifyError(new Error("Output was cut off at max_tokens (4000).")).kind).toBe("bad_request");
    expect(classifyError(new Error("The model declined this request.")).kind).toBe("refusal");
  });
  it("reads retry-after as seconds or a date", () => {
    expect(parseRetryAfter("7")).toBe(7);
    expect(parseRetryAfter(new Date(T0 + 30_000).toUTCString(), T0)).toBe(30);
    expect(parseRetryAfter(null)).toBeNull();
  });

  const cands: Candidate[] = ["a:1", "b:2", "c:3"].map((key) => ({ key, provider: "groq", model: key, tier: 3, estCostMicro: 1 }));
  it("moves to the next model when one is busy, and records each failure", async () => {
    const failed: string[] = [];
    const r = await tryInOrder(
      cands,
      async (c) => { if (c.key === "a:1") throw new ProviderError("Groq error 429: busy", 429); return `answer from ${c.key}`; },
      (c, kind) => { failed.push(`${c.key}:${kind}`); },
    );
    expect(r).toMatchObject({ value: "answer from b:2", index: 1 });
    expect(failed).toEqual(["a:1:rate_limit"]);
  });
  it("does not try another model after a bad request", async () => {
    let calls = 0;
    await expect(tryInOrder(cands, async () => { calls++; throw new ProviderError("Groq error 400: bad", 400); }, () => {})).rejects.toThrow(/400/);
    expect(calls).toBe(1);
  });
  it("reports every failure when all models fail", async () => {
    await expect(tryInOrder(cands, async (c) => { throw new ProviderError(`down ${c.key} error 503`, 503); }, () => {})).rejects.toThrow(/Tried 3 models/);
  });
});

describe("the real config files", () => {
  it("models.json and routing.json are valid and every routing key exists", () => {
    const models = loadModels();
    const routing = loadRouting();
    expect(models.length).toBeGreaterThan(5);
    for (const m of models) expect(m.verified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(routing.classes.R3.candidates[0]).toBe("anthropic:claude-sonnet-5-5");
  });
});
