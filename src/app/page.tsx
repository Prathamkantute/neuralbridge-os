import Link from "next/link";
import { officeTargets } from "@/lib/intake";
import { OfficeBox } from "@/components/OfficeBox";
import { all, today } from "@/lib/db";
import { operator } from "@/lib/audit";
import { attentionList, projectRows } from "@/lib/overview";
import { moneySummary } from "@/lib/billing/billing";
import { Badge, Card, Empty, Kpi, PageTitle, StatusBadge, formatDate, formatDay } from "@/components/ui";
import { ChecklistBar, Money, NextStep, StageChip, shortINR } from "@/components/business-ui";

const KIND_LABEL: Record<string, string> = {
  followup: "Follow-up",
  invoice: "Invoice",
  quote: "Quote",
  document: "Document",
  task: "Agent plan",
  stage: "Stage",
};

export default async function Dashboard() {
  const { workflow, rows } = await projectRows();
  const [attention, money, targets] = await Promise.all([attentionList(rows), moneySummary(), officeTargets()]);
  const runs = await all<{ agent: string; status: string; created_at: string; error: string | null; provider: string }>(
    "SELECT agent, status, created_at, error, provider FROM agent_runs ORDER BY created_at DESC LIMIT 6",
  );

  const open = rows.filter((r) => r.phase === "sales");
  const delivery = rows.filter((r) => r.phase === "delivery");
  const pipelineValue = open.reduce((s, r) => s + (r.project.estimated_value_paise ?? 0), 0);
  const noEstimate = open.filter((r) => r.project.estimated_value_paise == null).length;
  const followupsDue = attention.filter((a) => a.kind === "followup").length;
  const active = rows.filter((r) => r.phase === "sales" || r.phase === "delivery" || r.phase === "unset");

  const byStage = workflow.stages
    .filter((s) => s.id !== "completed")
    .map((s) => {
      const here = rows.filter((r) => r.stage?.id === s.id);
      return { stage: s, count: here.length, value: here.reduce((sum, r) => sum + (r.project.estimated_value_paise ?? 0), 0) };
    });
  const maxCount = Math.max(1, ...byStage.map((b) => b.count));
  const d = new Date();
  const greeting = d.getHours() < 12 ? "Good morning" : d.getHours() < 17 ? "Good afternoon" : "Good evening";

  return (
    <>
      <PageTitle
        title={`${greeting}, ${operator()}`}
        sub={`${formatDay(today())} · ${attention.length ? `${attention.length} thing${attention.length === 1 ? "" : "s"} need${attention.length === 1 ? "s" : ""} you` : "Nothing is waiting on you"}`}
      >
        <Link href="/projects/new" className="btn btn-ghost">New lead</Link>
        <Link href="/billing/new?kind=invoice" className="btn">New invoice</Link>
      </PageTitle>

      <section className="card mb-6" aria-label="Tell the office">
        <h2 className="mb-2 text-sm font-semibold">Tell the office</h2>
        <OfficeBox targets={targets} compact />
      </section>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Open pipeline" value={shortINR(pipelineValue)} sub={`${open.length} deal${open.length === 1 ? "" : "s"}${noEstimate ? `, ${noEstimate} without a value` : ""}`} href="/pipeline" />
        <Kpi label="Projects in delivery" value={delivery.length} sub={`${rows.filter((r) => r.phase === "done").length} completed`} href="/projects" />
        <Kpi label={`Invoiced FY ${money.fy}`} value={shortINR(money.invoicedFy)} sub="Issued invoices" href="/billing" />
        <Kpi label={`Received FY ${money.fy}`} value={shortINR(money.receivedFy)} sub={money.tdsFy ? `+ ${shortINR(money.tdsFy)} TDS deducted` : "Money in the bank"} href="/billing?tab=payments" />
        <Kpi label="Outstanding" value={shortINR(money.outstanding)} sub={money.overdueCount ? `${shortINR(money.overdue)} overdue (${money.overdueCount})` : "Nothing overdue"} tone={money.overdueCount ? "bad" : undefined} href="/billing" />
        <Kpi label="Follow-ups due" value={followupsDue} sub="Today or earlier" tone={followupsDue ? "warn" : undefined} href="/followups" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card title="Needs you now" sub="Built from your records: overdue items first." className="xl:col-span-2">
          {attention.length === 0 ? (
            <Empty>Nothing is waiting on you.</Empty>
          ) : (
            <ul className="-my-2 divide-y divide-line">
              {attention.slice(0, 12).map((a, i) => (
                <li key={i}>
                  <Link href={a.href} className="flex items-start gap-3 py-2.5 hover:bg-paper/60">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.tone === "bad" ? "bg-bad" : a.tone === "warn" ? "bg-butter" : "bg-info"}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{a.title}</span>
                      <span className="block truncate text-xs text-ink-3">{a.sub}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <Badge tone={a.tone === "bad" ? "bad" : a.tone === "warn" ? "warn" : "blue"}>{KIND_LABEL[a.kind]}</Badge>
                      {a.when && <span className="text-[11px] text-ink-3">{formatDay(a.when)}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {attention.length > 12 && <p className="mt-3 text-xs text-ink-3">And {attention.length - 12} more.</p>}
        </Card>

        <Card title="Pipeline by stage" action={<Link href="/pipeline" className="text-xs font-semibold text-terra">Open pipeline</Link>}>
          <ul className="space-y-2.5">
            {byStage.map((b) => (
              <li key={b.stage.id} className="text-sm">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className={b.count ? "font-medium" : "text-ink-3"}>{b.stage.name}</span>
                  <span className="text-xs text-ink-3 tnum">{b.count}{b.value ? ` · ${shortINR(b.value)}` : ""}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-paper-2">
                  <div className="h-full rounded-full bg-terra/80" style={{ width: `${(b.count / maxCount) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Active projects" action={<Link href="/projects" className="text-xs font-semibold text-terra">All projects</Link>} className="xl:col-span-2">
          {active.length === 0 ? (
            <Empty>
              No projects yet. <Link href="/projects/new" className="text-terra underline">Add your first lead</Link>.
            </Empty>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Project</th><th>Stage</th><th>Next step</th><th className="num">Value</th></tr>
                </thead>
                <tbody>
                  {active.slice(0, 10).map((r) => (
                    <tr key={r.project.id}>
                      <td className="min-w-[180px]">
                        <Link href={`/projects/${r.project.id}`} className="font-medium hover:text-terra">{r.project.name}</Link>
                        <div className="text-xs text-ink-3">{r.project.client_name}</div>
                      </td>
                      <td><div className="flex flex-col items-start gap-1"><StageChip stage={r.stage} phase={r.phase} /><ChecklistBar row={r} /></div></td>
                      <td className="min-w-[200px] text-sm"><NextStep row={r} /></td>
                      <td className="num"><Money paise={r.project.estimated_value_paise} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Latest agent runs" action={<Link href="/floor" className="text-xs font-semibold text-terra">Agent Floor</Link>}>
          {runs.length === 0 ? (
            <Empty>No agent has run yet.</Empty>
          ) : (
            <ul className="space-y-2 text-sm">
              {runs.map((r, i) => (
                <li key={i} className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium">{r.agent}</div>
                    <div className="truncate text-xs text-ink-3">{r.error ? r.error.slice(0, 90) : `${r.provider} · ${formatDate(r.created_at)}`}</div>
                  </div>
                  <StatusBadge status={r.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
