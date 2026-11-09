import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { all, now, run } from "./db";
import { audit, operator } from "./audit";
import { CONFIG_DIR } from "./paths";
import { loadAgentsFile } from "./llm/config";
import { agentColor } from "./world/look";
import { displayName } from "./floor-state";
import { orgProblems, resolveOrg, type Org, type Staff } from "./org";

const OrgSchema = z.object({
  floors: z.array(z.object({ level: z.number().int().min(1).max(99), name: z.string().min(1).max(60) })).min(1),
  departments: z.array(z.object({ id: z.string().min(1).max(20), name: z.string().min(1).max(60), short: z.string(), floor: z.number().int(), color: z.string() })),
  employees: z.array(
    z.object({
      id: z.string(),
      title: z.string().min(1).max(60),
      dept: z.string(),
      manager: z.string().nullable(),
      runsOn: z.string().nullable(),
      primary: z.boolean().optional(),
      floor: z.number().int().optional(),
      duties: z.string().max(240),
    }),
  ),
});

/** config/org.json, checked. Read fresh each time so edits apply without a restart. Throws a plain message if it is wrong. */
export function loadOrg(): Org {
  const parsed = OrgSchema.safeParse(JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, "org.json"), "utf8")));
  if (!parsed.success) throw new Error("config/org.json is invalid: " + parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const problems = orgProblems(parsed.data, Object.keys(loadAgentsFile().agents));
  if (problems.length) throw new Error("config/org.json: " + problems.join(" "));
  return parsed.data;
}

/** Employees you have paused: the latest status row per employee wins. */
export async function pausedEmployees(): Promise<Set<string>> {
  const rows = await all<{ employee: string; status: string }>(
    `SELECT employee, status FROM employee_status_log WHERE id IN (SELECT MAX(id) FROM employee_status_log GROUP BY employee)`,
  );
  return new Set(rows.filter((r) => r.status === "paused").map((r) => r.employee));
}

export type StaffView = Staff & { provider: string; model: string | null; agentLabel: string };
export type HqData = { floors: Org["floors"]; departments: Org["departments"]; staff: StaffView[]; primaryByAgent: Record<string, string> };

/** Everything the HQ screens need, ready to send to the browser (no keys, no client data). */
export async function hqData(): Promise<HqData> {
  const org = loadOrg();
  const agents = loadAgentsFile().agents;
  const list = Object.entries(agents).map(([name, a]) => ({ name, label: a.label || displayName(name), description: a.description, color: agentColor(name) }));
  const { staff, primaryByAgent } = resolveOrg(org, list, await pausedEmployees());
  return {
    floors: org.floors,
    departments: org.departments,
    primaryByAgent,
    staff: staff.map((s) => {
      const a = s.runsOn ? agents[s.runsOn] : undefined;
      return { ...s, provider: a?.provider ?? "none", model: a?.model ?? null, agentLabel: s.runsOn ? (a?.label || displayName(s.runsOn)) : "" };
    }),
  };
}

/** The employee doing this agent call: the one named, else the agent's primary employee. */
export async function staffFor(agent: string, named?: string | null): Promise<Staff | null> {
  const data = await hqData();
  const id = named ?? data.primaryByAgent[agent];
  return data.staff.find((s) => s.id === id) ?? null;
}

async function setStatus(employee: string, status: "paused" | "active", reason: string): Promise<void> {
  const data = await hqData();
  const who = data.staff.find((s) => s.id === employee);
  if (!who) throw new Error("No such employee.");
  if (!who.active) throw new Error(`${who.title} is not active yet, so there is nothing to pause.`);
  if ((status === "paused") === who.paused) throw new Error(`${who.title} is already ${status === "paused" ? "paused" : "working normally"}.`);
  await run("INSERT INTO employee_status_log (at, employee, status, by_name, reason) VALUES (?,?,?,?,?)", [now(), employee, status, operator(), reason.trim() || null]);
  await audit({ actor: operator(), action: status === "paused" ? "employee.pause" : "employee.resume", entity: "employee", entityId: employee, detail: { reason } });
}

/** Stop an employee taking any new work. Work already running finishes. Only you can do this. */
export const pauseEmployee = (employee: string, reason: string) => setStatus(employee, "paused", reason);
export const resumeEmployee = (employee: string, reason: string) => setStatus(employee, "active", reason);
