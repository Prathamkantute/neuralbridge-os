/**
 * The HQ company structure (config/org.json): floors, departments and employees.
 * Pure and safe in the browser. An employee is an identity backed by one agent; the Agent Floor shows
 * an agent's recorded activity on its one "primary" employee, so every movement still comes from agent_events.
 */

export type Floor = { level: number; name: string };
export type Department = { id: string; name: string; short: string; floor: number; color: string };
export type Employee = {
  id: string;
  title: string;
  dept: string;
  manager: string | null;
  runsOn: string | null;
  primary?: boolean;
  floor?: number;
  duties: string;
};
export type Org = { floors: Floor[]; departments: Department[]; employees: Employee[] };

/** An employee with everything the screens need. */
export type Staff = Employee & {
  level: number;
  color: string;
  short: string;
  deptName: string;
  /** Has an agent to do its work. */
  active: boolean;
  /** Paused by you on the Company page. */
  paused: boolean;
  /** Added automatically for an agent that no employee in org.json is primary for. */
  synthetic: boolean;
};

export const EMPLOYEE_ID_RE = /^[a-z][a-z0-9-]{1,39}$/;
const HEX_RE = /^#[0-9a-f]{6}$/i;

/** Everything wrong with the structure, in plain words. Empty means it is usable. */
export function orgProblems(org: Org, agentNames: string[]): string[] {
  const out: string[] = [];
  const levels = new Set(org.floors.map((f) => f.level));
  const depts = new Map(org.departments.map((d) => [d.id, d]));
  const ids = new Set<string>();
  const primaries = new Map<string, string>();
  for (const d of org.departments) {
    if (!levels.has(d.floor)) out.push(`Department ${d.id} is on floor ${d.floor}, which is not in the floor list.`);
    if (!HEX_RE.test(d.color)) out.push(`Department ${d.id} needs a colour like #3d4f8a.`);
    if (!/^[A-Z]{2}$/.test(d.short)) out.push(`Department ${d.id} needs a 2-letter short code in capitals.`);
  }
  for (const e of org.employees) {
    if (!EMPLOYEE_ID_RE.test(e.id)) out.push(`Employee id "${e.id}" must be lowercase letters, numbers and dashes.`);
    if (ids.has(e.id)) out.push(`Employee id "${e.id}" is used twice.`);
    ids.add(e.id);
    if (!depts.has(e.dept)) out.push(`${e.id}: department "${e.dept}" does not exist.`);
    if (e.floor != null && !levels.has(e.floor)) out.push(`${e.id}: floor ${e.floor} does not exist.`);
    if (e.runsOn && !agentNames.includes(e.runsOn)) out.push(`${e.id}: runs on "${e.runsOn}", which is not in config/agents.json.`);
    if (e.primary && !e.runsOn) out.push(`${e.id}: only an employee with an agent can be primary.`);
    if (e.primary && e.runsOn) {
      const other = primaries.get(e.runsOn);
      if (other) out.push(`Agent "${e.runsOn}" has two primary employees: ${other} and ${e.id}.`);
      else primaries.set(e.runsOn, e.id);
    }
  }
  const byId = new Map(org.employees.map((e) => [e.id, e]));
  for (const e of org.employees) {
    if (e.manager && !byId.has(e.manager)) out.push(`${e.id}: manager "${e.manager}" does not exist.`);
    // Walk up the reporting line; seeing an id twice means a loop.
    const seen = new Set<string>([e.id]);
    for (let m = e.manager; m; m = byId.get(m)?.manager ?? null) {
      if (seen.has(m)) {
        out.push(`${e.id}: the reporting line loops back on itself.`);
        break;
      }
      seen.add(m);
    }
  }
  return out;
}

/**
 * Employees ready for the screens. An agent that no employee is primary for (for example one you added in
 * Settings) gets its own employee on the operations floor, so its work is never hidden.
 */
export function resolveOrg(
  org: Org,
  agents: { name: string; label: string; description: string; color: string }[],
  paused: Set<string>,
): { staff: Staff[]; primaryByAgent: Record<string, string> } {
  const depts = new Map(org.departments.map((d) => [d.id, d]));
  const primaryByAgent: Record<string, string> = {};
  for (const e of org.employees) if (e.primary && e.runsOn) primaryByAgent[e.runsOn] = e.id;
  const staff: Staff[] = org.employees.map((e) => {
    const d = depts.get(e.dept)!;
    return {
      ...e, level: e.floor ?? d.floor, color: d.color, short: d.short, deptName: d.name,
      active: Boolean(e.runsOn), paused: paused.has(e.id), synthetic: false,
    };
  });
  const opsLevel = org.floors.some((f) => f.level === 10) ? 10 : (org.floors[0]?.level ?? 1);
  for (const a of agents) {
    if (primaryByAgent[a.name]) continue;
    const id = `agent-${a.name.replace(/_/g, "-")}`.slice(0, 40);
    primaryByAgent[a.name] = id;
    staff.push({
      id, title: a.label, dept: "exe", manager: null, runsOn: a.name, primary: true, duties: a.description, level: opsLevel,
      color: a.color, short: "AG", deptName: "Added agents", active: true, paused: paused.has(id), synthetic: true,
    });
  }
  return { staff, primaryByAgent };
}

/** Which employee an agent event belongs to: the one named on the event, else the agent's primary employee. */
export function employeeOf(agent: string | null, named: unknown, primaryByAgent: Record<string, string>): string | null {
  if (typeof named === "string" && EMPLOYEE_ID_RE.test(named)) return named;
  if (!agent || agent === "you") return agent;
  return primaryByAgent[agent] ?? agent;
}

/** The same event, with agents replaced by employees (including both ends of a handover). Nothing else changes. */
export function toStaffEvent<E extends { agent: string | null; detail?: Record<string, unknown> | null }>(e: E, primaryByAgent: Record<string, string>): E {
  const d = e.detail ?? {};
  const detail: Record<string, unknown> = { ...d };
  if (typeof d.from === "string") detail.from = employeeOf(d.from, d.fromEmployee, primaryByAgent);
  if (typeof d.to === "string") detail.to = employeeOf(d.to, d.toEmployee, primaryByAgent);
  return { ...e, agent: employeeOf(e.agent, d.employee, primaryByAgent), detail };
}
