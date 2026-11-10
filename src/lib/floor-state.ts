/**
 * Agent Floor state, rebuilt only from recorded events. Pure functions: no timers, no guessing.
 * Shared by the live view and the replay view, and unit-tested.
 */

/** The standard team. Any extra agents in config/agents.json are added on top. */
export const DEFAULT_AGENTS = ["orchestrator", "researcher", "drafter", "coder", "checker"];
export type AgentKey = string;
export type Endpoint = string;

/** What is waiting on your desk. Tasks bring questions, decisions and results; documents wait for review. */
export type WaitingKind = "plan" | "question" | "decision" | "result" | "document";

const WAITING_WORDS: Record<WaitingKind, [string, string]> = {
  plan: ["Plan", "Approve the plan"],
  question: ["Question", "Answer the manager"],
  decision: ["Decision", "Decide"],
  result: ["Ready to test", "Test the result"],
  document: ["Document", "Review the document"],
};

export function waitingLabel(kind: WaitingKind, long = false): string {
  return (WAITING_WORDS[kind] ?? WAITING_WORDS.document)[long ? 1 : 0];
}

export type StationStatus = "idle" | "thinking" | "working" | "done" | "failed";

export type Station = {
  status: StationStatus;
  runId: string | null;
  label: string;
  ticker: string;
  provider: string | null;
  model: string | null;
  startedAt: string | null;
  lastEventAt: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  error: string | null;
  taskId: string | null;
  documentId: string | null;
  /** Increases on every finish or failure so the UI can replay the one-shot tick or shake. */
  pulse: number;
  /** The last thing this employee said in the office conversation, and when (a recorded message, never invented). */
  said: { text: string; at: string } | null;
  /** When this employee joined a boardroom meeting (it spoke in one), until the meeting's decision is recorded. */
  meetingSince: string | null;
};

export type FloorEvent = {
  id: number;
  at: string;
  type: string;
  agent: string | null;
  run_id: string | null;
  task_id: string | null;
  document_id: string | null;
  detail: Record<string, unknown>;
};

export type Packet = { id: number; from: Endpoint; to: Endpoint; label: string };

export type LogLine = { id: number; at: string; text: string };

export type FloorState = { stations: Record<AgentKey, Station>; log: LogLine[]; lastId: number };

/** Display name for an agent key: "tally_specialist" -> "Tally specialist". */
export function displayName(key: string): string {
  if (key === "you") return "You";
  const s = key.replace(/[_-]+/g, " ").trim();
  return s ? s[0].toUpperCase() + s.slice(1) : key;
}

function blank(): Station {
  return {
    status: "idle", runId: null, label: "", ticker: "", provider: null, model: null, startedAt: null, lastEventAt: null,
    tokensIn: null, tokensOut: null, error: null, taskId: null, documentId: null, pulse: 0, said: null, meetingSince: null,
  };
}

export function emptyFloor(agents: string[] = DEFAULT_AGENTS): FloorState {
  return { stations: Object.fromEntries(agents.map((a) => [a, blank()])), log: [], lastId: 0 };
}

const AGENT_KEY_RE = /^[a-z][a-z0-9_-]{0,40}$/;

export function isAgent(a: unknown): a is AgentKey {
  return typeof a === "string" && a !== "you" && AGENT_KEY_RE.test(a);
}

function isEndpoint(a: unknown): a is Endpoint {
  return a === "you" || isAgent(a);
}

export type RunningLike = {
  agent: string; runId: string; provider: string; model: string | null; startedAt: string; label: string; tail: string; lastEventAt: string;
  taskId: string | null; documentId: string | null;
};

/** Start from what the server says is running right now. */
export function fromSnapshot(running: RunningLike[], lastId: number, agents: string[] = DEFAULT_AGENTS): FloorState {
  const s = emptyFloor(agents);
  for (const r of running) {
    if (!isAgent(r.agent)) continue;
    s.stations[r.agent] = {
      ...blank(),
      status: r.tail ? "working" : "thinking",
      runId: r.runId, label: r.label, ticker: r.tail, provider: r.provider, model: r.model,
      startedAt: r.startedAt, lastEventAt: r.lastEventAt, taskId: r.taskId, documentId: r.documentId,
    };
  }
  s.lastId = lastId;
  return s;
}

const MAX_LOG = 40;

function log(state: FloorState, e: FloorEvent, text: string): LogLine[] {
  return [{ id: e.id, at: e.at, text }, ...state.log].slice(0, MAX_LOG);
}

/** Apply one event. Returns the new state and any document packets to animate. */
export function applyEvent(state: FloorState, e: FloorEvent): { state: FloorState; packets: Packet[] } {
  if (e.id <= state.lastId) return { state, packets: [] };
  const next: FloorState = { ...state, stations: { ...state.stations }, lastId: e.id };
  const d = e.detail ?? {};
  const agent = e.agent;

  if (isAgent(agent)) {
    const cur = next.stations[agent] ?? blank();
    const sameRun = cur.runId === e.run_id;
    switch (e.type) {
      case "run_started":
        next.stations[agent] = {
          ...blank(),
          status: "thinking", runId: e.run_id, label: String(d.label ?? ""), provider: (d.provider as string) ?? null,
          model: (d.model as string) ?? null, startedAt: e.at, lastEventAt: e.at, taskId: e.task_id, documentId: e.document_id, pulse: cur.pulse, meetingSince: cur.meetingSince,
        };
        next.log = log(next, e, `${displayName(agent)} started${d.label ? `: ${d.label}` : ""}.`);
        break;
      case "output_chunk":
      case "tool_use":
        if (sameRun && (cur.status === "thinking" || cur.status === "working")) {
          next.stations[agent] = { ...cur, status: "working", ticker: String(d.text ?? ""), lastEventAt: e.at };
          if (e.type === "tool_use") next.log = log(next, e, `${displayName(agent)}: ${d.text}`);
        }
        break;
      case "fallback":
        // A real switch of model during this run: update what the station shows, never its status.
        if (sameRun) {
          next.stations[agent] = { ...cur, provider: (d.provider as string) ?? cur.provider, model: (d.model as string) ?? cur.model, ticker: String(d.text ?? ""), lastEventAt: e.at };
          next.log = log(next, e, `${displayName(agent)}: ${d.text}`);
        }
        break;
      case "message":
        next.stations[agent] = { ...cur, said: { text: String(d.text ?? ""), at: e.at } };
        // Boardroom: speaking to the team puts you in the room; the decision (said to someone) ends the meeting for all.
        if (d.kind === "meeting") {
          if (d.to === "team") next.stations[agent] = { ...next.stations[agent], meetingSince: cur.meetingSince ?? e.at };
          else for (const k of Object.keys(next.stations)) if (next.stations[k].meetingSince) next.stations[k] = { ...next.stations[k], meetingSince: null };
        }
        next.log = log(next, e, `${displayName(agent)}: ${String(d.text ?? "").slice(0, 120)}`);
        break;
      case "run_finished":
        if (sameRun) {
          next.stations[agent] = {
            ...cur, status: "done", lastEventAt: e.at, tokensIn: (d.tokensIn as number) ?? null, tokensOut: (d.tokensOut as number) ?? null,
            model: (d.model as string) ?? cur.model, pulse: cur.pulse + 1,
          };
          next.log = log(next, e, `${displayName(agent)} finished.`);
        }
        break;
      case "run_failed":
        if (sameRun) {
          next.stations[agent] = { ...cur, status: "failed", lastEventAt: e.at, error: String(d.error ?? "Failed"), pulse: cur.pulse + 1 };
          next.log = log(next, e, `${displayName(agent)} failed: ${String(d.error ?? "").slice(0, 120)}`);
        }
        break;
    }
  }

  const packets: Packet[] = [];
  if (e.type === "handoff" && isEndpoint(d.from) && isEndpoint(d.to)) {
    packets.push({ id: e.id, from: d.from, to: d.to, label: String(d.label ?? "") });
    next.log = log(next, e, `${displayName(d.from)} handed over to ${displayName(d.to)}${d.label ? `: ${d.label}` : ""}.`);
  } else if (e.type === "awaiting_approval") {
    next.log = log(next, e, `Waiting for your approval: ${String(d.title ?? "")}.`);
  } else if (e.type === "approved") {
    next.log = log(next, e, `You approved: ${String(d.title ?? "")}.`);
  } else if (e.type === "task_finished") {
    next.log = log(next, e, `Task finished: ${String(d.title ?? "")}.`);
  }
  return { state: next, packets };
}

/** Seconds since the station last reported anything, while it is active. Null when idle or finished. */
export function silentFor(st: Station, nowMs: number): number | null {
  if ((st.status !== "thinking" && st.status !== "working") || !st.lastEventAt) return null;
  return Math.max(0, Math.round((nowMs - Date.parse(st.lastEventAt)) / 1000));
}

/** "42s" or "3m 5s" since a time, for running agents. Empty when there is no start time. */
export function elapsedText(fromIso: string | null, nowMs: number): string {
  if (!fromIso) return "";
  const s = Math.max(0, Math.round((nowMs - Date.parse(fromIso)) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

/** Replay schedule: real gaps divided by speed, with long pauses shortened to keep replays watchable. */
export function replayDelays(events: { at: string }[], speed: number, maxGapMs = 3000): number[] {
  return events.map((e, i) => {
    if (i === 0) return 0;
    const gap = Date.parse(e.at) - Date.parse(events[i - 1].at);
    return Math.min(Math.max(gap, 0), maxGapMs) / speed;
  });
}
