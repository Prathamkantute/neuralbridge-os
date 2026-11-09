import { ProjectHeader, loadProject } from "@/components/ProjectHeader";
import { AgentFloor } from "@/components/AgentFloor";
import { floorAgents } from "@/lib/floor-meta";
import { isMockMode } from "@/lib/llm/config";

export default async function ProjectLivePage({ params }: PageProps<"/projects/[id]/live">) {
  const { id } = await params;
  const project = await loadProject(id);
  return (
    <>
      <ProjectHeader project={project} active="live" />
      <AgentFloor agents={floorAgents()} project={project.id} mock={isMockMode()} title={`Agent Floor: ${project.name}`} />
    </>
  );
}
