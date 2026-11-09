import Link from "next/link";
import type { Metadata } from "next";
import { followupBucket, listFollowups, type Followup } from "@/lib/followups";
import { listClients, listProjects } from "@/lib/workspace";
import { today } from "@/lib/db";
import { ActionForm } from "@/components/ActionForm";
import { Badge, Card, Empty, PageTitle, formatDate, formatDay } from "@/components/ui";
import { addFollowupAction, completeFollowupAction, rescheduleFollowupAction } from "@/app/actions";

export const metadata: Metadata = { title: "Follow-ups" };

function Item({ f }: { f: Followup }) {
  const b = followupBucket(f.due_on);
  return (
    <li className="flex flex-wrap items-start gap-3 py-3">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">{f.text}</div>
        <div className="text-xs text-ink-3">
          {f.project_id ? <Link href={`/projects/${f.project_id}`} className="hover:text-ink">{f.client_name} · {f.project_name}</Link> : f.client_name}
        </div>
      </div>
      <Badge tone={b === "overdue" ? "bad" : b === "today" ? "warn" : "info"}>{b === "today" ? "Today" : formatDay(f.due_on)}</Badge>
      <div className="flex w-full flex-wrap items-start gap-2 sm:w-auto">
        <ActionForm action={completeFollowupAction} submit="Done" variant="ghost" className="flex items-center gap-2">
          <input type="hidden" name="followup_id" value={f.id} />
        </ActionForm>
        <details>
          <summary className="btn btn-ghost btn-sm cursor-pointer list-none">Move</summary>
          <ActionForm action={rescheduleFollowupAction} submit="Move" variant="ghost" className="mt-2 flex items-center gap-2">
            <input type="hidden" name="followup_id" value={f.id} />
            <input type="date" name="due_on" required defaultValue={f.due_on} className="field w-40" />
          </ActionForm>
        </details>
      </div>
    </li>
  );
}

export default async function FollowupsPage() {
  const open = await listFollowups({ open: true });
  const done = (await listFollowups({ open: false })).sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? "")).slice(0, 20);
  const projects = await listProjects();
  const clients = await listClients();
  const groups = [
    { key: "overdue", title: "Overdue", items: open.filter((f) => followupBucket(f.due_on) === "overdue") },
    { key: "today", title: "Today", items: open.filter((f) => followupBucket(f.due_on) === "today") },
    { key: "upcoming", title: "Coming up", items: open.filter((f) => followupBucket(f.due_on) === "upcoming") },
  ];

  return (
    <>
      <PageTitle title="Follow-ups" sub="Every promise to chase or reply. Overdue ones show on the dashboard until they are done." />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          {groups.map((g) => (
            <Card key={g.key} title={`${g.title} (${g.items.length})`}>
              {g.items.length === 0 ? <Empty>Nothing {g.key === "upcoming" ? "scheduled" : g.key}.</Empty> : <ul className="-my-3 divide-y divide-line">{g.items.map((f) => <Item key={f.id} f={f} />)}</ul>}
            </Card>
          ))}
          <details className="card">
            <summary className="card-title cursor-pointer">Recently done ({done.length})</summary>
            <ul className="mt-3 space-y-2 text-sm">
              {done.map((f) => (
                <li key={f.id} className="text-ink-2">
                  <span className="line-through">{f.text}</span> <span className="text-xs text-ink-3">· {f.client_name} · done {formatDate(f.done_at)}{f.done_note ? `: ${f.done_note}` : ""}</span>
                </li>
              ))}
            </ul>
          </details>
        </div>
        <section id="add" className="card h-fit scroll-mt-20">
          <h2 className="card-title mb-3">Add a follow-up</h2>
          <ActionForm action={addFollowupAction} submit="Add" resetOnOk>
            <div>
              <label className="label" htmlFor="target">For</label>
              <select id="target" name="target" required className="field" defaultValue="">
                <option value="" disabled>Choose a project or client</option>
                <optgroup label="Projects">
                  {projects.map((p) => <option key={p.id} value={`project:${p.id}`}>{p.client_name} · {p.name}</option>)}
                </optgroup>
                <optgroup label="Clients">
                  {clients.map((c) => <option key={c.id} value={`client:${c.id}`}>{c.name}</option>)}
                </optgroup>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="text">What needs doing</label>
              <input id="text" name="text" required className="field" placeholder="e.g. Call Ravi about the signed SOW" />
            </div>
            <div>
              <label className="label" htmlFor="due_on">When</label>
              <input id="due_on" name="due_on" type="date" required defaultValue={today()} className="field" />
            </div>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
