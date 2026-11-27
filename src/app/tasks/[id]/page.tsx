import Link from "next/link";
import { notFound } from "next/navigation";
import { getProject } from "@/lib/workspace";
import { getTask, listMessages, parsePlan, readStepOutput, type TaskMessage } from "@/lib/tasks/tasks";
import { MAX_REVIEWS } from "@/lib/tasks/office";
import { hqData } from "@/lib/org-store";
import { listRuns } from "@/lib/llm/run";
import { ActionForm } from "@/components/ActionForm";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Badge, Markdown, PageTitle, StatusBadge, formatDate } from "@/components/ui";
import {
  answerQuestionsAction, approvePlanAction, approveResultAction, cancelTaskAction, decideAction, replanAction, requestChangesAction, resumeTaskAction,
  addNoteAction, teachAction,
} from "@/app/actions";
import { VoiceNote } from "@/components/VoiceNote";
import { AgentFloor } from "@/components/AgentFloor";
import { floorAgents } from "@/lib/floor-meta";
import { isMockMode } from "@/lib/llm/config";

const KIND_WORDS: Record<TaskMessage["kind"], string> = {
  brief: "Brief", plan: "Plan", question: "Question", answer: "Answer", handover: "Hand-over", review: "Review", fix_request: "Fix request",
  escalation: "Needs you", decision: "Your decision", result: "Ready for you", change_request: "Changes wanted", approval: "Approved", meeting: "Boardroom", note: "Your note",
};

export default async function TaskPage({ params }: PageProps<"/tasks/[id]">) {
  const { id } = await params;
  const task = await getTask(id);
  if (!task) notFound();
  const project = (await getProject(task.project_id))!;
  const plan = parsePlan(task);
  const runs = await listRuns({ taskId: id });
  const messages = await listMessages(id);
  const staff = await hqData().then((d) => d.staff).catch(() => []);
  const who = (sid: string | null | undefined) => (sid === "you" ? "You" : sid === "team" ? "The team" : staff.find((s) => s.id === sid)?.title ?? sid ?? "");
  const colourOf = (sid: string | null | undefined) => staff.find((s) => s.id === sid)?.color;
  const busy = task.status === "planning" || task.status === "running";
  const totalCost = runs.reduce((s, r) => s + (r.cost_usd ?? 0), 0);
  const unpriced = runs.filter((r) => r.status === "done" && r.cost_usd == null).length;
  const lastQuestion = [...messages].reverse().find((m) => m.kind === "question");
  const result = [...messages].reverse().find((m) => m.kind === "result");
  const noteOpen = ["planning", "plan_failed", "needs_answers", "awaiting_approval", "running", "needs_you", "interrupted"].includes(task.status);
  // Everyone who worked on or reviewed this task can be taught a lesson from it.
  const teamOnTask = [...new Set((plan?.steps ?? []).flatMap((st) => [st.employee, st.reviewer]).filter((x): x is string => !!x))];

  return (
    <>
      <PageTitle
        kicker={<Link href={`/projects/${project.id}/tasks`} className="hover:text-ink">{project.client_name} / {project.name} / tasks</Link>}
        title={task.title}
      >
        <StatusBadge status={task.status} />
      </PageTitle>
      <AutoRefresh active={busy} label={task.status === "planning" ? "The manager is planning." : `The team is working on step ${task.current_step}.`} />

      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <section className="card">
            <h2 className="mb-2 text-lg font-semibold">Your brief</h2>
            <p className="whitespace-pre-wrap text-sm text-ink-2">{task.instruction}</p>
          </section>

          {task.error && <p className="rounded-md bg-bad-bg px-4 py-3 text-sm text-bad">{task.error}</p>}

          {plan && (
            <section className="card">
              <h2 className="mb-1 text-lg font-semibold">Plan</h2>
              <p className="mb-1 text-sm text-ink-2">{plan.summary}</p>
              {plan.office && (
                <p className="mb-3 text-xs text-ink-3">
                  Made by {who(messages.find((m) => m.kind === "plan")?.from_who)}. {plan.client_facing !== false ? "A client will see the result, so it comes to you to test." : "Internal work: the senior reviewer approves it."}
                </p>
              )}
              <ol className="space-y-4">
                {plan.steps.map((s, i) => {
                  const st = plan.stepState[i];
                  const out = readStepOutput(st);
                  return (
                    <li key={i} className="rounded-md border border-line p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 font-semibold">
                          {i + 1}. {s.title}{" "}
                          {s.employee ? (
                            <span className="ml-1 inline-flex items-center gap-1 text-xs font-medium text-ink-2">
                              <i className="inline-block h-2 w-2 rounded-full" style={{ background: colourOf(s.employee) }} aria-hidden />
                              {who(s.employee)}
                            </span>
                          ) : <Badge>{s.agent}</Badge>}
                        </div>
                        <StatusBadge status={st?.status ?? "pending"} />
                      </div>
                      {s.reviewer && <p className="mt-1 text-xs text-ink-3">Reviewed by {who(s.reviewer)}{st?.round ? ` · review ${Math.min(st.round, MAX_REVIEWS)} of at most ${MAX_REVIEWS}` : ""}</p>}
                      <p className="mt-2 whitespace-pre-wrap text-sm text-ink-2">{s.instruction}</p>
                      {s.done_when && s.done_when.length > 0 && (
                        <div className="mt-2 text-xs">
                          <div className="font-semibold text-ink-2">Done when</div>
                          <ul className="list-disc pl-5 text-ink-2">{s.done_when.map((d, k) => <li key={k}>{d}</li>)}</ul>
                        </div>
                      )}
                      {s.uses.length > 0 && <p className="mt-1 text-xs text-ink-3">Uses the output of step {s.uses.join(", ")}</p>}
                      {st?.reviews && st.reviews.length > 0 && (
                        <ul className="mt-2 space-y-1 text-xs">
                          {st.reviews.map((r) => (
                            <li key={r.round} className={r.error || r.blocking ? "text-bad" : "text-ok"}>
                              Review {r.round}: {r.error ? `could not be done (${r.error})` : r.blocking ? `${r.blocking} problem(s) to fix` : "passed"}
                              {r.warnings ? `, ${r.warnings} note(s)` : ""}. <span className="text-ink-2">{r.summary}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {st?.error && <p className="mt-2 text-sm text-bad">{st.error}</p>}
                      {out && (
                        <details className="mt-3" open={i === plan.steps.length - 1 && task.status === "ready_for_you"}>
                          <summary className="cursor-pointer text-sm font-semibold text-terra">Latest work</summary>
                          <div className="mt-2 rounded bg-paper p-3"><Markdown text={out} /></div>
                          <p className="mt-1 break-all text-[11px] text-ink-3">Saved at {st?.outputPath}</p>
                        </details>
                      )}
                    </li>
                  );
                })}
              </ol>
              {plan.final && (
                <p className={`mt-4 rounded-md px-3 py-2 text-sm ${plan.final.status === "pass" ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn"}`}>
                  Senior review of the whole result: {plan.final.status === "pass" ? "passed" : plan.final.status === "blocking" ? `${plan.final.blocking} problem(s)` : "not done"}. {plan.final.summary}
                </p>
              )}
            </section>
          )}

          <section className="card">
            <h2 className="mb-3 text-lg font-semibold">Office conversation</h2>
            {messages.length === 0 ? (
              <p className="text-sm text-ink-3">Nothing yet.</p>
            ) : (
              <ol className="space-y-3">
                {messages.map((m) => (
                  <li key={m.id} className={`rounded-md border p-3 text-sm ${m.to_who === "you" ? "border-butter bg-butter/10" : "border-line"}`}>
                    <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
                      <span className="font-semibold text-ink">{who(m.from_who)}</span>
                      <span aria-hidden>→</span>
                      <span>{who(m.to_who)}</span>
                      <Badge tone={m.kind === "escalation" || m.kind === "fix_request" ? "warn" : m.kind === "approval" ? "ok" : "info"}>{KIND_WORDS[m.kind] ?? m.kind}</Badge>
                      {m.step != null && <span>step {m.step}</span>}
                      <span className="ml-auto">{formatDate(m.at)}</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-ink-2">{m.text}</p>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <details className="card" open={busy}>
            <summary className="cursor-pointer text-lg font-semibold">Live floor for this task</summary>
            <div className="mt-4">
              <AgentFloor agents={floorAgents()} task={task.id} mock={isMockMode()} title={`Agent Floor: ${task.title}`} />
            </div>
          </details>
        </div>

        <aside className="min-w-0 space-y-6">
          {task.status === "needs_answers" && (
            <section className="card border-butter">
              <h2 className="mb-2 text-lg font-semibold">The manager has questions</h2>
              <p className="mb-2 whitespace-pre-wrap text-sm text-ink-2">{lastQuestion?.text}</p>
              <p className="mb-3 text-xs text-ink-3">Client facts belong in the register; you can also answer here. The manager plans again with your answers.</p>
              <ActionForm action={answerQuestionsAction} submit="Send answers" variant="terra">
                <input type="hidden" name="task_id" value={task.id} />
                <textarea name="answers" rows={6} className="field" required placeholder="1. ...&#10;2. ..." />
              </ActionForm>
            </section>
          )}

          {task.status === "needs_you" && (
            <section className="card border-butter">
              <h2 className="mb-2 text-lg font-semibold">Your decision</h2>
              <p className="mb-3 text-sm text-ink-2">{task.error}</p>
              <ActionForm action={decideAction} submit="Send decision" variant="terra">
                <input type="hidden" name="task_id" value={task.id} />
                <fieldset className="space-y-1 text-sm">
                  <label className="flex gap-2"><input type="radio" name="decision" value="rework" defaultChecked /> Send it back with my guidance</label>
                  <label className="flex gap-2"><input type="radio" name="decision" value="accept" /> Accept it as it is</label>
                  <label className="flex gap-2"><input type="radio" name="decision" value="cancel" /> Cancel the task</label>
                </fieldset>
                <textarea name="note" rows={4} className="field" placeholder="What should change (needed to send it back)" />
              </ActionForm>
            </section>
          )}

          {task.status === "ready_for_you" && (
            <section className="card border-butter">
              <h2 className="mb-2 text-lg font-semibold">Ready for your test</h2>
              <p className="mb-3 text-sm text-ink-2">{result?.text}</p>
              <ActionForm action={approveResultAction} submit="Approve" variant="terra">
                <input type="hidden" name="task_id" value={task.id} />
                <input name="note" className="field" placeholder="Note (optional)" />
              </ActionForm>
              <div className="my-4 border-t border-line" />
              <ActionForm action={requestChangesAction} submit="Ask for changes" variant="ghost">
                <input type="hidden" name="task_id" value={task.id} />
                <textarea name="note" rows={4} className="field" required placeholder="What should change" />
              </ActionForm>
            </section>
          )}

          {task.status === "awaiting_approval" && plan && plan.steps.length > 0 && (
            <section className="card">
              <h2 className="mb-2 text-lg font-semibold">Approve the plan</h2>
              <p className="mb-3 text-sm text-ink-2">An older plan made before the office. Approving starts it.</p>
              <ActionForm action={approvePlanAction} submit="Approve and run" variant="terra">
                <input type="hidden" name="task_id" value={task.id} />
              </ActionForm>
            </section>
          )}
          {(task.status === "failed" || task.status === "interrupted") && (
            <section className="card">
              <h2 className="mb-2 text-lg font-semibold">Resume</h2>
              <p className="mb-3 text-sm text-ink-2">Continues from the failed step. Finished steps are kept.</p>
              <ActionForm action={resumeTaskAction} submit="Resume">
                <input type="hidden" name="task_id" value={task.id} />
              </ActionForm>
            </section>
          )}
          {["plan_failed", "done", "failed", "interrupted", "cancelled"].includes(task.status) && (
            <section className="card">
              <h2 className="mb-2 text-lg font-semibold">Plan again</h2>
              <ActionForm action={replanAction} submit="Plan again" variant="ghost">
                <input type="hidden" name="task_id" value={task.id} />
                <textarea name="instruction" rows={5} className="field" defaultValue={task.instruction} />
              </ActionForm>
            </section>
          )}
          {task.status !== "cancelled" && task.status !== "done" && (
            <ActionForm
              action={cancelTaskAction}
              submit={busy ? "Stop task" : "Cancel task"}
              variant="ghost"
              confirm={busy ? "Stop this task? The call already under way finishes, then nothing else runs. Plan again restarts it." : undefined}
            >
              <input type="hidden" name="task_id" value={task.id} />
            </ActionForm>
          )}
          {noteOpen && (
            <section className="card">
              <h2 className="mb-1 text-lg font-semibold">Add a note or an idea</h2>
              <p className="mb-3 text-sm text-ink-2">The plan, every next step and every review will follow it. Newer notes win over the brief.</p>
              <ActionForm action={addNoteAction} submit="Send the note" variant="ghost" resetOnOk>
                <input type="hidden" name="task_id" value={task.id} />
                <VoiceNote name="text" placeholder="e.g. Use the client's blue logo, not the old one" />
              </ActionForm>
            </section>
          )}
          {teamOnTask.length > 0 && (
            <section className="card">
              <h2 className="mb-1 text-lg font-semibold">Teach a lesson</h2>
              <p className="mb-3 text-sm text-ink-2">The employee follows it on every job from now on, not just this one. See and retire lessons on the Company page.</p>
              <ActionForm action={teachAction} submit="Teach" variant="ghost" resetOnOk>
                <input type="hidden" name="task_id" value={task.id} />
                <select name="employee" className="field" required defaultValue="">
                  <option value="" disabled>Who should learn this?</option>
                  {teamOnTask.map((id) => <option key={id} value={id}>{who(id)}</option>)}
                </select>
                <VoiceNote name="text" placeholder="e.g. Always list exclusions in a scope document" />
              </ActionForm>
            </section>
          )}
          <section className="card text-sm">
            <h2 className="mb-2 text-lg font-semibold">Agent runs</h2>
            <ul className="space-y-2">
              {runs.map((r) => (
                <li key={r.id} className="text-xs">
                  <div className="flex items-center justify-between"><span className="font-semibold">{r.step_index ? `Step ${r.step_index}: ` : ""}{r.agent}</span><StatusBadge status={r.status} /></div>
                  <div className="text-ink-3">
                    {r.provider}{r.model ? ` / ${r.model}` : ""} / {r.duration_ms ? `${Math.round(r.duration_ms / 1000)}s` : ""}
                    {r.tokens_in != null && ` / ${r.tokens_in} in, ${r.tokens_out} out`}
                  </div>
                  <div className="text-ink-3">{formatDate(r.created_at)}</div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-3">
              Cost: ${totalCost.toFixed(4)}{unpriced ? ` plus ${unpriced} run(s) with no price set` : ""}.
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}
