import { describe, expect, it } from "vitest";
import { budgetLeft } from "../src/lib/budget";
import { notifyText } from "../src/lib/notify";

const none = { usd: 0, unpriced: 0 };

describe("spending limits", () => {
  it("no limit set means no limit (and no invented default)", () => {
    expect(budgetLeft({ dailyUsd: null, perTaskUsd: null }, { usd: 999, unpriced: 3 }, none)).toEqual({ remainingMicro: null, block: null });
  });
  it("uses the tightest limit", () => {
    const r = budgetLeft({ dailyUsd: 10, perTaskUsd: 2 }, { usd: 3, unpriced: 0 }, { usd: 1.5, unpriced: 0 });
    expect(r.block).toBeNull();
    expect(r.remainingMicro).toBe(500_000);
  });
  it("stops when a limit is used up", () => {
    const r = budgetLeft({ dailyUsd: 5, perTaskUsd: null }, { usd: 5, unpriced: 0 }, null);
    expect(r.remainingMicro).toBe(0);
    expect(r.block).toMatch(/used up/);
  });
  it("fails closed when earlier spend cannot be priced", () => {
    const r = budgetLeft({ dailyUsd: 5, perTaskUsd: null }, { usd: 1, unpriced: 2 }, null);
    expect(r.block).toMatch(/cannot be checked/);
  });
  it("a per-task limit does not apply outside a task", () => {
    expect(budgetLeft({ dailyUsd: null, perTaskUsd: 1 }, none, null)).toEqual({ remainingMicro: null, block: null });
  });
});

describe("phone notifications", () => {
  it("says what is waiting and links to it, nothing else", () => {
    expect(notifyText("decision", "/tasks/abc", "http://127.0.0.1:3100/", false)).toBe("NeuralBridge OS: a decision is waiting for you.\nhttp://127.0.0.1:3100/tasks/abc");
  });
  it("is labelled MOCK in mock mode and has no link without an app address", () => {
    expect(notifyText("plan", "/tasks/abc", undefined, true)).toBe("[MOCK] NeuralBridge OS: a plan to approve is waiting for you.");
  });
});
