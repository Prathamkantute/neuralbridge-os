/**
 * The office rules for agent work (docs/hq/02-design.md section 7 and the operating model Pratham confirmed
 * on 10 Nov 2026). Pure: no files, no database, so every rule is unit-tested (tests/office.test.ts).
 *
 *   brief from Pratham → manager plans (questions come to Pratham first) → each step: employee works,
 *   a different employee reviews, problems go back for fixing → after MAX_REVIEWS it comes to Pratham →
 *   senior review of the whole result → client-facing work waits for Pratham's test.
 */
import { z } from "zod";

/** Reviews per step before it comes to you (the agreed 2–3 rounds, then escalate). */
export const MAX_REVIEWS = 3;

/** The senior who checks the whole result before you see it. */
export const SENIOR_REVIEWER = "qas-mgr";

export const OfficeStepSchema = z.object({
  employee: z.string().min(2).max(40),
  title: z.string().min(1).max(120),
  instruction: z.string().min(1),
  done_when: z.array(z.string().min(1)).min(1).max(10),
  reviewer: z.string().min(2).max(40).nullable().default(null),
  uses: z.array(z.number().int().positive()).default([]),
});

export const OfficePlanSchema = z.object({
  summary: z.string(),
  questions: z.array(z.string()).default([]),
  /** Will a client see the result? If the manager is unsure, it must say true. */
  client_facing: z.boolean().default(true),
  steps: z.array(OfficeStepSchema).max(8),
});

export type OfficeStep = z.infer<typeof OfficeStepSchema>;
export type OfficePlan = z.infer<typeof OfficePlanSchema>;

export type Teammate = { id: string; title: string; dept: string; runsOn: string | null; active: boolean; paused: boolean };

/** Everything wrong with a plan, in plain words. Empty means the manager's plan may run. */
export function validateOfficePlan(plan: OfficePlan, team: Teammate[]): string[] {
  const byId = new Map(team.map((t) => [t.id, t]));
  const errors: string[] = [];
  const usable = (id: string, what: string, n: number): Teammate | null => {
    const t = byId.get(id);
    if (!t) errors.push(`Step ${n}: ${what} "${id}" is not in the company list.`);
    else if (!t.active) errors.push(`Step ${n}: ${t.title} is not active yet.`);
    else if (t.paused) errors.push(`Step ${n}: ${t.title} is paused by you.`);
    else return t;
    return null;
  };
  plan.steps.forEach((s, i) => {
    const n = i + 1;
    const worker = usable(s.employee, "employee", n);
    for (const u of s.uses) if (u < 1 || u > i) errors.push(`Step ${n} uses step ${u}, which does not come before it.`);
    if (!s.reviewer) {
      // Review work itself is done by QA; everyone else's work is checked by someone else.
      if (worker && worker.dept !== "qas") errors.push(`Step ${n}: ${worker.title}'s work needs a reviewer.`);
      return;
    }
    const reviewer = usable(s.reviewer, "reviewer", n);
    if (!worker || !reviewer) return;
    if (reviewer.id === worker.id) errors.push(`Step ${n}: nobody reviews their own work.`);
    else if (reviewer.runsOn === worker.runsOn) errors.push(`Step ${n}: ${reviewer.title} runs on the same agent as ${worker.title}, so the review would not be independent.`);
  });
  return errors;
}

export const ReviewSchema = z.object({
  summary: z.string(),
  issues: z.array(
    z.object({
      severity: z.enum(["blocking", "warning"]),
      quote: z.string().default(""),
      problem: z.string(),
      refs: z.array(z.string()).default([]),
    }),
  ),
});
export type Review = z.infer<typeof ReviewSchema>;

/** Read a reviewer's JSON reply. A reply we cannot read is not a pass. */
export function parseReview(text: string): Review | null {
  const t = text.trim().replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  try {
    const r = ReviewSchema.safeParse(JSON.parse(t.slice(start, end + 1)));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

export function blockingCount(r: Review): number {
  return r.issues.filter((i) => i.severity === "blocking").length;
}

/**
 * What happens after a review (fail closed):
 * - no review (it could not run or could not be read) → comes to you
 * - no blocking issues → passes to the next step
 * - blocking issues → back to the same employee to fix, until MAX_REVIEWS, then it comes to you
 */
export function reviewOutcome(review: Review | null, round: number): "pass" | "rework" | "escalate" {
  if (!review) return "escalate";
  if (blockingCount(review) === 0) return "pass";
  return round < MAX_REVIEWS ? "rework" : "escalate";
}

// ---------- the boardroom: the team meets before a stuck step comes to Pratham ----------

const MeetingSchema = z.object({
  decision: z.enum(["redo", "ask_pratham"]),
  guidance: z.string().default(""),
  reason: z.string().default(""),
});

export type MeetingResult = { action: "redo"; guidance: string } | { action: "ask_pratham"; reason: string };

/** Things only Pratham decides (operating model). A meeting that touches them hands the step to him. */
const ONLY_PRATHAM = /\b(price|pricing|fee|fees|cost|budget|payment|invoice|discount|contract|agreement|release|deploy|go live|delete|deletion|new tool|install)\b/i;

/**
 * The boardroom's decision on a step that failed every review. The meeting can send it back with clear
 * guidance once; it can never accept failing work. Anything unreadable, unclear or outside the team's
 * authority goes to Pratham (fail closed).
 */
export function meetingOutcome(raw: string | null, alreadyMet: boolean): MeetingResult {
  if (alreadyMet) return { action: "ask_pratham", reason: "The team already met about this step once." };
  if (!raw) return { action: "ask_pratham", reason: "The meeting could not reach a decision." };
  const t = raw.trim().replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
  let parsed: z.infer<typeof MeetingSchema> | null = null;
  try {
    const r = MeetingSchema.safeParse(JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)));
    parsed = r.success ? r.data : null;
  } catch {
    parsed = null;
  }
  if (!parsed) return { action: "ask_pratham", reason: "The meeting decision could not be read." };
  const touched = `${parsed.guidance} ${parsed.reason}`.match(ONLY_PRATHAM);
  if (touched) return { action: "ask_pratham", reason: `It touches "${touched[0]}", which only Pratham decides. ${parsed.reason}`.trim() };
  if (parsed.decision === "ask_pratham") return { action: "ask_pratham", reason: parsed.reason || "The team asked for Pratham's call." };
  if (parsed.guidance.trim().length < 15) return { action: "ask_pratham", reason: "The meeting gave no clear guidance." };
  return { action: "redo", guidance: parsed.guidance.trim() };
}

/** Findings in a form the employee can act on. */
export function findingsText(r: Review): string {
  return r.issues.map((i) => `- (${i.severity}) ${i.problem}${i.quote ? ` [quote: "${i.quote.slice(0, 160)}"]` : ""}`).join("\n") || "- none";
}
