import { all, newId, now, run } from "./db";
import { audit, operator } from "./audit";
import { bumpRegisterVersion } from "./register";

/**
 * Project parameters: business values such as warranty days or the liability cap.
 * Every value needs a source. History is kept forever; the newest value wins.
 * Setting one bumps the register version, so documents checked earlier must be re-checked.
 */
export type Parameter = { name: string; value: string; source: string; set_by: string; set_at: string; versions: number };

export const PARAM_NAME_RE = /^[a-z][a-z0-9_]*$/;

/** Latest value per parameter. A cleared parameter (latest value empty) counts as not set. */
export async function listParameters(projectId: string): Promise<Parameter[]> {
  return (await latestParameters(projectId)).filter((p) => p.value !== "");
}

async function latestParameters(projectId: string): Promise<Parameter[]> {
  return all<Parameter>(
    `SELECT p.name, p.value, p.source, p.set_by, p.set_at,
       (SELECT COUNT(*) FROM project_parameters q WHERE q.project_id=p.project_id AND q.name=p.name) AS versions
     FROM project_parameters p
     WHERE p.project_id=? AND p.rowid=(SELECT r.rowid FROM project_parameters r WHERE r.project_id=p.project_id AND r.name=p.name ORDER BY r.set_at DESC, r.rowid DESC LIMIT 1)
     ORDER BY p.name`,
    [projectId],
  );
}

export async function parameterValues(projectId: string): Promise<Record<string, string>> {
  return Object.fromEntries((await listParameters(projectId)).map((p) => [p.name, p.value]));
}

export async function setParameter(projectId: string, name: string, value: string, source: string): Promise<void> {
  const n = name.trim();
  if (!PARAM_NAME_RE.test(n)) throw new Error("Parameter names use lowercase letters, numbers and underscores, e.g. warranty_days.");
  if (!value.trim()) throw new Error("A parameter needs a value. To remove one, use Clear.");
  if (/\{[a-z][a-z0-9_]*\}/.test(value)) throw new Error("A value cannot contain another {parameter} token.");
  if (!source.trim()) throw new Error("Say where this value comes from: who agreed it, how and when.");
  await run("INSERT INTO project_parameters (id, project_id, name, value, source, set_by, set_at) VALUES (?,?,?,?,?,?,?)", [
    newId(), projectId, n, value.trim(), source.trim(), operator(), now(),
  ]);
  await audit({ actor: operator(), action: "parameter.set", entity: "parameter", entityId: n, projectId, detail: { value, source } });
  await bumpRegisterVersion(projectId, `Parameter ${n} set`);
}

/** Clear a value that was set by mistake or is no longer agreed. History keeps the old value. */
export async function clearParameter(projectId: string, name: string, reason: string): Promise<void> {
  const n = name.trim();
  if (!reason.trim()) throw new Error("Say why the value is being cleared.");
  const current = (await listParameters(projectId)).find((p) => p.name === n);
  if (!current) throw new Error(`{${n}} is not set.`);
  await run("INSERT INTO project_parameters (id, project_id, name, value, source, set_by, set_at) VALUES (?,?,?,?,?,?,?)", [
    newId(), projectId, n, "", `Cleared: ${reason.trim()}`, operator(), now(),
  ]);
  await audit({ actor: operator(), action: "parameter.clear", entity: "parameter", entityId: n, projectId, detail: { previous: current.value, reason } });
  await bumpRegisterVersion(projectId, `Parameter ${n} cleared`);
}

export function parametersAsText(params: Parameter[]): string {
  if (!params.length) return "(No parameters set. Leave every {parameter} token as it is.)";
  return params.map((p) => `{${p.name}} = ${p.value} | Source: ${p.source}`).join("\n");
}
