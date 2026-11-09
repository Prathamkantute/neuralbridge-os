import Link from "next/link";
import type { Stage } from "@/lib/workflow";
import type { ProjectRow } from "@/lib/overview";
import { formatINR } from "@/lib/billing/money";
import { Badge, type Tone } from "./ui";

export function Money({ paise, muted }: { paise: number | null | undefined; muted?: boolean }) {
  if (paise == null) return <span className="text-ink-3">—</span>;
  return <span className={`tnum whitespace-nowrap ${muted ? "text-ink-3" : ""}`}>{formatINR(paise)}</span>;
}

/** Short money for KPI tiles: ₹1.25 L, ₹3.4 Cr. Exact amounts are always shown elsewhere. */
export function shortINR(paise: number): string {
  const r = paise / 100;
  if (Math.abs(r) >= 1e7) return `₹${(r / 1e7).toFixed(2).replace(/\.?0+$/, "")} Cr`;
  if (Math.abs(r) >= 1e5) return `₹${(r / 1e5).toFixed(2).replace(/\.?0+$/, "")} L`;
  return formatINR(paise).replace(/\.00$/, "");
}

export function StageChip({ stage, phase }: { stage: Stage | null; phase: ProjectRow["phase"] }) {
  if (!stage) return <Badge>No stage</Badge>;
  const tone: Tone = phase === "lost" ? "bad" : phase === "done" ? "ok" : phase === "sales" ? "warn" : "blue";
  return <Badge tone={tone}>{stage.name}</Badge>;
}

export function NextStep({ row }: { row: ProjectRow }) {
  if (row.phase === "lost") return <span className="text-ink-3">Not going ahead</span>;
  if (row.phase === "done") return <span className="text-ink-3">Completed</span>;
  if (!row.stage) return <Link href={`/projects/${row.project.id}`} className="text-terra hover:underline">Set the stage</Link>;
  if (!row.status) return null;
  if (row.status.ready) return <span className="font-medium text-ok">Ready for the next stage</span>;
  return <span className="text-ink-2">{row.status.next?.text}</span>;
}

/** Bar showing how much of the current stage's checklist is done. Static: no animation. */
export function ChecklistBar({ row }: { row: ProjectRow }) {
  if (!row.status || !row.status.items.length) return null;
  const done = row.status.items.filter((i) => i.done).length;
  const pct = Math.round((done / row.status.items.length) * 100);
  return (
    <div className="flex items-center gap-2" title={`${done} of ${row.status.items.length} checklist items done`}>
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-paper-2">
        <div className="h-full rounded-full bg-ok" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[11px] text-ink-3 tnum">{done}/{row.status.items.length}</span>
    </div>
  );
}
