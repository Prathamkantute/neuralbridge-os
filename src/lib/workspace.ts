import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { all, one, run, newId, now } from "./db";
import { audit, operator } from "./audit";
import { ensureDir, projectDir, slugify, dataPath } from "./paths";
import { GATES, effectiveGates, lastClearedGate, nextGate } from "./gates";
import { GSTIN_RE } from "./business";

export type Client = {
  id: string;
  slug: string;
  name: string;
  contact_name: string | null;
  contact_email: string | null;
  phone: string | null;
  notes: string | null;
  billing_name: string | null;
  billing_address: string | null;
  gstin: string | null;
  state: string | null;
  created_at: string;
};

export type Project = {
  id: string;
  client_id: string;
  slug: string;
  name: string;
  summary: string | null;
  status: string;
  register_version: number;
  created_at: string;
  estimated_value_paise: number | null;
  expected_close: string | null;
  lead_source: string | null;
  client_name: string;
  client_slug: string;
};

export type GateApproval = { id: string; project_id: string; gate: string; approver: string; evidence: string; approved_at: string };

export type StoredFile = { id: string; project_id: string; name: string; stored_path: string; size: number; sha256: string; note: string | null; created_at: string };

// ---------- clients ----------

export async function listClients(): Promise<(Client & { project_count: number })[]> {
  return all("SELECT c.*, (SELECT COUNT(*) FROM projects p WHERE p.client_id=c.id) AS project_count FROM clients c ORDER BY c.name");
}

export async function getClient(id: string): Promise<Client | undefined> {
  return one<Client>("SELECT * FROM clients WHERE id=?", [id]);
}

export async function createClient(input: { name: string; contact_name?: string; contact_email?: string; phone?: string; notes?: string }): Promise<Client> {
  const name = input.name.trim();
  if (!name) throw new Error("Client name is required.");
  let slug = slugify(name);
  if (await one("SELECT id FROM clients WHERE slug=?", [slug])) slug = `${slug}-${newId().slice(0, 4)}`;
  const id = newId();
  const email = input.contact_email?.trim() || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("That email address does not look right.");
  await run("INSERT INTO clients (id, slug, name, contact_name, contact_email, phone, notes, created_at) VALUES (?,?,?,?,?,?,?,?)", [
    id, slug, name, input.contact_name?.trim() || null, email, input.phone?.trim() || null, input.notes?.trim() || null, now(),
  ]);
  ensureDir(dataPath("clients", slug));
  await audit({ actor: operator(), action: "client.create", entity: "client", entityId: id, detail: { name } });
  return (await getClient(id))!;
}

/**
 * Contact and billing details. These can change (people move, offices move); every change is in the activity log.
 * Issued invoices keep the details they were issued with.
 */
export async function updateClient(id: string, input: { contact_name: string; contact_email: string; phone: string; billing_name: string; billing_address: string; gstin: string; state: string; notes: string }): Promise<void> {
  const before = await getClient(id);
  if (!before) throw new Error("Client not found.");
  const email = input.contact_email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("That email address does not look right.");
  const gstin = input.gstin.trim().toUpperCase();
  if (gstin && !GSTIN_RE.test(gstin)) throw new Error("GSTIN must be 15 characters in the official format, e.g. 27ABCDE1234F1Z5.");
  const v = (x: string) => x.replace(/\r\n/g, "\n").trim() || null;
  await run(
    "UPDATE clients SET contact_name=?, contact_email=?, phone=?, billing_name=?, billing_address=?, gstin=?, state=?, notes=? WHERE id=?",
    [v(input.contact_name), email || null, v(input.phone), v(input.billing_name), v(input.billing_address), gstin || null, v(input.state), v(input.notes), id],
  );
  await audit({ actor: operator(), action: "client.update", entity: "client", entityId: id, detail: { before: { ...before, notes: undefined }, after: { ...input, notes: undefined } } });
}

// ---------- projects ----------

const PROJECT_SELECT = "SELECT p.*, c.name AS client_name, c.slug AS client_slug FROM projects p JOIN clients c ON c.id=p.client_id";

export async function listProjects(clientId?: string): Promise<Project[]> {
  return clientId
    ? all<Project>(`${PROJECT_SELECT} WHERE p.client_id=? ORDER BY p.created_at DESC`, [clientId])
    : all<Project>(`${PROJECT_SELECT} ORDER BY p.created_at DESC`);
}

export async function getProject(id: string): Promise<Project | undefined> {
  return one<Project>(`${PROJECT_SELECT} WHERE p.id=?`, [id]);
}

export function projectFolder(p: Pick<Project, "client_slug" | "slug">, ...rest: string[]): string {
  return projectDir(p.client_slug, p.slug, ...rest);
}

export async function createProject(
  clientId: string,
  input: { name: string; summary?: string; stage?: string; stageNote?: string; estimatePaise?: number | null; source?: string },
): Promise<Project> {
  const client = await getClient(clientId);
  if (!client) throw new Error("Client not found.");
  const name = input.name.trim();
  if (!name) throw new Error("Project name is required.");
  let slug = slugify(name);
  if (await one("SELECT id FROM projects WHERE client_id=? AND slug=?", [clientId, slug])) slug = `${slug}-${newId().slice(0, 4)}`;
  const id = newId();
  const stage = input.stage || "lead";
  await run("INSERT INTO projects (id, client_id, slug, name, summary, estimated_value_paise, lead_source, created_at) VALUES (?,?,?,?,?,?,?,?)", [
    id, clientId, slug, name, input.summary?.trim() || null, input.estimatePaise ?? null, input.source?.trim() || null, now(),
  ]);
  await run("INSERT INTO stage_moves (id, project_id, from_stage, to_stage, kind, note, moved_by, moved_at) VALUES (?,?,?,?,?,?,?,?)", [
    newId(), id, null, stage, "start", input.stageNote?.trim() || "Project created", operator(), now(),
  ]);
  for (const sub of ["documents", "uploads", "tasks", "workspace"]) ensureDir(projectDir(client.slug, slug, sub));
  await audit({ actor: operator(), action: "project.create", entity: "project", entityId: id, projectId: id, detail: { name, stage } });
  return (await getProject(id))!;
}

// ---------- gates ----------

/** Gate approvals that still stand (withdrawn ones are left out; both stay in the history). */
export async function listGateApprovals(projectId: string): Promise<GateApproval[]> {
  const [approvals, withdrawals] = await Promise.all([
    all<GateApproval>("SELECT * FROM gate_approvals WHERE project_id=? ORDER BY approved_at", [projectId]),
    all<{ gate: string; withdrawn_at: string }>("SELECT gate, withdrawn_at FROM gate_withdrawals WHERE project_id=?", [projectId]),
  ]);
  return effectiveGates(approvals, withdrawals);
}

/** Withdraw the highest cleared gate, for example one recorded by mistake. A new row with a reason; nothing is deleted. */
export async function withdrawGate(projectId: string, gate: string, reason: string): Promise<void> {
  if (reason.trim().length < 10) throw new Error("Say why the gate is withdrawn (at least 10 characters). It is kept permanently.");
  const last = lastClearedGate((await listGateApprovals(projectId)).map((a) => a.gate));
  if (!last) throw new Error("No gate is cleared on this project.");
  if (last.id !== gate) throw new Error(`Gates are withdrawn from the top down. The gate to withdraw now is ${last.id}, not ${gate}.`);
  await run("INSERT INTO gate_withdrawals (id, project_id, gate, reason, withdrawn_by, withdrawn_at) VALUES (?,?,?,?,?,?)", [
    newId(), projectId, gate, reason.trim(), operator(), now(),
  ]);
  await audit({ actor: operator(), action: "gate.withdraw", entity: "project", entityId: projectId, projectId, detail: { gate, reason } });
}

export async function approveGate(projectId: string, gate: string, approver: string, evidence: string): Promise<void> {
  if (!approver.trim()) throw new Error("A gate needs a named approver (the client person who approved, not us).");
  if (!evidence.trim()) throw new Error("A gate needs written evidence: which email, signed document or message, and its date.");
  const approved = (await listGateApprovals(projectId)).map((a) => a.gate);
  const expected = nextGate(approved);
  if (!expected) throw new Error("All gates are already cleared.");
  if (expected.id !== gate) throw new Error(`Gates are cleared in order. The next gate is ${expected.id}, not ${gate}.`);
  await run("INSERT INTO gate_approvals (id, project_id, gate, approver, evidence, approved_at) VALUES (?,?,?,?,?,?)", [
    newId(), projectId, gate, approver.trim(), evidence.trim(), now(),
  ]);
  await audit({ actor: operator(), action: "gate.approve", entity: "project", entityId: projectId, projectId, detail: { gate, approver, evidence } });
}

export function gateStatus(approvals: GateApproval[]) {
  return GATES.map((g) => ({ ...g, approval: approvals.find((a) => a.gate === g.id) ?? null }));
}

// ---------- files ----------

export async function listFiles(projectId: string): Promise<StoredFile[]> {
  return all<StoredFile>("SELECT * FROM files WHERE project_id=? ORDER BY created_at DESC", [projectId]);
}

export async function getFile(id: string): Promise<StoredFile | undefined> {
  return one<StoredFile>("SELECT * FROM files WHERE id=?", [id]);
}

export async function saveUpload(projectId: string, file: File, note?: string): Promise<StoredFile> {
  const project = await getProject(projectId);
  if (!project) throw new Error("Project not found.");
  if (!file || file.size === 0) throw new Error("Choose a file to upload.");
  const buf = Buffer.from(await file.arrayBuffer());
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const ext = path.extname(file.name).toLowerCase().replace(/[^.a-z0-9]/g, "");
  const base = slugify(path.basename(file.name, path.extname(file.name)));
  const stamp = now().slice(0, 10);
  const storedName = `${stamp}-${base}-${sha256.slice(0, 8)}${ext}`;
  const dir = ensureDir(projectFolder(project, "uploads"));
  const full = path.join(dir, storedName);
  fs.writeFileSync(full, buf);
  const id = newId();
  await run("INSERT INTO files (id, project_id, name, stored_path, size, sha256, note, created_at) VALUES (?,?,?,?,?,?,?,?)", [
    id, projectId, file.name, full, buf.length, sha256, note?.trim() || null, now(),
  ]);
  await audit({ actor: operator(), action: "file.upload", entity: "file", entityId: id, projectId, detail: { name: file.name, sha256 } });
  return (await getFile(id))!;
}

/** Text-like uploads an agent can read directly. Binary formats (PDF, Word) are stored but not read in v1. */
export function readableText(file: StoredFile): string | null {
  const ext = path.extname(file.name).toLowerCase();
  if (![".md", ".txt", ".csv", ".json", ".html", ".eml"].includes(ext)) return null;
  try {
    return fs.readFileSync(file.stored_path, "utf8");
  } catch {
    return null;
  }
}

// ---------- activity ----------

export type AuditRow = { id: number; at: string; actor: string; action: string; entity: string; entity_id: string | null; project_id: string | null; detail: string | null };

export async function projectAudit(projectId: string, limit = 200): Promise<AuditRow[]> {
  return all<AuditRow>("SELECT * FROM audit_log WHERE project_id=? ORDER BY id DESC LIMIT ?", [projectId, limit]);
}
