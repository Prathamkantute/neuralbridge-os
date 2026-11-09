import { ProjectHeader, loadProject } from "@/components/ProjectHeader";
import { ActionForm } from "@/components/ActionForm";
import { Empty, formatDate } from "@/components/ui";
import { listFiles, projectFolder, readableText } from "@/lib/workspace";
import { uploadFileAction } from "@/app/actions";

function size(n: number) {
  return n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`;
}

export default async function FilesPage({ params }: PageProps<"/projects/[id]/files">) {
  const { id } = await params;
  const project = await loadProject(id);
  const files = await listFiles(id);

  return (
    <>
      <ProjectHeader project={project} active="files" />
      <p className="mb-6 text-sm text-ink-2">
        Everything for this project lives in <code className="rounded bg-paper-2 px-1 [overflow-wrap:anywhere]">{projectFolder(project)}</code>: register.md, documents/ (every version), uploads/, tasks/ (every agent input and output) and workspace/ (code).
      </p>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <section className="card lg:col-span-2">
          <h2 className="mb-3 text-lg font-semibold">Client files</h2>
          {files.length === 0 ? (
            <Empty>No files uploaded.</Empty>
          ) : (
            <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-ink-3"><tr><th className="py-2">File</th><th>Size</th><th>Agents read it</th><th>Added</th></tr></thead>
              <tbody className="divide-y divide-line">
                {files.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2">
                      <a href={`/api/files/${f.id}`} className="font-medium hover:text-terra">{f.name}</a>
                      {f.note && <div className="text-xs text-ink-3">{f.note}</div>}
                    </td>
                    <td>{size(f.size)}</td>
                    <td>{readableText(f) !== null ? "Yes" : "No (PDF/Word not read in v1)"}</td>
                    <td className="text-ink-3">{formatDate(f.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </section>
        <section className="card h-fit">
          <h2 className="mb-3 text-lg font-semibold">Upload</h2>
          <ActionForm action={uploadFileAction} submit="Upload" pending="Uploading..." resetOnOk>
            <input type="hidden" name="project_id" value={project.id} />
            <input type="file" name="file" required className="block w-full text-sm" />
            <input name="note" className="field" placeholder="What is this? (optional)" />
          </ActionForm>
          <p className="mt-3 text-xs text-ink-3">Up to 25 MB. Files are never deleted or overwritten; each upload is stored with its fingerprint.</p>
        </section>
      </div>
    </>
  );
}
