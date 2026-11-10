import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_REVIEWS, parseReview, reviewOutcome, validateOfficePlan, type OfficePlan, type Teammate } from "../src/lib/tasks/office";

const TEAM: Teammate[] = [
  { id: "sal-prop", title: "Proposal Writer", dept: "sal", runsOn: "drafter", active: true, paused: false },
  { id: "prd-ba", title: "Business Analyst", dept: "prd", runsOn: "drafter", active: true, paused: false },
  { id: "qas-rev", title: "Reviewer", dept: "qas", runsOn: "checker", active: true, paused: false },
  { id: "qas-sec", title: "Security Analyst", dept: "qas", runsOn: "checker", active: true, paused: false },
  { id: "eng-ops", title: "DevOps Engineer", dept: "eng", runsOn: null, active: false, paused: false },
  { id: "res-tech", title: "Researcher", dept: "res", runsOn: "researcher", active: true, paused: true },
];

const step = (employee: string, reviewer: string | null, uses: number[] = []) => ({ employee, title: "t", instruction: "i", done_when: ["d"], reviewer, uses });
const plan = (...steps: ReturnType<typeof step>[]): OfficePlan => ({ summary: "s", questions: [], client_facing: true, steps });

describe("the manager's plan", () => {
  it("accepts work reviewed by someone else on another agent, and QA work without a reviewer", () => {
    expect(validateOfficePlan(plan(step("sal-prop", "qas-rev"), step("qas-sec", null, [1])), TEAM)).toEqual([]);
  });
  it("nobody reviews their own work, and a review on the same agent is not independent", () => {
    expect(validateOfficePlan(plan(step("qas-rev", "qas-rev")), TEAM)[0]).toMatch(/own work/);
    expect(validateOfficePlan(plan(step("sal-prop", "prd-ba")), TEAM)[0]).toMatch(/not be independent/);
  });
  it("non-QA work always needs a reviewer", () => {
    expect(validateOfficePlan(plan(step("sal-prop", null)), TEAM)[0]).toMatch(/needs a reviewer/);
  });
  it("refuses employees who are unknown, not active yet, or paused by you", () => {
    expect(validateOfficePlan(plan(step("ghost", "qas-rev")), TEAM)[0]).toMatch(/not in the company list/);
    expect(validateOfficePlan(plan(step("eng-ops", "qas-rev")), TEAM)[0]).toMatch(/not active yet/);
    expect(validateOfficePlan(plan(step("res-tech", "qas-rev")), TEAM)[0]).toMatch(/paused by you/);
  });
  it("a step may only use earlier steps", () => {
    expect(validateOfficePlan(plan(step("sal-prop", "qas-rev", [1])), TEAM)[0]).toMatch(/does not come before/);
  });
});

describe("after a review (fail closed)", () => {
  const blocking = { summary: "s", issues: [{ severity: "blocking" as const, quote: "", problem: "p", refs: [] }] };
  const clean = { summary: "s", issues: [{ severity: "warning" as const, quote: "", problem: "p", refs: [] }] };
  it("passes with no blocking issues, warnings allowed", () => {
    expect(reviewOutcome(clean, 1)).toBe("pass");
  });
  it("sends blocking issues back until the last review, then to you", () => {
    expect(reviewOutcome(blocking, 1)).toBe("rework");
    expect(reviewOutcome(blocking, MAX_REVIEWS - 1)).toBe("rework");
    expect(reviewOutcome(blocking, MAX_REVIEWS)).toBe("escalate");
  });
  it("a review that did not run, or cannot be read, is never a pass", () => {
    expect(reviewOutcome(null, 1)).toBe("escalate");
    expect(parseReview("Looks great to me!")).toBeNull();
    expect(parseReview('{"summary": "x", "issues": [{"severity": "maybe", "problem": "p"}]}')).toBeNull();
    expect(parseReview('```json\n{"summary": "ok", "issues": []}\n```')).toEqual({ summary: "ok", issues: [] });
  });
});

describe("the whole office, in mock mode", () => {
  it("brief → question → answer → work and reviews → ready for your test → changes → approved", async () => {
    process.env.NB_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "nb-office-"));
    process.env.NB_MOCK_LLM = "1";
    delete process.env.NB_MOCK_DELAY_MS;
    delete process.env.DATABASE_URL;
    const ws = await import("../src/lib/workspace");
    const tasks = await import("../src/lib/tasks/tasks");
    const until = async (id: string, status: string) => {
      for (let i = 0; i < 200; i++) {
        const t = await tasks.getTask(id);
        if (t?.status === status) return t;
        if (t?.status === "plan_failed" || t?.status === "failed") throw new Error(`${t.status}: ${t.error}`);
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error(`never reached ${status}`);
    };

    const client = await ws.createClient({ name: "Office Test Client" });
    const project = await ws.createProject(client.id, { name: "Office Test" });
    const id = await tasks.createTask(project.id, "Write the summary", "Summarise what the client wants.");

    await until(id, "needs_answers");
    await tasks.answerQuestions(id, "1. Use the register only.");
    let t = await until(id, "ready_for_you");
    const plan = tasks.parsePlan(t)!;
    expect(plan.office).toBe(true);
    expect(plan.stepState.every((s) => s.status === "done")).toBe(true);
    expect(plan.stepState[0].reviews?.[0]).toMatchObject({ reviewer: "qas-rev", blocking: 0 });
    expect(plan.final?.status).toBe("pass");

    await tasks.requestChanges(id, "Shorter, please.");
    t = await until(id, "ready_for_you");
    expect(t.instruction).toContain("CHANGES PRATHAM ASKED FOR");
    await tasks.approveResult(id, "Looks right.");
    expect((await tasks.getTask(id))!.status).toBe("done");

    const kinds = (await tasks.listMessages(id)).map((m) => m.kind);
    for (const k of ["brief", "plan", "question", "answer", "handover", "review", "result", "change_request", "approval"]) expect(kinds).toContain(k);
    const handovers = (await tasks.listMessages(id)).filter((m) => m.kind === "handover");
    expect(handovers[0]).toMatchObject({ from_who: "res-tech", to_who: "qas-rev" });
  }, 30_000);
});
