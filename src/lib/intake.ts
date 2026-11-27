import { all } from "./db";

/**
 * "Tell the office": one box (typed or spoken) that starts real work.
 * New client or project -> it is created, your words are saved as its first file, and the COO plans the work.
 * Existing project -> a new task for the office. Running task -> a note every later step must follow.
 */
export type OfficeTarget = { kind: "new" } | { kind: "project"; id: string } | { kind: "task"; id: string };

/** Read the box's "what is this for" value. Anything else is refused (never guessed). Pure, tested. */
export function parseTarget(v: string): OfficeTarget | null {
  if (v === "new") return { kind: "new" };
  const m = /^(project|task):([A-Za-z0-9_-]{4,64})$/.exec(v);
  return m ? { kind: m[1] as "project" | "task", id: m[2] } : null;
}

/** A short task title from what you said: the first line or sentence, at most 80 characters. Pure, tested. */
export function briefTitle(text: string): string {
  const first = text.trim().split(/\r?\n/)[0].split(/(?<=[.!?])\s/)[0].replace(/\s+/g, " ").trim();
  if (!first) return "";
  return first.length <= 80 ? first : `${first.slice(0, 77).replace(/\s+\S*$/, "")}...`;
}

export type OfficeTargets = {
  clients: { id: string; name: string }[];
  projects: { id: string; name: string; client: string }[];
  tasks: { id: string; title: string; project: string; status: string }[];
};

const OPEN = ["planning", "plan_failed", "needs_answers", "awaiting_approval", "running", "needs_you", "interrupted"];

export async function officeTargets(): Promise<OfficeTargets> {
  const [clients, projects, tasks] = await Promise.all([
    all<{ id: string; name: string }>("SELECT id, name FROM clients ORDER BY name"),
    all<{ id: string; name: string; client: string }>(
      "SELECT p.id, p.name, c.name AS client FROM projects p JOIN clients c ON c.id=p.client_id WHERE p.status='active' ORDER BY p.created_at DESC",
    ),
    all<{ id: string; title: string; project: string; status: string }>(
      `SELECT t.id, t.title, p.name AS project, t.status FROM tasks t JOIN projects p ON p.id=t.project_id
       WHERE t.status IN (${OPEN.map(() => "?").join(",")}) ORDER BY t.updated_at DESC LIMIT 30`,
      OPEN,
    ),
  ]);
  return { clients, projects, tasks };
}
