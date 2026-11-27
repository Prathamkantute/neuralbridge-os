"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { ActionForm } from "@/components/ActionForm";
import { createTaskAction } from "@/app/actions";

/** A live client project, as the war room board shows it. Every number comes from the database. */
export type WarRoom = { id: string; name: string; client: string; openTasks: number; waiting: number; docs: number };

// ---------- office sounds (off by default; only for recorded events) ----------

let ctx: AudioContext | null = null;
export function blip(kind: "type" | "chime" | "bell") {
  try {
    ctx ??= new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const t = ctx.currentTime;
    const [freq, len, vol] = kind === "type" ? [1800, 0.03, 0.02] : kind === "chime" ? [880, 0.5, 0.06] : [1320, 0.35, 0.05];
    o.frequency.setValueAtTime(freq, t);
    if (kind === "chime") o.frequency.setValueAtTime(660, t + 0.18);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + len);
  } catch {
    /* no sound in this browser */
  }
}

// ---------- voice: speak, then check the words before sending ----------

type Rec = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null };

const noop = () => () => {};
function speechCtor(): (new () => Rec) | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => Rec) | undefined;
}

export function VoiceButton({ target }: { target: React.RefObject<HTMLTextAreaElement | null> }) {
  const [on, setOn] = useState(false);
  const rec = useRef<Rec | null>(null);
  // Known only in the browser; the server always renders nothing, so both agree on first paint.
  const supported = useSyncExternalStore(noop, () => !!speechCtor(), () => false);
  if (!supported) return null;
  const toggle = () => {
    if (on) return rec.current?.stop();
    const Ctor = speechCtor()!;
    const r = new Ctor();
    r.lang = "en-IN";
    r.interimResults = false;
    r.continuous = true;
    r.onresult = (e) => {
      const last = e.results[e.results.length - 1];
      const el = target.current;
      if (el && last?.[0]) el.value = `${el.value}${el.value ? " " : ""}${last[0].transcript.trim()}`;
    };
    r.onend = () => setOn(false);
    rec.current = r;
    r.start();
    setOn(true);
  };
  return (
    <button type="button" onClick={toggle} className={`btn !px-3 !py-1 text-xs ${on ? "btn-terra" : "btn-ghost"}`} aria-pressed={on}>
      {on ? "Listening… tap to stop" : "Speak"}
    </button>
  );
}

// ---------- talk to the COO: your brief becomes a real task ----------

export function BriefDialog({ rooms, onClose }: { rooms: WarRoom[]; onClose(): void }) {
  const text = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-ink/55 p-4" role="dialog" aria-modal="true" aria-label="Talk to the COO">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Talk to the COO</h2>
          <button type="button" onClick={onClose} className="text-sm text-ink-3 hover:text-ink">Close</button>
        </div>
        <p className="mb-3 text-sm text-ink-2">Tell the manager what the client needs. It plans the work, asks you anything it is missing, and the team gets going.</p>
        {rooms.length === 0 ? (
          <p className="text-sm text-ink-3">Create a project first. <Link href="/projects/new" className="text-terra underline">New project</Link></p>
        ) : (
          <ActionForm action={createTaskAction} submit="Give the brief" variant="terra">
            <select name="project_id" className="field" required defaultValue={rooms[0].id}>
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.client} · {r.name}</option>)}
            </select>
            <input name="title" className="field" required placeholder="Short title, e.g. Draft the SOW" />
            <textarea ref={text} name="instruction" rows={6} className="field" required placeholder="What the client needs, in your words" />
            <VoiceButton target={text} />
          </ActionForm>
        )}
      </div>
    </div>
  );
}

// ---------- war rooms: one board per live project ----------

export function WarRooms({ rooms, onClose }: { rooms: WarRoom[]; onClose(): void }) {
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-ink/55 p-4" role="dialog" aria-modal="true" aria-label="War rooms">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-[#1C1A15] p-5 text-paper shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-serif text-xl font-semibold">War rooms</h2>
          <button type="button" onClick={onClose} className="text-sm text-paper/70 hover:text-butter">Close</button>
        </div>
        {rooms.length === 0 ? (
          <p className="text-sm text-paper/70">No live projects yet.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {rooms.map((r) => (
              <li key={r.id} className="min-w-0 rounded-xl border border-paper/15 bg-white/5 p-4">
                <div className="truncate text-xs text-butter">{r.client}</div>
                <Link href={`/projects/${r.id}`} className="block truncate font-semibold hover:underline">{r.name}</Link>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                  {([["Open tasks", r.openTasks], ["For you", r.waiting], ["Docs to review", r.docs]] as const).map(([k, v]) => (
                    <div key={k} className={`rounded-lg py-2 ${v > 0 && k !== "Open tasks" ? "bg-butter text-ink" : "bg-white/10"}`}>
                      <div className="text-lg font-bold">{v}</div>
                      <div className="opacity-80">{k}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex gap-3 text-xs">
                  <Link href={`/projects/${r.id}/tasks`} className="text-butter hover:underline">Tasks</Link>
                  <Link href={`/projects/${r.id}/documents`} className="text-butter hover:underline">Documents</Link>
                  <Link href={`/projects/${r.id}/register`} className="text-butter hover:underline">Register</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
