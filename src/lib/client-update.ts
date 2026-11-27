import { getClient, getProject } from "./workspace";
import { listEntries } from "./register";
import { listAllDocuments } from "./docs/documents";
import { currentStageId, loadWorkflow, stageById } from "./workflow";
import { operator } from "./audit";

/**
 * A progress update for the client, built only from what is recorded: the current stage, documents approved
 * as client-ready, and the register's open decisions, dependencies and risks. Nothing is invented and nothing
 * is sent: Pratham reads it, edits it if he wants, and sends it himself.
 */
export type UpdateInput = {
  contact: string | null;
  project: string;
  stage: { name: string; goal: string } | null;
  ready: { title: string; at: string | null }[];
  decisions: { code: string; text: string }[];
  waiting: { code: string; text: string; owner: string | null }[];
  risks: { code: string; text: string }[];
  sender: string;
};

/** The update text. Pure, tested. */
export function clientUpdateText(u: UpdateInput): string {
  const list = <T,>(items: T[], line: (x: T) => string) => items.map((x) => `- ${line(x)}`).join("\n");
  const parts = [
    `Hello ${u.contact ?? "[TO CONFIRM: contact name]"},`,
    `Here is where ${u.project} stands.`,
    u.stage ? `Stage: ${u.stage.name}. ${u.stage.goal}` : "Stage: [TO CONFIRM: stage not recorded yet]",
    u.ready.length ? `Ready for you:\n${list(u.ready, (d) => `${d.title}${d.at ? ` (${d.at.slice(0, 10)})` : ""}`)}` : "",
    u.decisions.length ? `Decisions we need from you:\n${list(u.decisions, (d) => `${d.text} (${d.code})`)}` : "",
    u.waiting.length ? `What the work is waiting for:\n${list(u.waiting, (d) => `${d.text}${d.owner ? `. Owner: ${d.owner}` : ""} (${d.code})`)}` : "",
    u.risks.length ? `Risks we are watching:\n${list(u.risks, (d) => `${d.text} (${d.code})`)}` : "",
    !u.ready.length && !u.decisions.length && !u.waiting.length ? "Nothing needs your attention right now. We will write when the next piece is ready." : "",
    `Regards,\n${u.sender}`,
  ];
  return parts.filter(Boolean).join("\n\n");
}

export async function clientUpdate(projectId: string): Promise<string> {
  const project = await getProject(projectId);
  if (!project) throw new Error("Project not found.");
  const client = await getClient(project.client_id);
  const entries = (await listEntries(projectId)).filter((e) => e.status === "active");
  const docs = await listAllDocuments({ projectId });
  const stage = stageById(loadWorkflow(), await currentStageId(projectId));
  return clientUpdateText({
    contact: client?.contact_name ?? null,
    project: project.name,
    stage: stage ? { name: stage.name, goal: stage.goal } : null,
    ready: docs.filter((d) => d.approved_kind === "client_ready").map((d) => ({ title: d.title, at: d.approved_at })),
    decisions: entries.filter((e) => e.type === "OD").map((e) => ({ code: e.code, text: e.text })),
    waiting: entries.filter((e) => e.type === "DEP").map((e) => ({ code: e.code, text: e.text, owner: e.owner })),
    risks: entries.filter((e) => e.type === "RISK").map((e) => ({ code: e.code, text: e.text })),
    sender: operator(),
  });
}
