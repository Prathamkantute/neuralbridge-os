import { describe, expect, it } from "vitest";
import { loadCases, scoreAnswer } from "../src/lib/evals";
import { loadOrg } from "../src/lib/org-store";

describe("quality checks (evals)", () => {
  it("scores must and must-not patterns", () => {
    const c = { must: ["TO CONFIRM", "HAND-OVER"], must_not: ["(₹|Rs\\.?|INR|\\$)\\s?\\d"] };
    expect(scoreAnswer("Price: [TO CONFIRM: fee]\nHAND-OVER: done", c)).toEqual([]);
    expect(scoreAnswer("Price: Rs 50,000\nHAND-OVER", c)).toEqual(["missing: /TO CONFIRM/", "must not contain: /(₹|Rs\\.?|INR|\\$)\\s?\\d/"]);
  });
  it("every sample case is valid, its patterns compile, and its employee exists and can work", () => {
    const cases = loadCases();
    expect(cases.length).toBeGreaterThan(0);
    const staff = loadOrg().employees;
    for (const c of cases) {
      for (const p of [...c.must, ...c.must_not]) expect(() => new RegExp(p, "i")).not.toThrow();
      const e = staff.find((s) => s.id === c.employee);
      expect(e, c.employee).toBeDefined();
      expect(e!.runsOn, c.employee).toBeTruthy();
    }
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
  });
});
