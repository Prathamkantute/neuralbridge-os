import Link from "next/link";
import { hqData, loadOrg } from "@/lib/org-store";
import { ActionForm } from "@/components/ActionForm";
import { PageTitle, StatusBadge } from "@/components/ui";
import { pauseEmployeeAction } from "@/app/actions";

/** Your company: every floor, department and employee, who they report to, what they run on, and your pause switch. */
export default async function CompanyPage() {
  let problem = "";
  let data: Awaited<ReturnType<typeof hqData>> | null = null;
  try {
    loadOrg();
    data = await hqData();
  } catch (e) {
    problem = e instanceof Error ? e.message : String(e);
  }
  if (!data) {
    return (
      <>
        <PageTitle title="Company" kicker="Your AI team" />
        <p className="rounded-md bg-bad-bg px-4 py-3 text-sm text-bad">The company file has a problem, so no agent work can run until it is fixed: {problem}</p>
      </>
    );
  }
  const titleOf = (id: string | null) => (id ? data!.staff.find((s) => s.id === id)?.title ?? id : "You");
  const active = data.staff.filter((s) => s.active && !s.paused).length;

  return (
    <>
      <PageTitle title="Company" kicker="Your AI team">
        <Link href="/floor" className="btn btn-ghost">Agent Floor</Link>
      </PageTitle>
      <p className="mb-6 max-w-3xl text-sm text-ink-2">
        {active} of {data.staff.length} employees can take work. An employee is a role, not a running program: it works only when the
        manager gives it a step, through the agent shown, and costs nothing while idle. &quot;Not active yet&quot; roles have no agent and never get work.
        Pausing stops new work at once; work already running finishes. The structure is in <code>config/org.json</code>.
      </p>
      <div className="space-y-6">
        {[...data.floors].sort((a, b) => b.level - a.level).map((floor) => {
          const people = data!.staff.filter((s) => s.level === floor.level);
          if (!people.length) return null;
          return (
            <section key={floor.level} className="card">
              <h2 className="mb-3 text-lg font-semibold">Floor {floor.level} · {floor.name}</h2>
              <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {people.map((s) => (
                  <li key={s.id} className={`min-w-0 rounded-md border border-line p-3 ${s.active ? "" : "opacity-60"}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-semibold">
                          <span className="inline-flex h-6 w-7 shrink-0 items-center justify-center rounded text-[10px] font-bold text-white" style={{ background: s.color }}>{s.short}</span>
                          <span className="truncate">{s.title}</span>
                        </div>
                        <div className="mt-0.5 truncate text-xs text-ink-3">{s.id} · {s.deptName} · reports to {titleOf(s.manager)}</div>
                      </div>
                      <StatusBadge status={s.paused ? "paused" : s.active ? "active" : "not active yet"} />
                    </div>
                    <p className="mt-2 text-sm text-ink-2">{s.duties}</p>
                    <p className="mt-1 text-xs text-ink-3">{s.active ? `Works through the ${s.agentLabel} agent (${s.provider}${s.model ? ` · ${s.model}` : ""}).` : "No agent yet."}</p>
                    {s.active && (
                      <ActionForm action={pauseEmployeeAction} submit={s.paused ? "Resume" : "Pause"} variant="ghost" className="mt-2 flex flex-wrap items-center gap-2">
                        <input type="hidden" name="employee" value={s.id} />
                        <input type="hidden" name="action" value={s.paused ? "resume" : "pause"} />
                        <input name="reason" className="field min-w-0 flex-1" placeholder="Reason (optional)" />
                      </ActionForm>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
