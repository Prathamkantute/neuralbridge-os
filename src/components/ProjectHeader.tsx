import Link from "next/link";
import { notFound } from "next/navigation";
import { getProject, type Project } from "@/lib/workspace";
import { currentStageId, loadWorkflow, stageById } from "@/lib/workflow";
import { phaseOf } from "@/lib/overview";
import { PageTitle, Tabs } from "./ui";
import { StageChip } from "./business-ui";

export async function loadProject(id: string): Promise<Project> {
  const p = await getProject(id);
  if (!p) notFound();
  return p;
}

export async function ProjectHeader({ project, active }: { project: Project; active: string }) {
  const base = `/projects/${project.id}`;
  const wf = loadWorkflow();
  const stageId = await currentStageId(project.id);
  return (
    <>
      <PageTitle
        kicker={
          <>
            <Link href="/projects" className="hover:text-ink">Projects</Link> /{" "}
            <Link href={`/clients/${project.client_id}`} className="hover:text-ink">{project.client_name}</Link>
          </>
        }
        title={project.name}
      >
        <StageChip stage={stageById(wf, stageId)} phase={phaseOf(wf, stageId)} />
        <span className="chip bg-white text-ink-2 ring-1 ring-line">Register v{project.register_version}</span>
      </PageTitle>
      <Tabs
        active={active}
        items={[
          { key: "overview", label: "Workflow", href: base },
          { key: "register", label: "Register", href: `${base}/register` },
          { key: "documents", label: "Documents", href: `${base}/documents` },
          { key: "billing", label: "Quotes & invoices", href: `${base}/billing` },
          { key: "tasks", label: "Agent tasks", href: `${base}/tasks` },
          { key: "live", label: "Live floor", href: `${base}/live` },
          { key: "files", label: "Files", href: `${base}/files` },
          { key: "update", label: "Client update", href: `${base}/update` },
          { key: "activity", label: "Activity", href: `${base}/activity` },
        ]}
      />
    </>
  );
}
