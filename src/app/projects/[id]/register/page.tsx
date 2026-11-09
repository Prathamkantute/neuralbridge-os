import { ProjectHeader, loadProject } from "@/components/ProjectHeader";
import { ActionForm } from "@/components/ActionForm";
import { Empty, StatusBadge, formatDate } from "@/components/ui";
import { ENTRY_TYPES, listEntries, type EntryType, type RegisterEntry } from "@/lib/register";
import { addEntryAction, closeEntryAction, supersedeEntryAction } from "@/app/actions";

function EntryFields({ type }: { type?: EntryType }) {
  return (
    <>
      <div>
        <label className="label">Entry text</label>
        <textarea name="text" required rows={2} className="field" placeholder="One clear statement" />
      </div>
      <div>
        <label className="label">Source (who, how, when)</label>
        <input name="source" required className="field" placeholder="e.g. Client owner, WhatsApp message, 4 Oct 2026" />
      </div>
      {(!type || type === "AS") && (
        <div>
          <label className="label">If wrong, what changes? (required for assumptions)</label>
          <input name="consequence" className="field" />
        </div>
      )}
      {(!type || type === "DEP" || type === "RISK") && (
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="label">Owner (dependencies, risks)</label>
            <input name="owner" className="field" />
          </div>
          {(!type || type === "DEP") && (
            <div>
              <label className="label">Blocks (dependencies)</label>
              <input name="blocks" className="field" />
            </div>
          )}
        </div>
      )}
    </>
  );
}

function EntryRow({ e, projectId }: { e: RegisterEntry; projectId: string }) {
  const muted = e.status === "superseded";
  return (
    <li className={`py-3 ${muted ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="max-w-3xl">
          <span className="cite mr-2">{e.code}</span>
          <span className={muted ? "line-through" : ""}>{e.text}</span>
          <div className="mt-1 text-xs text-ink-3">
            Source: {e.source}
            {e.consequence && <> / If wrong: {e.consequence}</>}
            {e.owner && <> / Owner: {e.owner}</>}
            {e.blocks && <> / Blocks: {e.blocks}</>}
            {e.supersedes_code && <> / Replaces {e.supersedes_code}</>}
            {e.superseded_by_code && <> / Replaced by {e.superseded_by_code}</>}
            {" / "}{formatDate(e.created_at)}
          </div>
          {e.resolution && <div className="mt-1 text-sm text-ok">Resolution: {e.resolution}</div>}
        </div>
        <StatusBadge status={e.status} />
      </div>
      {e.status === "active" && (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs font-semibold text-terra">Supersede or close</summary>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            <div className="rounded-md border border-line p-3">
              <p className="mb-2 text-xs text-ink-3">Supersede: the client changed this, or it was wrong. The old entry stays visible.</p>
              <ActionForm action={supersedeEntryAction} submit={`Supersede ${e.code}`} variant="ghost">
                <input type="hidden" name="project_id" value={projectId} />
                <input type="hidden" name="code" value={e.code} />
                <EntryFields type={e.type} />
              </ActionForm>
            </div>
            <div className="rounded-md border border-line p-3">
              <p className="mb-2 text-xs text-ink-3">Close: a decision was made, a risk resolved, or a dependency received.</p>
              <ActionForm action={closeEntryAction} submit={`Close ${e.code}`} variant="ghost">
                <input type="hidden" name="project_id" value={projectId} />
                <input type="hidden" name="code" value={e.code} />
                <div>
                  <label className="label">Resolution (who decided, how, when)</label>
                  <textarea name="resolution" required rows={2} className="field" />
                </div>
              </ActionForm>
            </div>
          </div>
        </details>
      )}
    </li>
  );
}

export default async function RegisterPage({ params }: PageProps<"/projects/[id]/register">) {
  const { id } = await params;
  const project = await loadProject(id);
  const entries = await listEntries(id);

  return (
    <>
      <ProjectHeader project={project} active="register" />
      <p className="mb-6 max-w-3xl text-sm text-ink-2">
        The register is the only source of agreed facts. Agents may use nothing else. Entries are never edited or deleted: they are superseded or closed, and the history stays.
      </p>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {(Object.keys(ENTRY_TYPES) as EntryType[]).map((type) => {
            const group = entries.filter((e) => e.type === type);
            return (
              <section key={type} className="card">
                <h2 className="text-lg font-semibold">{ENTRY_TYPES[type].plural} <span className="text-sm font-normal text-ink-3">({type})</span></h2>
                <p className="mb-2 text-xs text-ink-3">{ENTRY_TYPES[type].hint}</p>
                {group.length === 0 ? <Empty>None yet.</Empty> : <ul className="divide-y divide-line">{group.map((e) => <EntryRow key={e.id} e={e} projectId={project.id} />)}</ul>}
              </section>
            );
          })}
        </div>
        <section className="card h-fit lg:sticky lg:top-4">
          <h2 className="mb-3 text-lg font-semibold">Add an entry</h2>
          <ActionForm action={addEntryAction} submit="Add to register" resetOnOk>
            <input type="hidden" name="project_id" value={project.id} />
            <div>
              <label className="label" htmlFor="type">Type</label>
              <select id="type" name="type" required className="field" defaultValue="CF">
                {(Object.keys(ENTRY_TYPES) as EntryType[]).map((t) => <option key={t} value={t}>{t} - {ENTRY_TYPES[t].label}</option>)}
              </select>
            </div>
            <EntryFields />
          </ActionForm>
        </section>
      </div>
    </>
  );
}
