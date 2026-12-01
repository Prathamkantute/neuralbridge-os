import Link from "next/link";
import { ProjectHeader, loadProject } from "@/components/ProjectHeader";
import { ActionForm } from "@/components/ActionForm";
import { Badge, Card, Empty, Facts, formatDate, formatDay } from "@/components/ui";
import { Money } from "@/components/business-ui";
import { gateStatus, listGateApprovals } from "@/lib/workspace";
import { lastClearedGate, nextGate } from "@/lib/gates";
import { listEntries } from "@/lib/register";
import { CHANGE_ID, LOST, finalStage, projectWorkflow, stageById, stageIndex, type ItemStatus } from "@/lib/workflow";
import { listBills } from "@/lib/billing/billing";
import { followupBucket, listFollowups } from "@/lib/followups";
import { today } from "@/lib/db";
import { formatINR } from "@/lib/billing/money";
import {
  addFollowupAction,
  approveGateAction,
  withdrawGateAction,
  completeFollowupAction,
  moveStageAction,
  tickItemAction,
  updateDealAction,
} from "@/app/actions";

function whereLink(item: ItemStatus, projectId: string, clientId: string): { href: string; label: string } | null {
  switch (item.where) {
    case "client": return { href: `/clients/${clientId}`, label: "Open client" };
    case "register": return { href: `/projects/${projectId}/register`, label: "Open register" };
    case "documents": return { href: `/projects/${projectId}/documents`, label: "Open documents" };
    case "gates": return { href: "#gates", label: "Record gate" };
    case "billing": return { href: `/projects/${projectId}/billing`, label: "Open quotes & invoices" };
    case "files": return { href: `/projects/${projectId}/files`, label: "Open files" };
    default: return null;
  }
}

export default async function ProjectOverview({ params }: PageProps<"/projects/[id]">) {
  const { id } = await params;
  const project = await loadProject(id);
  const wf = await projectWorkflow(id);
  const { workflow, current, status, history } = wf;
  const approvals = await listGateApprovals(id);
  const gates = gateStatus(approvals);
  const lastCleared = lastClearedGate(approvals.map((a) => a.gate));
  const upcoming = nextGate(approvals.map((a) => a.gate));
  const entries = (await listEntries(id)).filter((e) => e.status === "active");
  const bills = await listBills({ projectId: id });
  const followups = await listFollowups({ projectId: id, open: true });

  const isChange = current?.id === CHANGE_ID;
  const finished = finalStage(workflow);
  const isDone = current?.id === finished.id;
  // A project reopened for a change sits after the normal stages; the stepper shows them all done.
  const ci = isChange ? workflow.stages.length - 1 : stageIndex(workflow, current?.id ?? null);
  const nextStage = isChange ? finished : ci >= 0 && ci < workflow.stages.length - 1 ? workflow.stages[ci + 1] : null;
  const isLost = current?.id === LOST.id;
  const lastLost = isLost ? history[0] : null;
  // A delivered project is reopened through "Change or fix", never moved back stage by stage.
  const earlier = !isChange && !isDone && ci > 0 ? workflow.stages.slice(0, ci) : [];
  const gateOpen = status?.requiredOpen.some((i) => i.isGate) ?? false;

  const invoices = bills.filter((b) => b.kind === "invoice" && b.status === "issued");
  const acceptedQuotes = bills.filter((b) => b.kind === "quote" && b.status === "accepted");
  const invoiced = invoices.reduce((s, b) => s + b.total_paise, 0);
  const received = invoices.reduce((s, b) => s + Number(b.received_paise) + Number(b.tds_paise_sum), 0);
  const outstanding = invoices.reduce((s, b) => s + Math.max(0, b.balance_paise), 0);

  return (
    <>
      <ProjectHeader project={project} active="overview" />
      {project.summary && <p className="-mt-2 mb-5 max-w-3xl text-sm text-ink-2">{project.summary}</p>}

      {/* Stage stepper */}
      <div className="card mb-6 py-4">
        <div className="stepper">
          {workflow.stages.map((s, i) => (
            <div key={s.id} className="step" data-state={isLost ? "todo" : isChange ? "done" : i < ci ? "done" : i === ci ? "current" : "todo"}>
              <i />
              <span className="truncate">{s.name}</span>
            </div>
          ))}
        </div>
        {isChange && (
          <p className="mt-3 rounded-lg bg-info-bg px-3 py-2 text-sm text-info">
            Delivered, and reopened for a change or fix on {formatDay(history[0]?.moved_at)}{history[0]?.note ? `: ${history[0].note}` : "."}
          </p>
        )}
        {isLost && (
          <p className="mt-3 rounded-lg bg-bad-bg px-3 py-2 text-sm text-bad">
            Marked lost or stopped on {formatDay(lastLost?.moved_at)}{lastLost?.note ? `: ${lastLost.note}` : "."}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          {!current && (
            <Card title="Set this project's stage" sub="Older projects have no stage yet. Pick where it is now. This is recorded once, then the project moves stage by stage.">
              <ActionForm action={moveStageAction} submit="Set stage">
                <input type="hidden" name="project_id" value={project.id} />
                <input type="hidden" name="kind" value="start" />
                <select name="to" className="field max-w-xs" defaultValue="lead">
                  {workflow.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <input name="note" className="field" placeholder="Why this stage (optional), e.g. contract already in draft" />
              </ActionForm>
            </Card>
          )}

          {current && !isLost && !isDone && status && (
            <Card
              title={`${current.name}: checklist`}
              sub={current.goal}
              action={<span className="text-xs text-ink-3 tnum">{status.items.filter((i) => i.done).length} of {status.items.length} done</span>}
            >
              {status.next && (
                <div className="mb-4 rounded-lg border border-butter bg-butter/15 px-4 py-3">
                  <div className="text-[11px] font-semibold tracking-wide text-warn uppercase">Next step</div>
                  <div className="mt-0.5 text-sm font-medium">{status.next.text}</div>
                  {status.next.detail && <div className="mt-0.5 text-xs text-ink-2">{status.next.detail}</div>}
                </div>
              )}
              {status.ready && nextStage && (
                <div className="mb-4 rounded-lg border border-ok/30 bg-ok-bg px-4 py-3 text-sm text-ok">
                  Every required item is done. You can move this project to <b>{nextStage.name}</b>.
                </div>
              )}
              {status.items.length === 0 ? (
                <Empty>No checklist for this stage.</Empty>
              ) : (
                <ul className="divide-y divide-line">
                  {status.items.map((item) => {
                    const link = whereLink(item, project.id, project.client_id);
                    return (
                      <li key={item.id} className="flex flex-wrap items-start gap-3 py-3">
                        <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${item.done ? "bg-ok text-white" : "border-2 border-line"}`} aria-label={item.done ? "Done" : "Not done"}>
                          {item.done ? "✓" : ""}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className={`text-sm ${item.done ? "text-ink-2" : "font-medium"}`}>
                            {item.text}
                            {!item.required && <span className="ml-2 text-xs font-normal text-ink-3">(optional)</span>}
                          </div>
                          <div className="mt-0.5 text-xs text-ink-3">
                            {item.auto ? "Checked by the app from your records." : "You tick this."}
                            {item.detail ? ` ${item.detail}` : ""}
                          </div>
                        </div>
                        <div className="shrink-0">
                          {item.check === "manual" ? (
                            <ActionForm action={tickItemAction} submit={item.done ? "Undo" : "Mark done"} variant="ghost" className="flex items-center gap-2">
                              <input type="hidden" name="project_id" value={project.id} />
                              <input type="hidden" name="stage" value={current.id} />
                              <input type="hidden" name="item" value={item.id} />
                              <input type="hidden" name="done" value={item.done ? "0" : "1"} />
                            </ActionForm>
                          ) : !item.done && link ? (
                            <Link href={link.href} className="btn btn-ghost btn-sm">{link.label}</Link>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {nextStage && (
                <div className="mt-5 flex flex-wrap items-start gap-3 border-t border-line pt-4">
                  {status.ready ? (
                    <ActionForm action={moveStageAction} submit={`Move to ${nextStage.name}`} variant="terra" confirm={`Move this project to ${nextStage.name}?`}>
                      <input type="hidden" name="project_id" value={project.id} />
                      <input type="hidden" name="kind" value="advance" />
                      <input type="hidden" name="to" value={nextStage.id} />
                    </ActionForm>
                  ) : (
                    <details className="min-w-0 flex-1">
                      <summary className="cursor-pointer text-sm font-semibold text-ink-2">Move on without finishing{gateOpen ? " (not possible: a gate is open)" : ""}</summary>
                      {gateOpen ? (
                        <p className="mt-2 text-xs text-ink-3">A gate needs a written approval from a named person at the client. Record it in Delivery gates below.</p>
                      ) : (
                        <ActionForm action={moveStageAction} submit={`Skip to ${nextStage.name}`} variant="ghost" className="mt-3 space-y-3" confirm="The skipped items and your reason are kept permanently. Continue?">
                          <input type="hidden" name="project_id" value={project.id} />
                          <input type="hidden" name="kind" value="skip" />
                          <input type="hidden" name="to" value={nextStage.id} />
                          <textarea name="note" rows={2} required className="field" placeholder="Why it is safe to move on with items open (at least 20 characters)" />
                        </ActionForm>
                      )}
                    </details>
                  )}
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                {earlier.length > 0 && (
                  <details>
                    <summary className="cursor-pointer text-ink-3 hover:text-ink">Go back a stage</summary>
                    <ActionForm action={moveStageAction} submit="Go back" variant="ghost" className="mt-3 w-72 max-w-full space-y-2">
                      <input type="hidden" name="project_id" value={project.id} />
                      <input type="hidden" name="kind" value="back" />
                      <select name="to" className="field">
                        {earlier.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                      <input name="note" required className="field" placeholder="Why" />
                    </ActionForm>
                  </details>
                )}
                {nextStage && !isChange && (
                  <details>
                    <summary className="cursor-pointer text-ink-3 hover:text-bad">Mark as lost or stopped</summary>
                    <ActionForm action={moveStageAction} submit="Mark lost" variant="ghost" className="mt-3 w-72 max-w-full space-y-2" confirm="Mark this project as lost or stopped?">
                      <input type="hidden" name="project_id" value={project.id} />
                      <input type="hidden" name="kind" value="lost" />
                      <input name="note" required className="field" placeholder="Why (helps you learn from lost deals)" />
                    </ActionForm>
                  </details>
                )}
              </div>
            </Card>
          )}

          {isDone && workflow.after_delivery && (
            <Card title="Reopen for a change or a fix" sub="When the client asks for a change or reports a problem with delivered work. The project moves to the Change or fix stage with its own checklist, then back to Completed. Every reopening is kept in the stage history.">
              <ActionForm action={moveStageAction} submit="Reopen for a change or fix" confirm="Reopen this delivered project?">
                <input type="hidden" name="project_id" value={project.id} />
                <input type="hidden" name="kind" value="change" />
                <textarea name="note" rows={2} required className="field" placeholder="What the client asked for or reported, who said it and when" />
              </ActionForm>
            </Card>
          )}

          {isLost && (
            <Card title="Reopen" sub="If the client comes back, reopen at the right stage. The lost record stays in the history.">
              <ActionForm action={moveStageAction} submit="Reopen">
                <input type="hidden" name="project_id" value={project.id} />
                <input type="hidden" name="kind" value="reopen" />
                <select name="to" className="field max-w-xs">
                  {workflow.stages.slice(0, -1).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <input name="note" required className="field" placeholder="Why it is back on" />
              </ActionForm>
            </Card>
          )}

          <details id="gates" className="card scroll-mt-20" open={!(isDone || isChange)}>
            <summary className="mb-4 cursor-pointer list-none">
              <h2 className="card-title">Delivery gates{(isDone || isChange) && approvals.length === 0 ? " (none recorded for this project)" : ""}</h2>
              <p className="card-sub mt-0.5">Nothing crosses a gate without a written, dated approval from a named person at the client. Gates are cleared in order and can never be skipped.</p>
            </summary>
            <ol className="grid gap-2 md:grid-cols-2">
              {gates.map((g) => (
                <li key={g.id} className={`rounded-lg border p-3 ${g.approval ? "border-ok/30 bg-ok-bg/50" : g.id === upcoming?.id ? "border-butter bg-butter/10" : "border-line"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold">{g.id} · {g.name}</div>
                    {g.approval ? <Badge tone="ok">Cleared</Badge> : g.id === upcoming?.id ? <Badge tone="warn">Next</Badge> : <Badge>Locked</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-ink-2">{g.exit}</p>
                  {g.approval && (
                    <p className="mt-1.5 text-[11px] text-ink-3">{g.approval.approver}, {formatDay(g.approval.approved_at)}. Evidence: {g.approval.evidence}</p>
                  )}
                </li>
              ))}
            </ol>
            {lastCleared && (
              <details className="mt-4 rounded-lg border border-line p-3">
                <summary className="cursor-pointer text-sm font-semibold">Withdraw {lastCleared.id} (recorded by mistake)</summary>
                <ActionForm action={withdrawGateAction} submit={`Withdraw ${lastCleared.id}`} variant="ghost" className="mt-3 space-y-3" confirm={`Withdraw ${lastCleared.id}? The approval and this withdrawal both stay in the history.`}>
                  <input type="hidden" name="project_id" value={project.id} />
                  <input type="hidden" name="gate" value={lastCleared.id} />
                  <input name="reason" required minLength={10} className="field" placeholder="Why, e.g. recorded by mistake; the client has not accepted this yet" />
                </ActionForm>
              </details>
            )}
            {upcoming && (
              <details className="mt-4 rounded-lg border border-line p-3">
                <summary className="cursor-pointer text-sm font-semibold">Record {upcoming.id} approval</summary>
                <ActionForm action={approveGateAction} submit={`Record ${upcoming.id}`} className="mt-3 space-y-3" confirm={`Record ${upcoming.id} as cleared? This cannot be undone.`}>
                  <input type="hidden" name="project_id" value={project.id} />
                  <input type="hidden" name="gate" value={upcoming.id} />
                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <label className="label" htmlFor="approver">Client approver (name and role)</label>
                      <input id="approver" name="approver" required className="field" />
                    </div>
                    <div>
                      <label className="label" htmlFor="evidence">Written evidence</label>
                      <input id="evidence" name="evidence" required className="field" placeholder="e.g. Signed SOW v3 by email, 12 Oct" />
                    </div>
                  </div>
                </ActionForm>
              </details>
            )}
          </details>

          <details className="card">
            <summary className="cursor-pointer card-title">Stage history ({history.length})</summary>
            <ul className="mt-3 space-y-2 text-sm">
              {history.map((h) => (
                <li key={h.id} className="flex flex-wrap gap-x-2">
                  <span className="text-ink-3">{formatDate(h.moved_at)}</span>
                  <span className="font-medium">
                    {h.kind === "start" ? "Started at" : h.kind === "change" ? "Reopened for a change or fix" : h.kind === "lost" ? "Marked lost" : h.kind === "reopen" ? "Reopened at" : h.kind === "back" ? "Moved back to" : h.kind === "skip" ? "Skipped to" : "Moved to"}{" "}
                    {h.kind !== "lost" && h.kind !== "change" && (stageById(workflow, h.to_stage)?.name ?? h.to_stage)}
                  </span>
                  <span className="text-ink-3">by {h.moved_by}</span>
                  {h.note && <span className="w-full text-xs text-ink-2">{h.note}</span>}
                </li>
              ))}
            </ul>
          </details>
        </div>

        <div className="space-y-6">
          <Card title="Deal" sub="Your own estimates for the pipeline. Never used in client documents.">
            <Facts
              rows={[
                ["Estimated value", <Money key="v" paise={project.estimated_value_paise} />],
                ["Expected to close", project.expected_close ? formatDay(project.expected_close) : "—"],
                ["Lead source", project.lead_source || "—"],
              ]}
            />
            <details className="mt-3">
              <summary className="cursor-pointer text-xs font-semibold text-terra">Edit</summary>
              <ActionForm action={updateDealAction} submit="Save" className="mt-3 space-y-2">
                <input type="hidden" name="project_id" value={project.id} />
                <input name="estimate" inputMode="decimal" className="field" defaultValue={project.estimated_value_paise != null ? (project.estimated_value_paise / 100).toString() : ""} placeholder="Value in ₹ (empty = unknown)" />
                <input name="expected_close" type="date" className="field" defaultValue={project.expected_close ?? ""} />
                <input name="source" className="field" defaultValue={project.lead_source ?? ""} placeholder="Lead source" />
              </ActionForm>
            </details>
          </Card>

          <Card title="Money" action={<Link href={`/projects/${project.id}/billing`} className="text-xs font-semibold text-terra">Quotes & invoices</Link>}>
            <Facts
              rows={[
                ["Accepted quotes", acceptedQuotes.length ? formatINR(acceptedQuotes.reduce((s, b) => s + b.total_paise, 0)) : "—"],
                ["Invoiced", invoiced ? formatINR(invoiced) : "—"],
                ["Received (incl. TDS)", received ? formatINR(received) : "—"],
                ["Outstanding", <span key="o" className={outstanding ? "text-bad" : ""}>{outstanding ? formatINR(outstanding) : "—"}</span>],
              ]}
            />
          </Card>

          <Card title="Follow-ups" sub={followups.length ? undefined : "Nothing scheduled."}>
            {followups.length > 0 && (
              <ul className="mb-4 space-y-2">
                {followups.map((f) => {
                  const b = followupBucket(f.due_on);
                  return (
                    <li key={f.id} className="rounded-lg border border-line p-2.5 text-sm">
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0">{f.text}</span>
                        <Badge tone={b === "overdue" ? "bad" : b === "today" ? "warn" : "info"}>{b === "today" ? "Today" : formatDay(f.due_on)}</Badge>
                      </div>
                      <ActionForm action={completeFollowupAction} submit="Done" variant="ghost" className="mt-2 flex items-center gap-2">
                        <input type="hidden" name="followup_id" value={f.id} />
                      </ActionForm>
                    </li>
                  );
                })}
              </ul>
            )}
            <ActionForm action={addFollowupAction} submit="Add follow-up" variant="ghost" resetOnOk className="space-y-2">
              <input type="hidden" name="project_id" value={project.id} />
              <input name="text" required className="field" placeholder="e.g. Chase signed SOW" />
              <input name="due_on" type="date" required className="field" defaultValue={today()} />
            </ActionForm>
          </Card>

          <Card title="Open items in the register" action={<Link href={`/projects/${project.id}/register`} className="text-xs font-semibold text-terra">Register</Link>}>
            <Facts
              rows={[
                ["Open decisions (client)", entries.filter((e) => e.type === "OD").length],
                ["Dependencies owed", entries.filter((e) => e.type === "DEP").length],
                ["Open risks", entries.filter((e) => e.type === "RISK").length],
                ["Assumptions", entries.filter((e) => e.type === "AS").length],
              ]}
            />
          </Card>
        </div>
      </div>
    </>
  );
}
