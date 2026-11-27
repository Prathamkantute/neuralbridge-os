import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nb-stop-"));
process.env.NB_DATA_DIR = tmp;
delete process.env.DATABASE_URL;

import { run, now } from "../src/lib/db";
import { createClient, createProject } from "../src/lib/workspace";
import { cancel, getTask, listMessages } from "../src/lib/tasks/tasks";

describe("stopping a task", () => {
  it("stops a running task, records why, and refuses to stop it twice", async () => {
    const c = await createClient({ name: "Stop Test Client" });
    const p = await createProject(c.id, { name: "Stop Test" });
    await run("INSERT INTO tasks (id, project_id, title, instruction, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?)", ["stoptask1", p.id, "T", "I", "running", now(), now()]);
    await cancel("stoptask1");
    const t = await getTask("stoptask1");
    expect(t?.status).toBe("cancelled");
    expect(t?.error).toMatch(/Stopped by Pratham/);
    expect((await listMessages("stoptask1")).some((m) => m.from_who === "you" && /Stop this task/.test(m.text))).toBe(true);
    await expect(cancel("stoptask1")).rejects.toThrow(/already ended/);
  });
});
