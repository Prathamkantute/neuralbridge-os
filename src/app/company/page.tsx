import Link from "next/link";
import { hqData, loadOrg } from "@/lib/org-store";
import { ActionForm } from "@/components/ActionForm";
import { PageTitle, StatusBadge } from "@/components/ui";
import { pauseEmployeeAction, retireLessonAction, teachAction } from "@/app/actions";
import { allLessons, suggestedLessons } from "@/lib/lessons";
import { latestRun } from "@/lib/evals";
import { VoiceNote } from "@/components/VoiceNote";
import { all } from "@/lib/db";

type Stats = { handovers: number; reviewsGiven: number; passes: number; fixes: number; questions: number };

/** Each employee's record, counted only from the office conversation (task_messages). Nothing estimated. */
async function staffStats(): Promise<Map<string, Stats>> {
  const rows = await all<{ who: string; kind: string; n: number; passed: number }>(
    `SELECT from_who AS who, kind, COUNT(*) AS n, 0 AS passed FROM task_messages WHERE kind IN ('handover','review','question') GROUP BY from_who, kind
     UNION ALL
     SELECT to_who AS who, 'got_' || kind AS kind, COUNT(*) AS n, SUM(CASE WHEN text LIKE 'Passed.%' THEN 1 ELSE 0 END) AS passed
       FROM task_messages WHERE kind IN ('review','fix_request') GROUP BY to_who, kind`,
  ).catch(() => []);
  const out = new Map<string, Stats>();
  for (const r of rows) {
    const st = out.get(r.who) ?? { handovers: 0, reviewsGiven: 0, passes: 0, fixes: 0, questions: 0 };
    const n = Number(r.n);
    if (r.kind === "handover") st.handovers += n;
    else if (r.kind === "review") st.reviewsGiven += n;
    else if (r.kind === "question") st.questions += n;
    else if (r.kind === "got_review") st.passes += Number(r.passed);
    else if (r.kind === "got_fix_request") st.fixes += n;
    out.set(r.who, st);
  }
  return out;
}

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
  const stats = await staffStats();
  const lessons = await allLessons().catch(() => new Map());
  const evalRun = latestRun();
  const suggested = await suggestedLessons().catch(() => new Map<string, { text: string; times: number }[]>());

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
      <p className="mb-6 max-w-3xl rounded-md bg-paper-2 px-3 py-2 text-sm text-ink-2">
        <b>Quality checks.</b>{" "}
        {evalRun
          ? <>{evalRun.mock ? "[MOCK] " : ""}Last run {evalRun.at.slice(0, 16).replace("T", " ")}: {evalRun.results.filter((r) => r.pass).length} of {evalRun.results.length} sample jobs passed
              {evalRun.results.some((r) => !r.pass) ? ` (failed: ${evalRun.results.filter((r) => !r.pass).map((r) => r.id).join(", ")})` : ""}.</>
          : "Not run yet."}{" "}
        Run <code>npm run eval</code> after changing a prompt, a playbook, a lesson or a model, and compare. Sample jobs: <code>config/evals/cases.json</code>.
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
                    {(() => {
                      const st = stats.get(s.id);
                      if (!st) return <p className="mt-2 text-xs text-ink-3">No recorded work yet.</p>;
                      return (
                        <dl className="mt-2 grid grid-cols-5 gap-1 text-center text-[11px]">
                          {([["Hand-overs", st.handovers], ["Passed review", st.passes], ["Fixes asked", st.fixes], ["Reviews done", st.reviewsGiven], ["Questions", st.questions]] as const).map(([k, v]) => (
                            <div key={k} className="min-w-0 rounded bg-paper-2 px-1 py-1.5">
                              <dd className="text-sm font-bold">{v}</dd>
                              <dt className="truncate text-ink-3">{k}</dt>
                            </div>
                          ))}
                        </dl>
                      );
                    })()}
                    <p className="mt-1 text-xs text-ink-3">{s.active ? `Works through the ${s.agentLabel} agent (${s.provider}${s.model ? ` · ${s.model}` : ""}).` : "No agent yet."}</p>
                    {s.active && (
                      <details className="mt-2 rounded-md bg-paper-2 px-3 py-2 text-sm">
                        <summary className="cursor-pointer font-semibold">Lessons ({lessons.get(s.id)?.length ?? 0}) and teach</summary>
                        <p className="mt-1 text-xs text-ink-3">Given word for word on every job, with the {s.deptName} playbook. The model is not retrained; it is told.</p>
                        <ul className="mt-2 space-y-1">
                          {(lessons.get(s.id) ?? []).map((l: { id: number; text: string; at: string }) => (
                            <li key={l.id} className="flex items-start justify-between gap-2">
                              <span className="min-w-0">{l.text} <span className="text-xs text-ink-3">({l.at.slice(0, 10)})</span></span>
                              <ActionForm action={retireLessonAction} submit="Retire" variant="ghost" className="shrink-0" confirm="Retire this lesson? It stays in the history.">
                                <input type="hidden" name="lesson" value={l.id} />
                              </ActionForm>
                            </li>
                          ))}
                        </ul>
                        {(suggested.get(s.id) ?? []).length > 0 && (
                          <div className="mt-2">
                            <div className="text-xs font-semibold text-ink-2">Suggested from reviews of their work (nothing is learned until you press Teach)</div>
                            <ul className="mt-1 space-y-1">
                              {(suggested.get(s.id) ?? []).map((g) => (
                                <li key={g.text} className="flex items-start justify-between gap-2">
                                  <span className="min-w-0 text-ink-2">{g.text} <span className="text-xs text-ink-3">({g.times}x)</span></span>
                                  <ActionForm action={teachAction} submit="Teach this" variant="ghost" className="shrink-0">
                                    <input type="hidden" name="employee" value={s.id} />
                                    <input type="hidden" name="text" value={`Avoid this problem reviewers found in your work: ${g.text}`.slice(0, 600)} />
                                  </ActionForm>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <ActionForm action={teachAction} submit="Teach" variant="ghost" resetOnOk className="mt-2 space-y-2">
                          <input type="hidden" name="employee" value={s.id} />
                          <VoiceNote name="text" rows={2} placeholder="A lesson for every job from now on" />
                        </ActionForm>
                      </details>
                    )}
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
