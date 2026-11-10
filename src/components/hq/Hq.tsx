"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

/** The hour in India right now (0-23). Read after mount so server and browser agree. */
function useIndiaHour(): number | null {
  return useSyncExternalStore(
    (cb) => {
      const t = setInterval(cb, 60_000);
      return () => clearInterval(t);
    },
    () => Number(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false })) % 24,
    () => null,
  );
}

/**
 * NeuralBridge HQ: the tower from outside, and the lift. Inside, every floor is the studio (AgentWorld).
 * Lit windows mean someone on that floor is really working right now (from recorded events), nothing else.
 * Motion is transform and opacity only (CLAUDE.md rule 9).
 */

export type FloorRow = { level: number; name: string; people: number; working: number };

export function Outside({ floors, onEnter }: { floors: FloorRow[]; onEnter(): void }) {
  const top = Math.max(...floors.map((f) => f.level));
  const fh = 46;
  const towerTop = 120;
  const towerH = floors.length * fh;
  const ground = towerTop + towerH;
  const hour = useIndiaHour();
  const night = hour != null && (hour >= 19 || hour < 6);
  const dusk = hour != null && (hour === 18 || hour === 6);
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-[#e9eff4]">
      <svg viewBox="0 0 900 760" className="mx-auto block max-h-[78vh] w-full" role="img" aria-label="The NeuralBridge HQ tower from outside">
        <defs>
          <linearGradient id="nb-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={night ? "#0e1a2e" : dusk ? "#5d6f9c" : "#bcd4e6"} />
            <stop offset="0.7" stopColor={night ? "#24324d" : dusk ? "#f0a878" : "#f3e7d3"} />
          </linearGradient>
          <linearGradient id="nb-front" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#2c4a6b" />
            <stop offset="1" stopColor="#1f3550" />
          </linearGradient>
          <linearGradient id="nb-side" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#16263a" />
            <stop offset="1" stopColor="#0f1b2b" />
          </linearGradient>
          <linearGradient id="nb-pane" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#6f97bd" />
            <stop offset="1" stopColor="#3d5f84" />
          </linearGradient>
          <linearGradient id="nb-lit" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffe29a" />
            <stop offset="1" stopColor="#f2c14e" />
          </linearGradient>
        </defs>
        <rect width="900" height="760" fill="url(#nb-sky)" />
        <circle cx="760" cy="110" r="46" fill={night ? "#e8ecf5" : "#fff4d6"} opacity={night ? 0.9 : 0.8} />
        {night && <circle cx="778" cy="98" r="40" fill="#0e1a2e" />}
        {night && Array.from({ length: 40 }, (_, i) => <circle key={i} cx={(i * 197) % 900} cy={(i * 89) % 330} r={i % 3 === 0 ? 1.6 : 1} fill="#fff" opacity="0.7" />)}
        {[[40, 380, 120], [150, 440, 90], [620, 400, 110], [760, 350, 100]].map(([x, y, w]) => (
          <rect key={x} x={x} y={y} width={w} height={ground - y} fill="#9fb3c4" opacity="0.55" />
        ))}

        <polygon points={`590,${towerTop + 20} 650,${towerTop - 10} 650,${ground - 30} 590,${ground}`} fill="url(#nb-side)" />
        <rect x="270" y={towerTop + 20} width="320" height={towerH - 20} fill="url(#nb-front)" />
        <polygon points={`270,${towerTop + 20} 330,${towerTop - 10} 650,${towerTop - 10} 590,${towerTop + 20}`} fill="#3a5b7f" />
        <rect x="300" y={towerTop - 70} width="260" height="52" rx="8" fill="#1C1A15" />
        <image href="/brand/neuralbridge-logo-white.svg" x="318" y={towerTop - 60} width="224" height="32" />
        <line x1="600" y1={towerTop - 10} x2="600" y2={towerTop - 92} stroke="#1C1A15" strokeWidth="3" />
        <circle cx="600" cy={towerTop - 94} r="5" fill="#C2411F" />

        {[...floors].sort((a, b) => b.level - a.level).map((f, i) => {
          const y = towerTop + 26 + i * fh;
          const lit = Math.min(6, f.working * 2);
          return (
            <g key={f.level}>
              <title>{`Floor ${f.level}: ${f.name}. ${f.people} employees, ${f.working} working now.`}</title>
              {Array.from({ length: 6 }, (_, k) => (
                <rect key={k} x={284 + k * 50} y={y} width="42" height={fh - 12} rx="2" fill={k < lit ? "url(#nb-lit)" : "url(#nb-pane)"} opacity={k < lit ? 1 : 0.9} />
              ))}
              <rect x="270" y={y + fh - 9} width="320" height="3" fill="#16263a" />
              {f.level === top && <rect x="284" y={y} width="42" height="6" fill="#C2411F" />}
            </g>
          );
        })}
        <polygon points={`300,${towerTop + 20} 340,${towerTop + 20} 270,${towerTop + 200} 270,${towerTop + 120}`} fill="#fff" opacity="0.07" />
        <polygon points={`420,${towerTop + 20} 450,${towerTop + 20} 330,${towerTop + 330} 300,${towerTop + 330}`} fill="#fff" opacity="0.05" />

        <rect x="0" y={ground} width="900" height={760 - ground} fill="#d8cfbd" />
        <rect x="0" y={ground} width="900" height="8" fill="#bfb4a0" />
        <rect x="370" y={ground - 70} width="120" height="70" fill="#cfe3f0" stroke="#1C1A15" strokeWidth="2" />
        <line x1="430" y1={ground - 70} x2="430" y2={ground} stroke="#1C1A15" strokeWidth="2" />
        <rect x="350" y={ground - 84} width="160" height="16" rx="4" fill="#C2411F" />
        <text x="430" y={ground - 72} textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">ENTRANCE</text>
        {[200, 250, 640, 700].map((x) => (
          <g key={x}>
            <rect x={x - 3} y={ground - 30} width="6" height="30" fill="#6e4b2e" />
            <circle cx={x} cy={ground - 44} r="22" fill="#5f9a5c" />
            <circle cx={x - 9} cy={ground - 52} r="12" fill="#74b06e" />
          </g>
        ))}
      </svg>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-white px-4 py-3">
        <p className="text-sm text-ink-2">{hour == null ? "" : `${night ? "Night" : "Day"} in Amravati. `}Lit windows: floors where someone is working right now.</p>
        <button type="button" className="btn btn-terra" onClick={onEnter}>Enter the lobby</button>
      </div>
    </div>
  );
}

/** The lift: pick a floor, the doors close, the display counts, the doors open on that floor. */
export function Lift({ floors, current, onArrive, onClose }: { floors: FloorRow[]; current: number; onArrive(level: number): void; onClose(): void }) {
  const [shown, setShown] = useState(current);
  const [phase, setPhase] = useState<"open" | "closing" | "moving" | "opening">("open");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const at = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));

  const go = (level: number) => {
    if (phase !== "open") return;
    if (level === current) return onClose();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return onArrive(level);
    setPhase("closing");
    const steps = Math.abs(level - current);
    const dir = level > current ? 1 : -1;
    at(650, () => setPhase("moving"));
    for (let i = 1; i <= steps; i++) at(650 + i * 260, () => setShown(current + dir * i));
    at(650 + steps * 260 + 200, () => setPhase("opening"));
    at(650 + steps * 260 + 850, () => onArrive(level));
  };
  const closed = phase === "closing" || phase === "moving";

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-ink/55 p-4" role="dialog" aria-modal="true" aria-label="Lift">
      <div className="w-full max-w-[560px] overflow-hidden rounded-2xl border-4 border-[#8d97a3] bg-[#cfd6de] shadow-2xl">
        <div className="flex items-center justify-between bg-[#1C1A15] px-4 py-2 text-[#ffd25e]">
          <span className="font-mono text-2xl font-bold tabular-nums">{shown}</span>
          <span className="text-xs text-paper">{phase === "moving" ? "Going to your floor…" : "NeuralBridge HQ lift"}</span>
          <button type="button" onClick={onClose} className="text-sm text-paper hover:text-butter" disabled={phase !== "open"}>Close</button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr]">
          <div className="relative hidden min-h-[300px] overflow-hidden bg-[#2a3a4f] sm:block" aria-hidden>
            <div className="absolute inset-0 flex items-center justify-center text-sm text-paper/70">Floor {shown}</div>
            <div className="absolute inset-y-0 left-0 w-1/2 border-r border-[#7d8794] bg-gradient-to-r from-[#b9c2cc] to-[#dfe5ea] transition-transform duration-[600ms] ease-in-out" style={{ transform: closed ? "translateX(0)" : "translateX(-100%)" }} />
            <div className="absolute inset-y-0 right-0 w-1/2 border-l border-[#7d8794] bg-gradient-to-l from-[#b9c2cc] to-[#dfe5ea] transition-transform duration-[600ms] ease-in-out" style={{ transform: closed ? "translateX(0)" : "translateX(100%)" }} />
          </div>
          <div className="max-h-[70vh] overflow-y-auto p-3">
            <ul className="space-y-1.5">
              {[...floors].sort((a, b) => b.level - a.level).map((f) => (
                <li key={f.level}>
                  <button
                    type="button"
                    onClick={() => go(f.level)}
                    disabled={phase !== "open"}
                    className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm ${f.level === current ? "border-ink bg-white" : "border-[#aab3bd] bg-[#e8edf1] hover:bg-white"}`}
                  >
                    <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 font-bold ${f.level === current ? "border-terra text-terra" : "border-[#7d8794] text-ink"}`}>{f.level}</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
                    <span className="shrink-0 text-xs text-ink-3">{f.people}{f.working ? ` · ${f.working} working` : ""}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
