import { all, today } from "./db";
import { listProjects, type Project } from "./workspace";
import { CHANGE_ID, evaluateStage, loadWorkflow, projectFacts, stageById, stageIndex, LOST, type Stage, type StageStatus, type Workflow } from "./workflow";
import { listBills } from "./billing/billing";
import { listFollowups } from "./followups";

export type ProjectRow = {
  project: Project;
  stage: Stage | null;
  status: StageStatus | null;
  /** Sales = before delivery starts (up to and including Contract). */
  phase: "sales" | "delivery" | "done" | "lost" | "unset";
};

export function phaseOf(w: Workflow, stageId: string | null): ProjectRow["phase"] {
  if (!stageId) return "unset";
  if (stageId === LOST.id) return "lost";
  if (stageId === CHANGE_ID) return "delivery";
  const i = stageIndex(w, stageId);
  if (i === w.stages.length - 1) return "done";
  return i <= stageIndex(w, "contract") ? "sales" : "delivery";
}

/** Every project with its current stage and checklist. Facts come from real records only. */
export async function projectRows(filter: { clientId?: string } = {}): Promise<{ workflow: Workflow; rows: ProjectRow[] }> {
  const workflow = loadWorkflow();
  const projects = await listProjects(filter.clientId);
  const stages = await all<{ project_id: string; to_stage: string }>(
    `SELECT m.project_id, m.to_stage FROM stage_moves m
     WHERE m.rowid=(SELECT rowid FROM stage_moves WHERE project_id=m.project_id ORDER BY moved_at DESC, rowid DESC LIMIT 1)`,
  );
  const current = new Map(stages.map((s) => [s.project_id, s.to_stage]));
  const rows = await Promise.all(
    projects.map(async (project) => {
      const stage = stageById(workflow, current.get(project.id) ?? null);
      const status = stage && stage.id !== LOST.id ? evaluateStage(stage, await projectFacts(project.id)) : null;
      return { project, stage, status, phase: phaseOf(workflow, stage?.id ?? null) };
    }),
  );
  return { workflow, rows };
}

export type Attention = {
  kind: "followup" | "invoice" | "quote" | "document" | "task" | "stage";
  tone: "bad" | "warn" | "blue";
  title: string;
  sub: string;
  href: string;
  when: string | null;
};

/** Everything waiting on Pratham, most urgent first. Built from records, never guessed. */
export async function attentionList(rows: ProjectRow[]): Promise<Attention[]> {
  const t = today();
  const out: Attention[] = [];

  for (const f of await listFollowups({ open: true })) {
    if (f.due_on > t) continue;
    out.push({
      kind: "followup",
      tone: f.due_on < t ? "bad" : "warn",
      title: f.text,
      sub: [f.client_name, f.project_name].filter(Boolean).join(" · "),
      href: f.project_id ? `/projects/${f.project_id}` : "/followups",
      when: f.due_on,
    });
  }

  for (const b of await listBills()) {
    if (b.kind === "invoice" && b.state === "overdue") {
      out.push({ kind: "invoice", tone: "bad", title: `${b.number} is overdue`, sub: `${b.client_name} · balance due`, href: `/billing/${b.id}`, when: b.due_date });
    }
    if (b.kind === "quote" && b.state === "expired") {
      out.push({ kind: "quote", tone: "warn", title: `${b.number} has expired without an answer`, sub: b.client_name, href: `/billing/${b.id}`, when: b.valid_until });
    }
  }

  const docs = await all<{ document_id: string; title: string; version: number; check_report: string | null; client_name: string; project_name: string; checked_at: string | null }>(
    `SELECT d.id AS document_id, d.title, v.version, v.check_report, v.checked_at, c.name AS client_name, p.name AS project_name
     FROM document_versions v JOIN documents d ON d.id=v.document_id JOIN projects p ON p.id=d.project_id JOIN clients c ON c.id=p.client_id
     WHERE v.status='checked' AND v.version=(SELECT MAX(version) FROM document_versions WHERE document_id=d.id)
     ORDER BY v.checked_at`,
  );
  for (const d of docs) {
    let counts: { blocking: number; pending: number } | null = null;
    try {
      counts = d.check_report ? JSON.parse(d.check_report).counts : null;
    } catch {
      counts = null;
    }
    const note = counts ? (counts.blocking ? `${counts.blocking} blocking` : counts.pending ? `${counts.pending} to confirm` : "ready to approve") : "checked";
    out.push({ kind: "document", tone: counts?.blocking ? "warn" : "blue", title: `Review ${d.title} v${d.version}`, sub: `${d.client_name} · ${note}`, href: `/documents/${d.document_id}`, when: d.checked_at?.slice(0, 10) ?? null });
  }

  const tasks = await all<{ id: string; title: string; status: string; project_name: string; updated_at: string }>(
    `SELECT t.id, t.title, t.status, p.name AS project_name, t.updated_at FROM tasks t JOIN projects p ON p.id=t.project_id WHERE t.status IN ('awaiting_approval','needs_answers','needs_you','ready_for_you') ORDER BY t.updated_at`,
  );
  const ask: Record<string, string> = { awaiting_approval: "Approve the plan", needs_answers: "Answer the manager", needs_you: "Decide", ready_for_you: "Test the result" };
  for (const k of tasks) out.push({ kind: "task", tone: k.status === "needs_you" ? "warn" : "blue", title: `${ask[k.status] ?? "Look at"}: ${k.title}`, sub: k.project_name, href: `/tasks/${k.id}`, when: k.updated_at.slice(0, 10) });

  for (const r of rows) {
    if (r.status?.ready && r.phase !== "done" && r.stage && r.stage.checklist.length) {
      out.push({ kind: "stage", tone: "blue", title: `${r.project.name} is ready to leave ${r.stage.name}`, sub: r.project.client_name, href: `/projects/${r.project.id}`, when: null });
    }
  }

  const rank = { bad: 0, warn: 1, blue: 2 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone] || (a.when ?? "9999").localeCompare(b.when ?? "9999"));
}
