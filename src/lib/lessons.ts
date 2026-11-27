import fs from "node:fs";
import path from "node:path";
import { all, one, run, now } from "./db";
import { audit, operator } from "./audit";
import { CONFIG_DIR } from "./paths";

/**
 * How employees "learn". The models themselves are not retrained: what Pratham teaches an employee is saved
 * here and given to that employee, word for word, on every job from then on. Append-only (CLAUDE.md rule 2):
 * a lesson is retired by a new row that points at it, never edited or deleted.
 */
export type LessonRow = { id: number; at: string; employee: string; text: string; task_id: string | null; retires: number | null; by_who: string };
export type Lesson = { id: number; at: string; text: string; taskId: string | null };

/** At most this many lessons go into one prompt (newest first), so prompts stay short. */
export const MAX_LESSONS = 25;

/** Lessons still in force: every taught row that no later row retired. Pure, tested. */
export function activeFrom(rows: LessonRow[], employee: string): Lesson[] {
  const retired = new Set(rows.filter((r) => r.retires != null).map((r) => r.retires));
  return rows
    .filter((r) => r.employee === employee && r.retires == null && !retired.has(r.id))
    .sort((a, b) => b.id - a.id)
    .map((r) => ({ id: r.id, at: r.at, text: r.text, taskId: r.task_id }));
}

/** The prompt section for one employee's lessons. Empty when there are none. */
export function lessonsText(lessons: Lesson[]): string {
  if (!lessons.length) return "";
  return [
    "LESSONS FROM PRATHAM (he taught you these after earlier work; always follow them, newest first):",
    ...lessons.slice(0, MAX_LESSONS).map((l) => `- ${l.text}`),
  ].join("\n");
}

export async function lessonsFor(employee: string): Promise<Lesson[]> {
  const rows = await all<LessonRow>("SELECT * FROM employee_lessons WHERE employee=? ORDER BY id", [employee]);
  return activeFrom(rows, employee);
}

export async function allLessons(): Promise<Map<string, Lesson[]>> {
  const rows = await all<LessonRow>("SELECT * FROM employee_lessons ORDER BY id");
  const out = new Map<string, Lesson[]>();
  for (const e of new Set(rows.map((r) => r.employee))) out.set(e, activeFrom(rows, e));
  return out;
}

export async function teach(employee: string, text: string, taskId?: string | null): Promise<void> {
  const t = text.replace(/\s+/g, " ").trim();
  if (!employee) throw new Error("Pick who should learn this.");
  if (t.length < 5) throw new Error("Write the lesson in a sentence.");
  if (t.length > 600) throw new Error("Keep a lesson under 600 characters. Split it into two if needed.");
  await run("INSERT INTO employee_lessons (at, employee, text, task_id, retires, by_who) VALUES (?,?,?,?,?,?)", [now(), employee, t, taskId ?? null, null, operator()]);
  await audit({ actor: operator(), action: "employee.teach", entity: "employee", entityId: employee, detail: { text: t, taskId: taskId ?? null } });
}

export async function retireLesson(id: number): Promise<void> {
  const r = await one<LessonRow>("SELECT * FROM employee_lessons WHERE id=?", [id]);
  if (!r || r.retires != null) throw new Error("Lesson not found.");
  if (await one("SELECT id FROM employee_lessons WHERE retires=?", [id])) throw new Error("That lesson is already retired.");
  await run("INSERT INTO employee_lessons (at, employee, text, task_id, retires, by_who) VALUES (?,?,?,?,?,?)", [now(), r.employee, `Retired: ${r.text}`, null, id, operator()]);
  await audit({ actor: operator(), action: "employee.unteach", entity: "employee", entityId: r.employee, detail: { lesson: id } });
}

/**
 * Lessons the reviews suggest: the blocking problems reviewers found in an employee's work, most frequent first,
 * leaving out ones already taught and the app's own test results. Only a suggestion: nothing is learned until
 * Pratham presses Teach. Pure, tested.
 */
export function suggestFrom(reviewTexts: string[], taught: string[]): { text: string; times: number }[] {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim().slice(0, 50);
  const known = new Set(taught.map(key));
  const seen = new Map<string, { text: string; times: number }>();
  for (const t of reviewTexts) {
    for (const line of t.split("\n")) {
      const m = /^- \(blocking\) (.+?)(?: \[quote: .*\])?$/.exec(line.trim());
      if (!m || m[1].startsWith("The tests")) continue;
      const k = key(m[1]);
      if (!k || known.has(k)) continue;
      const cur = seen.get(k);
      if (cur) cur.times++;
      else seen.set(k, { text: m[1].slice(0, 300), times: 1 });
    }
  }
  return [...seen.values()].sort((a, b) => b.times - a.times).slice(0, 3);
}

export async function suggestedLessons(): Promise<Map<string, { text: string; times: number }[]>> {
  const rows = await all<{ to_who: string; text: string }>("SELECT to_who, text FROM task_messages WHERE kind='review' ORDER BY id DESC LIMIT 500");
  const taught = await allLessons();
  const by = new Map<string, string[]>();
  for (const r of rows) by.set(r.to_who, [...(by.get(r.to_who) ?? []), r.text]);
  const out = new Map<string, { text: string; times: number }[]>();
  for (const [who, texts] of by) {
    const s = suggestFrom(texts, (taught.get(who) ?? []).map((l) => l.text));
    if (s.length) out.set(who, s);
  }
  return out;
}

/** The department's playbook (config/playbooks/<dept>.md): how good work looks in that department. */
export function playbook(dept: string): string {
  if (!/^[a-z]+$/.test(dept)) return "";
  const p = path.join(CONFIG_DIR, "playbooks", `${dept}.md`);
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8").trim() : "";
}
