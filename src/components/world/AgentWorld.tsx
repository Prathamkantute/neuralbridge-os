"use client";

/**
 * NeuralBridge Studio: a full-screen office where every agent is a robot at its own desk.
 * The scene is drawn on a canvas by StudioEngine; the panels around it are ordinary HTML.
 * Everyone can rearrange their own studio (Edit room); it is saved under their name.
 */
import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { elapsedText, silentFor, waitingLabel, type FloorState, type LogLine, type Packet, type Station, type WaitingKind } from "@/lib/floor-state";
import { FLOORS, ITEMS, PET_KINDS, PET_LABEL, WALL_ITEMS, WALLS, itemDef, wallItemDef, type Category } from "@/lib/world/catalog";
import * as ed from "@/lib/world/editor";
import { toScreen } from "@/lib/world/iso";
import { defaultLayout, lobbyLayout, footprint, MAX_SIZE, MIN_SIZE, resolveSeats, YOU, type Layout } from "@/lib/world/layout";
import { agentColor } from "@/lib/world/look";
import { drawItem } from "./draw-furniture";
import { drawFloorSwatch, drawWallSwatch, wallItemDraw } from "./draw-room";
import { StudioEngine, type EditPick, type Tool } from "./engine";

export type WorldAgent = { name: string; label: string; role: string; provider: string; model: string | null; color?: string; badge?: string; note?: string };
export type WorldWaiting = { kind: WaitingKind; title: string; href: string; project: string; since: string };
export type WorldTask = { id: string; title: string; project: string; status: string; href: string; updatedAt: string; steps: { agent: string; title: string; status: string }[] };
export type WorldHandle = { handoff(p: Packet): void; taskFinished(): void; approved(): void };

const STATUS_TEXT: Record<Station["status"], string> = { idle: "Idle", thinking: "Thinking", working: "Working", done: "Finished", failed: "Failed" };
const TASK_STATUS: Record<string, string> = {
  planning: "Planning", awaiting_approval: "Waiting for your OK", running: "Running", done: "Done", failed: "Failed", interrupted: "Stopped", plan_failed: "Plan failed", cancelled: "Cancelled",
};

function providerLabel(p: string | null | undefined): string {
  const names: Record<string, string> = { "claude-cli": "Claude Code", anthropic: "Claude", gemini: "Gemini", ollama: "Ollama (local)", groq: "Groq", openrouter: "OpenRouter", mistral: "Mistral", openai: "OpenAI", mock: "MOCK" };
  return p ? names[p] ?? p : "";
}

function ago(iso: string | null | undefined, nowMs: number): string {
  if (!iso) return "";
  const s = Math.max(0, Math.round((nowMs - Date.parse(iso)) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

function useTick(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function Dot({ color, className = "" }: { color: string; className?: string }) {
  return <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${className}`} style={{ background: color }} />;
}

/** A tiny robot head in the agent's colour, for lists. */
function Face({ color, person = false }: { color: string; person?: boolean }) {
  if (person) {
    return (
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden className="shrink-0">
        <circle cx="13" cy="13" r="12" fill="#f1c7a1" />
        <path d="M2.5 13 C2 5 7 2 13 2 C19 2 24 5 23.5 13 C21 8 17 7 14 7 C11 10 6 10.5 2.5 13Z" fill="#2d2a32" />
        <circle cx="9.5" cy="14.5" r="1.5" fill="#1f2433" />
        <circle cx="16.5" cy="14.5" r="1.5" fill="#1f2433" />
        <path d="M10.5 18.5 Q13 20.5 15.5 18.5" fill="none" stroke="#1f2433" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden className="shrink-0">
      <line x1="13" y1="4" x2="13" y2="1.5" stroke={color} strokeWidth="2" />
      <rect x="2" y="4" width="22" height="19" rx="8" fill={color} />
      <rect x="5.5" y="8" width="15" height="11" rx="5" fill="#fff8ea" />
      <ellipse cx="10" cy="13" rx="1.5" ry="1.9" fill="#1f2433" />
      <ellipse cx="16" cy="13" rx="1.5" ry="1.9" fill="#1f2433" />
    </svg>
  );
}

const TONE_CLASS: Record<string, string> = {
  idle: "bg-paper-2 text-ink-3",
  thinking: "bg-info-bg text-info",
  working: "bg-[#fbe3d9] text-terra-2",
  done: "bg-ok-bg text-ok",
  failed: "bg-bad-bg text-bad",
  quiet: "bg-warn-bg text-warn",
};

// ---------- thumbnails for the editor ----------

function Thumb({ draw, w = 76, h = 60, label }: { draw: (ctx: CanvasRenderingContext2D) => { x0: number; y0: number; x1: number; y1: number }; w?: number; h?: number; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = w * dpr;
    c.height = h * dpr;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    // Measure the drawing first, then fit it in the box.
    const b = draw(ctx);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const s = Math.min((w - 8) / (b.x1 - b.x0), (h - 8) / (b.y1 - b.y0), 1.2) * dpr;
    ctx.setTransform(s, 0, 0, s, (w * dpr) / 2 - ((b.x0 + b.x1) / 2) * s, (h * dpr) / 2 - ((b.y0 + b.y1) / 2) * s);
    draw(ctx);
  }, [draw, w, h]);
  return <canvas ref={ref} aria-label={label} style={{ width: w, height: h }} className="block" />;
}

function itemBounds(kind: string) {
  const def = itemDef(kind);
  const w = def?.w ?? 1;
  const d = def?.d ?? 1;
  const hgt = Math.max(def?.h ?? 20, 20) + 12;
  const left = toScreen(0, d).x;
  const right = toScreen(w, 0).x;
  return { x0: left - 4, x1: right + 4, y0: -hgt - 6, y1: toScreen(w, d).y + 4 };
}

// ---------- main component ----------

export function AgentWorld({
  ref, agents, floor, waiting, tasks, connection, mock, selected, onSelect, onSimpleView, alwaysFull, exitHref, toolbar, office, onTalk,
}: {
  /** You pressed T next to a teammate. Defaults to opening its card. */
  onTalk?(who: string): void;
  /** An HQ floor: its own saved office, its name on the sign, and its manager at the planning desk. */
  office?: { level: number; title: string; planner?: string; lobby?: boolean; boardroom?: boolean };
  ref?: Ref<WorldHandle>;
  agents: WorldAgent[];
  floor: FloorState;
  waiting: WorldWaiting[];
  tasks: WorldTask[];
  connection: "connecting" | "live" | "polling" | "replay";
  mock: boolean;
  selected: string | null;
  onSelect(who: string | null): void;
  onSimpleView(): void;
  alwaysFull: boolean;
  exitHref?: string;
  toolbar?: ReactNode;
}) {
  const layoutUrl = office ? `/api/studio/layout?floor=${office.level}` : "/api/studio/layout";
  const startingOffice = (n: string[]) => (office?.lobby ? lobbyLayout(n) : defaultLayout(n, office ? { title: office.title, planner: office.planner, boardroom: office.boardroom } : {}));
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engine = useRef<StudioEngine | null>(null);
  const [full, setFull] = useState(alwaysFull);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [saved, setSaved] = useState<Layout | null>(null);
  const [owner, setOwner] = useState("");
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState(false);
  const [undo, setUndo] = useState<Layout[]>([]);
  const [redo, setRedo] = useState<Layout[]>([]);
  const [tool, setToolState] = useState<Tool>({ kind: "select" });
  const [pick, setPick] = useState<EditPick>(null);
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [sheet, setSheet] = useState<"team" | "tasks" | "waiting" | null>(null);
  const [rightTab, setRightTab] = useState<"team" | "waiting" | "tasks" | "activity">("team");
  const [panelsOpen, setPanelsOpen] = useState(true);
  const [wide, setWide] = useState(true);
  const now = useTick(1000);
  const names = useMemo(() => agents.map((a) => a.name), [agents]);
  const showPanels = full && wide && panelsOpen && !editing;

  // ---- load this person's studio ----
  useEffect(() => {
    let stop = false;
    fetch(layoutUrl, { cache: "no-store" })
      .then((r) => r.json())
      .then((b: { owner: string; layout: Layout | null }) => {
        if (stop) return;
        const L = b.layout ?? startingOffice(names);
        setOwner(b.owner);
        setLayout(L);
        setSaved(L);
      })
      .catch(() => {
        if (stop) return;
        const L = startingOffice(names);
        setLoadError("Could not load your saved studio, showing the starting office.");
        setLayout(L);
        setSaved(L);
      });
    return () => {
      stop = true;
    };
    // The starting office only needs the agent list once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flash = useCallback((text: string, bad = false) => {
    setToast({ text, bad });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.bad ? 4500 : 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const commit = useCallback((next: Layout) => {
    setLayout((cur) => {
      if (cur && cur !== next) setUndo((u) => [...u.slice(-60), cur]);
      return next;
    });
    setRedo([]);
  }, []);

  // ---- engine ----
  // The engine calls back into the page; these always reach the latest handlers.
  const engineSelect = useEffectEvent((who: string | null) => onSelect(who));
  const engineCommit = useEffectEvent((L: Layout) => commit(L));
  const engineFlash = useEffectEvent((m: string) => flash(m, true));
  const [near, setNear] = useState<string | null>(null);
  const layoutReady = layout != null;
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !layoutReady || engine.current) return;
    const e = new StudioEngine(c, layout!, {
      onSelect: (who) => engineSelect(who),
      onLayout: (L) => engineCommit(L),
      onEditPick: (p) => setPick(p),
      onEditError: (m) => engineFlash(m),
      onNear: (who) => setNear(who),
      onPlaced: (p) => {
        setPick(p);
        setToolState({ kind: "select" });
      },
    });
    engine.current = e;
    return () => {
      e.destroy();
      engine.current = null;
    };
    // The engine is created once; later changes are pushed in by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutReady]);

  useEffect(() => {
    if (layout) engine.current?.setLayout(layout);
  }, [layout]);
  useEffect(() => {
    engine.current?.setAgents(agents.map((a) => ({ name: a.name, label: a.label, color: a.color ?? agentColor(a.name), badge: a.badge, note: a.note })));
  }, [agents, layoutReady]);
  useEffect(() => {
    engine.current?.setStations(floor.stations);
  }, [floor.stations, layoutReady]);
  useEffect(() => {
    engine.current?.setWaiting(waiting.length);
  }, [waiting, layoutReady]);
  useEffect(() => {
    if (engine.current) engine.current.selected = selected;
  }, [selected]);
  useEffect(() => {
    engine.current?.setMode(editing ? "edit" : "view");
  }, [editing, layoutReady]);
  useEffect(() => {
    engine.current?.setTool(tool);
  }, [tool, layoutReady]);
  useEffect(() => {
    if (engine.current) engine.current.editPick = pick;
  }, [pick]);

  useImperativeHandle(ref, () => ({
    handoff: (p) => engine.current?.handoff(p),
    taskFinished: () => engine.current?.taskFinished(),
    approved: () => engine.current?.approved(),
  }), []);

  // Room for the side panels when fitting the room on screen.
  useEffect(() => {
    const el = canvasRef.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      setWide(w >= 1024);
      const big = full && w >= 1024;
      engine.current?.setInsets(big ? { left: editing ? 330 : 0, right: panelsOpen && !editing ? 350 : 0, top: 60, bottom: 8 } : { left: 0, right: 0, top: 60, bottom: full ? 64 : 16 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [full, panelsOpen, editing, layoutReady]);
  const refit = () => setTimeout(() => engine.current?.fit(), 30);

  // Lock page scrolling while full screen.
  useEffect(() => {
    if (!full) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [full]);

  // ---- editing ----
  const startEdit = () => {
    if (!layout) return;
    setEditing(true);
    setUndo([]);
    setRedo([]);
    setPick(null);
    setToolState({ kind: "select" });
    if (!full) setFull(true);
    onSelect(null);
    refit();
  };
  const cancelEdit = () => {
    setLayout(saved);
    setEditing(false);
    setPick(null);
    setToolState({ kind: "select" });
    refit();
  };
  const save = async () => {
    if (!layout) return;
    setSaving(true);
    try {
      const r = await fetch(layoutUrl, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ layout }) });
      const b = await r.json();
      if (!r.ok) throw new Error(b.error || "Could not save.");
      setSaved(layout);
      setEditing(false);
      setPick(null);
      setToolState({ kind: "select" });
      flash("Saved. This is your studio now.");
      refit();
    } catch (e) {
      flash(e instanceof Error ? e.message : "Could not save.", true);
    } finally {
      setSaving(false);
    }
  };
  const [confirmReset, setConfirmReset] = useState(false);
  const reset = async () => {
    try {
      await fetch(layoutUrl, { method: "DELETE" });
      const L = startingOffice(names);
      setLayout(L);
      setSaved(L);
      setEditing(false);
      setConfirmReset(false);
      flash("Back to the starting office.");
      refit();
    } catch {
      flash("Could not reset.", true);
    }
  };
  const apply = useCallback((r: ed.Result, okText?: string) => {
    if (!r.ok) return flash(r.error, true);
    commit(r.layout);
    if (okText) flash(okText);
  }, [commit, flash]);
  const doUndo = useCallback(() => {
    setUndo((u) => {
      if (!u.length) return u;
      const prev = u[u.length - 1];
      setLayout((cur) => {
        if (cur) setRedo((r) => [...r, cur]);
        return prev;
      });
      return u.slice(0, -1);
    });
  }, []);
  const doRedo = useCallback(() => {
    setRedo((r) => {
      if (!r.length) return r;
      const next = r[r.length - 1];
      setLayout((cur) => {
        if (cur) setUndo((u) => [...u, cur]);
        return next;
      });
      return r.slice(0, -1);
    });
  }, []);

  const selItem = pick?.type === "item" ? layout?.items.find((i) => i.id === pick.id) ?? null : null;
  const selWall = pick?.type === "wall" ? layout?.wallItems.find((i) => i.id === pick.id) ?? null : null;

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (editing && layout) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
          e.preventDefault();
          if (e.shiftKey) doRedo();
          else doUndo();
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
          e.preventDefault();
          doRedo();
        } else if (e.key === "r" || e.key === "R") {
          if (tool.kind === "place") setToolState({ ...tool, rot: tool.rot === 1 ? 0 : 1 });
          else if (selItem) apply(ed.rotateItem(layout, selItem.id));
        } else if ((e.key === "Delete" || e.key === "Backspace") && pick) {
          e.preventDefault();
          apply(pick.type === "item" ? ed.removeItem(layout, pick.id) : ed.removeWallItem(layout, pick.id));
          setPick(null);
        } else if (e.key === "Escape") {
          setToolState({ kind: "select" });
          setPick(null);
        }
        return;
      }
      if (e.key === "Escape" && full && !alwaysFull) setFull(false);
      // Walk your own character: arrow keys or WASD; T talks to the teammate next to you; H goes back to your desk.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const dir = ({ ArrowUp: "up", w: "up", ArrowDown: "down", s: "down", ArrowLeft: "left", a: "left", ArrowRight: "right", d: "right" } as const)[e.key as "w"];
      if (dir) {
        e.preventDefault();
        engine.current?.walkYou(dir);
      } else if ((e.key === "t" || e.key === "T") && near) {
        if (onTalk) onTalk(near);
        else onSelect(near);
      } else if (e.key === "h" || e.key === "H") {
        engine.current?.goHome();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, layout, tool, selItem, pick, apply, doUndo, doRedo, full, alwaysFull, near, onTalk, onSelect]);

  // ---- derived view data ----
  const seats = useMemo(() => (layout ? resolveSeats(layout, names) : new Map()), [layout, names]);
  const deskName = useCallback((id: string | undefined) => {
    if (!id || !layout) return "No desk";
    const desks = layout.items.filter((i) => itemDef(i.kind)?.desk);
    const i = desks.findIndex((d) => d.id === id);
    const d = desks[i];
    return d?.kind === "boss_desk" ? "Big desk" : `Desk ${i + 1}`;
  }, [layout]);
  const tone = (n: string) => {
    const st = floor.stations[n];
    if (!st) return { key: "idle", text: "Idle" };
    const s = silentFor(st, now);
    if (s != null && s >= 20) return { key: "quiet", text: `No update for ${s}s` };
    const e = st.status === "thinking" || st.status === "working" ? elapsedText(st.startedAt, now) : "";
    return { key: st.status, text: `${STATUS_TEXT[st.status]}${e ? ` · ${e}` : ""}` };
  };
  const doing = (n: string) => {
    const st = floor.stations[n];
    if (!st) return "";
    if (st.status === "failed") return st.error ?? "Failed";
    if (st.status === "working") return st.ticker || st.label;
    if (st.status === "thinking") return st.label || "Waiting for the first words";
    if (st.status === "done") return st.label ? `Finished: ${st.label}` : "Finished";
    return "";
  };
  const choose = (who: string) => {
    onSelect(who === selected ? null : who);
    if (who !== selected) engine.current?.select(who, true);
  };

  // ---------- panels ----------

  const Team = (
    <div className="space-y-1.5">
      <button type="button" onClick={() => choose(YOU)} className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left ${selected === YOU ? "bg-butter/40" : "hover:bg-paper"}`}>
        <Face color="#0d1b3e" person />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-ink">You</span>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${waiting.length ? "bg-butter text-ink" : "bg-paper-2 text-ink-3"}`}>{waiting.length ? `${waiting.length} waiting` : "All clear"}</span>
          </div>
          <div className="truncate text-[11.5px] text-ink-3">{owner ? `${owner} · ` : ""}{deskName(seats.get(YOU)?.itemId)}</div>
        </div>
      </button>
      {agents.map((a) => {
        const t = tone(a.name);
        const d = doing(a.name);
        return (
          <button key={a.name} type="button" onClick={() => choose(a.name)} className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left ${selected === a.name ? "bg-butter/40" : "hover:bg-paper"}`}>
            <Face color={a.color ?? agentColor(a.name)} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[13px] font-semibold text-ink">{a.label}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${TONE_CLASS[t.key]}`}>{t.text}</span>
              </div>
              <div className={`truncate text-[11.5px] ${t.key === "failed" ? "text-bad" : "text-ink-3"}`}>{d || a.role}</div>
            </div>
          </button>
        );
      })}
    </div>
  );

  const Waiting = waiting.length === 0 ? (
    <p className="px-1 text-[12.5px] text-ink-3">Nothing is waiting for you. Plans and checked documents land here, and the jaguar comes to sit by your desk.</p>
  ) : (
    <ul className="space-y-2">
      {waiting.map((w) => (
        <li key={w.href} className="rounded-xl border border-butter/70 bg-[#fffaf0] p-2.5">
          <Link href={w.href} className="block text-[13px] font-semibold text-terra hover:underline">{waitingLabel(w.kind, true)}: {w.title}</Link>
          <div className="mt-0.5 text-[11.5px] text-ink-3">{w.project} · {ago(w.since, now)}</div>
        </li>
      ))}
    </ul>
  );

  const Tasks = tasks.length === 0 ? (
    <p className="px-1 text-[12.5px] text-ink-3">No tasks running. Start one from a project&apos;s Agent tasks tab.</p>
  ) : (
    <ul className="space-y-2.5">
      {tasks.map((t) => (
        <li key={t.id} className="rounded-xl border border-line bg-white p-2.5">
          <div className="flex items-start justify-between gap-2">
            <Link href={t.href} className="min-w-0 text-[13px] font-semibold text-ink hover:underline">{t.title}</Link>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${t.status === "running" ? "bg-[#fbe3d9] text-terra-2" : t.status === "done" ? "bg-ok-bg text-ok" : t.status === "awaiting_approval" ? "bg-butter/60 text-ink" : t.status.includes("fail") ? "bg-bad-bg text-bad" : "bg-paper-2 text-ink-3"}`}>{TASK_STATUS[t.status] ?? t.status}</span>
          </div>
          <div className="text-[11.5px] text-ink-3">{t.project} · {ago(t.updatedAt, now)}</div>
          {t.steps.length > 0 && (
            <ol className="mt-2 space-y-1">
              {t.steps.map((s, i) => (
                <li key={i} className="flex items-center gap-2 text-[12px]">
                  <span className={`grid h-4 w-4 shrink-0 place-items-center rounded-full text-[9px] font-bold ${s.status === "done" ? "bg-ok text-white" : s.status === "running" ? "bg-terra text-white" : s.status === "failed" ? "bg-bad text-white" : "bg-paper-2 text-ink-3"}`}>{s.status === "done" ? "✓" : s.status === "failed" ? "!" : i + 1}</span>
                  <Dot color={agentColor(s.agent)} />
                  <span className="min-w-0 flex-1 truncate text-ink-2">{s.title}</span>
                  <span className="shrink-0 text-[10.5px] text-ink-3">{agents.find((a) => a.name === s.agent)?.label ?? s.agent}</span>
                </li>
              ))}
            </ol>
          )}
        </li>
      ))}
    </ul>
  );

  const Activity = floor.log.length === 0 ? (
    <p className="px-1 text-[12.5px] text-ink-3">No activity since this page opened.</p>
  ) : (
    <ul className="space-y-1.5">
      {floor.log.map((l: LogLine) => (
        <li key={l.id} className="flex gap-2 text-[12px]">
          <span className="shrink-0 text-ink-3">{new Date(l.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
          <span className="text-ink-2">{l.text}</span>
        </li>
      ))}
    </ul>
  );

  // Selected agent / you / pet.
  let card: ReactNode = null;
  if (selected && !editing) {
    if (selected.startsWith("pet:")) {
      const p = layout?.pets.find((x) => `pet:${x.id}` === selected);
      if (p) {
        card = (
          <div>
            <div className="text-[15px] font-semibold">{p.name} <span className="font-normal text-ink-3">· {PET_LABEL[p.kind]}</span></div>
            <p className="mt-1 text-[12.5px] text-ink-2">
              {p.kind === "jaguar" ? "Naps, prowls, and comes to sit by your desk whenever something needs your approval." : p.kind === "panda" ? "Munches bamboo, naps, and claps when a task finishes." : "Rolls about the office in its ball and naps by its home."}
            </p>
            <p className="mt-1 text-[11.5px] text-ink-3">Rename or add pets in Edit room → Pets.</p>
          </div>
        );
      }
    } else if (selected === YOU) {
      card = (
        <div>
          <div className="text-[15px] font-semibold">You{owner ? ` (${owner})` : ""}</div>
          <p className="mt-1 text-[12.5px] text-ink-2">Nothing goes to a client until you approve it. {waiting.length ? `${waiting.length} waiting.` : "Nothing waiting."}</p>
          {waiting.slice(0, 3).map((w) => (
            <Link key={w.href} href={w.href} className="mt-1 block truncate text-[12.5px] font-medium text-terra hover:underline">{waitingLabel(w.kind)}: {w.title}</Link>
          ))}
        </div>
      );
    } else {
      const a = agents.find((x) => x.name === selected);
      const st = floor.stations[selected];
      if (a) {
        const t = tone(a.name);
        card = (
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Face color={a.color ?? agentColor(a.name)} />
              <span className="text-[15px] font-semibold">{a.label}</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONE_CLASS[t.key]}`}>{t.text}</span>
              <span className="text-[11.5px] text-ink-3">{providerLabel(st?.provider ?? a.provider)}{(st?.model ?? a.model) ? ` · ${st?.model ?? a.model}` : ""}</span>
            </div>
            <p className="mt-1 text-[12.5px] text-ink-2">{a.role}</p>
            {st?.label && <p className="mt-1 text-[12.5px]"><span className="text-ink-3">Working on: </span>{st.label}</p>}
            {st?.ticker && st.status !== "failed" && <p className="mt-1.5 max-h-16 overflow-hidden rounded-lg bg-paper px-2 py-1.5 font-mono text-[11.5px] text-ink-2">{st.ticker}</p>}
            {st?.error && <p className="mt-1.5 rounded-lg bg-bad-bg px-2 py-1.5 text-[12px] text-bad">{st.error}</p>}
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-ink-3">
              {st?.startedAt && <span>Started {new Date(st.startedAt).toLocaleTimeString("en-IN")}</span>}
              {st?.tokensOut != null && <span>{st.tokensIn} in · {st.tokensOut} out</span>}
              <span>{deskName(seats.get(a.name)?.itemId)}</span>
              {st?.taskId && <Link className="font-medium text-terra underline" href={`/tasks/${st.taskId}`}>Open task</Link>}
              {st?.documentId && <Link className="font-medium text-terra underline" href={`/documents/${st.documentId}`}>Open document</Link>}
            </div>
          </div>
        );
      }
    }
  }

  const rootClass = full ? "fixed inset-0 z-[60] bg-[#eef1f7]" : "relative h-[74vh] min-h-[480px] overflow-hidden rounded-2xl border border-line bg-[#eef1f7]";
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-white/95 px-3 text-[13px] font-medium text-ink shadow-sm hover:bg-white";
  const iconBtn = "grid h-9 w-9 place-items-center rounded-xl border border-line bg-white/95 text-ink shadow-sm hover:bg-white";
  const panel = "rounded-2xl border border-line bg-white/95 shadow-[0_8px_30px_rgba(31,36,51,0.08)] backdrop-blur";

  return (
    <section className={rootClass} aria-label="NeuralBridge Studio">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none select-none" aria-hidden />
      {!layout && <div className="absolute inset-0 grid place-items-center text-sm text-ink-3">Setting up your studio…</div>}
      {layout && !editing && (
        <div className="pointer-events-none absolute bottom-20 left-1/2 hidden -translate-x-1/2 rounded-full bg-ink/75 px-3 py-1 text-xs text-white sm:block">
          {near ? `Press T to talk to ${agents.find((a) => a.name === near)?.label ?? near} · H back to your desk` : "Arrow keys walk you around the office"}
        </div>
      )}

      {/* Top bar */}
      <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto flex min-w-0 flex-wrap items-center gap-2">
          <div className={`${panel} flex h-10 items-center gap-2 !rounded-xl px-3`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/neuralbridge-mark.svg" alt="" className="h-5 w-5" />
            <span className="hidden text-[13.5px] font-semibold text-ink sm:inline">{editing ? "Editing your studio" : "NeuralBridge Studio"}</span>
            {!editing && (
              <span className="flex items-center gap-1.5 text-[12px] text-ink-2">
                <span className={`inline-block h-2 w-2 rounded-full ${connection === "live" ? "bg-ok" : connection === "replay" ? "bg-butter" : connection === "polling" ? "bg-warn" : "bg-ink-3"}`} />
                {connection === "live" ? "Live" : connection === "polling" ? "Live (every 2s)" : connection === "replay" ? "Replay" : "Connecting"}
              </span>
            )}
          </div>
          {mock && <span className="rounded-lg bg-bad px-2.5 py-1.5 text-[11.5px] font-bold text-white shadow-sm">MOCK: fake agent output</span>}
          {!editing && toolbar}
        </div>
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
          {editing ? (
            <>
              <button type="button" className={iconBtn} onClick={doUndo} disabled={!undo.length} title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
              <button type="button" className={iconBtn} onClick={doRedo} disabled={!redo.length} title="Redo (Ctrl+Y)" aria-label="Redo">↷</button>
              <button type="button" className={btn} onClick={cancelEdit}>Cancel</button>
              <button type="button" className="inline-flex h-9 items-center rounded-xl bg-ink px-4 text-[13px] font-semibold text-paper shadow-sm hover:bg-ink-2 disabled:opacity-60" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</button>
            </>
          ) : (
            <>
              <button type="button" className={btn} onClick={startEdit} disabled={!layout}>
                <span aria-hidden>✎</span> Edit room
              </button>
              <button type="button" className={`${btn} hidden sm:inline-flex`} onClick={onSimpleView}>Simple view</button>
              {full && wide && (
                <button type="button" className={iconBtn} onClick={() => { setPanelsOpen((o) => !o); refit(); }} title={panelsOpen ? "Hide panels" : "Show panels"} aria-label={panelsOpen ? "Hide panels" : "Show panels"}>☰</button>
              )}
              {!alwaysFull && (
                <button type="button" className={btn} onClick={() => { setFull((f) => !f); refit(); }}>{full ? "Exit full screen" : "Full screen"}</button>
              )}
              {alwaysFull && exitHref && <Link href={exitHref} className={btn}>Back to app</Link>}
            </>
          )}
        </div>
      </div>

      {/* Zoom */}
      <div className={`absolute ${showPanels ? "right-[364px]" : "right-3"} ${full && !wide ? "bottom-20" : "bottom-3"} flex flex-col gap-1.5`}>
        <button type="button" className={iconBtn} onClick={() => engine.current?.zoomBy(1.2)} aria-label="Zoom in">+</button>
        <button type="button" className={iconBtn} onClick={() => engine.current?.zoomBy(1 / 1.2)} aria-label="Zoom out">−</button>
        <button type="button" className={`${iconBtn} text-[11px] font-semibold`} onClick={() => engine.current?.fit(true)} aria-label="Show the whole room">Fit</button>
      </div>

      {/* Side panels (computer, full screen) */}
      {showPanels && (
        <aside className={`${panel} absolute bottom-3 right-3 top-16 flex w-[338px] flex-col overflow-hidden`} aria-label="Team, tasks and approvals">
          <div className="flex gap-1 border-b border-line p-1.5" role="tablist">
            {([["team", "Team"], ["tasks", `Tasks${tasks.length ? ` ${tasks.length}` : ""}`], ["waiting", `Waiting${waiting.length ? ` ${waiting.length}` : ""}`], ["activity", "Activity"]] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={rightTab === k} onClick={() => setRightTab(k)} className={`flex-1 rounded-lg px-1.5 py-1.5 text-[12.5px] font-semibold ${rightTab === k ? "bg-ink text-paper" : "text-ink-2 hover:bg-paper"} ${k === "waiting" && waiting.length && rightTab !== k ? "!text-terra" : ""}`}>{l}</button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2.5">{rightTab === "team" ? Team : rightTab === "tasks" ? Tasks : rightTab === "waiting" ? Waiting : Activity}</div>
        </aside>
      )}

      {/* Phone and embedded: bottom bar with sheets */}
      {full && !wide && !editing && (
        <>
          <div className="absolute inset-x-3 bottom-3 flex gap-2">
            {([["team", "Team"], ["tasks", `Tasks (${tasks.length})`], ["waiting", `Waiting (${waiting.length})`]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setSheet(sheet === k ? null : k)} className={`h-11 flex-1 rounded-xl border text-[13px] font-semibold shadow-sm ${sheet === k ? "border-ink bg-ink text-paper" : "border-line bg-white/95 text-ink"} ${k === "waiting" && waiting.length && sheet !== k ? "!text-terra" : ""}`}>{l}</button>
            ))}
          </div>
          {sheet && (
            <div className={`${panel} absolute inset-x-3 bottom-16 max-h-[58%] overflow-y-auto p-3`}>
              {sheet === "team" ? Team : sheet === "tasks" ? Tasks : Waiting}
            </div>
          )}
        </>
      )}

      {/* Selected card */}
      {card && !(sheet && !wide) && (
        <div className={`${panel} absolute left-1/2 w-[min(560px,calc(100%-24px))] -translate-x-1/2 p-3.5 ${full && !wide ? "bottom-16" : "bottom-3"}`}>
          <button type="button" onClick={() => onSelect(null)} className="absolute right-2.5 top-2 text-lg leading-none text-ink-3 hover:text-ink" aria-label="Close">×</button>
          {card}
        </div>
      )}

      {/* Editor */}
      {editing && layout && (
        <Editor
          layout={layout}
          names={names}
          agents={agents}
          tool={tool}
          setTool={setToolState}
          apply={apply}
          wide={wide}
          seats={seats}
          deskName={deskName}
          confirmReset={confirmReset}
          setConfirmReset={setConfirmReset}
          reset={reset}
          panel={panel}
        />
      )}
      {editing && layout && (selItem || selWall) && (
        <SelectedItem
          layout={layout}
          item={selItem}
          wall={selWall}
          agents={agents}
          apply={apply}
          clear={() => setPick(null)}
          panel={panel}
          wide={wide}
        />
      )}

      {(toast || loadError) && (
        <div role="status" className={`pointer-events-none absolute left-1/2 top-16 -translate-x-1/2 rounded-xl px-3.5 py-2 text-[13px] font-medium shadow-lg ${toast?.bad || (!toast && loadError) ? "bg-bad text-white" : "bg-ink text-paper"}`}>
          {toast?.text ?? loadError}
        </div>
      )}
    </section>
  );
}

// ---------- editor panels ----------

type Tab = "furniture" | "floors" | "walls" | "seats" | "pets" | "room";

type ThumbDraw = (ctx: CanvasRenderingContext2D) => { x0: number; y0: number; x1: number; y1: number };
/** Thumbnail drawings never change, so each is made once and kept (stable functions keep the canvases from redrawing). */
const THUMBS = new Map<string, ThumbDraw>();
function thumbFor(key: string, make: () => ThumbDraw): ThumbDraw {
  let f = THUMBS.get(key);
  if (!f) {
    f = make();
    THUMBS.set(key, f);
  }
  return f;
}
const CATS: (Category | "Wall items")[] = ["Desks", "Seating", "Tables", "Plants", "Storage", "Kitchen", "Decor", "Pets", "Signs", "Wall items"];

function Editor({
  layout, names, agents, tool, setTool, apply, wide, seats, deskName, confirmReset, setConfirmReset, reset, panel,
}: {
  layout: Layout;
  names: string[];
  agents: WorldAgent[];
  tool: Tool;
  setTool(t: Tool): void;
  apply(r: ed.Result, ok?: string): void;
  wide: boolean;
  seats: Map<string, { itemId: string }>;
  deskName(id: string | undefined): string;
  confirmReset: boolean;
  setConfirmReset(v: boolean): void;
  reset(): void;
  panel: string;
}) {
  const [tab, setTab] = useState<Tab>("furniture");
  const [cat, setCat] = useState<Category | "Wall items">("Desks");
  const [floorMode, setFloorMode] = useState<"brush" | "fill">("brush");
  const [open, setOpen] = useState(true);
  const hint: Record<Tab, string> = {
    furniture: tool.kind === "place" ? "Click in the room to place it. Press R to turn it first." : tool.kind === "placeWall" ? "Click on a back wall to hang it." : "Pick something, then click in the room. Drag furniture to move it.",
    floors: "Drag over the floor to paint it. Right-drag or two fingers to move around.",
    walls: "Click or drag along the back walls to paint them.",
    seats: tool.kind === "seat" ? `Now click the desk for ${tool.who === YOU ? "you" : agents.find((a) => a.name === tool.who)?.label ?? tool.who}.` : "Choose someone, then click their new desk.",
    pets: "Pets wander on their own. Their beds and homes are in Furniture → Pets.",
    room: "Make the room bigger or smaller.",
  };
  const chooseTab = (t: Tab) => {
    setTab(t);
    if (t === "floors") setTool({ kind: "floor", material: tool.kind === "floor" ? tool.material : "oak", mode: floorMode });
    else if (t === "walls") setTool({ kind: "wall", style: tool.kind === "wall" ? tool.style : "cream" });
    else setTool({ kind: "select" });
  };
  const box = wide ? `${panel} absolute bottom-3 left-3 top-16 flex w-[318px] flex-col overflow-hidden` : `${panel} absolute inset-x-3 bottom-3 flex max-h-[46%] flex-col overflow-hidden`;
  const sw = (active: boolean) => `rounded-xl border p-1 text-left ${active ? "border-ink ring-2 ring-butter" : "border-line hover:border-ink-3"}`;

  return (
    <aside className={box} aria-label="Edit your studio">
      <div className="flex flex-wrap gap-1 border-b border-line p-1.5">
        {([["furniture", "Furniture"], ["floors", "Floors"], ["walls", "Walls"], ["seats", "Who sits where"], ["pets", "Pets"], ["room", "Room"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => { chooseTab(k); setOpen(true); }} className={`rounded-lg px-2.5 py-1.5 text-[12px] font-semibold ${tab === k ? "bg-ink text-paper" : "text-ink-2 hover:bg-paper"}`}>{l}</button>
        ))}
        {!wide && <button type="button" onClick={() => setOpen((o) => !o)} className="ml-auto rounded-lg px-2 text-[12px] text-ink-3">{open ? "Hide" : "Show"}</button>}
      </div>
      {open && (
        <>
          <p className="border-b border-line bg-paper/60 px-3 py-2 text-[12px] text-ink-2">{hint[tab]}</p>
          <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
            {tab === "furniture" && (
              <>
                <div className="mb-2 flex flex-wrap gap-1">
                  {CATS.map((c) => (
                    <button key={c} type="button" onClick={() => setCat(c)} className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium ${cat === c ? "bg-butter text-ink" : "bg-paper-2 text-ink-2 hover:bg-paper"}`}>{c}</button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {cat === "Wall items"
                    ? WALL_ITEMS.map((w) => (
                        <button key={w.kind} type="button" className={sw(tool.kind === "placeWall" && tool.item === w.kind)} onClick={() => setTool({ kind: "placeWall", item: w.kind })}>
                          <Thumb label={w.label} draw={thumbFor(`w:${w.kind}`, () => (ctx) => {
                            wallItemDraw(ctx, { id: "t", kind: w.kind, wall: "right", at: 0 }, "right", null);
                            const span = w.span;
                            return { x0: -2, x1: span * 32 + 2, y0: -(w.z + w.h) - 4, y1: span * 16 - w.z + 4 };
                          })} />
                          <span className="block truncate px-0.5 text-[11px] text-ink-2">{w.label}</span>
                        </button>
                      ))
                    : ITEMS.filter((i) => i.category === cat).map((i) => (
                        <button key={i.kind} type="button" className={sw(tool.kind === "place" && tool.item === i.kind)} onClick={() => setTool({ kind: "place", item: i.kind, rot: 0 })}>
                          <Thumb label={i.label} draw={thumbFor(`i:${i.kind}`, () => (ctx) => {
                            drawItem(ctx, { id: "t", kind: i.kind, x: 0, y: 0, rot: 0, ...(i.text ? { text: i.text } : {}) }, { t: 0 });
                            return itemBounds(i.kind);
                          })} />
                          <span className="block truncate px-0.5 text-[11px] text-ink-2">{i.label}</span>
                        </button>
                      ))}
                </div>
              </>
            )}
            {tab === "floors" && (
              <>
                <div className="mb-2 flex gap-1">
                  {(["brush", "fill"] as const).map((m) => (
                    <button key={m} type="button" onClick={() => { setFloorMode(m); if (tool.kind === "floor") setTool({ ...tool, mode: m }); }} className={`flex-1 rounded-lg px-2 py-1.5 text-[12px] font-semibold ${floorMode === m ? "bg-ink text-paper" : "bg-paper-2 text-ink-2"}`}>{m === "brush" ? "Brush" : "Fill an area"}</button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {FLOORS.map((f) => (
                    <button key={f.id} type="button" className={sw(tool.kind === "floor" && tool.material === f.id)} onClick={() => setTool({ kind: "floor", material: f.id, mode: floorMode })}>
                      <Thumb label={f.label} h={46} draw={thumbFor(`f:${f.id}`, () => (ctx) => {
                        drawFloorSwatch(ctx, f.id);
                        return { x0: -64, x1: 64, y0: 0, y1: 64 };
                      })} />
                      <span className="block truncate px-0.5 text-[11px] text-ink-2">{f.label}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            {tab === "walls" && (
              <>
                <div className="grid grid-cols-3 gap-1.5">
                  {WALLS.map((w) => (
                    <button key={w.id} type="button" className={sw(tool.kind === "wall" && tool.style === w.id)} onClick={() => setTool({ kind: "wall", style: w.id })}>
                      <Thumb label={w.label} h={56} draw={thumbFor(`wall:${w.id}`, () => (ctx) => {
                        drawWallSwatch(ctx, w.id);
                        return { x0: 0, x1: 64, y0: -112, y1: 32 };
                      })} />
                      <span className="block truncate px-0.5 text-[11px] text-ink-2">{w.label}</span>
                    </button>
                  ))}
                </div>
                {tool.kind === "wall" && (
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                    <button type="button" className="rounded-lg bg-paper-2 px-2 py-1.5 text-[12px] font-semibold text-ink-2 hover:bg-paper" onClick={() => apply(ed.paintWall(layout, "left", "all", tool.style))}>Whole left wall</button>
                    <button type="button" className="rounded-lg bg-paper-2 px-2 py-1.5 text-[12px] font-semibold text-ink-2 hover:bg-paper" onClick={() => apply(ed.paintWall(layout, "right", "all", tool.style))}>Whole right wall</button>
                  </div>
                )}
              </>
            )}
            {tab === "seats" && (
              <ul className="space-y-1">
                {[YOU, ...names].map((who) => {
                  const label = who === YOU ? "You" : agents.find((a) => a.name === who)?.label ?? who;
                  const active = tool.kind === "seat" && tool.who === who;
                  return (
                    <li key={who} className={`flex items-center gap-2 rounded-xl px-2 py-1.5 ${active ? "bg-butter/40" : ""}`}>
                      <Face color={who === YOU ? "#0d1b3e" : agentColor(who)} person={who === YOU} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-semibold">{label}</div>
                        <div className="text-[11px] text-ink-3">{deskName(seats.get(who)?.itemId)}{layout.seats[who] ? "" : seats.get(who) ? " (given automatically)" : ""}</div>
                      </div>
                      <button type="button" onClick={() => setTool(active ? { kind: "select" } : { kind: "seat", who })} className={`rounded-lg px-2.5 py-1 text-[11.5px] font-semibold ${active ? "bg-ink text-paper" : "bg-paper-2 text-ink-2 hover:bg-paper"}`}>{active ? "Done" : "Move"}</button>
                    </li>
                  );
                })}
              </ul>
            )}
            {tab === "pets" && (
              <>
                <ul className="space-y-1.5">
                  {layout.pets.map((p) => (
                    <li key={p.id} className="flex items-center gap-2">
                      <span className="w-16 shrink-0 text-[11.5px] font-semibold text-ink-3">{PET_LABEL[p.kind]}</span>
                      <input
                        className="field !py-1 text-[12.5px]"
                        defaultValue={p.name}
                        maxLength={20}
                        aria-label={`Name of the ${PET_LABEL[p.kind].toLowerCase()}`}
                        onBlur={(e) => e.target.value.trim() !== p.name && apply(ed.renamePet(layout, p.id, e.target.value))}
                        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      />
                      <button type="button" className="shrink-0 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-bad hover:bg-bad-bg" onClick={() => apply(ed.removePet(layout, p.id))}>Remove</button>
                    </li>
                  ))}
                </ul>
                {layout.pets.length === 0 && <p className="text-[12px] text-ink-3">No pets. Add one below.</p>}
                <div className="mt-3 grid grid-cols-3 gap-1.5">
                  {PET_KINDS.map((k) => (
                    <button key={k} type="button" className="rounded-lg bg-paper-2 px-2 py-2 text-[12px] font-semibold text-ink-2 hover:bg-paper" onClick={() => apply(ed.addPet(layout, k), `${PET_LABEL[k]} added.`)}>+ {PET_LABEL[k]}</button>
                  ))}
                </div>
              </>
            )}
            {tab === "room" && (
              <div className="space-y-3">
                {([["cols", "Width (along the right wall)"], ["rows", "Depth (along the left wall)"]] as const).map(([k, l]) => (
                  <div key={k} className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] text-ink-2">{l}</span>
                    <div className="flex items-center gap-1.5">
                      <button type="button" className="h-8 w-8 rounded-lg bg-paper-2 text-ink hover:bg-paper" disabled={layout[k] <= MIN_SIZE} onClick={() => apply(ed.resizeRoom(layout, k === "cols" ? layout.cols - 1 : layout.cols, k === "rows" ? layout.rows - 1 : layout.rows))}>−</button>
                      <span className="w-8 text-center text-[13px] font-semibold tnum">{layout[k]}</span>
                      <button type="button" className="h-8 w-8 rounded-lg bg-paper-2 text-ink hover:bg-paper" disabled={layout[k] >= MAX_SIZE} onClick={() => apply(ed.resizeRoom(layout, k === "cols" ? layout.cols + 1 : layout.cols, k === "rows" ? layout.rows + 1 : layout.rows))}>+</button>
                    </div>
                  </div>
                ))}
                <div className="border-t border-line pt-3">
                  {confirmReset ? (
                    <div className="space-y-2">
                      <p className="text-[12px] text-ink-2">Throw away your layout and go back to the starting office?</p>
                      <div className="flex gap-1.5">
                        <button type="button" className="flex-1 rounded-lg bg-bad px-2 py-1.5 text-[12px] font-semibold text-white" onClick={reset}>Yes, reset</button>
                        <button type="button" className="flex-1 rounded-lg bg-paper-2 px-2 py-1.5 text-[12px] font-semibold text-ink-2" onClick={() => setConfirmReset(false)}>Keep mine</button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="w-full rounded-lg bg-paper-2 px-2 py-1.5 text-[12px] font-semibold text-ink-2 hover:bg-paper" onClick={() => setConfirmReset(true)}>Reset to the starting office</button>
                  )}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  );
}

function SelectedItem({
  layout, item, wall, agents, apply, clear, panel, wide,
}: {
  layout: Layout;
  item: Layout["items"][number] | null;
  wall: Layout["wallItems"][number] | null;
  agents: WorldAgent[];
  apply(r: ed.Result, ok?: string): void;
  clear(): void;
  panel: string;
  wide: boolean;
}) {
  const def = item ? itemDef(item.kind) : null;
  const wdef = wall ? wallItemDef(wall.kind) : null;
  const colors = def?.colors ?? wdef?.colors ?? [];
  const current = item?.color ?? wall?.color ?? 0;
  const occupant = item ? Object.entries(layout.seats).find(([, d]) => d === item.id)?.[0] ?? "" : "";
  const f = item ? footprint(item) : null;
  return (
    <div className={`${panel} absolute ${wide ? "bottom-3 left-[344px] right-[72px]" : "inset-x-3 top-16"} mx-auto max-w-[620px] p-3`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[14px] font-semibold">{def?.label ?? wdef?.label}</span>
        {f && <span className="text-[11.5px] text-ink-3">{f.w} × {f.d} tiles</span>}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {item && (
            <button type="button" className="rounded-lg bg-paper-2 px-2.5 py-1.5 text-[12px] font-semibold text-ink-2 hover:bg-paper" onClick={() => apply(ed.rotateItem(layout, item.id))} title="Turn (R)">⟲ Turn</button>
          )}
          <button
            type="button"
            className="rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-bad hover:bg-bad-bg"
            onClick={() => {
              apply(item ? ed.removeItem(layout, item.id) : ed.removeWallItem(layout, wall!.id));
              clear();
            }}
            title="Delete"
          >
            Remove
          </button>
        </div>
      </div>
      {colors.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11.5px] text-ink-3">Colour</span>
          {colors.map((c, i) => (
            <button
              key={c}
              type="button"
              aria-label={`Colour ${i + 1}`}
              onClick={() => apply(item ? ed.setItemColor(layout, item.id, i) : ed.setWallItemColor(layout, wall!.id, i))}
              className={`h-6 w-6 rounded-full border-2 ${current === i ? "border-ink" : "border-white"} shadow-sm`}
              style={{ background: c }}
            />
          ))}
        </div>
      )}
      {item && def?.text != null && (
        <label className="mt-2 flex items-center gap-2 text-[11.5px] text-ink-3">
          Text
          <input key={item.id} className="field !py-1 text-[12.5px]" maxLength={24} defaultValue={item.text ?? def.text} onBlur={(e) => apply(ed.setItemText(layout, item.id, e.target.value))} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
        </label>
      )}
      {item && def?.desk && (
        <label className="mt-2 flex items-center gap-2 text-[11.5px] text-ink-3">
          Who sits here
          <select className="field !w-auto !py-1 text-[12.5px]" value={occupant} onChange={(e) => apply(e.target.value ? ed.assignSeat(layout, e.target.value, item.id) : ed.assignSeat(layout, occupant, null))}>
            <option value="">Nobody (free desk)</option>
            <option value={YOU}>You</option>
            {agents.map((a) => <option key={a.name} value={a.name}>{a.label}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
