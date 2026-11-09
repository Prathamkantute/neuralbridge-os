import { all, newId, now, one, run, today } from "./db";
import { audit, operator } from "./audit";

export type Followup = {
  id: string;
  client_id: string | null;
  project_id: string | null;
  due_on: string;
  text: string;
  created_by: string;
  created_at: string;
  done_at: string | null;
  done_note: string | null;
  client_name: string | null;
  project_name: string | null;
};

const SELECT = `SELECT f.*, c.name AS client_name, p.name AS project_name FROM followups f
  LEFT JOIN projects p ON p.id=f.project_id LEFT JOIN clients c ON c.id=COALESCE(f.client_id, p.client_id)`;

export async function listFollowups(filter: { open?: boolean; projectId?: string; clientId?: string } = {}): Promise<Followup[]> {
  const where: string[] = [];
  const args: string[] = [];
  if (filter.open !== undefined) where.push(filter.open ? "f.done_at IS NULL" : "f.done_at IS NOT NULL");
  if (filter.projectId) {
    where.push("f.project_id=?");
    args.push(filter.projectId);
  }
  if (filter.clientId) {
    where.push("(f.client_id=? OR p.client_id=?)");
    args.push(filter.clientId, filter.clientId);
  }
  return all<Followup>(`${SELECT}${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY f.done_at IS NOT NULL, f.due_on, f.created_at`, args);
}

export async function addFollowup(input: { projectId?: string; clientId?: string; dueOn: string; text: string }): Promise<void> {
  if (!input.text.trim()) throw new Error("Write what needs doing.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueOn)) throw new Error("Pick a due date.");
  let clientId = input.clientId || null;
  const projectId = input.projectId || null;
  if (projectId) {
    const p = await one<{ client_id: string }>("SELECT client_id FROM projects WHERE id=?", [projectId]);
    if (!p) throw new Error("Project not found.");
    clientId = p.client_id;
  }
  if (!clientId) throw new Error("Pick a client or project.");
  const id = newId();
  await run("INSERT INTO followups (id, client_id, project_id, due_on, text, created_by, created_at) VALUES (?,?,?,?,?,?,?)", [
    id, clientId, projectId, input.dueOn, input.text.trim(), operator(), now(),
  ]);
  await audit({ actor: operator(), action: "followup.add", entity: "followup", entityId: id, projectId, detail: { due: input.dueOn, text: input.text.trim() } });
}

export async function completeFollowup(id: string, note: string): Promise<void> {
  const f = await one<{ done_at: string | null; project_id: string | null }>("SELECT done_at, project_id FROM followups WHERE id=?", [id]);
  if (!f) throw new Error("Not found.");
  if (f.done_at) throw new Error("Already done.");
  await run("UPDATE followups SET done_at=?, done_note=? WHERE id=?", [now(), note.trim() || null, id]);
  await audit({ actor: operator(), action: "followup.done", entity: "followup", entityId: id, projectId: f.project_id, detail: { note } });
}

export async function rescheduleFollowup(id: string, dueOn: string): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueOn)) throw new Error("Pick a new date.");
  const f = await one<{ done_at: string | null; due_on: string; project_id: string | null }>("SELECT done_at, due_on, project_id FROM followups WHERE id=?", [id]);
  if (!f) throw new Error("Not found.");
  if (f.done_at) throw new Error("Already done.");
  await run("UPDATE followups SET due_on=? WHERE id=?", [dueOn, id]);
  await audit({ actor: operator(), action: "followup.reschedule", entity: "followup", entityId: id, projectId: f.project_id, detail: { from: f.due_on, to: dueOn } });
}

export function followupBucket(due: string): "overdue" | "today" | "upcoming" {
  const t = today();
  return due < t ? "overdue" : due === t ? "today" : "upcoming";
}
