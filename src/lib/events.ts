import { all, now, one, run } from "./db";
import type { WaitingKind } from "./floor-state";
import { notifyWaiting } from "./notify";

/**
 * Live agent activity. Every movement on the Agent Floor comes from one of these rows.
 * The table is append-only: nothing here can be faked after the fact or rewritten.
 */
export type EventType =
  | "run_started"
  | "output_chunk"
  | "tool_use"
  | "run_finished"
  | "run_failed"
  | "handoff"
  | "awaiting_approval"
  | "approved"
  | "task_finished"
  /** The router switched to another model because the first was busy, down or had a key problem. */
  | "fallback"
  /** Something an employee said in the office conversation (task_messages): a hand-over, review, fix request, question. */
  | "message";

export type AgentEvent = {
  id: number;
  at: string;
  type: EventType;
  agent: string | null;
  run_id: string | null;
  task_id: string | null;
  document_id: string | null;
  project_id: string | null;
  detail: Record<string, unknown>;
};

type Row = Omit<AgentEvent, "detail"> & { detail: string | null };

export async function emit(e: {
  type: EventType;
  agent?: string | null;
  runId?: string | null;
  taskId?: string | null;
  documentId?: string | null;
  projectId?: string | null;
  detail?: Record<string, unknown>;
}): Promise<void> {
  try {
    await run(
      "INSERT INTO agent_events (at, type, agent, run_id, task_id, document_id, project_id, detail) VALUES (?,?,?,?,?,?,?,?)",
      [now(), e.type, e.agent ?? null, e.runId ?? null, e.taskId ?? null, e.documentId ?? null, e.projectId ?? null, JSON.stringify(e.detail ?? {})],
    );
  } catch {
    // Live display is best-effort. A failed event write must never break the real work.
  }
  if (e.type === "awaiting_approval") {
    const kind = String(e.detail?.kind ?? "");
    void notifyWaiting(kind, e.taskId ? `/tasks/${e.taskId}` : e.documentId ? `/documents` : null);
  }
}

function parse(r: Row): AgentEvent {
  let detail: Record<string, unknown> = {};
  try {
    detail = r.detail ? JSON.parse(r.detail) : {};
  } catch {
    detail = {};
  }
  return { ...r, detail };
}

export type Scope = { projectId?: string; taskId?: string };

function where(scope: Scope): { sql: string; args: string[] } {
  if (scope.taskId) return { sql: "task_id=?", args: [scope.taskId] };
  if (scope.projectId) return { sql: "project_id=?", args: [scope.projectId] };
  return { sql: "1=1", args: [] };
}

export async function eventsAfter(scope: Scope, afterId: number, limit = 200): Promise<AgentEvent[]> {
  const w = where(scope);
  const rows = await all<Row>(`SELECT * FROM agent_events WHERE ${w.sql} AND id>? ORDER BY id LIMIT ?`, [...w.args, afterId, limit]);
  return rows.map(parse);
}

/** Every event of one task, in order. Used for replay. */
export async function taskHistory(taskId: string): Promise<AgentEvent[]> {
  const rows = await all<Row>("SELECT * FROM agent_events WHERE task_id=? ORDER BY id", [taskId]);
  return rows.map(parse);
}

/** Midnight today in India (IST is UTC+5:30, no daylight saving), as an ISO time. */
export function indiaDayStart(now = new Date()): string {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 330 * 60_000).toISOString();
}

/** Everything recorded today (India time), for the "replay the day" time-lapse. Streamed text chunks are left out. */
// ponytail: capped at 4000 events; page through if a day ever gets busier than that.
export async function dayHistory(now = new Date()): Promise<AgentEvent[]> {
  const rows = await all<Row>("SELECT * FROM agent_events WHERE at >= ? AND type != 'output_chunk' ORDER BY id LIMIT 4000", [indiaDayStart(now)]);
  return rows.map(parse);
}

export async function lastEventId(): Promise<number> {
  const r = await one<{ id: number | null }>("SELECT MAX(id) AS id FROM agent_events");
  return r?.id ?? 0;
}

// ---------- snapshot: what is true right now ----------

export type RunningAgent = {
  agent: string;
  runId: string;
  provider: string;
  model: string | null;
  startedAt: string;
  label: string;
  tail: string;
  lastEventAt: string;
  taskId: string | null;
  documentId: string | null;
};

export type WaitingItem = { kind: WaitingKind; title: string; href: string; project: string; since: string };

/** Task statuses that are waiting on you, and what kind of thing each one is. */
const TASK_WAITING: Record<string, WaitingKind> = { awaiting_approval: "plan", needs_answers: "question", needs_you: "decision", ready_for_you: "result" };

export type TaskStep = { agent: string; title: string; status: "pending" | "running" | "done" | "failed" };
export type ActiveTask = { id: string; title: string; project: string; status: string; href: string; updatedAt: string; steps: TaskStep[] };

export type Snapshot = { running: RunningAgent[]; waiting: WaitingItem[]; tasks: ActiveTask[]; lastId: number };

export async function snapshot(scope: Scope): Promise<Snapshot> {
  const lastId = await lastEventId();
  const w = scope.taskId ? { sql: "r.task_id=?", args: [scope.taskId] } : scope.projectId ? { sql: "r.project_id=?", args: [scope.projectId] } : { sql: "1=1", args: [] };
  // A run left "running" for over 3 hours is from a crashed process, not live work.
  const runs = await all<{ id: string; agent: string; provider: string; model: string | null; created_at: string; task_id: string | null; document_id: string | null }>(
    `SELECT r.id, r.agent, r.provider, r.model, r.created_at, r.task_id, r.document_id FROM agent_runs r
     WHERE r.status='running' AND r.created_at > ? AND ${w.sql} ORDER BY r.created_at`,
    [new Date(Date.now() - 3 * 3600_000).toISOString(), ...w.args],
  );
  const running: RunningAgent[] = [];
  for (const r of runs) {
    const started = await one<Row>("SELECT * FROM agent_events WHERE run_id=? AND type='run_started' ORDER BY id LIMIT 1", [r.id]);
    const latest = await one<Row>("SELECT * FROM agent_events WHERE run_id=? ORDER BY id DESC LIMIT 1", [r.id]);
    const startedDetail = started ? parse(started).detail : {};
    const latestParsed = latest ? parse(latest) : null;
    running.push({
      agent: r.agent,
      runId: r.id,
      provider: r.provider,
      model: r.model,
      startedAt: r.created_at,
      label: String(startedDetail.label ?? ""),
      tail: latestParsed && (latestParsed.type === "output_chunk" || latestParsed.type === "tool_use") ? String(latestParsed.detail.text ?? "") : "",
      lastEventAt: latestParsed?.at ?? r.created_at,
      taskId: r.task_id,
      documentId: r.document_id,
    });
  }
  return { running, waiting: await waitingItems(scope), tasks: await activeTasks(scope), lastId };
}

/**
 * Tasks worth showing on the floor: anything not finished, plus tasks finished in the last 12 hours.
 * Steps come from the saved plan, so they show only what the app recorded.
 */
export async function activeTasks(scope: Scope): Promise<ActiveTask[]> {
  const args: string[] = [new Date(Date.now() - 12 * 3600_000).toISOString()];
  let where = "(t.status IN ('planning','awaiting_approval','needs_answers','needs_you','ready_for_you','running','failed','interrupted','plan_failed') OR (t.status='done' AND t.updated_at > ?))";
  if (scope.taskId) {
    where += " AND t.id=?";
    args.push(scope.taskId);
  } else if (scope.projectId) {
    where += " AND t.project_id=?";
    args.push(scope.projectId);
  }
  const rows = await all<{ id: string; title: string; status: string; plan: string | null; updated_at: string; project: string }>(
    `SELECT t.id, t.title, t.status, t.plan, t.updated_at, p.name AS project FROM tasks t JOIN projects p ON p.id=t.project_id WHERE ${where} ORDER BY t.updated_at DESC LIMIT 8`,
    args,
  );
  return rows.map((t) => {
    let steps: TaskStep[] = [];
    try {
      const plan = t.plan ? JSON.parse(t.plan) : null;
      if (plan && Array.isArray(plan.steps)) {
        steps = plan.steps.map((s: { agent?: unknown; employee?: unknown; title?: unknown }, i: number) => ({
          agent: String(s.employee ?? s.agent ?? ""),
          title: String(s.title ?? ""),
          // A step being reviewed is still running; one sent to you shows as failed until you decide.
          status: ({ reviewing: "running", escalated: "failed" } as Record<string, string>)[plan.stepState?.[i]?.status] as TaskStep["status"]
            ?? ((["pending", "running", "done", "failed"].includes(plan.stepState?.[i]?.status) ? plan.stepState[i].status : "pending") as TaskStep["status"]),
        }));
      }
    } catch {
      steps = [];
    }
    return { id: t.id, title: t.title, project: t.project, status: t.status, href: `/tasks/${t.id}`, updatedAt: t.updated_at, steps };
  });
}

export async function waitingItems(scope: Scope): Promise<WaitingItem[]> {
  const tArgs: string[] = [];
  let tWhere = `t.status IN (${Object.keys(TASK_WAITING).map((k) => `'${k}'`).join(",")})`;
  if (scope.taskId) {
    tWhere += " AND t.id=?";
    tArgs.push(scope.taskId);
  } else if (scope.projectId) {
    tWhere += " AND t.project_id=?";
    tArgs.push(scope.projectId);
  }
  const plans = await all<{ id: string; title: string; status: string; updated_at: string; project: string }>(
    `SELECT t.id, t.title, t.status, t.updated_at, p.name AS project FROM tasks t JOIN projects p ON p.id=t.project_id WHERE ${tWhere} ORDER BY t.updated_at`,
    tArgs,
  );
  let docs: { id: string; title: string; checked_at: string; project: string }[] = [];
  if (!scope.taskId) {
    const dArgs: string[] = [];
    let dWhere = "v.status='checked' AND v.version=(SELECT MAX(version) FROM document_versions WHERE document_id=d.id)";
    if (scope.projectId) {
      dWhere += " AND d.project_id=?";
      dArgs.push(scope.projectId);
    }
    docs = await all(
      `SELECT d.id, d.title, v.checked_at, p.name AS project FROM documents d JOIN document_versions v ON v.document_id=d.id JOIN projects p ON p.id=d.project_id WHERE ${dWhere} ORDER BY v.checked_at`,
      dArgs,
    );
  }
  return [
    ...plans.map((t) => ({ kind: TASK_WAITING[t.status] ?? ("plan" as WaitingKind), title: t.title, href: `/tasks/${t.id}`, project: t.project, since: t.updated_at })),
    ...docs.map((d) => ({ kind: "document" as const, title: d.title, href: `/documents/${d.id}`, project: d.project, since: d.checked_at })),
  ];
}
