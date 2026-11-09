import { AgentFloor } from "@/components/AgentFloor";
import { PageTitle } from "@/components/ui";
import { floorAgents } from "@/lib/floor-meta";
import { isMockMode } from "@/lib/llm/config";

export default function FloorPage() {
  return (
    <>
      <PageTitle title="Agent Floor" kicker="Every agent, every project, live" />
      <p className="mb-5 max-w-3xl text-sm text-ink-2">
        Each movement here comes from a real recorded event: a run starting, text streaming from the model, a tool being used, a handover between agents, or work arriving at your desk. If an agent goes quiet, the floor says so instead of pretending.
      </p>
      <AgentFloor agents={floorAgents()} mock={isMockMode()} fullPage />
    </>
  );
}
