import { ProjectHeader, loadProject } from "@/components/ProjectHeader";
import { ActionForm } from "@/components/ActionForm";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Empty } from "@/components/ui";
import { listAllDocuments } from "@/lib/docs/documents";
import { loadWorkflow, stageForDocType } from "@/lib/workflow";
import { DocTable } from "@/components/DocTable";
import { listTemplates } from "@/lib/docs/templates";
import { agentBlocker, agentConfig } from "@/lib/llm/config";
import { startDocumentAction } from "@/app/actions";
import { ParametersPanel } from "@/components/ParametersPanel";
import { listParameters } from "@/lib/parameters";

export default async function DocumentsPage({ params }: PageProps<"/projects/[id]/documents">) {
  const { id } = await params;
  const project = await loadProject(id);
  const docs = await listAllDocuments({ projectId: id });
  const wf = loadWorkflow();
  const groups = [...wf.stages.filter((st) => st.docs.length), { id: "other", name: "Other documents", docs: [] as string[] }]
    .map((st) => ({ stage: st, docs: docs.filter((d) => (stageForDocType(wf, d.doc_type)?.id ?? "other") === st.id) }))
    .filter((g) => g.docs.length);
  const templates = listTemplates();
  const blocker = agentBlocker(agentConfig("drafter")) ?? agentBlocker(agentConfig("checker"));
  const busy = docs.some((d) => d.latest_status === "generating" || d.latest_status === "checking");
  const projectParams = await listParameters(id);
  const usedTypes = new Set(docs.map((d) => d.doc_type));
  const usedParams = templates.filter((t) => usedTypes.has(t.type)).flatMap((t) => t.parameters);

  return (
    <>
      <ProjectHeader project={project} active="documents" />
      <AutoRefresh active={busy} />
      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="card min-w-0 lg:col-span-2">
          <h2 className="card-title mb-1">Documents by stage</h2>
          <p className="card-sub mb-4">Word and PDF downloads use the latest approved version when there is one.</p>
          {docs.length === 0 ? (
            <Empty>No documents yet.</Empty>
          ) : (
            <div className="space-y-6">
              {groups.map((g) => (
                <div key={g.stage.id}>
                  <div className="mb-1 text-xs font-semibold tracking-wide text-ink-3 uppercase">{g.stage.name}</div>
                  <DocTable docs={g.docs} showProject={false} />
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="space-y-6">
        <section className="card h-fit">
          <h2 className="mb-1 text-lg font-semibold">New document</h2>
          <p className="mb-3 text-xs text-ink-3">
            The Drafter writes only from the register (v{project.register_version}) and any source material you paste. Then the rules check and the independent Checker review it automatically.
          </p>
          {blocker && <p className="mb-3 rounded bg-bad-bg px-3 py-2 text-sm text-bad">{blocker}</p>}
          <ActionForm action={startDocumentAction} submit="Draft it" pending="Starting...">
            <input type="hidden" name="project_id" value={project.id} />
            <div>
              <label className="label" htmlFor="doc_type">Type</label>
              <select id="doc_type" name="doc_type" className="field" required>
                {templates.map((t) => <option key={t.type} value={t.type} title={t.description}>{t.title}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="title">Title</label>
              <input id="title" name="title" className="field" placeholder="Leave empty for an automatic title" />
            </div>
            <div>
              <label className="label" htmlFor="source">Source material (optional)</label>
              <textarea id="source" name="source" rows={5} className="field" placeholder="Paste a meeting transcript, client email or brief. The Drafter may cite it as [SRC]." />
            </div>
            <div>
              <label className="label" htmlFor="instructions">Instructions (tone and emphasis only)</label>
              <textarea id="instructions" name="instructions" rows={2} className="field" placeholder="These are not facts. Facts go in the register." />
            </div>
          </ActionForm>
        </section>
        <ParametersPanel projectId={project.id} params={projectParams} used={usedParams} />
        </div>
      </div>
    </>
  );
}
