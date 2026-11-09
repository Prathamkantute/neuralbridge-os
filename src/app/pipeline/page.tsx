import Link from "next/link";
import type { Metadata } from "next";
import { projectRows } from "@/lib/overview";
import { stageIndex } from "@/lib/workflow";
import { isOverdue } from "@/lib/workflow";
import { Card, Empty, Kpi, PageTitle, formatDay } from "@/components/ui";
import { ChecklistBar, Money, NextStep, shortINR } from "@/components/business-ui";

export const metadata: Metadata = { title: "Pipeline" };

export default async function PipelinePage() {
  const { workflow, rows } = await projectRows();
  const salesStages = workflow.stages.slice(0, stageIndex(workflow, "contract") + 1);
  const open = rows.filter((r) => r.phase === "sales");
  const won = rows.filter((r) => r.phase === "delivery" || r.phase === "done");
  const lost = rows.filter((r) => r.phase === "lost");
  const unset = rows.filter((r) => r.phase === "unset");
  const total = open.reduce((s, r) => s + (r.project.estimated_value_paise ?? 0), 0);
  const decided = won.length + lost.length;

  return (
    <>
      <PageTitle title="Pipeline" sub="Every lead and deal, from first contact to signed contract. Values are your own estimates until a quote is issued.">
        <Link href="/projects/new" className="btn">New lead</Link>
      </PageTitle>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Open deals" value={open.length} sub={shortINR(total) + " estimated"} />
        <Kpi label="Won (in delivery or done)" value={won.length} />
        <Kpi label="Lost or stopped" value={lost.length} />
        <Kpi label="Win rate" value={decided ? `${Math.round((won.length / decided) * 100)}%` : "—"} sub={decided ? `${won.length} of ${decided} decided` : "No decided deals yet"} />
      </div>

      {unset.length > 0 && (
        <p className="mb-4 rounded-lg bg-warn-bg px-4 py-2 text-sm text-warn">
          {unset.length} project{unset.length === 1 ? " has" : "s have"} no stage yet:{" "}
          {unset.map((r, i) => (
            <span key={r.project.id}>{i > 0 && ", "}<Link href={`/projects/${r.project.id}`} className="font-semibold underline">{r.project.name}</Link></span>
          ))}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {salesStages.map((s) => {
          const here = open.filter((r) => r.stage?.id === s.id);
          const value = here.reduce((sum, r) => sum + (r.project.estimated_value_paise ?? 0), 0);
          return (
            <section key={s.id} className="min-w-0 rounded-xl border border-line bg-paper-2/60 p-3">
              <div className="mb-3 flex items-baseline justify-between gap-2 px-1">
                <h2 className="text-sm font-semibold">{s.name} <span className="text-ink-3">{here.length}</span></h2>
                <span className="text-xs text-ink-3 tnum">{value ? shortINR(value) : ""}</span>
              </div>
              <p className="mb-3 px-1 text-xs text-ink-3">{s.goal}</p>
              <div className="space-y-2">
                {here.length === 0 && <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-xs text-ink-3">Nothing here</p>}
                {here.map((r) => (
                  <Link key={r.project.id} href={`/projects/${r.project.id}`} className="block rounded-lg border border-line bg-white p-3 hover:border-ink-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">{r.project.name}</div>
                        <div className="truncate text-xs text-ink-3">{r.project.client_name}</div>
                      </div>
                      <span className="text-sm font-semibold"><Money paise={r.project.estimated_value_paise} /></span>
                    </div>
                    <div className="mt-2 text-xs"><NextStep row={r} /></div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <ChecklistBar row={r} />
                      {r.project.expected_close && (
                        <span className={`text-[11px] ${isOverdue(r.project.expected_close) ? "font-semibold text-bad" : "text-ink-3"}`}>
                          Close {formatDay(r.project.expected_close)}
                        </span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Won" sub="Moved past Contract.">
          {won.length === 0 ? <Empty>No won deals yet.</Empty> : (
            <ul className="divide-y divide-line text-sm">
              {won.map((r) => (
                <li key={r.project.id} className="flex items-center justify-between gap-3 py-2">
                  <Link href={`/projects/${r.project.id}`} className="min-w-0 truncate font-medium hover:text-terra">{r.project.name} <span className="font-normal text-ink-3">· {r.project.client_name}</span></Link>
                  <span className="shrink-0 text-xs text-ink-3">{r.stage?.name}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Lost or stopped" sub="The reason is kept in each project's stage history.">
          {lost.length === 0 ? <Empty>None.</Empty> : (
            <ul className="divide-y divide-line text-sm">
              {lost.map((r) => (
                <li key={r.project.id} className="py-2">
                  <Link href={`/projects/${r.project.id}`} className="font-medium hover:text-terra">{r.project.name}</Link>
                  <span className="text-ink-3"> · {r.project.client_name}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
