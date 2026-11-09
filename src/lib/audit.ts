import { run, now } from "./db";

/** Every change in the system writes one of these. The table refuses updates and deletes. */
export async function audit(entry: {
  actor: string;
  action: string;
  entity: string;
  entityId?: string | null;
  projectId?: string | null;
  detail?: unknown;
}): Promise<void> {
  await run(
    "INSERT INTO audit_log (at, actor, action, entity, entity_id, project_id, detail) VALUES (?,?,?,?,?,?,?)",
    [
      now(),
      entry.actor,
      entry.action,
      entry.entity,
      entry.entityId ?? null,
      entry.projectId ?? null,
      entry.detail === undefined ? null : JSON.stringify(entry.detail),
    ],
  );
}

/** The person using the app. Local single-user for now; set NB_OPERATOR to your name. */
export function operator(): string {
  return process.env.NB_OPERATOR || "operator";
}
