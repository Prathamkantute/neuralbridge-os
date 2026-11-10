"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  applyEvent, displayName, elapsedText as elapsed, emptyFloor, fromSnapshot, replayDelays, silentFor,
  waitingLabel, type AgentKey, type Endpoint, type FloorEvent, type FloorState, type Packet, type RunningLike, type Station, type WaitingKind,
} from "@/lib/floor-state";
import { AgentWorld, type WorldHandle, type WorldTask } from "./world/AgentWorld";

export type AgentMeta = { name: AgentKey; label: string; role: string; provider: string; model: string | null };
type Waiting = { kind: WaitingKind; title: string; href: string; project: string; since: string };

const AREA: Record<string, string> = { orchestrator: "o", researcher: "r", drafter: "d", coder: "c", checker: "k", you: "y" };
const glyph = (agent: string) => (agent === "checker" ? "✓" : displayName(agent)[0] ?? "?");
const STATUS_TEXT: Record<Station["status"], string> = { idle: "Idle", thinking: "Thinking", working: "Working", done: "Finished", failed: "Failed" };

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

function providerLabel(p: string | null): string {
  if (!p) return "";
  const names: Record<string, string> = {
    "claude-cli": "Claude Code",
    anthropic: "Claude",
    gemini: "Gemini",
    ollama: "Ollama (local)",
    groq: "Groq",
    openrouter: "OpenRouter",
    mistral: "Mistral",
    openai: "OpenAI",
    mock: "MOCK",
  };
  return names[p] ?? p;
}

/** The node-ring avatar, drawn from the NeuralBridge "N" circuit motif. */
function Avatar({ agent }: { agent: AgentKey }) {
  return (
    <div className="avatar" aria-hidden>
      <svg viewBox="0 0 52 52" width="52" height="52">
        <circle cx="26" cy="26" r="22" fill="#FAF6EC" stroke="#1C1A15" strokeWidth="2" />
        <path d="M14 34 L14 18 L38 34 L38 18" fill="none" stroke="#1C1A15" strokeWidth="1.2" opacity="0.18" />
        {[[14, 18], [14, 34], [38, 18], [38, 34]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="2.4" fill="#1C1A15" opacity="0.25" />
        ))}
        <text x="26" y="31" textAnchor="middle" fontFamily="Fraunces, Georgia, serif" fontSize="16" fontWeight="600" fill="#1C1A15">
          {glyph(agent)}
        </text>
      </svg>
      <div className="orbit"><i /><i /><i /></div>
    </div>
  );
}

function StationCard({
  meta, st, now, selected, onSelect,
}: { meta: AgentMeta; st: Station; now: number; selected: boolean; onSelect: () => void }) {
  const silent = silentFor(st, now);
  const model = st.model ?? meta.model;
  const provider = st.provider ?? meta.provider;
  return (
    <button
      type="button"
      data-station={meta.name}
      data-status={st.status}
      data-selected={selected}
      onClick={onSelect}
      className="station"
      style={AREA[meta.name] ? { gridArea: AREA[meta.name] } : undefined}
      aria-label={`${meta.label}: ${STATUS_TEXT[st.status]}${st.label ? `, ${st.label}` : ""}`}
    >
      <div className="flex items-start gap-3">
        <div className="relative">
          <Avatar agent={meta.name} />
          {st.status === "done" && <span key={st.pulse} className="tick" aria-hidden>✓</span>}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-serif text-[15px] font-semibold">{meta.label}</span>
            <span className={`text-[11px] font-semibold uppercase tracking-wide ${st.status === "failed" ? "text-bad" : st.status === "idle" ? "text-ink-3" : st.status === "done" ? "text-ok" : "text-terra"}`}>
              {STATUS_TEXT[st.status]}
            </span>
          </div>
          <div className="truncate text-[11px] text-ink-3">{meta.role}</div>
          <div className="mt-1 inline-block max-w-full truncate rounded bg-paper-2 px-1.5 py-0.5 text-[10px] text-ink-2">
            {providerLabel(provider)}{model ? ` · ${model}` : provider === "claude-cli" ? " · default model" : ""}
          </div>
        </div>
      </div>
      <div className="bar mt-3"><i /></div>
      <div className="mt-2 min-h-[34px] text-xs">
        {st.label && <div className="truncate font-medium text-ink">{st.label}</div>}
        {st.status === "failed" ? (
          <div className="ticker text-bad">{st.error}</div>
        ) : st.ticker ? (
          <div className="ticker text-ink-2"><span key={st.ticker} className="ticker-text">{st.ticker}</span></div>
        ) : st.status === "thinking" ? (
          <div className="text-ink-3">Waiting for the first words from the model...</div>
        ) : null}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-ink-3">
        <span>
          {(st.status === "thinking" || st.status === "working") && elapsed(st.startedAt, now)}
          {st.status === "done" && st.tokensOut != null && `${st.tokensIn} in · ${st.tokensOut} out`}
        </span>
        {silent != null && silent >= 20 && <span className="font-semibold text-warn">No update for {silent}s</span>}
      </div>
    </button>
  );
}

function YouDesk({ waiting }: { waiting: Waiting[] }) {
  const n = waiting.length;
  return (
    <div data-station="you" data-waiting={n > 0} className="youdesk" style={{ gridArea: AREA.you }}>
      <div className="youdesk-glow" aria-hidden />
      <div className="relative flex items-center justify-between gap-2">
        <div>
          <div className="font-serif text-[15px] font-semibold">Your approval desk</div>
          <div className="text-[11px] text-ink-3">Nothing goes to a client until you approve it here.</div>
        </div>
        <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${n ? "bg-butter text-ink" : "bg-paper-2 text-ink-3"}`}>{n} waiting</span>
      </div>
      {n > 0 && (
        <ul className="relative mt-2 space-y-1 text-xs">
          {waiting.slice(0, 5).map((w) => (
            <li key={w.href} className="flex min-w-0 items-center justify-between gap-2">
              <Link href={w.href} className="min-w-0 flex-1 truncate font-medium text-terra hover:underline">
                {waitingLabel(w.kind)}: {w.title}
              </Link>
              <span className="hidden max-w-[40%] truncate text-ink-3 sm:inline">{w.project}</span>
            </li>
          ))}
          {n > 5 && <li className="text-ink-3">and {n - 5} more</li>}
        </ul>
      )}
    </div>
  );
}

type Line = { x1: number; y1: number; x2: number; y2: number; key: string };

export function AgentFloor({
  agents, project, task, mock, title, fullPage = false,
}: { agents: AgentMeta[]; project?: string; task?: string; mock: boolean; title?: string; fullPage?: boolean }) {
  const names = useMemo(() => agents.map((a) => a.name), [agents]);
  const labelOf = useCallback((n: string) => agents.find((a) => a.name === n)?.label ?? displayName(n), [agents]);
  const [floor, setFloor] = useState<FloorState>(() => emptyFloor(agents.map((a) => a.name)));
  const [view, setView] = useState<"studio" | "simple">("studio");
  const world = useRef<WorldHandle>(null);
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [tasks, setTasks] = useState<WorldTask[]>([]);
  const [connection, setConnection] = useState<"connecting" | "live" | "polling" | "replay">("connecting");
  const [selected, setSelected] = useState<AgentKey | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [announce, setAnnounce] = useState("");
  const [replaySpeed, setReplaySpeed] = useState(4);
  const container = useRef<HTMLDivElement>(null);
  const packetLayer = useRef<HTMLDivElement>(null);
  const floorRef = useRef(floor);
  const namesRef = useRef(names);
  const replayTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const replaying = useRef(false);
  const active = names.some((a) => floor.stations[a]?.status === "thinking" || floor.stations[a]?.status === "working");
  const now = useNow(active);
  const query = task ? `task=${task}` : project ? `project=${project}` : "";

  // ---- geometry: centres of each station, measured from the real layout (works for desktop and stacked mobile) ----
  const centre = useCallback((name: Endpoint) => {
    const box = container.current?.getBoundingClientRect();
    const el = container.current?.querySelector<HTMLElement>(`[data-station="${name}"]`);
    if (!box || !el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 };
  }, []);

  useLayoutEffect(() => {
    const measure = () => {
      const o = centre("orchestrator");
      const y = centre("you");
      const out: Line[] = [];
      for (const a of names.filter((a) => a !== "orchestrator")) {
        const c = centre(a);
        if (o && c) out.push({ key: `o-${a}`, x1: o.x, y1: o.y, x2: c.x, y2: c.y });
        if (y && c) out.push({ key: `${a}-y`, x1: c.x, y1: c.y, x2: y.x, y2: y.y });
      }
      if (o && y) out.push({ key: "o-y", x1: o.x, y1: o.y, x2: y.x, y2: y.y });
      setLines(out);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (container.current) ro.observe(container.current);
    return () => ro.disconnect();
  }, [centre, names, view]);

  // ---- packets: a small document travels between stations. Transform and opacity only. ----
  const flyPacket = useCallback(
    (p: Packet) => {
      const layer = packetLayer.current;
      const a = centre(p.from);
      const b = centre(p.to);
      if (!layer || !a || !b) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const el = document.createElement("div");
      el.className = "packet";
      const icon = document.createElement("b");
      const text = document.createElement("span");
      text.textContent = p.label || `${labelOf(p.from)} → ${labelOf(p.to)}`;
      el.append(icon, text);
      layer.appendChild(el);
      const w = el.offsetWidth / 2;
      const h = el.offsetHeight / 2;
      const anim = el.animate(
        [
          { transform: `translate(${a.x - w}px, ${a.y - h}px) scale(0.6)`, opacity: 0 },
          { transform: `translate(${a.x - w}px, ${a.y - h}px) scale(1)`, opacity: 1, offset: 0.12 },
          { transform: `translate(${b.x - w}px, ${b.y - h}px) scale(1)`, opacity: 1, offset: 0.85 },
          { transform: `translate(${b.x - w}px, ${b.y - h}px) scale(0.6)`, opacity: 0 },
        ],
        { duration: 1100, easing: "cubic-bezier(0.45, 0, 0.25, 1)" },
      );
      anim.onfinish = () => el.remove();
    },
    [centre, labelOf],
  );

  const apply = useCallback(
    (e: FloorEvent) => {
      const { state, packets } = applyEvent(floorRef.current, e);
      if (state === floorRef.current) return;
      floorRef.current = state;
      setFloor(state);
      if (state.log[0]?.id === e.id) setAnnounce(state.log[0].text);
      packets.forEach((p) => {
        flyPacket(p);
        world.current?.handoff(p);
      });
      if (e.type === "task_finished") world.current?.taskFinished();
      if (e.type === "approved") world.current?.approved();
    },
    [flyPacket],
  );

  // ---- live connection: Server-Sent Events, falling back to polling ----
  useEffect(() => {
    let es: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let failures = 0;
    let stopped = false;

    const loadSnapshot = (snap: { running: RunningLike[]; waiting: Waiting[]; tasks?: WorldTask[]; lastId: number }) => {
      if (replaying.current) return;
      const s = fromSnapshot(snap.running, snap.lastId, namesRef.current);
      s.log = floorRef.current.log;
      floorRef.current = s;
      setFloor(s);
      setWaiting(snap.waiting);
      setTasks(snap.tasks ?? []);
    };

    const startPolling = () => {
      if (poll || stopped) return;
      setConnection("polling");
      const tick = async () => {
        try {
          const res = await fetch(`/api/events/history?${query}&after=${floorRef.current.lastId}`, { cache: "no-store" });
          const body = await res.json();
          if (replaying.current) return;
          if (floorRef.current.lastId === 0) loadSnapshot(body.snapshot);
          for (const e of body.events as FloorEvent[]) apply(e);
          setWaiting(body.snapshot.waiting);
          setTasks(body.snapshot.tasks ?? []);
        } catch {
          /* try again next tick */
        }
      };
      void tick();
      poll = setInterval(tick, 2000);
    };

    if (typeof EventSource === "undefined") startPolling();
    else {
      es = new EventSource(`/api/events?${query}`);
      es.addEventListener("snapshot", (m) => {
        failures = 0;
        setConnection((c) => (c === "replay" ? c : "live"));
        loadSnapshot(JSON.parse((m as MessageEvent).data));
      });
      es.addEventListener("agent", (m) => {
        if (!replaying.current) apply(JSON.parse((m as MessageEvent).data));
      });
      es.addEventListener("waiting", (m) => {
        if (!replaying.current) setWaiting(JSON.parse((m as MessageEvent).data));
      });
      es.addEventListener("tasks", (m) => {
        if (!replaying.current) setTasks(JSON.parse((m as MessageEvent).data));
      });
      es.onerror = () => {
        failures += 1;
        if (failures >= 3) {
          es?.close();
          startPolling();
        }
      };
    }
    return () => {
      stopped = true;
      es?.close();
      if (poll) clearInterval(poll);
    };
  }, [query, apply]);

  // ---- replay of a finished task ----
  const stopReplay = useCallback(() => {
    replayTimers.current.forEach(clearTimeout);
    replayTimers.current = [];
    replaying.current = false;
    setConnection("live");
    window.location.reload();
  }, []);

  const startReplay = useCallback(async () => {
    if (!task) return;
    const res = await fetch(`/api/events/history?task=${task}&replay=1`, { cache: "no-store" });
    const { events } = (await res.json()) as { events: FloorEvent[] };
    if (!events.length) {
      setAnnounce("Nothing recorded for this task yet.");
      return;
    }
    replayTimers.current.forEach(clearTimeout);
    replaying.current = true;
    setConnection("replay");
    const fresh = emptyFloor(names);
    floorRef.current = fresh;
    setFloor(fresh);
    const delays = replayDelays(events, replaySpeed);
    let t = 300;
    events.forEach((e, i) => {
      t += delays[i];
      replayTimers.current.push(setTimeout(() => apply({ ...e, at: new Date().toISOString() }), t));
    });
    replayTimers.current.push(setTimeout(() => setAnnounce("Replay finished."), t + 1500));
  }, [task, replaySpeed, apply, names]);

  // Remember the chosen view on this computer. Storage can be blocked; the page works without it.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("nb-floor-view");
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // "office" is the old name of the studio view; it stays on the studio.
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reading a browser-only preference once after mount
      if (saved === "simple" || (reduce && saved !== "studio" && saved !== "office")) setView("simple");
    } catch {
      /* default view */
    }
  }, []);
  const chooseView = (v: "studio" | "simple") => {
    setView(v);
    try {
      window.localStorage.setItem("nb-floor-view", v);
    } catch {
      /* not saved */
    }
  };
  const sel = selected ? floor.stations[selected] : null;

  const replayControls = task ? (
    <div className="flex items-center gap-2 text-xs">
      {connection === "replay" ? (
        <button type="button" className="btn btn-ghost !px-3 !py-1 text-xs" onClick={stopReplay}>Back to live</button>
      ) : (
        <>
          <select aria-label="Replay speed" className="field !w-auto !py-1 text-xs" value={replaySpeed} onChange={(e) => setReplaySpeed(Number(e.target.value))}>
            <option value={1}>1x</option>
            <option value={4}>4x</option>
            <option value={10}>10x</option>
          </select>
          <button type="button" className="btn btn-ghost !bg-white !px-3 !py-1 text-xs" onClick={startReplay}>Replay this task</button>
        </>
      )}
    </div>
  ) : null;

  if (view === "studio") {
    return (
      <section aria-label={title ?? "Agent Floor"}>
        <AgentWorld
          ref={world}
          agents={agents}
          floor={floor}
          waiting={waiting}
          tasks={tasks}
          connection={connection}
          mock={mock}
          selected={selected}
          onSelect={setSelected}
          onSimpleView={() => chooseView("simple")}
          alwaysFull={fullPage}
          exitHref={fullPage ? "/" : undefined}
          toolbar={replayControls}
        />
        <p className="sr-only" aria-live="polite">{announce}</p>
      </section>
    );
  }

  return (
    <section aria-label={title ?? "Agent Floor"}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-ink-2">
          <span className={`inline-block h-2 w-2 rounded-full ${connection === "live" ? "bg-ok" : connection === "replay" ? "bg-butter" : connection === "polling" ? "bg-warn" : "bg-ink-3"}`} />
          {connection === "live" && "Live: showing real agent activity as it happens"}
          {connection === "polling" && "Live (checking every 2 seconds)"}
          {connection === "connecting" && "Connecting..."}
          {connection === "replay" && `Replay at ${replaySpeed}x (pauses over 3s shortened)`}
          {mock && <span className="rounded bg-bad px-2 py-0.5 font-bold text-white">MOCK: fake agent output</span>}
        </div>
        <div className="flex items-center gap-1 rounded-md border border-line bg-white p-0.5 text-xs" role="group" aria-label="View">
          {(["studio", "simple"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => chooseView(v)}
              className={`rounded px-2.5 py-1 font-medium ${view === v ? "bg-ink text-paper" : "text-ink-2 hover:text-ink"}`}
            >
              {v === "studio" ? "Studio" : "Simple view"}
            </button>
          ))}
        </div>
        {replayControls}
      </div>

      <div ref={container} className="floor">
        <svg className="floor-lines" aria-hidden>
          {lines.map((l) => (
            <line key={l.key} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="#1C1A15" strokeOpacity="0.3" strokeWidth="1.5" strokeDasharray="4 4" />
          ))}
        </svg>
        <div className="floor-grid">
          {agents.map((m) => (
            <StationCard key={m.name} meta={m} st={floor.stations[m.name] ?? emptyFloor([m.name]).stations[m.name]} now={now} selected={selected === m.name} onSelect={() => setSelected(selected === m.name ? null : m.name)} />
          ))}
          <YouDesk waiting={waiting} />
        </div>
        <div ref={packetLayer} className="floor-packets" aria-hidden />
      </div>

      <p className="sr-only" aria-live="polite">{announce}</p>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="card !p-4">
          <h3 className="mb-2 text-base font-semibold">{sel && selected ? `${labelOf(selected)}: details` : "Agent details"}</h3>
          {!sel || !selected ? (
            <p className="text-sm text-ink-3">Click an agent to see what it is working on.</p>
          ) : (
            <dl className="space-y-1 text-sm">
              <div><dt className="inline text-ink-3">Status: </dt><dd className="inline">{STATUS_TEXT[sel.status]}</dd></div>
              {sel.label && <div><dt className="inline text-ink-3">Working on: </dt><dd className="inline">{sel.label}</dd></div>}
              <div><dt className="inline text-ink-3">Model: </dt><dd className="inline">{providerLabel(sel.provider ?? agents.find((a) => a.name === selected)?.provider ?? null)} {sel.model ?? agents.find((a) => a.name === selected)?.model ?? ""}</dd></div>
              {sel.startedAt && <div><dt className="inline text-ink-3">Started: </dt><dd className="inline">{new Date(sel.startedAt).toLocaleTimeString("en-IN")}</dd></div>}
              {sel.tokensOut != null && <div><dt className="inline text-ink-3">Tokens: </dt><dd className="inline">{sel.tokensIn} in, {sel.tokensOut} out</dd></div>}
              {sel.ticker && <div className="rounded bg-paper p-2 font-mono text-xs text-ink-2">{sel.ticker}</div>}
              {sel.error && <div className="rounded bg-bad-bg p-2 text-xs text-bad">{sel.error}</div>}
              <div className="flex gap-3 pt-1 text-xs">
                {sel.taskId && <Link className="text-terra underline" href={`/tasks/${sel.taskId}`}>Open task</Link>}
                {sel.documentId && <Link className="text-terra underline" href={`/documents/${sel.documentId}`}>Open document</Link>}
              </div>
            </dl>
          )}
        </div>
        <div className="card !p-4">
          <h3 className="mb-2 text-base font-semibold">Activity</h3>
          {floor.log.length === 0 ? (
            <p className="text-sm text-ink-3">No activity since this page opened. Start a task or draft a document.</p>
          ) : (
            <ul className="max-h-56 space-y-1 overflow-y-auto text-xs">
              {floor.log.map((l) => (
                <li key={l.id} className="flex gap-2">
                  <span className="shrink-0 text-ink-3">{new Date(l.at).toLocaleTimeString("en-IN")}</span>
                  <span className="text-ink-2">{l.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
