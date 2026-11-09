import fs from "node:fs";
import { all, one, run, newId, now } from "./db";
import { audit, operator } from "./audit";
import { ensureDir } from "./paths";
import { projectFolder, getProject } from "./workspace";

export const ENTRY_TYPES = {
  CF: { label: "Confirmed fact", plural: "Confirmed facts", hint: "What the client stated. Say who said it, when, and how (email, call, document)." },
  OBS: { label: "Observation", plural: "Observations", hint: "What we verified ourselves: their live site, a document, a system. Say where and when." },
  AS: { label: "Assumption", plural: "Assumptions", hint: "What we assume without an answer. Must state what changes if it is wrong." },
  OD: { label: "Open decision", plural: "Open decisions", hint: "A decision the client owns and has not made. Never record our preference as the answer." },
  DEP: { label: "Dependency", plural: "Dependencies", hint: "An input owed by the client or a supplier. Must name the owner and what it blocks." },
  RISK: { label: "Risk", plural: "Risks", hint: "A concrete failure, flagged to the client, with an owner." },
} as const;

export type EntryType = keyof typeof ENTRY_TYPES;

export type RegisterEntry = {
  id: string;
  project_id: string;
  code: string;
  type: EntryType;
  text: string;
  source: string;
  consequence: string | null;
  owner: string | null;
  blocks: string | null;
  status: "active" | "superseded" | "closed";
  resolution: string | null;
  supersedes_code: string | null;
  superseded_by_code: string | null;
  created_at: string;
  updated_at: string;
};

export function isEntryType(t: string): t is EntryType {
  return Object.prototype.hasOwnProperty.call(ENTRY_TYPES, t);
}

/** Field rules from the NeuralBridge register: an entry missing these is not usable. */
export function validateEntry(input: {
  type: string;
  text: string;
  source: string;
  consequence?: string;
  owner?: string;
  blocks?: string;
}): string[] {
  const errors: string[] = [];
  if (!isEntryType(input.type)) errors.push("Pick an entry type.");
  if (!input.text.trim()) errors.push("The entry needs text.");
  if (!input.source.trim()) errors.push("Every entry needs its source: who said it or where it was seen, and when.");
  if (input.type === "AS" && !input.consequence?.trim())
    errors.push("An assumption must say what changes if it is wrong.");
  if ((input.type === "DEP" || input.type === "RISK") && !input.owner?.trim())
    errors.push("Dependencies and risks must name an owner.");
  if (input.type === "DEP" && !input.blocks?.trim()) errors.push("A dependency must say what it blocks.");
  return errors;
}

export async function listEntries(projectId: string): Promise<RegisterEntry[]> {
  return all<RegisterEntry>(
    "SELECT * FROM register_entries WHERE project_id=? ORDER BY type, CAST(substr(code, instr(code,'-')+1) AS INTEGER)",
    [projectId],
  );
}

async function nextCode(projectId: string, type: EntryType): Promise<string> {
  const row = await one<{ n: number | null }>(
    "SELECT MAX(CAST(substr(code, instr(code,'-')+1) AS INTEGER)) AS n FROM register_entries WHERE project_id=? AND type=?",
    [projectId, type],
  );
  const n = (row?.n ?? 0) + 1;
  return `${type}-${String(n).padStart(2, "0")}`;
}

export async function bumpRegisterVersion(projectId: string, change: string): Promise<number> {
  return bumpVersion(projectId, change);
}

async function bumpVersion(projectId: string, change: string): Promise<number> {
  await run("UPDATE projects SET register_version = register_version + 1 WHERE id=?", [projectId]);
  const row = await one<{ register_version: number }>("SELECT register_version FROM projects WHERE id=?", [projectId]);
  const v = row?.register_version ?? 0;
  await audit({ actor: operator(), action: "register.version", entity: "project", entityId: projectId, projectId, detail: { version: v, change } });
  await writeSnapshot(projectId);
  return v;
}

export async function addEntry(
  projectId: string,
  input: { type: EntryType; text: string; source: string; consequence?: string; owner?: string; blocks?: string },
  supersedesCode?: string,
): Promise<RegisterEntry> {
  const errors = validateEntry(input);
  if (errors.length) throw new Error(errors.join(" "));
  const code = await nextCode(projectId, input.type);
  const id = newId();
  const t = now();
  await run(
    `INSERT INTO register_entries (id, project_id, code, type, text, source, consequence, owner, blocks, status, supersedes_code, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,'active',?,?,?)`,
    [
      id, projectId, code, input.type, input.text.trim(), input.source.trim(),
      input.consequence?.trim() || null, input.owner?.trim() || null, input.blocks?.trim() || null,
      supersedesCode ?? null, t, t,
    ],
  );
  await audit({ actor: operator(), action: "register.add", entity: "register_entry", entityId: code, projectId, detail: input });
  if (!supersedesCode) await bumpVersion(projectId, `Added ${code}`);
  return (await one<RegisterEntry>("SELECT * FROM register_entries WHERE id=?", [id]))!;
}

/** Replace an entry with a new one. The old entry stays, marked superseded, pointing at its replacement. */
export async function supersedeEntry(
  projectId: string,
  oldCode: string,
  input: { text: string; source: string; consequence?: string; owner?: string; blocks?: string },
): Promise<RegisterEntry> {
  const old = await one<RegisterEntry>("SELECT * FROM register_entries WHERE project_id=? AND code=?", [projectId, oldCode]);
  if (!old) throw new Error(`${oldCode} does not exist.`);
  if (old.status !== "active") throw new Error(`${oldCode} is ${old.status} and cannot be superseded.`);
  const fresh = await addEntry(projectId, { ...input, type: old.type }, oldCode);
  await run("UPDATE register_entries SET status='superseded', superseded_by_code=?, updated_at=? WHERE id=?", [fresh.code, now(), old.id]);
  await audit({ actor: operator(), action: "register.supersede", entity: "register_entry", entityId: oldCode, projectId, detail: { replacedBy: fresh.code } });
  await bumpVersion(projectId, `${oldCode} superseded by ${fresh.code}`);
  return fresh;
}

/** Close an open decision (with the client's decision), a risk (with its resolution) or a dependency (received). */
export async function closeEntry(projectId: string, code: string, resolution: string): Promise<void> {
  if (!resolution.trim()) throw new Error("Closing an entry needs a written resolution, including who decided and when.");
  const e = await one<RegisterEntry>("SELECT * FROM register_entries WHERE project_id=? AND code=?", [projectId, code]);
  if (!e) throw new Error(`${code} does not exist.`);
  if (e.status !== "active") throw new Error(`${code} is already ${e.status}.`);
  await run("UPDATE register_entries SET status='closed', resolution=?, updated_at=? WHERE id=?", [resolution.trim(), now(), e.id]);
  await audit({ actor: operator(), action: "register.close", entity: "register_entry", entityId: code, projectId, detail: { resolution } });
  await bumpVersion(projectId, `Closed ${code}`);
}

/** Plain-text register used as the only source of facts for agents. Superseded entries are excluded. */
export function registerAsText(entries: RegisterEntry[]): string {
  const live = entries.filter((e) => e.status !== "superseded");
  if (!live.length) return "(The register is empty. No facts are confirmed yet.)";
  const lines: string[] = [];
  for (const type of Object.keys(ENTRY_TYPES) as EntryType[]) {
    const group = live.filter((e) => e.type === type);
    if (!group.length) continue;
    lines.push(`## ${ENTRY_TYPES[type].plural} (${type})`);
    for (const e of group) {
      let line = `[${e.code}] ${e.text} | Source: ${e.source}`;
      if (e.consequence) line += ` | If wrong: ${e.consequence}`;
      if (e.owner) line += ` | Owner: ${e.owner}`;
      if (e.blocks) line += ` | Blocks: ${e.blocks}`;
      if (e.status === "closed") line += ` | CLOSED: ${e.resolution}`;
      lines.push(line);
    }
    lines.push("");
  }
  return lines.join("\n");
}

/** Keep a readable register.md next to the project files so it survives outside the app. */
export async function writeSnapshot(projectId: string): Promise<void> {
  const project = await getProject(projectId);
  if (!project) return;
  const entries = await listEntries(projectId);
  const params = await all<{ name: string; value: string; source: string; set_at: string }>(
    "SELECT name, value, source, set_at FROM project_parameters WHERE project_id=? ORDER BY name, set_at",
    [projectId],
  );
  const dir = ensureDir(projectFolder(project));
  const lines = [
    `# Project register: ${project.client_name} / ${project.name}`,
    "",
    `Register version ${project.register_version}. Generated ${now()}. If it is not in the register, it is not agreed.`,
    "",
    registerAsText(entries),
    "## Parameters (newest value wins; history kept)",
    ...(params.length ? params.map((p) => `- {${p.name}} = ${p.value === "" ? "(cleared)" : p.value} (source: ${p.source}; set ${p.set_at})`) : ["- none set"]),
    "",
    "## Superseded entries (kept for history)",
    ...entries
      .filter((e) => e.status === "superseded")
      .map((e) => `- [${e.code}] ${e.text} (source: ${e.source}) -> replaced by ${e.superseded_by_code}`),
    "",
  ];
  fs.writeFileSync(dir + "/register.md", lines.join("\n"), "utf8");
}
