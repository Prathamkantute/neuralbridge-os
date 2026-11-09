import { ProjectHeader, loadProject } from "@/components/ProjectHeader";
import { Empty, StatusBadge, formatDate } from "@/components/ui";
import { projectAudit } from "@/lib/workspace";
import { listRuns } from "@/lib/llm/run";

export default async function ActivityPage({ params }: PageProps<"/projects/[id]/activity">) {
  const { id } = await params;
  const project = await loadProject(id);
  const events = await projectAudit(id);
  const runs = await listRuns({ projectId: id });

  return (
    <>
      <ProjectHeader project={project} active="activity" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 [&>*]:min-w-0 [overflow-wrap:anywhere]">
        <section className="card">
          <h2 className="mb-1 text-lg font-semibold">Audit log</h2>
          <p className="mb-3 text-xs text-ink-3">Every change, newest first. This log cannot be edited or deleted.</p>
          {events.length === 0 ? <Empty>Nothing yet.</Empty> : (
            <ul className="space-y-2 text-sm">
              {events.map((e) => (
                <li key={e.id} className="border-b border-line pb-2">
                  <div className="flex justify-between gap-2"><span className="font-medium">{e.action}</span><span className="text-xs text-ink-3">{formatDate(e.at)}</span></div>
                  <div className="text-xs text-ink-3">by {e.actor}{e.entity_id ? ` / ${e.entity} ${e.entity_id.slice(0, 12)}` : ""}</div>
                  {e.detail && <div className="mt-0.5 break-words font-mono text-[11px] text-ink-2">{e.detail.slice(0, 300)}</div>}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2 className="mb-1 text-lg font-semibold">Agent runs</h2>
          <p className="mb-3 text-xs text-ink-3">Each run&apos;s full input and output are saved as files in the project folder.</p>
          {runs.length === 0 ? <Empty>No runs yet.</Empty> : (
            <ul className="space-y-2 text-sm">
              {runs.map((r) => (
                <li key={r.id} className="border-b border-line pb-2">
                  <div className="flex justify-between gap-2"><span className="font-medium">{r.agent}</span><StatusBadge status={r.status} /></div>
                  <div className="text-xs text-ink-3">
                    {r.provider}{r.model ? ` / ${r.model}` : ""} / {formatDate(r.created_at)}
                    {r.tokens_in != null && ` / ${r.tokens_in} in, ${r.tokens_out} out`}
                    {r.cost_usd != null ? ` / $${r.cost_usd.toFixed(4)} (${r.cost_basis})` : r.status === "done" ? " / price not set" : ""}
                  </div>
                  {r.error && <div className="text-xs text-bad">{r.error}</div>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
