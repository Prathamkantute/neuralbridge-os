"use client";

import Link from "next/link";
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type Ref } from "react";
import { silentFor, waitingLabel, type Packet, type Station, type WaitingKind } from "@/lib/floor-state";
import type { WorldHandle } from "@/components/world/AgentWorld";

/**
 * NeuralBridge HQ: the whole building at once, drawn in code (CLAUDE.md rule 11).
 * Every robot's look comes only from recorded agent events (rule 6): busy robots type and talk, idle robots sit still,
 * papers fly only for a real handover. You can walk the floors and ride the lift; that is you moving, not the team.
 * Motion uses transform and opacity only (rule 9).
 */

export type BuildingStaff = { id: string; title: string; duties: string; level: number; color: string; short: string; active: boolean; paused: boolean };
type Waiting = { kind: WaitingKind; title: string; href: string; project: string; since: string };

const W = 1200;
const ROOF = 120;
const FH = 140;
const LIFT_X = 70;
const SPEED = 260; // your walking speed, units per second
const INK = "#1C1A15";
const CREAM = "#FAF6EC";
const TERRA = "#C2411F";
const BUTTER = "#F2C14E";
const RING: Record<Station["status"], string> = { idle: "#fff8ea", thinking: BUTTER, working: BUTTER, done: "#6cc28a", failed: "#ef6b5b" };

const short = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

export function Building({
  ref, staff, floors, stations, waiting, openTasks, mock, onEnterFloor, now,
}: {
  ref?: Ref<WorldHandle>;
  staff: BuildingStaff[];
  floors: { level: number; name: string }[];
  stations: Record<string, Station>;
  waiting: Waiting[];
  openTasks: number;
  mock: boolean;
  onEnterFloor(level: number): void;
  now: number;
}) {
  const top = Math.max(...floors.map((f) => f.level));
  const bottom = Math.min(...floors.map((f) => f.level));
  const floorY = useCallback((level: number) => ROOF + (top - level) * FH, [top]);
  const baseY = useCallback((level: number) => floorY(level) + FH - 16, [floorY]);
  const H = ROOF + (top - bottom + 1) * FH + 70;

  // Desk positions: floor 1 keeps the left side for the lobby; the top floor keeps the right side for your cabin.
  const seats = useMemo(() => {
    const out = new Map<string, { level: number; x: number }>();
    for (const f of floors) {
      staff.filter((s) => s.level === f.level).forEach((s, i) => out.set(s.id, { level: f.level, x: f.level === bottom ? 790 + i * 80 : 170 + i * 92 }));
    }
    return out;
  }, [staff, floors, bottom]);

  const working = staff.filter((s) => ["thinking", "working"].includes(stations[s.id]?.status ?? "")).length;
  const [selected, setSelected] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const reduce = useRef(false);

  // ---- you: walk, call the lift, ride, walk out ----
  const [you, setYou] = useState({ level: top, x: 1080, dur: 0 });
  const [lift, setLift] = useState({ level: top, dur: 0 });
  const youRef = useRef(you);
  const liftRef = useRef(lift);
  useEffect(() => {
    youRef.current = you;
    liftRef.current = lift;
    reduce.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, [you, lift]);
  const moving = useRef(false);
  const go = useCallback(async (level: number, x: number) => {
    if (moving.current) return;
    moving.current = true;
    const k = reduce.current ? 0 : 1;
    const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000 * k));
    let cur = youRef.current;
    if (level !== cur.level) {
      const walk = Math.abs(cur.x - LIFT_X) / SPEED;
      youRef.current = { level: cur.level, x: LIFT_X, dur: walk * k };
      setYou(youRef.current);
      await sleep(walk);
      if (liftRef.current.level !== cur.level) {
        const call = Math.abs(liftRef.current.level - cur.level) * 0.35;
        liftRef.current = { level: cur.level, dur: call * k };
        setLift(liftRef.current);
        await sleep(call);
      }
      const ride = Math.abs(level - cur.level) * 0.35;
      liftRef.current = { level, dur: ride * k };
      youRef.current = { level, x: LIFT_X, dur: ride * k };
      setLift(liftRef.current);
      setYou(youRef.current);
      await sleep(ride);
      cur = youRef.current;
    }
    const walk = Math.abs(cur.x - x) / SPEED;
    youRef.current = { level, x, dur: walk * k };
    setYou(youRef.current);
    await sleep(walk);
    moving.current = false;
  }, []);

  const svgRef = useRef<SVGSVGElement>(null);
  const clickFloor = (level: number) => (e: MouseEvent) => {
    const m = svgRef.current?.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    void go(level, Math.max(130, Math.min(1170, p.x)));
  };
  const onKey = (e: KeyboardEvent) => {
    const c = youRef.current;
    if (e.key === "ArrowLeft") void go(c.level, Math.max(130, c.x - 80));
    else if (e.key === "ArrowRight") void go(c.level, Math.min(1170, c.x + 80));
    else if (e.key === "ArrowUp" && c.level < top) void go(c.level + 1, c.x);
    else if (e.key === "ArrowDown" && c.level > bottom) void go(c.level - 1, c.x);
    else if (e.key === "Enter") onEnterFloor(c.level);
    else return;
    e.preventDefault();
  };

  // ---- papers: fly only for a recorded handover ----
  const [flying, setFlying] = useState<{ id: number; a: [number, number]; b: [number, number]; go: boolean }[]>([]);
  const spot = useCallback(
    (who: string): [number, number] | null => {
      if (who === "you") return [youRef.current.x, baseY(youRef.current.level) - 40];
      const s = seats.get(who);
      return s ? [s.x + 30, baseY(s.level) - 50] : null;
    },
    [seats, baseY],
  );
  useImperativeHandle(ref, () => ({
    handoff(p: Packet) {
      const a = spot(p.from);
      const b = spot(p.to);
      if (!a || !b || reduce.current) return;
      setFlying((f) => [...f, { id: p.id, a, b, go: false }]);
      requestAnimationFrame(() => requestAnimationFrame(() => setFlying((f) => f.map((x) => (x.id === p.id ? { ...x, go: true } : x)))));
      setTimeout(() => setFlying((f) => f.filter((x) => x.id !== p.id)), 1700);
    },
    taskFinished() {},
    approved() {},
  }), [spot]);

  const sel = selected ? staff.find((s) => s.id === selected) : null;
  const selSt = sel ? stations[sel.id] : undefined;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_300px]">
      <div className="min-w-0">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
          <span>Click a floor or use the arrow keys to walk. The lift takes you up and down. Press Enter, or a floor&apos;s sign, to step into that floor.</span>
          <button type="button" className="btn btn-ghost !px-3 !py-1 text-xs" onClick={() => setZoom((z) => !z)}>{zoom ? "Whole building" : "Zoom in"}</button>
        </div>
        <div
          tabIndex={0}
          onKeyDown={onKey}
          aria-label="NeuralBridge HQ building. Arrow keys walk and ride the lift; Enter opens the floor you are on."
          className="rounded-lg border border-line bg-[#eef3f6] outline-none focus-visible:ring-2 focus-visible:ring-butter"
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className={`mx-auto block w-full ${zoom ? "" : "max-h-[82vh]"}`}
            role="img"
            aria-label={`NeuralBridge HQ: ${staff.length} employees on ${floors.length} floors, ${working} working now.`}
          >
            <defs>
              <linearGradient id="hq-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#dfeaf2" />
                <stop offset="1" stopColor="#f6efe2" />
              </linearGradient>
              <linearGradient id="hq-glass" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#cfe3f0" />
                <stop offset="1" stopColor="#eef6fb" />
              </linearGradient>
            </defs>
            <rect width={W} height={H} fill="url(#hq-sky)" />

            {/* Roof and sign */}
            <line x1={1040} y1={8} x2={1040} y2={70} stroke={INK} strokeWidth={3} />
            <circle cx={1040} cy={8} r={5} fill={TERRA} />
            <rect x={20} y={70} width={W - 40} height={ROOF - 70} rx={6} fill={INK} />
            <image href="/brand/neuralbridge-mark-white.svg" x={300} y={76} width={38} height={38} />
            <text x={350} y={104} fill={CREAM} fontFamily="Fraunces, Georgia, serif" fontSize={28} fontWeight={700}>NeuralBridge HQ</text>
            <text x={640} y={102} fill={BUTTER} fontSize={13}>Bridging artificial intelligence with business that actually runs</text>

            {/* Lift shaft and car */}
            <rect x={28} y={ROOF} width={84} height={(top - bottom + 1) * FH} fill="#c9d3dc" stroke={INK} strokeWidth={2} />
            <line x1={36} y1={ROOF} x2={36} y2={ROOF + (top - bottom + 1) * FH} stroke="#9aa7b3" strokeWidth={2} />
            <line x1={104} y1={ROOF} x2={104} y2={ROOF + (top - bottom + 1) * FH} stroke="#9aa7b3" strokeWidth={2} />
            <g style={{ transform: `translateY(${floorY(lift.level) + 16}px)`, transition: `transform ${lift.dur}s ease-in-out` }}>
              <rect x={38} y={0} width={64} height={FH - 32} rx={4} fill="#f4f7fa" stroke={INK} strokeWidth={2} />
              <text x={70} y={14} textAnchor="middle" fontSize={10} fontWeight={700} fill={INK}>LIFT</text>
              <text x={70} y={28} textAnchor="middle" fontSize={11} fill={TERRA} fontWeight={700}>{lift.level}</text>
            </g>

            {[...floors].sort((a, b) => b.level - a.level).map((f) => {
              const y = floorY(f.level);
              const base = baseY(f.level);
              const people = staff.filter((s) => s.level === f.level);
              const dept = people[0]?.color ?? "#8a8a8a";
              const busyHere = people.filter((p) => ["thinking", "working"].includes(stations[p.id]?.status ?? "")).length;
              return (
                <g key={f.level}>
                  {/* walls, windows, floor slab: click to walk here */}
                  <g onClick={clickFloor(f.level)} style={{ cursor: "pointer" }}>
                    <rect x={112} y={y} width={W - 132} height={FH} fill={CREAM} stroke={INK} strokeWidth={2} />
                    <rect x={112} y={y} width={W - 132} height={FH} fill={dept} opacity={0.07} />
                    {[300, 480, 660, 840].map((wx) => (
                      <rect key={wx} x={wx} y={y + 12} width={110} height={30} rx={3} fill="url(#hq-glass)" stroke="#a9bfcf" />
                    ))}
                    <rect x={112} y={base} width={W - 132} height={16} fill="#d9cdb4" stroke={INK} strokeWidth={1.5} />
                    <rect x={112} y={base} width={W - 132} height={4} fill={dept} opacity={0.8} />
                  </g>

                  {/* floor sign: opens the floor */}
                  <g onClick={() => onEnterFloor(f.level)} style={{ cursor: "pointer" }} role="link" aria-label={`Enter floor ${f.level}, ${f.name}`}>
                    <rect x={128} y={y + 8} width={150} height={24} rx={5} fill={INK} />
                    <circle cx={142} cy={y + 20} r={8} fill={dept} />
                    <text x={142} y={y + 24} textAnchor="middle" fontSize={10} fontWeight={700} fill={CREAM}>{f.level}</text>
                    <text x={156} y={y + 24} fontSize={10} fill={CREAM}>{short(f.name, 18)} ›</text>
                  </g>
                  {busyHere > 0 && (
                    <g pointerEvents="none">
                      <rect x={284} y={y + 10} width={74} height={20} rx={10} fill={BUTTER} />
                      <text x={321} y={y + 24} textAnchor="middle" fontSize={10} fontWeight={700} fill={INK}>{busyHere} working</text>
                    </g>
                  )}

                  {f.level === top && <Cabin x={890} y={y} base={base} waiting={waiting.length} />}
                  {f.level === bottom && <Lobby y={y} base={base} floors={floors} />}
                  {f.level === 10 && f.level !== top && (
                    <LiveBoard x={1010} y={y + 44} rows={[["Working now", working], ["Open tasks", openTasks], ["Waiting for you", waiting.length]]} />
                  )}
                  {f.level !== top && f.level !== bottom && f.level !== 10 && <Decor x={1090} base={base} kind={f.level % 3} />}

                  {people.map((s) => {
                    const st = stations[s.id];
                    const quiet = st ? silentFor(st, now) : null;
                    return (
                      <Desk
                        key={s.id} s={s} st={st} x={seats.get(s.id)!.x} base={base} quiet={quiet != null && quiet >= 20 ? quiet : null}
                        selected={selected === s.id} onSelect={() => setSelected((c) => (c === s.id ? null : s.id))}
                      />
                    );
                  })}
                </g>
              );
            })}

            {/* street */}
            <rect x={0} y={H - 70} width={W} height={70} fill="#d9d2c3" />
            <rect x={0} y={H - 70} width={W} height={6} fill="#bdb4a2" />
            {[160, 420, 980, 1130].map((tx) => (
              <g key={tx}>
                <rect x={tx - 3} y={H - 60} width={6} height={22} fill="#7a5a3a" />
                <circle cx={tx} cy={H - 66} r={16} fill="#6fa36a" />
              </g>
            ))}

            {/* you */}
            <g style={{ transform: `translate(${you.x}px, ${baseY(you.level)}px)`, transition: `transform ${you.dur}s linear` }} pointerEvents="none">
              <You />
            </g>

            {/* papers in flight: recorded handovers only */}
            {flying.map((p) => (
              <g key={p.id} pointerEvents="none" style={{ transform: `translate(${(p.go ? p.b : p.a)[0]}px, ${(p.go ? p.b : p.a)[1]}px)`, transition: "transform 1.3s cubic-bezier(.45,0,.25,1)" }}>
                <rect x={-8} y={-10} width={16} height={20} rx={2} fill="#fff" stroke={INK} strokeWidth={1.5} />
                <line x1={-4} y1={-4} x2={4} y2={-4} stroke={TERRA} strokeWidth={1.5} />
                <line x1={-4} y1={1} x2={4} y2={1} stroke={TERRA} strokeWidth={1.5} />
              </g>
            ))}

            {mock && <text x={W - 30} y={60} textAnchor="end" fontSize={34} fontWeight={800} fill="#c0392b" opacity={0.85}>MOCK</text>}
          </svg>
        </div>
      </div>

      <aside className="min-w-0 space-y-4">
        <section className="card">
          <h2 className="mb-1 text-base font-semibold">Your cabin, floor {top}</h2>
          <p className="mb-2 text-xs text-ink-3">{working} of {staff.filter((s) => s.active).length} active employees working now.</p>
          {waiting.length === 0 ? (
            <p className="text-sm text-ink-3">Nothing waiting for you.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {waiting.slice(0, 8).map((w) => (
                <li key={w.href} className="min-w-0 truncate">
                  <Link href={w.href} className="font-medium text-terra hover:underline">{waitingLabel(w.kind, true)}: {w.title}</Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        {sel ? (
          <section className="card">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-7 items-center justify-center rounded text-[10px] font-bold text-white" style={{ background: sel.color }}>{sel.short}</span>
              <h2 className="min-w-0 truncate text-base font-semibold">{sel.title}</h2>
            </div>
            <p className="mt-1 text-xs text-ink-3">Floor {sel.level} · {sel.paused ? "paused by you" : sel.active ? (selSt?.status ?? "idle") : "not active yet"}</p>
            <p className="mt-2 text-sm text-ink-2">{sel.duties}</p>
            {selSt?.label && <p className="mt-2 text-sm font-medium">{selSt.label}</p>}
            {selSt?.ticker && <p className="mt-1 text-xs text-ink-2">{selSt.ticker}</p>}
            {selSt?.error && <p className="mt-1 text-xs text-bad">{selSt.error}</p>}
            <button type="button" className="btn btn-ghost mt-3 !px-3 !py-1 text-xs" onClick={() => onEnterFloor(sel.level)}>Go into floor {sel.level}</button>
          </section>
        ) : (
          <p className="text-xs text-ink-3">Click a robot to see who it is and what it is doing. Faded robots are roles that are not active yet. Robots only move for real recorded work.</p>
        )}
      </aside>
    </div>
  );
}

function Desk({ s, st, x, base, quiet, selected, onSelect }: { s: BuildingStaff; st?: Station; x: number; base: number; quiet: number | null; selected: boolean; onSelect(): void }) {
  const status = st?.status ?? "idle";
  const busy = status === "working" || status === "thinking";
  const live = busy && quiet == null;
  const dim = !s.active || s.paused;
  const bubble = quiet != null ? `No update for ${quiet}s` : status === "thinking" ? "Thinking…" : status === "working" ? (st?.ticker || st?.label || "Working") : status === "failed" ? "Stopped: needs a look" : "";
  return (
    <g onClick={(e) => { e.stopPropagation(); onSelect(); }} style={{ cursor: "pointer" }} opacity={dim ? 0.42 : 1} aria-label={`${s.title}: ${dim ? (s.paused ? "paused" : "not active yet") : status}`}>
      {selected && <ellipse cx={x + 30} cy={base - 2} rx={36} ry={6} fill={TERRA} opacity={0.35} />}
      {/* robot, behind the desk */}
      <g transform={`translate(${x + 30}, ${base - 14})`}>
        <g className={live && status === "working" ? "hq-typing" : undefined}>
          <line x1={0} y1={-44} x2={0} y2={-52} stroke={INK} strokeWidth={1.6} />
          <circle cx={0} cy={-54} r={3.4} fill={RING[status]} stroke={INK} strokeWidth={1.2} />
          <rect x={-12} y={-46} width={24} height={18} rx={7} fill={s.color} stroke={INK} strokeWidth={1.4} />
          {status === "failed" ? (
            <path d="M-6 -40l3 3M-3 -40l-3 3M3 -40l3 3M6 -40l-3 3" stroke={CREAM} strokeWidth={1.6} />
          ) : (
            <g fill={CREAM}><circle cx={-4.5} cy={-37.5} r={2.3} /><circle cx={4.5} cy={-37.5} r={2.3} /></g>
          )}
          <rect x={-10} y={-28} width={20} height={16} rx={5} fill={s.color} stroke={INK} strokeWidth={1.4} />
          <rect x={-7} y={-25} width={14} height={7} rx={1.5} fill={CREAM} />
          <text x={0} y={-19.6} textAnchor="middle" fontSize={5.5} fontWeight={700} fill={INK}>{s.short}</text>
        </g>
      </g>
      {/* desk and screen; the screen lights only while really working */}
      <rect x={x + 16} y={base - 50} width={28} height={18} rx={2} fill="#2b3a55" stroke={INK} strokeWidth={1.2} />
      {live && status === "working" && <rect x={x + 19} y={base - 47} width={22} height={12} fill={BUTTER} opacity={0.55} />}
      <rect x={x} y={base - 30} width={62} height={7} rx={2} fill="#c79a6a" stroke={INK} strokeWidth={1.2} />
      <rect x={x + 4} y={base - 23} width={4} height={23} fill="#a07650" />
      <rect x={x + 54} y={base - 23} width={4} height={23} fill="#a07650" />
      <text x={x + 31} y={base - 84} textAnchor="middle" fontSize={8.5} fontWeight={600} fill={INK}>{short(s.title, 17)}</text>
      {dim && <text x={x + 31} y={base - 75} textAnchor="middle" fontSize={7} fill="#7a7466">{s.paused ? "paused" : "not active yet"}</text>}
      {bubble && !dim && (
        <g>
          <rect x={x - 6} y={base - 112} width={74} height={18} rx={9} fill={quiet != null ? "#fbefcf" : status === "failed" ? "#f7dfd8" : "#fff"} stroke={INK} strokeWidth={1} />
          <text x={x + 31} y={base - 99.5} textAnchor="middle" fontSize={7.5} fill={INK} className={live && status === "thinking" ? "hq-think" : undefined}>{short(bubble, 18)}</text>
        </g>
      )}
    </g>
  );
}

function You() {
  return (
    <g>
      <ellipse cx={0} cy={-1} rx={12} ry={3} fill={INK} opacity={0.15} />
      <rect x={-6} y={-22} width={5} height={20} rx={2} fill="#0d1b3e" />
      <rect x={1} y={-22} width={5} height={20} rx={2} fill="#0d1b3e" />
      <rect x={-10} y={-44} width={20} height={24} rx={6} fill="#0d1b3e" />
      <path d="M-2 -44 L0 -36 L2 -44Z" fill="#fff" />
      <circle cx={0} cy={-52} r={9} fill="#f1c7a1" stroke={INK} strokeWidth={1.2} />
      <path d="M-9 -54 Q0 -66 9 -54 Q6 -58 0 -58 Q-6 -58 -9 -54Z" fill="#2a1d14" />
      <rect x={-14} y={-80} width={28} height={14} rx={7} fill={INK} />
      <text x={0} y={-70} textAnchor="middle" fontSize={8.5} fontWeight={700} fill={CREAM}>You</text>
    </g>
  );
}

function Cabin({ x, y, base, waiting }: { x: number; y: number; base: number; waiting: number }) {
  return (
    <g pointerEvents="none">
      <rect x={x} y={y + 6} width={290} height={base - y - 6} fill="#ffffff" opacity={0.55} stroke={INK} strokeWidth={2} />
      <rect x={x + 8} y={y + 12} width={150} height={20} rx={4} fill={TERRA} />
      <text x={x + 83} y={y + 26} textAnchor="middle" fontSize={10.5} fontWeight={700} fill="#fff">CEO cabin · Pratham Kantute</text>
      <rect x={x + 170} y={y + 12} width={110} height={42} rx={4} fill={INK} />
      <text x={x + 225} y={y + 28} textAnchor="middle" fontSize={9} fill={BUTTER}>WAITING FOR YOU</text>
      <text x={x + 225} y={y + 47} textAnchor="middle" fontSize={16} fontWeight={800} fill="#fff">{waiting}</text>
      <rect x={x + 90} y={base - 34} width={120} height={9} rx={3} fill="#8b5e3c" stroke={INK} strokeWidth={1.4} />
      <rect x={x + 96} y={base - 25} width={8} height={25} fill="#6e472b" />
      <rect x={x + 196} y={base - 25} width={8} height={25} fill="#6e472b" />
      <rect x={x + 130} y={base - 56} width={34} height={22} rx={2} fill="#2b3a55" stroke={INK} strokeWidth={1.2} />
      <rect x={x + 12} y={base - 78} width={40} height={78} fill="#a87a50" stroke={INK} strokeWidth={1.2} />
      {[0, 1, 2].map((r) => (
        <g key={r}>
          <rect x={x + 16} y={base - 72 + r * 24} width={8} height={18} fill={["#c2411f", "#3d4f8a", "#5fa37f"][r]} />
          <rect x={x + 26} y={base - 72 + r * 24} width={6} height={18} fill={BUTTER} />
          <rect x={x + 34} y={base - 72 + r * 24} width={9} height={18} fill="#8a76c7" />
        </g>
      ))}
      <Plant x={x + 262} base={base} />
    </g>
  );
}

function Lobby({ y, base, floors }: { y: number; base: number; floors: { level: number; name: string }[] }) {
  return (
    <g pointerEvents="none">
      <rect x={124} y={y + 40} width={70} height={base - y - 40} fill="url(#hq-glass)" stroke={INK} strokeWidth={1.5} />
      <line x1={159} y1={y + 40} x2={159} y2={base} stroke={INK} strokeWidth={1.2} />
      <text x={159} y={y + 54} textAnchor="middle" fontSize={8} fontWeight={700} fill={INK}>ENTRANCE</text>
      <rect x={300} y={y + 44} width={300} height={44} rx={6} fill={INK} />
      <image href="/brand/neuralbridge-logo-white.svg" x={318} y={y + 50} width={150} height={32} />
      <text x={590} y={y + 64} textAnchor="end" fontSize={9} fill={BUTTER}>Welcome to NeuralBridge</text>
      <text x={590} y={y + 78} textAnchor="end" fontSize={8} fill={CREAM}>AI and cloud consultancy · Amravati</text>
      <path d={`M300 ${base - 2} L300 ${base - 34} Q450 ${base - 50} 600 ${base - 34} L600 ${base - 2}Z`} fill={TERRA} stroke={INK} strokeWidth={1.6} />
      <rect x={300} y={base - 38} width={300} height={6} fill="#e7d8bd" stroke={INK} strokeWidth={1} />
      <text x={450} y={base - 14} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">RECEPTION</text>
      <rect x={232} y={base - 26} width={50} height={20} rx={8} fill="#5a9bd8" stroke={INK} strokeWidth={1.2} />
      <Plant x={212} base={base} />
      <rect x={622} y={y + 10} width={150} height={base - y - 14} rx={4} fill="#fff" stroke={INK} strokeWidth={1.5} />
      <text x={697} y={y + 23} textAnchor="middle" fontSize={8.5} fontWeight={700} fill={INK}>FLOOR DIRECTORY</text>
      {[...floors].sort((a, b) => b.level - a.level).map((f, i) => (
        <text key={f.level} x={630} y={y + 34 + i * 8.6} fontSize={6.8} fill={INK}>{f.level} · {short(f.name, 26)}</text>
      ))}
    </g>
  );
}

function LiveBoard({ x, y, rows }: { x: number; y: number; rows: [string, number][] }) {
  return (
    <g pointerEvents="none">
      <rect x={x} y={y} width={160} height={62} rx={4} fill={INK} />
      <text x={x + 8} y={y + 13} fontSize={8.5} fontWeight={700} fill={BUTTER}>LIVE BOARD</text>
      {rows.map(([k, v], i) => (
        <g key={k}>
          <text x={x + 8} y={y + 28 + i * 13} fontSize={8.5} fill={CREAM}>{k}</text>
          <text x={x + 152} y={y + 28 + i * 13} textAnchor="end" fontSize={9.5} fontWeight={700} fill="#fff">{v}</text>
        </g>
      ))}
    </g>
  );
}

function Plant({ x, base }: { x: number; base: number }) {
  return (
    <g>
      <rect x={x - 8} y={base - 16} width={16} height={16} rx={2} fill="#c97c5a" stroke={INK} strokeWidth={1} />
      <circle cx={x} cy={base - 26} r={11} fill="#6fa36a" stroke={INK} strokeWidth={1} />
      <circle cx={x - 7} cy={base - 32} r={6} fill="#83b97c" />
    </g>
  );
}

function Decor({ x, base, kind }: { x: number; base: number; kind: number }) {
  if (kind === 0)
    return (
      <g pointerEvents="none">
        <Plant x={x + 30} base={base} />
        <rect x={x - 20} y={base - 70} width={34} height={70} fill="#a87a50" stroke={INK} strokeWidth={1.2} />
      </g>
    );
  if (kind === 1)
    return (
      <g pointerEvents="none">
        <rect x={x} y={base - 48} width={20} height={48} rx={3} fill="#e8eef3" stroke={INK} strokeWidth={1.2} />
        <rect x={x + 3} y={base - 66} width={14} height={18} rx={4} fill="#9fd0ea" stroke={INK} strokeWidth={1} />
        <Plant x={x + 50} base={base} />
      </g>
    );
  return (
    <g pointerEvents="none">
      <rect x={x - 10} y={base - 100} width={70} height={46} rx={3} fill="#fff" stroke={INK} strokeWidth={1.2} />
      {[0, 1, 2].map((i) => <rect key={i} x={x - 4 + i * 22} y={base - 94} width={16} height={12} fill={[BUTTER, "#f4a6a0", "#a8d5ba"][i]} />)}
      <Plant x={x + 60} base={base} />
    </g>
  );
}
