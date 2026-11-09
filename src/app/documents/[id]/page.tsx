import Link from "next/link";
import { notFound } from "next/navigation";
import { getProject } from "@/lib/workspace";
import { getDocument, listVersions, parseReport, readVersion } from "@/lib/docs/documents";
import { ActionForm } from "@/components/ActionForm";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Badge, Markdown, PageTitle, StatusBadge, formatDate } from "@/components/ui";
import { approveVersionAction, recheckAction, regenerateAction, rejectVersionAction, saveEditAction } from "@/app/actions";
import { operator } from "@/lib/audit";

export default async function DocumentPage({ params, searchParams }: PageProps<"/documents/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const doc = await getDocument(id);
  if (!doc) notFound();
  const project = (await getProject(doc.project_id))!;
  const versions = await listVersions(id);
  const wanted = Number(sp.v);
  const v = versions.find((x) => x.version === wanted) ?? versions[0];
  const isLatest = v.id === versions[0].id;
  const { content, source } = readVersion(v);
  const report = parseReport(v);
  const busy = versions.some((x) => x.status === "generating" || x.status === "checking");
  const registerChanged = report && report.registerVersion !== project.register_version;
  const noBlocking = Boolean(report && !registerChanged && report.counts.blocking === 0 && report.aiCheck.ran);
  const clientReady = noBlocking && report!.counts.pending === 0;

  const groups = report
    ? (["blocking", "pending", "warning"] as const).map((sev) => ({ sev, items: report.issues.filter((i) => i.severity === sev) }))
    : [];

  return (
    <>
      <PageTitle
        kicker={<><Link href="/documents" className="hover:text-ink">Documents</Link> / <Link href={`/projects/${project.id}/documents`} className="hover:text-ink">{project.client_name} · {project.name}</Link></>}
        title={doc.title}
      >
        {v.status !== "generating" && v.status !== "failed" && (
          <>
            <a href={`/api/documents/${doc.id}/export?v=${v.version}`} className="btn btn-ghost">Download Word</a>
            <Link href={`/documents/${doc.id}/print?v=${v.version}`} className="btn btn-ghost" target="_blank">PDF / print</Link>
          </>
        )}
      </PageTitle>
      <AutoRefresh active={busy} label={v.status === "generating" ? "The Drafter is writing this version." : "Checking this version."} />

      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className="card">
            <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
              <StatusBadge status={v.status} />
              <span className="text-ink-3">
                Version {v.version} by {v.created_by} / built on register v{v.register_version} / {formatDate(v.created_at)}
              </span>
              {!isLatest && <Badge tone="warn">Older version</Badge>}
              {v.approval_kind === "override" && <Badge tone="bad">Approved with override</Badge>}
              {v.approval_kind === "client_ready" && <Badge tone="ok">Client-ready</Badge>}
              {v.approval_kind === "discussion" && <Badge tone="warn">Discussion draft</Badge>}
            </div>
            {v.status === "generating" ? <p className="text-ink-3">Drafting...</p> : <Markdown text={content} />}
          </section>

          {source && (
            <details className="card">
              <summary className="cursor-pointer font-semibold">Source material [SRC]</summary>
              <pre className="mt-3 whitespace-pre-wrap text-sm text-ink-2">{source}</pre>
            </details>
          )}

          {isLatest && v.status !== "generating" && v.status !== "approved" && (
            <details className="card">
              <summary className="cursor-pointer font-semibold">Edit this text yourself</summary>
              <p className="mt-2 text-xs text-ink-3">Saving creates a new version and checks it again. The current version is kept.</p>
              <ActionForm action={saveEditAction} submit="Save as new version" className="mt-3 space-y-3">
                <input type="hidden" name="document_id" value={doc.id} />
                <textarea name="content" defaultValue={content} rows={24} className="field font-mono text-[13px]" />
                <input name="note" className="field" placeholder="What you changed (optional)" />
              </ActionForm>
            </details>
          )}
        </div>

        <aside className="space-y-6">
          <section className="card">
            <h2 className="mb-2 text-lg font-semibold">Check result</h2>
            {!report && v.status !== "failed" && <p className="text-sm text-ink-3">Not checked yet.</p>}
            {v.status === "failed" && <p className="text-sm text-bad">This draft failed. See the text on the left, then redraft.</p>}
            {report && (
              <>
                <div className="mb-3 flex flex-wrap gap-2">
                  <Badge tone={report.counts.blocking ? "bad" : "ok"}>{report.counts.blocking} blocking</Badge>
                  <Badge tone={report.counts.pending ? "warn" : "ok"}>{report.counts.pending} to confirm</Badge>
                  <Badge>{report.counts.warning} warnings</Badge>
                </div>
                <p className="mb-2 text-xs text-ink-3">
                  Checked {formatDate(report.checkedAt)} against register v{report.registerVersion}.{" "}
                  {report.aiCheck.ran ? `AI checker: ${report.aiCheck.summary}` : "AI checker did not run."}
                </p>
                {report.secondCheck && (
                  <p className="mb-2 text-xs text-ink-3">
                    {report.secondCheck.ran
                      ? `Second check${report.secondCheck.model ? ` (${report.secondCheck.model})` : ""}: ${report.secondCheck.summary}`
                      : report.secondCheck.skipped
                        ? `Second check (different AI company) is off: ${report.secondCheck.skipped}`
                        : "Second check did not complete."}
                  </p>
                )}
                {registerChanged && <p className="mb-2 rounded bg-warn-bg px-2 py-1 text-xs text-warn">The register changed since this check. Re-check or redraft.</p>}
                <div className="max-h-[480px] space-y-3 overflow-y-auto">
                  {groups.map((g) =>
                    g.items.length ? (
                      <div key={g.sev}>
                        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-2">{g.sev}</div>
                        <ul className="space-y-2">
                          {g.items.map((i, n) => (
                            <li key={n} className={`rounded border-l-4 bg-paper px-2 py-1.5 text-xs ${g.sev === "blocking" ? "border-bad" : g.sev === "pending" ? "border-butter" : "border-line"}`}>
                              <div className="text-ink">{i.problem}</div>
                              {i.quote && <div className="mt-0.5 italic text-ink-3">&ldquo;{i.quote}&rdquo;</div>}
                              <div className="mt-0.5 text-[10px] uppercase text-ink-3">{i.by === "ai" ? "AI checker" : i.by === "ai2" ? "Second checker" : `rule: ${i.rule}`}{i.refs.length ? ` / ${i.refs.join(", ")}` : ""}</div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null,
                  )}
                </div>
              </>
            )}
            {isLatest && ["checked", "draft", "rejected"].includes(v.status) && (
              <div className="mt-3">
                <ActionForm action={recheckAction} submit="Re-check" variant="ghost">
                  <input type="hidden" name="version_id" value={v.id} />
                </ActionForm>
              </div>
            )}
          </section>

          {isLatest && v.status === "checked" && (
            <section className="card">
              <h2 className="mb-2 text-lg font-semibold">Approve</h2>
              {clientReady ? (
                <ActionForm action={approveVersionAction} submit="Approve as client-ready" variant="terra" confirm="Approve this version? It will be frozen.">
                  <input type="hidden" name="version_id" value={v.id} />
                  <input type="hidden" name="kind" value="client_ready" />
                  <input name="approver" defaultValue={operator()} className="field" required />
                  <input name="note" className="field" placeholder="Note (optional)" />
                </ActionForm>
              ) : noBlocking ? (
                <>
                  <p className="mb-3 text-sm text-ink-2">
                    No blocking issues, but {report!.counts.pending} item(s) are still open. You can send it as a <b>discussion draft</b> to negotiate them. It prints with a &ldquo;DRAFT FOR DISCUSSION&rdquo; mark and cannot be signed as final.
                  </p>
                  <ActionForm action={approveVersionAction} submit="Approve as discussion draft" variant="terra" confirm="Approve as a discussion draft? This version will be frozen.">
                    <input type="hidden" name="version_id" value={v.id} />
                    <input type="hidden" name="kind" value="discussion" />
                    <input name="approver" defaultValue={operator()} className="field" required />
                    <input name="note" className="field" placeholder="Who it goes to and why (optional)" />
                  </ActionForm>
                </>
              ) : (
                <>
                  <p className="mb-3 text-sm text-ink-2">
                    Not ready: clear every blocking issue first (add facts to the register, then redraft), or override with a written reason.
                  </p>
                  <details>
                    <summary className="cursor-pointer text-sm font-semibold text-terra">Override and approve anyway</summary>
                    <ActionForm action={approveVersionAction} submit="Approve with override" variant="ghost" className="mt-3 space-y-3" confirm="You are taking responsibility for the open issues. Continue?">
                      <input type="hidden" name="version_id" value={v.id} />
                      <input type="hidden" name="kind" value="override" />
                      <input name="approver" defaultValue={operator()} className="field" required />
                      <textarea name="note" rows={3} required className="field" placeholder="Why is it safe to send with these issues? Recorded permanently." />
                    </ActionForm>
                  </details>
                </>
              )}
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-semibold text-ink-2">Reject</summary>
                <ActionForm action={rejectVersionAction} submit="Reject version" variant="ghost" className="mt-3 space-y-3">
                  <input type="hidden" name="version_id" value={v.id} />
                  <textarea name="reason" rows={2} required className="field" placeholder="Why" />
                </ActionForm>
              </details>
            </section>
          )}

          {isLatest && !busy && v.status !== "approved" && (
            <section className="card">
              <h2 className="mb-1 text-lg font-semibold">Redraft</h2>
              <p className="mb-3 text-xs text-ink-3">Uses the latest register and fixes the issues found in this version.</p>
              <ActionForm action={regenerateAction} submit="Redraft">
                <input type="hidden" name="document_id" value={doc.id} />
                <textarea name="instructions" rows={2} className="field" placeholder="Tone or emphasis (optional)" />
                <textarea name="source" rows={2} className="field" placeholder="Replace source material (optional)" />
              </ActionForm>
            </section>
          )}

          {v.approved_at && (
            <section className="card text-sm">
              <h2 className="mb-1 text-lg font-semibold">Approval record</h2>
              <p>{v.approval_kind === "override" ? "Approved with override" : v.approval_kind === "discussion" ? "Approved as discussion draft" : "Approved as client-ready"} by {v.approved_by} on {formatDate(v.approved_at)}.</p>
              {v.approval_note && <p className="mt-1 text-ink-2">{v.approval_note}</p>}
            </section>
          )}
          {v.status === "rejected" && v.approval_note && (
            <section className="card text-sm"><h2 className="mb-1 text-lg font-semibold">Rejected</h2><p>{v.approval_note}</p></section>
          )}

          <section className="card">
            <h2 className="mb-2 text-lg font-semibold">Versions</h2>
            <ul className="space-y-1 text-sm">
              {versions.map((x) => (
                <li key={x.id} className="flex items-center justify-between gap-2">
                  <Link href={`/documents/${doc.id}?v=${x.version}`} className={x.id === v.id ? "font-semibold text-terra" : "hover:text-terra"}>
                    v{x.version} <span className="text-xs text-ink-3">{x.created_by}</span>
                  </Link>
                  <StatusBadge status={x.status} />
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
