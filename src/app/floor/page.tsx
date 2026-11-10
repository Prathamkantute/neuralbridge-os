import { AgentFloor, type HqView } from "@/components/AgentFloor";
import { PageTitle } from "@/components/ui";
import { floorAgents } from "@/lib/floor-meta";
import { isMockMode } from "@/lib/llm/config";
import { hqData } from "@/lib/org-store";

export default async function FloorPage() {
  // The NeuralBridge HQ: one office per floor. If the company file has a problem, the plain agent studio still shows.
  const hq: HqView | undefined = await hqData()
    .then((d) => ({
      floors: d.floors,
      primaryByAgent: d.primaryByAgent,
      staff: d.staff.map((s) => ({
        id: s.id, title: s.title, duties: s.duties, level: s.level, color: s.color, short: s.short,
        active: s.active, paused: s.paused, provider: s.provider, model: s.model, manager: s.manager,
      })),
    }))
    .catch(() => undefined);
  return (
    <>
      <PageTitle title="NeuralBridge HQ" kicker="Every floor, every employee, live" />
      <p className="mb-5 max-w-3xl text-sm text-ink-2">
        Pick a floor to walk in. Each movement comes from a real recorded event: a run starting, text streaming from the model, a tool being used, a handover between employees, or work arriving at your desk. Faded robots are roles that are not active yet. If someone goes quiet, the floor says so instead of pretending.
      </p>
      <AgentFloor agents={floorAgents()} mock={isMockMode()} fullPage hq={hq} />
    </>
  );
}
