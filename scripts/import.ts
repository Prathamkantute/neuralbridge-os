/**
 * Load clients and projects from one JSON file, or bring an existing project up to date.
 * Usage:  npm run import -- imports/<client>.json
 *
 * Same rules as the app: every register entry needs a source, assumptions need a consequence,
 * dependencies and risks need an owner. Nothing is overwritten or deleted:
 * - entries already in the register (same type and text) are skipped, so the file can be run twice;
 * - existing entries change only by "supersede" (new wording, old kept) or "close" (with a resolution);
 * - a stage is set only on a project that has none yet;
 * - files already stored for the project (same content) are skipped;
 * - documents arrive as unapproved drafts and go through the normal check and approval in the app.
 * Everything is validated before anything is written.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";

// Use the same settings as the app (NB_DATA_DIR, NB_OPERATOR, DATABASE_URL) before any app module loads.
try {
  process.loadEnvFile(".env.local");
} catch {
  /* no .env.local: defaults apply */
}

const Entry = z.object({
  type: z.string(),
  text: z.string(),
  source: z.string(),
  consequence: z.string().optional(),
  owner: z.string().optional(),
  blocks: z.string().optional(),
});

const ProjectPart = z.object({
  name: z.string().min(1),
  /** Exact name of a project that already exists for this client. It is updated instead of created. */
  existing: z.string().optional(),
  summary: z.string().optional(),
  estimate_rupees: z.string().optional(),
  source: z.string().optional(),
  stage: z.object({ id: z.string(), note: z.string().min(1) }).optional(),
  entries: z.array(Entry).default([]),
  supersede: z.array(z.object({ code: z.string(), entry: Entry.omit({ type: true }) })).default([]),
  close: z.array(z.object({ code: z.string(), resolution: z.string().min(1) })).default([]),
  parameters: z.array(z.object({ name: z.string(), value: z.string().min(1), source: z.string().min(1) })).default([]),
  files: z.array(z.object({ path: z.string(), note: z.string().optional() })).default([]),
  documents: z.array(z.object({ type: z.string(), title: z.string().min(1), path: z.string(), note: z.string().default("") })).default([]),
});

const ImportFile = z.object({
  client: z.object({
    name: z.string().min(1),
    contact_name: z.string().optional(),
    contact_email: z.string().optional(),
    phone: z.string().optional(),
    billing_name: z.string().optional(),
    billing_address: z.string().optional(),
    gstin: z.string().optional(),
    state: z.string().optional(),
    notes: z.string().optional(),
  }),
  /** Old single-project format. */
  project: ProjectPart.omit({ entries: true, parameters: true, files: true }).partial({ name: true }).optional(),
  entries: z.array(Entry).optional(),
  parameters: z.array(z.object({ name: z.string(), value: z.string().min(1), source: z.string().min(1) })).optional(),
  files: z.array(z.object({ path: z.string(), note: z.string().optional() })).optional(),
  /** New format: several projects for one client. */
  projects: z.array(ProjectPart).optional(),
  /** Empty projects (nothing in them at all) to mark as stopped, with this reason. */
  retire_empty_projects: z.array(z.object({ name: z.string(), reason: z.string().min(10) })).default([]),
});

type ProjectInput = z.infer<typeof ProjectPart>;

function sha256(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: npm run import -- imports/<client>.json");
  const base = path.dirname(path.resolve(file));
  const data = ImportFile.parse(JSON.parse(fs.readFileSync(file, "utf8")));

  const { all, one } = await import("../src/lib/db");
  const ws = await import("../src/lib/workspace");
  const reg = await import("../src/lib/register");
  const params = await import("../src/lib/parameters");
  const wf = await import("../src/lib/workflow");
  const docs = await import("../src/lib/docs/documents");
  const { getTemplate } = await import("../src/lib/docs/templates");
  const { parseRupees } = await import("../src/lib/billing/money");

  const projects: ProjectInput[] = data.projects ?? [
    ProjectPart.parse({ ...data.project, entries: data.entries ?? [], parameters: data.parameters ?? [], files: data.files ?? [] }),
  ];

  // ---------- validate everything before writing anything ----------
  const workflow = wf.loadWorkflow();
  const problems: string[] = [];
  const resolve = (p: string) => path.resolve(base, p);
  for (const p of projects) {
    const at = `Project "${p.name}"`;
    p.entries.forEach((e, i) => {
      if (!reg.isEntryType(e.type)) problems.push(`${at}, entry ${i + 1}: unknown type "${e.type}".`);
      for (const err of reg.validateEntry(e)) problems.push(`${at}, entry ${i + 1} (${e.type}): ${err}`);
    });
    for (const s of p.supersede) if (!s.entry.text.trim() || !s.entry.source.trim()) problems.push(`${at}: supersede ${s.code} needs text and source.`);
    for (const pa of p.parameters) if (!params.PARAM_NAME_RE.test(pa.name)) problems.push(`${at}: bad parameter name "${pa.name}".`);
    for (const f of p.files) if (!fs.existsSync(resolve(f.path))) problems.push(`${at}: file not found: ${f.path}`);
    for (const d of p.documents) {
      if (!fs.existsSync(resolve(d.path))) problems.push(`${at}: document file not found: ${d.path}`);
      try {
        getTemplate(d.type);
      } catch {
        problems.push(`${at}: unknown document type "${d.type}".`);
      }
    }
    if (p.stage) {
      const st = wf.stageById(workflow, p.stage.id);
      if (!st || p.stage.id === wf.LOST.id || p.stage.id === wf.CHANGE_ID) problems.push(`${at}: unknown starting stage "${p.stage.id}".`);
    }
    if (p.estimate_rupees) {
      try {
        parseRupees(p.estimate_rupees, { allowZero: true });
      } catch (e) {
        problems.push(`${at}: ${e instanceof Error ? e.message : e}`);
      }
    }
  }
  if (problems.length) throw new Error("Nothing was imported:\n" + problems.join("\n"));

  // ---------- client ----------
  const existingClient = (await all<{ id: string; name: string }>("SELECT id, name FROM clients")).find(
    (c) => c.name.trim().toLowerCase() === data.client.name.trim().toLowerCase(),
  );
  const client = existingClient ? (await ws.getClient(existingClient.id))! : await ws.createClient(data.client);
  console.log(`${existingClient ? "Client found" : "Client created"}: ${client.name}`);
  // Fill in contact and billing details that are still empty. Never overwrite a value already there.
  if (existingClient) {
    const c = data.client;
    const merged = {
      contact_name: client.contact_name || c.contact_name || "",
      contact_email: client.contact_email || c.contact_email || "",
      phone: client.phone || c.phone || "",
      billing_name: client.billing_name || c.billing_name || "",
      billing_address: client.billing_address || c.billing_address || "",
      gstin: client.gstin || c.gstin || "",
      state: client.state || c.state || "",
      notes: client.notes || c.notes || "",
    };
    const changed = (Object.keys(merged) as (keyof typeof merged)[]).some((k) => (client[k] ?? "") !== merged[k]);
    if (changed) {
      await ws.updateClient(client.id, merged);
      console.log("  filled in empty client details");
    }
  } else if (data.client.billing_address || data.client.gstin || data.client.state || data.client.billing_name) {
    await ws.updateClient(client.id, {
      contact_name: data.client.contact_name ?? "",
      contact_email: data.client.contact_email ?? "",
      phone: data.client.phone ?? "",
      billing_name: data.client.billing_name ?? "",
      billing_address: data.client.billing_address ?? "",
      gstin: data.client.gstin ?? "",
      state: data.client.state ?? "",
      notes: data.client.notes ?? "",
    });
  }

  // ---------- projects ----------
  for (const p of projects) {
    const lookup = p.existing ?? p.name;
    const found = await one<{ id: string }>("SELECT id FROM projects WHERE client_id=? AND lower(name)=lower(?)", [client.id, lookup]);
    if (p.existing && !found) throw new Error(`Project "${p.existing}" was not found for ${client.name}. Stopped before changing it.`);
    let projectId: string;
    if (found) {
      projectId = found.id;
      console.log(`\nUpdating project: ${lookup}`);
    } else {
      const created = await ws.createProject(client.id, {
        name: p.name,
        summary: p.summary,
        stage: p.stage?.id ?? "lead",
        stageNote: p.stage?.note,
        estimatePaise: p.estimate_rupees ? parseRupees(p.estimate_rupees, { allowZero: true }) : null,
        source: p.source,
      });
      projectId = created.id;
      console.log(`\nCreated project: ${p.name}`);
    }

    // Stage: only for a project that has none yet (a new project starts at the given stage when created).
    const current = await wf.currentStageId(projectId);
    if (found && p.stage && !current) {
      await wf.moveStage(projectId, p.stage.id, "start", p.stage.note);
      console.log(`  stage set: ${p.stage.id}`);
    } else if (!found && p.stage) {
      console.log(`  stage: ${p.stage.id}`);
    } else if (p.stage && current) {
      console.log(`  stage kept: ${current} (already set; move it in the app if needed)`);
    }

    // Register: skip entries already present with the same type and text.
    const have = await reg.listEntries(projectId);
    const key = (t: string, x: string) => `${t}|${x.trim().toLowerCase()}`;
    const seen = new Set(have.map((e) => key(e.type, e.text)));
    for (const s of p.supersede) {
      const old = have.find((e) => e.code === s.code);
      if (!old) throw new Error(`${s.code} does not exist in "${lookup}".`);
      if (seen.has(key(old.type, s.entry.text))) {
        console.log(`  skip supersede ${s.code} (new wording already present)`);
        continue;
      }
      if (old.status !== "active") {
        console.log(`  skip supersede ${s.code} (already ${old.status})`);
        continue;
      }
      const fresh = await reg.supersedeEntry(projectId, s.code, s.entry);
      seen.add(key(old.type, s.entry.text));
      console.log(`  ${s.code} -> ${fresh.code}  ${fresh.text.slice(0, 70)}`);
    }
    for (const c of p.close) {
      const e = have.find((x) => x.code === c.code);
      if (e && e.status === "active") {
        await reg.closeEntry(projectId, c.code, c.resolution);
        console.log(`  closed ${c.code}`);
      }
    }
    let added = 0;
    for (const e of p.entries) {
      if (!reg.isEntryType(e.type) || seen.has(key(e.type, e.text))) continue;
      const a = await reg.addEntry(projectId, { ...e, type: e.type });
      seen.add(key(e.type, e.text));
      added++;
      console.log(`  ${a.code}  ${a.text.slice(0, 80)}`);
    }
    if (added) await reg.writeSnapshot(projectId);

    for (const pa of p.parameters) await params.setParameter(projectId, pa.name, pa.value, pa.source);

    const stored = new Set((await all<{ sha256: string }>("SELECT sha256 FROM files WHERE project_id=?", [projectId])).map((f) => f.sha256));
    for (const f of p.files) {
      const full = resolve(f.path);
      if (stored.has(sha256(full))) {
        console.log(`  file already stored: ${path.basename(full)}`);
        continue;
      }
      const blob = new File([fs.readFileSync(full)], path.basename(full));
      await ws.saveUpload(projectId, blob, f.note);
      stored.add(sha256(full));
      console.log(`  file  ${path.basename(full)}`);
    }

    for (const d of p.documents) {
      const r = await docs.importDocument(projectId, d.type, d.title, fs.readFileSync(resolve(d.path), "utf8"), d.note);
      console.log(r.created ? `  document (draft, not approved): ${d.title}` : `  document already there: ${d.title}`);
    }
    console.log(`  Open: http://127.0.0.1:3000/projects/${projectId}`);
  }

  // ---------- retire empty projects ----------
  for (const r of data.retire_empty_projects) {
    const p = await one<{ id: string }>("SELECT id FROM projects WHERE client_id=? AND lower(name)=lower(?)", [client.id, r.name]);
    if (!p) {
      console.log(`\nNo project called "${r.name}" to retire.`);
      continue;
    }
    const counts = await one<{ n: number }>(
      `SELECT (SELECT COUNT(*) FROM register_entries WHERE project_id=?) + (SELECT COUNT(*) FROM documents WHERE project_id=?)
        + (SELECT COUNT(*) FROM files WHERE project_id=?) + (SELECT COUNT(*) FROM tasks WHERE project_id=?)
        + (SELECT COUNT(*) FROM bills WHERE project_id=?) + (SELECT COUNT(*) FROM followups WHERE project_id=?) AS n`,
      [p.id, p.id, p.id, p.id, p.id, p.id],
    );
    if (Number(counts?.n ?? 1) > 0) {
      console.log(`\n"${r.name}" is not empty, so it was left as it is.`);
      continue;
    }
    if ((await wf.currentStageId(p.id)) === wf.LOST.id) {
      console.log(`\n"${r.name}" is already retired.`);
      continue;
    }
    if (!(await wf.currentStageId(p.id))) await wf.moveStage(p.id, "lead", "start", "Empty project, set up only to be retired");
    await wf.moveStage(p.id, wf.LOST.id, "lost", r.reason);
    console.log(`\nRetired empty project "${r.name}" (marked stopped; it can be reopened).`);
  }

  console.log("\nDone.");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
