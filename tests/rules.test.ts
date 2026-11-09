import { describe, expect, it } from "vitest";
import { runDeterministicChecks, summarize, type RuleInput } from "../src/lib/docs/rules";

const entries: RuleInput["entries"] = [
  { code: "CF-01", text: "CityPool wants an FAQ reply bot for Instagram messages.", source: "Owner, call, 4 Oct 2026", consequence: null, owner: null, blocks: null, resolution: null, status: "active", superseded_by_code: null },
  { code: "CF-02", text: "Budget is ₹40,000 for the first phase.", source: "Owner, email, 5 Oct 2026", consequence: null, owner: null, blocks: null, resolution: null, status: "active", superseded_by_code: null },
  { code: "CF-03", text: "Launch in 3 weeks.", source: "Owner, call", consequence: null, owner: null, blocks: null, resolution: null, status: "superseded", superseded_by_code: "CF-04" },
  { code: "OD-01", text: "Which questions the bot may answer.", source: "Open", consequence: null, owner: null, blocks: null, resolution: null, status: "active", superseded_by_code: null },
];

function input(draft: string, extra: Partial<RuleInput> = {}): RuleInput {
  return {
    draft,
    requiredHeadings: ["Summary", "Scope"],
    entries,
    sourceMaterial: null,
    trustedText: ["2026-10-05"],
    phrases: [
      { pattern: "case stud(y|ies)", severity: "blocking", reason: "No fabricated proof." },
      { pattern: "\\bunlimited\\b", severity: "warning", reason: "Unbounded." },
    ],
    ...extra,
  };
}

describe("deterministic document checks", () => {
  it("passes a clean, fully cited draft", () => {
    const d = "# SOW\n\n## Summary\n\nCityPool wants an FAQ bot [CF-01]. Budget ₹40,000 [CF-02].\n\n## Scope\n\nThe bot only [OD-01].\n";
    const issues = runDeterministicChecks(input(d));
    expect(summarize(issues)).toEqual({ blocking: 0, pending: 0, warning: 0 });
  });

  it("blocks a citation to an entry that does not exist", () => {
    const d = "# X\n\n## Summary\n\nSomething [CF-09].\n\n## Scope\n\nok\n";
    const issues = runDeterministicChecks(input(d));
    expect(issues.some((i) => i.rule === "citation" && i.severity === "blocking" && i.problem.includes("CF-09"))).toBe(true);
  });

  it("blocks a citation to a superseded entry", () => {
    const d = "# X\n\n## Summary\n\nLaunch soon [CF-03].\n\n## Scope\n\nok\n";
    const issues = runDeterministicChecks(input(d));
    expect(issues.some((i) => i.problem.includes("superseded by CF-04"))).toBe(true);
  });

  it("blocks an invented price and an invented percentage", () => {
    const d = "# X\n\n## Summary\n\nFee is ₹55,000 [CF-02]. Saves 30% of time.\n\n## Scope\n\nok\n";
    const issues = runDeterministicChecks(input(d)).filter((i) => i.rule === "number");
    expect(issues.map((i) => i.severity)).toEqual(["blocking", "blocking"]);
  });

  it("accepts a number written with or without commas when the register has it", () => {
    const d = "# X\n\n## Summary\n\nBudget 40000 rupees [CF-02].\n\n## Scope\n\nok\n";
    expect(runDeterministicChecks(input(d)).filter((i) => i.rule === "number")).toHaveLength(0);
  });

  it("ignores list numbering and numbered headings", () => {
    const d = "# X\n\n## Summary\n\n1. First item [CF-01]\n2. Second item [CF-01]\n\n## Scope\n\n### 2.1 Detail\n\nok\n";
    expect(runDeterministicChecks(input(d)).filter((i) => i.rule === "number")).toHaveLength(0);
  });

  it("marks TO CONFIRM items and unset parameters as pending", () => {
    const d = "# X\n\n## Summary\n\nFee: {fee_amount}. Start: [TO CONFIRM: start date from owner].\n\n## Scope\n\nok\n";
    const s = summarize(runDeterministicChecks(input(d)));
    expect(s.pending).toBe(2);
    expect(s.blocking).toBe(0);
  });

  it("blocks a missing required section", () => {
    const d = "# X\n\n## Summary\n\nHi [CF-01].\n";
    expect(runDeterministicChecks(input(d)).some((i) => i.rule === "structure" && i.problem.includes('"Scope"'))).toBe(true);
  });

  it("blocks fabricated-proof phrases and warns on unbounded words", () => {
    const d = "# X\n\n## Summary\n\nSee our case study [CF-01].\n\n## Scope\n\nUnlimited revisions.\n";
    const issues = runDeterministicChecks(input(d)).filter((i) => i.rule === "phrase");
    expect(issues.map((i) => i.severity).sort()).toEqual(["blocking", "warning"]);
  });

  it("blocks [SRC] when there is no source material, allows it when there is", () => {
    const d = "# X\n\n## Summary\n\nThey said hello [SRC].\n\n## Scope\n\nok\n";
    expect(runDeterministicChecks(input(d)).some((i) => i.problem.includes("no source material"))).toBe(true);
    expect(runDeterministicChecks(input(d, { sourceMaterial: "hello" })).some((i) => i.problem.includes("no source material"))).toBe(false);
  });

  it("accepts numbers that appear only in the source material", () => {
    const d = "# X\n\n## Summary\n\nThey get 120 messages a day [SRC].\n\n## Scope\n\nok\n";
    expect(runDeterministicChecks(input(d, { sourceMaterial: "we get about 120 messages a day" })).filter((i) => i.rule === "number")).toHaveLength(0);
  });
});

describe("number check ignores references and numbering", () => {
  it("does not treat clause numbers, section references or bare IDs as invented figures", () => {
    const d =
      "# X\n\n## Summary\n\n**4.4 Billing.** See Section 12.2 and clauses 3 to 5 [CF-01].\n\n| OD-01 | Billing model | Client |\n\n(a) first item\n\n## Scope\n\nStage 3 covers payments [CF-01].\n";
    expect(runDeterministicChecks(input(d)).filter((i) => i.rule === "number")).toHaveLength(0);
  });

  it("still blocks an invented amount next to a reference", () => {
    const d = "# X\n\n## Summary\n\nUnder Section 4 the fee is ₹90,000 [CF-01].\n\n## Scope\n\nok\n";
    expect(runDeterministicChecks(input(d)).filter((i) => i.rule === "number" && i.severity === "blocking")).toHaveLength(1);
  });

  it("counts NeuralBridge proposals as pending until agreed", () => {
    const d = "# X\n\n## Summary\n\nA feasibility check comes first (NeuralBridge proposal).\n\n## Scope\n\nok\n";
    expect(runDeterministicChecks(input(d)).filter((i) => i.rule === "proposal" && i.severity === "pending")).toHaveLength(1);
  });
});
