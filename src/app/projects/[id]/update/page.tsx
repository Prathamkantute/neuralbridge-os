import { ProjectHeader, loadProject } from "@/components/ProjectHeader";
import { clientUpdate } from "@/lib/client-update";

/** A progress update for the client, built only from recorded facts. Nothing is sent from here. */
export default async function ClientUpdatePage({ params }: PageProps<"/projects/[id]/update">) {
  const { id } = await params;
  const project = await loadProject(id);
  const text = await clientUpdate(project.id);
  return (
    <>
      <ProjectHeader project={project} active="update" />
      <section className="card max-w-3xl">
        <h2 className="text-lg font-semibold">Client update</h2>
        <p className="mt-1 text-sm text-ink-2">
          Built only from what is recorded: the stage, documents you approved as client-ready, and the register&apos;s open decisions,
          dependencies and risks. Nothing is sent from here. Read it, change what you like, copy it and send it yourself.
        </p>
        <textarea className="field mt-3 font-mono text-sm" rows={Math.min(30, text.split("\n").length + 2)} defaultValue={text} aria-label="Client update text" />
        <p className="mt-2 text-xs text-ink-3">Anything marked [TO CONFIRM] is missing from the records. Fill it in the register or the client&apos;s details first.</p>
      </section>
    </>
  );
}
