import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CONFIG_DIR } from "./paths";
import { all, newId, now, one, run, today } from "./db";
import { audit, operator } from "./audit";
import { balanceDue } from "./billing/money";
import { GATES, effectiveGates } from "./gates";

// ---------- the workflow definition (config/workflow.json) ----------

const CHECK_RE = /^(manual|client_contact|estimate_set|quote_sent|quote_accepted|invoice_issued|invoice_issued_since|invoices_paid|register_has:(CF|OBS|AS|OD|DEP|RISK)|register_no_open:(CF|OBS|AS|OD|DEP|RISK)|doc_exists:[a-z0-9-]+|doc_approved:[a-z0-9-]+|doc_approved_since:[a-z0-9-]+|gate:G[0-9])$/;

const ItemSchema = z.object({
  id: z.string().regex(/^[a-z0-9_]+$/),
  text: z.string().min(1),
  check: z.string().regex(CHECK_RE, "Unknown check. See the _readme in config/workflow.json."),
  required: z.boolean().default(true),
});

const StageSchema = z.object({
  id: z.string().regex(/^[a-z_]+$/),
  name: z.string().min(1),
  goal: z.string().min(1),
  docs: z.array(z.string()).default([]),
  checklist: z.array(ItemSchema),
});

const WorkflowSchema = z
  .object({
    stages: z.array(StageSchema).min(2),
    /** The "Change or fix" stage a delivered project is reopened into. Outside the normal order. */
    after_delivery: StageSchema.optional(),
  })
  .refine((w) => new Set(w.stages.map((s) => s.id)).size === w.stages.length, {
    message: "Stage ids must be unique.",
  });

export type ChecklistItem = z.infer<typeof ItemSchema>;
export type Stage = z.infer<typeof StageSchema>;
export type Workflow = z.infer<typeof WorkflowSchema>;

/** Outside the normal order: the client said no, or the work stopped. */
export const LOST = { id: "lost", name: "Lost or stopped", goal: "Not going ahead.", docs: [], checklist: [] } satisfies Stage;

/** Id of the after-delivery stage (config/workflow.json "after_delivery"). */
export const CHANGE_ID = "change";

export function parseWorkflow(raw: unknown): Workflow {
  const parsed = WorkflowSchema.safeParse(raw);
  if (!parsed.success) throw new Error("config/workflow.json is invalid: " + parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  if (parsed.data.stages.some((s) => s.id === LOST.id || s.id === CHANGE_ID)) throw new Error('config/workflow.json: "lost" and "change" are reserved stage ids.');
  if (parsed.data.after_delivery && parsed.data.after_delivery.id !== CHANGE_ID) throw new Error('config/workflow.json: the after_delivery stage must have the id "change".');
  if (parsed.data.after_delivery?.checklist.some((i) => i.check.startsWith("gate:"))) throw new Error("config/workflow.json: the after_delivery stage cannot hold gate items.");
  return parsed.data;
}

/** The last normal stage, e.g. Completed. */
export function finalStage(w: Workflow): Stage {
  return w.stages[w.stages.length - 1];
}

export function loadWorkflow(): Workflow {
  return parseWorkflow(JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, "workflow.json"), "utf8")));
}

export function stageById(w: Workflow, id: string | null): Stage | null {
  if (!id) return null;
  if (id === LOST.id) return LOST;
  if (id === CHANGE_ID) return w.after_delivery ?? null;
  return w.stages.find((s) => s.id === id) ?? null;
}

export function stageIndex(w: Workflow, id: string | null): number {
  return id ? w.stages.findIndex((s) => s.id === id) : -1;
}

/** Which stage a document type belongs to (for the document library). */
export function stageForDocType(w: Workflow, docType: string): Stage | null {
  return w.stages.find((s) => s.docs.includes(docType)) ?? (w.after_delivery?.docs.includes(docType) ? w.after_delivery : null);
}

// ---------- evaluating a checklist (pure, unit-tested) ----------

export type Tick = { done: boolean; note: string | null; by: string; at: string };

export type ProjectFacts = {
  clientHasContact: boolean;
  activeRegister: Record<string, number>;
  docsExisting: string[];
  docsApproved: string[];
  gatesCleared: string[];
  nextGate: string | null;
  estimateSet: boolean;
  quotesSent: number;
  quotesAccepted: number;
  invoicesIssued: number;
  invoicesUnpaid: number;
  /**
   * Key: "<stage>:<item>". Latest tick wins. Ticks for the current stage count only if made after the
   * project last entered it, so going back to a stage (or reopening for a change) asks again.
   */
  ticks: Record<string, Tick>;
  /** When the project entered its current stage (ISO time), or null. */
  stageEnteredAt: string | null;
  /** Latest client-ready or override approval time per document type. */
  docApprovedAt: Record<string, string>;
  /** Issue date (YYYY-MM-DD) of the most recent issued invoice, or null. */
  lastInvoiceIssuedOn: string | null;
};

export type ItemStatus = ChecklistItem & {
  done: boolean;
  auto: boolean;
  isGate: boolean;
  /** Short reason or evidence, shown under the item. */
  detail: string | null;
  /** Where to go to complete it. */
  where: "client" | "register" | "documents" | "gates" | "billing" | "files" | "overview" | null;
};

export function evaluateItem(stageId: string, item: ChecklistItem, f: ProjectFacts): ItemStatus {
  const [kind, arg] = item.check.split(":");
  const base = { ...item, auto: kind !== "manual", isGate: kind === "gate", detail: null as string | null, where: null as ItemStatus["where"] };
  switch (kind) {
    case "manual": {
      const t = f.ticks[`${stageId}:${item.id}`];
      return { ...base, done: Boolean(t?.done), detail: t?.done ? `Ticked by ${t.by}${t.note ? `: ${t.note}` : ""}` : null, where: "overview" };
    }
    case "client_contact":
      return { ...base, done: f.clientHasContact, where: "client", detail: f.clientHasContact ? null : "Add a contact name and email on the client page." };
    case "estimate_set":
      return { ...base, done: f.estimateSet, where: "overview" };
    case "register_has": {
      const n = f.activeRegister[arg] ?? 0;
      return { ...base, done: n > 0, where: "register", detail: n > 0 ? `${n} active ${arg} entr${n === 1 ? "y" : "ies"}` : null };
    }
    case "register_no_open": {
      const n = f.activeRegister[arg] ?? 0;
      return { ...base, done: n === 0, where: "register", detail: n > 0 ? `${n} still open` : null };
    }
    case "doc_exists":
      return { ...base, done: f.docsExisting.includes(arg), where: "documents" };
    case "doc_approved_since": {
      const at = f.docApprovedAt[arg];
      const done = Boolean(at && f.stageEnteredAt && at >= f.stageEnteredAt);
      return { ...base, done, where: "documents", detail: done ? null : at ? "The last one was approved before this stage started." : null };
    }
    case "invoice_issued_since": {
      const done = Boolean(f.lastInvoiceIssuedOn && f.stageEnteredAt && f.lastInvoiceIssuedOn >= f.stageEnteredAt.slice(0, 10));
      return { ...base, done, where: "billing" };
    }
    case "doc_approved": {
      const exists = f.docsExisting.includes(arg);
      const done = f.docsApproved.includes(arg);
      return { ...base, done, where: "documents", detail: done ? null : exists ? "Drafted, not approved yet." : "Not started." };
    }
    case "gate": {
      const done = f.gatesCleared.includes(arg);
      const blocked = !done && f.nextGate !== arg;
      return { ...base, done, where: "gates", detail: done ? null : blocked && f.nextGate ? `Gates are cleared in order. ${f.nextGate} comes first.` : null };
    }
    case "quote_sent":
      return { ...base, done: f.quotesSent > 0, where: "billing" };
    case "quote_accepted":
      return { ...base, done: f.quotesAccepted > 0, where: "billing" };
    case "invoice_issued":
      return { ...base, done: f.invoicesIssued > 0, where: "billing" };
    case "invoices_paid":
      return {
        ...base,
        done: f.invoicesIssued > 0 && f.invoicesUnpaid === 0,
        where: "billing",
        detail: f.invoicesIssued === 0 ? "No invoice issued yet." : f.invoicesUnpaid ? `${f.invoicesUnpaid} not fully paid` : null,
      };
    default:
      // Fail closed: an item the app cannot evaluate is never counted as done.
      return { ...base, done: false, detail: `Unknown check "${item.check}".` };
  }
}

export type StageStatus = {
  stage: Stage;
  items: ItemStatus[];
  requiredOpen: ItemStatus[];
  ready: boolean;
  next: ItemStatus | null;
};

export function evaluateStage(stage: Stage, f: ProjectFacts): StageStatus {
  const items = stage.checklist.map((i) => evaluateItem(stage.id, i, f));
  const requiredOpen = items.filter((i) => i.required && !i.done);
  return { stage, items, requiredOpen, ready: requiredOpen.length === 0, next: requiredOpen[0] ?? items.find((i) => !i.done) ?? null };
}

export type MoveKind = "start" | "advance" | "skip" | "back" | "lost" | "reopen" | "change";

/** The rules for moving a project between stages. Pure, so they are unit-tested. Returns an error message, or null if allowed. */
export function moveProblem(w: Workflow, current: string | null, to: string, kind: MoveKind, note: string, status: StageStatus | null): string | null {
  const target = stageById(w, to);
  if (!target) return `Unknown stage "${to}".`;
  const ci = stageIndex(w, current);
  const ti = stageIndex(w, to);
  const n = note.trim().length;
  const last = finalStage(w).id;
  if (current === CHANGE_ID) {
    // A reopened delivered project goes back to the final stage when the change or fix is done.
    if (kind !== "advance" && kind !== "skip") return "A change or fix ends by moving the project back to " + finalStage(w).name + ".";
    if (to !== last) return "A change or fix ends by moving the project back to " + finalStage(w).name + ".";
    if (!status) return "Could not check this stage's checklist.";
    if (kind === "advance" && !status.ready) return `Finish the checklist first: ${status.requiredOpen.map((i) => i.text).join("; ")}.`;
    if (kind === "skip" && n < 20) return "Closing with items open needs a written reason (at least 20 characters). It is kept permanently.";
    return null;
  }
  switch (kind) {
    case "change":
      if (!w.after_delivery) return "This workflow has no change stage.";
      if (current !== last) return `Only a project at ${finalStage(w).name} can be reopened for a change or fix. Use "Go back a stage" during delivery.`;
      if (to !== CHANGE_ID) return "Reopening moves the project to the change stage.";
      if (n < 10) return "Say what the client asked for (at least 10 characters).";
      return null;
    case "start":
      if (current) return "This project already has a stage. Move it forward or back instead.";
      if (to === LOST.id || to === CHANGE_ID) return "Start the project at a normal stage.";
      return null;
    case "advance":
    case "skip":
      if (!current || current === LOST.id) return "Set the project's stage first.";
      if (ti !== ci + 1) return "Projects move forward one stage at a time.";
      if (!status) return "Could not check this stage's checklist.";
      if (status.requiredOpen.some((i) => i.isGate)) return `A gate cannot be skipped: ${status.requiredOpen.filter((i) => i.isGate).map((i) => i.text).join("; ")}.`;
      if (kind === "advance" && !status.ready) return `Finish the checklist first: ${status.requiredOpen.map((i) => i.text).join("; ")}.`;
      if (kind === "skip" && n < 20) return "Skipping needs a written reason (at least 20 characters). It is kept permanently.";
      return null;
    case "back":
      if (!current || current === LOST.id) return "Use reopen for a lost project.";
      if (ti < 0 || ti >= ci) return "Back means an earlier stage.";
      if (n < 10) return "Say why it is going back (at least 10 characters).";
      return null;
    case "lost":
      if (!current) return "Set the project's stage first.";
      if (current === LOST.id) return "Already marked lost.";
      if (current === last) return "A completed project cannot be marked lost.";
      if (to !== LOST.id) return "Lost moves to the lost stage.";
      if (n < 10) return "Say why (at least 10 characters). It helps you learn from lost deals.";
      return null;
    case "reopen":
      if (current !== LOST.id) return "Only a lost project can be reopened.";
      if (to === LOST.id || to === CHANGE_ID) return "Pick the stage to reopen at.";
      if (n < 10) return "Say why it is back on (at least 10 characters).";
      return null;
  }
}

// ---------- database ----------

export type StageMove = { id: string; project_id: string; from_stage: string | null; to_stage: string; kind: MoveKind; note: string | null; moved_by: string; moved_at: string };

export async function stageHistory(projectId: string): Promise<StageMove[]> {
  return all<StageMove>("SELECT * FROM stage_moves WHERE project_id=? ORDER BY moved_at DESC, rowid DESC", [projectId]);
}

export async function currentStageId(projectId: string): Promise<string | null> {
  return (await one<{ to_stage: string }>("SELECT to_stage FROM stage_moves WHERE project_id=? ORDER BY moved_at DESC, rowid DESC LIMIT 1", [projectId]))?.to_stage ?? null;
}

/** Current stage of every project, in one query. */
export async function currentStages(): Promise<Record<string, string>> {
  const rows = await all<{ project_id: string; to_stage: string }>(
    `SELECT m.project_id, m.to_stage FROM stage_moves m
     WHERE m.rowid=(SELECT rowid FROM stage_moves WHERE project_id=m.project_id ORDER BY moved_at DESC, rowid DESC LIMIT 1)`,
  );
  return Object.fromEntries(rows.map((r) => [r.project_id, r.to_stage]));
}

export async function projectFacts(projectId: string): Promise<ProjectFacts> {
  const p = await one<{ client_id: string; estimated_value_paise: number | null }>("SELECT client_id, estimated_value_paise FROM projects WHERE id=?", [projectId]);
  if (!p) throw new Error("Project not found.");
  const client = await one<{ contact_name: string | null; contact_email: string | null }>("SELECT contact_name, contact_email FROM clients WHERE id=?", [p.client_id]);
  const reg = await all<{ type: string; n: number }>("SELECT type, COUNT(*) AS n FROM register_entries WHERE project_id=? AND status='active' GROUP BY type", [projectId]);
  const docs = await all<{ doc_type: string; approved: number; approved_at: string | null }>(
    `SELECT d.doc_type, MAX(CASE WHEN v.status='approved' AND v.approval_kind IN ('client_ready','override') THEN 1 ELSE 0 END) AS approved,
       MAX(CASE WHEN v.status='approved' AND v.approval_kind IN ('client_ready','override') THEN v.approved_at END) AS approved_at
     FROM documents d LEFT JOIN document_versions v ON v.document_id=d.id WHERE d.project_id=? GROUP BY d.doc_type`,
    [projectId],
  );
  const entered = await one<{ to_stage: string; moved_at: string }>(
    "SELECT to_stage, moved_at FROM stage_moves WHERE project_id=? ORDER BY moved_at DESC, rowid DESC LIMIT 1",
    [projectId],
  );
  const gates = effectiveGates(
    await all<{ gate: string; approved_at: string }>("SELECT gate, approved_at FROM gate_approvals WHERE project_id=?", [projectId]),
    await all<{ gate: string; withdrawn_at: string }>("SELECT gate, withdrawn_at FROM gate_withdrawals WHERE project_id=?", [projectId]),
  );
  const cleared = gates.map((g) => g.gate);
  const nextGate = GATES.find((g) => !cleared.includes(g.id))?.id ?? null;
  const bills = await all<{ kind: string; status: string; total_paise: number; paid: number; issue_date: string | null }>(
    `SELECT b.kind, b.status, b.total_paise, b.issue_date, COALESCE((SELECT SUM(amount_paise + tds_paise) FROM payments WHERE bill_id=b.id),0) AS paid
     FROM bills b WHERE b.project_id=?`,
    [projectId],
  );
  const ticks = await all<{ stage: string; item: string; done: number; note: string | null; ticked_by: string; ticked_at: string }>(
    `SELECT t.* FROM checklist_ticks t WHERE t.project_id=? AND t.rowid=(
       SELECT rowid FROM checklist_ticks WHERE project_id=t.project_id AND stage=t.stage AND item=t.item ORDER BY ticked_at DESC, rowid DESC LIMIT 1)`,
    [projectId],
  );
  const issued = bills.filter((b) => b.kind === "invoice" && b.status === "issued");
  return {
    clientHasContact: Boolean(client?.contact_name?.trim() && client?.contact_email?.trim()),
    activeRegister: Object.fromEntries(reg.map((r) => [r.type, Number(r.n)])),
    docsExisting: docs.map((d) => d.doc_type),
    docsApproved: docs.filter((d) => Number(d.approved) === 1).map((d) => d.doc_type),
    gatesCleared: cleared,
    nextGate,
    estimateSet: p.estimated_value_paise != null,
    quotesSent: bills.filter((b) => b.kind === "quote" && ["sent", "accepted", "declined"].includes(b.status)).length,
    quotesAccepted: bills.filter((b) => b.kind === "quote" && b.status === "accepted").length,
    invoicesIssued: issued.length,
    invoicesUnpaid: issued.filter((b) => balanceDue(b.total_paise, [{ amount_paise: Number(b.paid), tds_paise: 0 }]) > 0).length,
    ticks: Object.fromEntries(
      ticks
        // A tick made before the project last entered its current stage belongs to an earlier visit.
        .filter((t) => !entered || t.stage !== entered.to_stage || t.ticked_at >= entered.moved_at)
        .map((t) => [`${t.stage}:${t.item}`, { done: Number(t.done) === 1, note: t.note, by: t.ticked_by, at: t.ticked_at }]),
    ),
    stageEnteredAt: entered?.moved_at ?? null,
    docApprovedAt: Object.fromEntries(docs.filter((d) => d.approved_at).map((d) => [d.doc_type, d.approved_at as string])),
    lastInvoiceIssuedOn: issued.map((b) => b.issue_date ?? "").sort().pop() || null,
  };
}

export type ProjectWorkflow = {
  workflow: Workflow;
  current: Stage | null;
  status: StageStatus | null;
  history: StageMove[];
  facts: ProjectFacts;
};

export async function projectWorkflow(projectId: string): Promise<ProjectWorkflow> {
  const workflow = loadWorkflow();
  const [history, facts] = await Promise.all([stageHistory(projectId), projectFacts(projectId)]);
  const current = stageById(workflow, history[0]?.to_stage ?? null);
  return { workflow, current, status: current ? evaluateStage(current, facts) : null, history, facts };
}

export async function moveStage(projectId: string, to: string, kind: MoveKind, note: string): Promise<void> {
  const wf = await projectWorkflow(projectId);
  const from = wf.current?.id ?? null;
  const problem = moveProblem(wf.workflow, from, to, kind, note, wf.status);
  if (problem) throw new Error(problem);
  const missing = kind === "skip" ? wf.status?.requiredOpen.map((i) => i.text) ?? [] : [];
  await run("INSERT INTO stage_moves (id, project_id, from_stage, to_stage, kind, note, moved_by, moved_at) VALUES (?,?,?,?,?,?,?,?)", [
    newId(), projectId, from, to, kind, note.trim() || null, operator(), now(),
  ]);
  await audit({ actor: operator(), action: `stage.${kind}`, entity: "project", entityId: projectId, projectId, detail: { from, to, note, skipped: missing } });
}

export async function tickItem(projectId: string, stage: string, item: string, done: boolean, note: string): Promise<void> {
  const wf = await projectWorkflow(projectId);
  if (wf.current?.id !== stage) throw new Error("You can only tick items in the project's current stage.");
  const it = wf.current.checklist.find((i) => i.id === item);
  if (!it) throw new Error("Unknown checklist item.");
  if (it.check !== "manual") throw new Error("This item is worked out by the app from real records. It cannot be ticked by hand.");
  await run("INSERT INTO checklist_ticks (id, project_id, stage, item, done, note, ticked_by, ticked_at) VALUES (?,?,?,?,?,?,?,?)", [
    newId(), projectId, stage, item, done ? 1 : 0, note.trim() || null, operator(), now(),
  ]);
  await audit({ actor: operator(), action: done ? "checklist.tick" : "checklist.untick", entity: "project", entityId: projectId, projectId, detail: { stage, item, note } });
}

/** Deal details. Estimates, not commitments, so they can change; every change is in the activity log. */
export async function updateDeal(projectId: string, input: { estimate: number | null; expectedClose: string; source: string }): Promise<void> {
  if (input.expectedClose && !/^\d{4}-\d{2}-\d{2}$/.test(input.expectedClose)) throw new Error("Expected close date must be YYYY-MM-DD.");
  const before = await one("SELECT estimated_value_paise, expected_close, lead_source FROM projects WHERE id=?", [projectId]);
  if (!before) throw new Error("Project not found.");
  await run("UPDATE projects SET estimated_value_paise=?, expected_close=?, lead_source=? WHERE id=?", [
    input.estimate, input.expectedClose || null, input.source.trim() || null, projectId,
  ]);
  await audit({ actor: operator(), action: "project.deal", entity: "project", entityId: projectId, projectId, detail: { before, after: input } });
}

export function isOverdue(date: string | null): boolean {
  return Boolean(date && date < today());
}
