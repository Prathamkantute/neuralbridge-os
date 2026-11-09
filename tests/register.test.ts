import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

// Real database in a throwaway folder. Must be set before the app modules load.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nb-test-"));
process.env.NB_DATA_DIR = tmp;
delete process.env.DATABASE_URL;

type Mods = {
  reg: typeof import("../src/lib/register");
  ws: typeof import("../src/lib/workspace");
  db: typeof import("../src/lib/db");
  tasks: typeof import("../src/lib/tasks/tasks");
};
let m: Mods;
let projectId: string;

beforeAll(async () => {
  m = {
    reg: await import("../src/lib/register"),
    ws: await import("../src/lib/workspace"),
    db: await import("../src/lib/db"),
    tasks: await import("../src/lib/tasks/tasks"),
  };
  const client = await m.ws.createClient({ name: "Test Client" });
  projectId = (await m.ws.createProject(client.id, { name: "Test Project" })).id;
});

const version = async () => (await m.db.one<{ v: number }>("SELECT register_version AS v FROM projects WHERE id=?", [projectId]))!.v;

describe("register field rules", () => {
  const base = { text: "x", source: "Owner, call, 1 Oct" };
  it("needs text, source and a known type", () => {
    expect(m.reg.validateEntry({ type: "CF", text: " ", source: "s" })).toHaveLength(1);
    expect(m.reg.validateEntry({ type: "CF", text: "t", source: "" })).toHaveLength(1);
    expect(m.reg.validateEntry({ type: "XX", ...base })).toHaveLength(1);
    expect(m.reg.validateEntry({ type: "CF", ...base })).toEqual([]);
  });
  it("assumption must say what changes if wrong", () => {
    expect(m.reg.validateEntry({ type: "AS", ...base })[0]).toMatch(/what changes if it is wrong/);
    expect(m.reg.validateEntry({ type: "AS", ...base, consequence: "Scope grows" })).toEqual([]);
  });
  it("dependency needs owner and what it blocks; risk needs owner", () => {
    expect(m.reg.validateEntry({ type: "DEP", ...base })).toHaveLength(2);
    expect(m.reg.validateEntry({ type: "DEP", ...base, owner: "Client", blocks: "G1" })).toEqual([]);
    expect(m.reg.validateEntry({ type: "RISK", ...base })).toHaveLength(1);
    expect(m.reg.validateEntry({ type: "RISK", ...base, owner: "Pratham" })).toEqual([]);
  });
});

describe("register history", () => {
  it("gives permanent sequential IDs and bumps the version on each change", async () => {
    const v0 = await version();
    const a = await m.reg.addEntry(projectId, { type: "CF", text: "Budget is 40000.", source: "Owner, email, 1 Oct" });
    const b = await m.reg.addEntry(projectId, { type: "CF", text: "Wants a bot.", source: "Owner, call, 1 Oct" });
    expect([a.code, b.code]).toEqual(["CF-01", "CF-02"]);
    expect(await version()).toBe(v0 + 2);
    await expect(m.reg.addEntry(projectId, { type: "AS", text: "x", source: "us" })).rejects.toThrow(/what changes/);
    expect(await version()).toBe(v0 + 2);
  });

  it("supersedes instead of editing; old entry stays and leaves the agent view", async () => {
    const v0 = await version();
    const fresh = await m.reg.supersedeEntry(projectId, "CF-01", { text: "Budget is 50000.", source: "Owner, email, 3 Oct" });
    expect(fresh.code).toBe("CF-03");
    expect(fresh.supersedes_code).toBe("CF-01");
    const entries = await m.reg.listEntries(projectId);
    const old = entries.find((e) => e.code === "CF-01")!;
    expect(old.status).toBe("superseded");
    expect(old.superseded_by_code).toBe("CF-03");
    expect(old.text).toBe("Budget is 40000.");
    expect(await version()).toBe(v0 + 1);
    const text = m.reg.registerAsText(entries);
    expect(text).not.toContain("40000");
    expect(text).toContain("[CF-03]");
    await expect(m.reg.supersedeEntry(projectId, "CF-01", { text: "y", source: "z" })).rejects.toThrow(/superseded/);
  });

  it("closes only with a written resolution, and only once", async () => {
    await m.reg.addEntry(projectId, { type: "OD", text: "Which channel first?", source: "Call, 1 Oct" });
    await expect(m.reg.closeEntry(projectId, "OD-01", "  ")).rejects.toThrow(/resolution/);
    await m.reg.closeEntry(projectId, "OD-01", "Client chose Instagram, email 4 Oct");
    await expect(m.reg.closeEntry(projectId, "OD-01", "again")).rejects.toThrow(/already closed/);
  });

  it("rewrites register.md on every change, superseded entries kept and marked", async () => {
    const p = (await m.ws.getProject(projectId))!;
    const md = fs.readFileSync(path.join(m.ws.projectFolder(p), "register.md"), "utf8");
    expect(md).toContain(`Register version ${p.register_version}`);
    expect(md).toMatch(/\[CF-01\].*replaced by CF-03/);
  });
});

describe("the database refuses to lose history", () => {
  it("refuses deleting or rewriting register entries, and reopening closed ones", async () => {
    await expect(m.db.run("DELETE FROM register_entries WHERE project_id=?", [projectId])).rejects.toThrow(/never deleted/);
    await expect(m.db.run("UPDATE register_entries SET text='changed' WHERE code='CF-02'")).rejects.toThrow(/never rewritten/);
    await expect(m.db.run("UPDATE register_entries SET status='active' WHERE code='OD-01'")).rejects.toThrow(/cannot change/);
  });

  it("freezes approved document versions and refuses deleting documents", async () => {
    const docId = m.db.newId();
    const verId = m.db.newId();
    const now = m.db.now();
    await m.db.run("INSERT INTO documents (id, project_id, doc_type, title, folder, created_at) VALUES (?,?,?,?,?,?)", [docId, projectId, "sow", "T", tmp, now]);
    await m.db.run(
      "INSERT INTO document_versions (id, document_id, version, content_path, created_by, register_version, status, created_at) VALUES (?,?,?,?,?,?,?,?)",
      [verId, docId, 1, path.join(tmp, "v.md"), "test", 1, "approved", now],
    );
    await expect(m.db.run("UPDATE document_versions SET status='draft' WHERE id=?", [verId])).rejects.toThrow(/frozen/);
    await expect(m.db.run("DELETE FROM document_versions WHERE id=?", [verId])).rejects.toThrow(/never deleted/);
    await expect(m.db.run("DELETE FROM documents WHERE id=?", [docId])).rejects.toThrow(/never deleted/);
  });

  it("refuses deleting or editing the audit log, tasks and agent runs", async () => {
    const now = m.db.now();
    await m.db.run("INSERT INTO tasks (id, project_id, title, instruction, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?)", [m.db.newId(), projectId, "t", "i", "done", now, now]);
    await m.db.run("INSERT INTO agent_runs (id, agent, provider, status, created_at) VALUES (?,?,?,?,?)", [m.db.newId(), "drafter", "mock", "done", now]);
    for (const t of ["audit_log", "tasks", "agent_runs"]) {
      await expect(m.db.run(`DELETE FROM ${t}`)).rejects.toThrow(/never deleted|append-only/);
    }
    await expect(m.db.run("UPDATE audit_log SET actor='someone'")).rejects.toThrow(/append-only/);
  });
});

describe("gates", () => {
  it("clear in order, need a named approver and evidence, and are permanent", async () => {
    await expect(m.ws.approveGate(projectId, "G1", "Asha (client)", "Email 5 Oct")).rejects.toThrow(/next gate is G0/);
    await expect(m.ws.approveGate(projectId, "G0", " ", "Email 5 Oct")).rejects.toThrow(/named approver/);
    await expect(m.ws.approveGate(projectId, "G0", "Asha", " ")).rejects.toThrow(/evidence/);
    await m.ws.approveGate(projectId, "G0", "Asha (client)", "Signed SOW, email 5 Oct");
    await expect(m.db.run("DELETE FROM gate_approvals")).rejects.toThrow(/never deleted/);
    await expect(m.db.run("UPDATE gate_approvals SET approver='x'")).rejects.toThrow(/permanent/);
  });
});

describe("plan validation", () => {
  const workers = ["drafter", "checker", "researcher"];
  const step = (uses: number[], agent = "drafter") => ({ agent, title: "t", instruction: "i", uses });
  it("only lets a step use earlier steps", () => {
    expect(m.tasks.validatePlan({ summary: "", questions: [], steps: [step([]), step([1])] }, workers)).toEqual([]);
    expect(m.tasks.validatePlan({ summary: "", questions: [], steps: [step([1])] }, workers)).toHaveLength(1);
    expect(m.tasks.validatePlan({ summary: "", questions: [], steps: [step([]), step([2])] }, workers)).toHaveLength(1);
  });
  it("rejects more than 8 steps, the orchestrator as a worker, and agents not in settings", () => {
    expect(m.tasks.PlanSchema.safeParse({ summary: "", steps: Array(9).fill(step([])) }).success).toBe(false);
    expect(m.tasks.validatePlan({ summary: "", questions: [], steps: [step([], "orchestrator")] }, workers)).toHaveLength(1);
    expect(m.tasks.validatePlan({ summary: "", questions: [], steps: [step([], "lawyer")] }, workers)[0]).toMatch(/not in your settings/);
  });
});
