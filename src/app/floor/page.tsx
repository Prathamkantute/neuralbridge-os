import { AgentFloor, type HqView } from "@/components/AgentFloor";
import { PageTitle } from "@/components/ui";
import { floorAgents } from "@/lib/floor-meta";
import { isMockMode } from "@/lib/llm/config";
import { hqData } from "@/lib/org-store";
import { all } from "@/lib/db";
import type { WarRoom } from "@/components/hq/Extras";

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
  const rooms = await all<WarRoom>(
    `SELECT p.id, p.name, c.name AS client,
       (SELECT COUNT(*) FROM tasks t WHERE t.project_id=p.id AND t.status NOT IN ('done','cancelled')) AS openTasks,
       (SELECT COUNT(*) FROM tasks t WHERE t.project_id=p.id AND t.status IN ('awaiting_approval','needs_answers','needs_you','ready_for_you')) AS waiting,
       (SELECT COUNT(*) FROM documents d JOIN document_versions v ON v.document_id=d.id
          WHERE d.project_id=p.id AND v.status='checked' AND v.version=(SELECT MAX(version) FROM document_versions WHERE document_id=d.id)) AS docs
     FROM projects p JOIN clients c ON c.id=p.client_id WHERE p.status='active' ORDER BY p.created_at DESC LIMIT 40`,
  ).then((r) => r.map((x) => ({ ...x, openTasks: Number(x.openTasks), waiting: Number(x.waiting), docs: Number(x.docs) }))).catch(() => []);
  return (
    <>
      <PageTitle title="NeuralBridge HQ" kicker="Every floor, every employee, live" />
      <p className="mb-5 max-w-3xl text-sm text-ink-2">
        Pick a floor to walk in. Each movement comes from a real recorded event: a run starting, text streaming from the model, a tool being used, a handover between employees, or work arriving at your desk. Faded robots are roles that are not active yet. If someone goes quiet, the floor says so instead of pretending.
      </p>
      <AgentFloor agents={floorAgents()} mock={isMockMode()} fullPage hq={hq} rooms={rooms} />
    </>
  );
}
