import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { all, one, run, newId, now } from "../db";
import { audit, operator } from "../audit";
import { CONFIG_DIR, ensureDir } from "../paths";
import { getProject, projectFolder, listFiles, readableText } from "../workspace";
import { listEntries, registerAsText } from "../register";
import { callAgent } from "../llm/run";
import { workerAgents } from "../llm/config";
import { emit } from "../events";
import type { AgentName } from "../llm/types";

export type TaskStatus = "planning" | "plan_failed" | "awaiting_approval" | "running" | "done" | "failed" | "interrupted" | "cancelled";

export const StepSchema = z.object({
  agent: z.string().regex(/^[a-z][a-z0-9_]{0,40}$/),
  title: z.string().min(1).max(120),
  instruction: z.string().min(1),
  uses: z.array(z.number().int().positive()).default([]),
});

export const PlanSchema = z.object({
  summary: z.string(),
  questions: z.array(z.string()).default([]),
  steps: z.array(StepSchema).max(8),
});

export type Plan = z.infer<typeof PlanSchema>;

export type StepState = { status: "pending" | "running" | "done" | "failed"; outputPath?: string; error?: string; runId?: string };

export type StoredPlan = Plan & { stepState: StepState[] };

export type TaskRow = {
  id: string;
  project_id: string;
  title: string;
  instruction: string;
  status: TaskStatus;
  plan: string | null;
  current_step: number;
  error: string | null;
  created_at: string;
  updated_at: string;
};

export async function listTasks(projectId: string): Promise<TaskRow[]> {
  return all<TaskRow>("SELECT * FROM tasks WHERE project_id=? ORDER BY created_at DESC", [projectId]);
}

export async function getTask(id: string): Promise<TaskRow | undefined> {
  return one<TaskRow>("SELECT * FROM tasks WHERE id=?", [id]);
}

export function parsePlan(t: TaskRow): StoredPlan | null {
  if (!t.plan) return null;
  try {
    return JSON.parse(t.plan) as StoredPlan;
  } catch {
    return null;
  }
}

function taskDir(projectFolderPath: string, taskId: string) {
  return ensureDir(path.join(projectFolderPath, "tasks", taskId));
}

async function update(id: string, fields: Partial<Pick<TaskRow, "status" | "plan" | "current_step" | "error" | "instruction">>) {
  const keys = Object.keys(fields) as (keyof typeof fields)[];
  await run(`UPDATE tasks SET ${keys.map((k) => `${k}=?`).join(", ")}, updated_at=? WHERE id=?`, [
    ...keys.map((k) => (fields[k] ?? null) as string | number | null),
    now(),
    id,
  ]);
}

/** Validate a plan beyond its shape: step references must point backwards. */
export function validatePlan(plan: Plan, workers: string[]): string[] {
  const errors: string[] = [];
  plan.steps.forEach((s, i) => {
    if (!workers.includes(s.agent)) errors.push(`Step ${i + 1} uses an agent called "${s.agent}", which is not in your settings.`);
    for (const u of s.uses) if (u < 1 || u > i) errors.push(`Step ${i + 1} uses step ${u}, which does not come before it.`);
  });
  return errors;
}

async function projectContext(projectId: string): Promise<string> {
  const project = (await getProject(projectId))!;
  const entries = await listEntries(projectId);
  const files = await listFiles(projectId);
  const readable = files
    .map((f) => ({ f, text: readableText(f) }))
    .filter((x) => x.text)
    .slice(0, 10)
    .map((x) => `### File: ${x.f.name}${x.f.note ? ` (${x.f.note})` : ""}\n${x.text!.slice(0, 20000)}`);
  const company = fs.readFileSync(path.join(CONFIG_DIR, "company.json"), "utf8");
  return [
    `NEURALBRIDGE DETAILS (us; may be used without citation; Pratham Kantute is the founder and sender of all messages):\n${company}`,
    `TODAY: ${now().slice(0, 10)}`,
    `CLIENT: ${project.client_name}`,
    `PROJECT: ${project.name}${project.summary ? ` - ${project.summary}` : ""}`,
    `PROJECT REGISTER (version ${project.register_version}). The only agreed facts:\n${registerAsText(entries)}`,
    readable.length ? `PROJECT FILES (text files only; PDFs and Word files are not read):\n${readable.join("\n\n")}` : "PROJECT FILES: none readable",
  ].join("\n\n---\n\n");
}

export async function createTask(projectId: string, title: string, instruction: string): Promise<string> {
  if (!title.trim() || !instruction.trim()) throw new Error("A task needs a title and an instruction.");
  const id = newId();
  await run("INSERT INTO tasks (id, project_id, title, instruction, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?)", [
    id, projectId, title.trim(), instruction.trim(), "planning", now(), now(),
  ]);
  await audit({ actor: operator(), action: "task.create", entity: "task", entityId: id, projectId, detail: { title } });
  void planInBackground(id);
  return id;
}

export async function replan(taskId: string, instruction: string): Promise<void> {
  const t = await getTask(taskId);
  if (!t) throw new Error("Task not found.");
  if (!["awaiting_approval", "plan_failed", "done", "failed", "interrupted", "cancelled"].includes(t.status)) throw new Error("This task is busy.");
  await update(taskId, { status: "planning", instruction: instruction.trim() || t.instruction, plan: null, error: null, current_step: 0 });
  await audit({ actor: operator(), action: "task.replan", entity: "task", entityId: taskId, projectId: t.project_id });
  void planInBackground(taskId);
}

async function planInBackground(taskId: string) {
  const t = (await getTask(taskId))!;
  const project = (await getProject(t.project_id))!;
  try {
    const user = `${await projectContext(t.project_id)}\n\n---\n\nTASK FROM PRATHAM: ${t.title}\n${t.instruction}`;
    const res = await callAgent("orchestrator", user, {
      projectId: t.project_id,
      taskId,
      logDir: taskDir(projectFolder(project), taskId),
      label: `Planning: ${t.title}`,
    });
    const raw = res.text.trim().replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
    const json = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
    const parsed = PlanSchema.safeParse(json);
    if (!parsed.success) throw new Error("The plan was not in the required format: " + parsed.error.issues.map((i) => i.message).join("; "));
    const errors = validatePlan(parsed.data, workerAgents().map((w) => w.name));
    if (errors.length) throw new Error(errors.join(" "));
    const stored: StoredPlan = { ...parsed.data, stepState: parsed.data.steps.map(() => ({ status: "pending" })) };
    await update(taskId, { status: "awaiting_approval", plan: JSON.stringify(stored) });
    const ev = { taskId, projectId: t.project_id };
    await emit({ ...ev, type: "handoff", agent: "orchestrator", detail: { from: "orchestrator", to: "you", label: `Plan ready: ${t.title}` } });
    await emit({ ...ev, type: "awaiting_approval", agent: "orchestrator", detail: { kind: "plan", title: t.title } });
  } catch (e) {
    await update(taskId, { status: "plan_failed", error: e instanceof Error ? e.message : String(e) });
  }
}

/** Nothing runs until Pratham approves the plan. */
export async function approveAndRun(taskId: string): Promise<void> {
  const t = await getTask(taskId);
  if (!t) throw new Error("Task not found.");
  if (t.status !== "awaiting_approval") throw new Error("Only a plan waiting for approval can be started.");
  const plan = parsePlan(t);
  if (!plan || !plan.steps.length) throw new Error("This plan has no steps. Answer its questions and plan again.");
  await update(taskId, { status: "running", error: null });
  await audit({ actor: operator(), action: "task.approve_plan", entity: "task", entityId: taskId, projectId: t.project_id, detail: { steps: plan.steps.length } });
  await emit({ type: "approved", agent: "you", taskId, projectId: t.project_id, detail: { kind: "plan", title: t.title } });
  void runSteps(taskId);
}

/** Continue from the first step that is not done. Earlier outputs are reused, not redone. */
export async function resume(taskId: string): Promise<void> {
  const t = await getTask(taskId);
  if (!t) throw new Error("Task not found.");
  if (!["failed", "interrupted"].includes(t.status)) throw new Error("Only a failed or interrupted task can be resumed.");
  await update(taskId, { status: "running", error: null });
  await audit({ actor: operator(), action: "task.resume", entity: "task", entityId: taskId, projectId: t.project_id });
  void runSteps(taskId);
}

export async function cancel(taskId: string): Promise<void> {
  const t = await getTask(taskId);
  if (!t) throw new Error("Task not found.");
  if (t.status === "running") throw new Error("A running step cannot be stopped midway in v1. Wait for it to finish.");
  await update(taskId, { status: "cancelled" });
  await audit({ actor: operator(), action: "task.cancel", entity: "task", entityId: taskId, projectId: t.project_id });
}

async function runSteps(taskId: string) {
  const t = (await getTask(taskId))!;
  const plan = parsePlan(t)!;
  const project = (await getProject(t.project_id))!;
  const dir = taskDir(projectFolder(project), taskId);
  const context = await projectContext(t.project_id);

  for (let i = 0; i < plan.steps.length; i++) {
    if (plan.stepState[i]?.status === "done") continue;
    const step = plan.steps[i];
    const sources = step.uses.length ? step.uses.map((u) => plan.steps[u - 1].agent) : ["orchestrator"];
    for (const from of [...new Set(sources)]) {
      await emit({ type: "handoff", agent: from, taskId, projectId: t.project_id, detail: { from, to: step.agent, label: `Step ${i + 1}: ${step.title}` } });
    }
    plan.stepState[i] = { status: "running" };
    await update(taskId, { plan: JSON.stringify(plan), current_step: i + 1 });

    const earlier = step.uses
      .map((u) => {
        const st = plan.stepState[u - 1];
        const out = st?.outputPath && fs.existsSync(st.outputPath) ? fs.readFileSync(st.outputPath, "utf8") : "(missing)";
        return `### Output of step ${u} (${plan.steps[u - 1].agent}: ${plan.steps[u - 1].title})\n${out}`;
      })
      .join("\n\n");

    const user = [
      context,
      `OVERALL TASK: ${t.title}\n${t.instruction}`,
      earlier ? `EARLIER STEP OUTPUTS (review them; do not trust them blindly):\n${earlier}` : "",
      `YOUR STEP (${i + 1} of ${plan.steps.length}): ${step.title}\n${step.instruction}`,
      step.agent === "checker"
        ? "For this step, reply in plain Markdown (not JSON): a list of problems with severity, then a one-line verdict."
        : "",
    ]
      .filter(Boolean)
      .join("\n\n---\n\n");

    try {
      const res = await callAgent(step.agent as AgentName, user, {
        projectId: t.project_id,
        taskId,
        stepIndex: i + 1,
        logDir: dir,
        cwd: ensureDir(projectFolder(project, "workspace")),
        label: `Step ${i + 1} of ${plan.steps.length}: ${step.title}`,
        // Steps only run after you approve the plan or press Resume, so this is work you started.
        startedBy: "ceo",
      });
      const outPath = path.join(dir, `step-${String(i + 1).padStart(2, "0")}-${step.agent}.md`);
      fs.writeFileSync(outPath, res.text, "utf8");
      plan.stepState[i] = { status: "done", outputPath: outPath, runId: res.runId };
      await update(taskId, { plan: JSON.stringify(plan) });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      plan.stepState[i] = { status: "failed", error: msg };
      await update(taskId, { plan: JSON.stringify(plan), status: "failed", error: `Step ${i + 1} failed: ${msg}` });
      await audit({ actor: step.agent, action: "task.step_failed", entity: "task", entityId: taskId, projectId: t.project_id, detail: { step: i + 1, error: msg } });
      return;
    }
  }
  await update(taskId, { status: "done" });
  const lastAgent = plan.steps[plan.steps.length - 1].agent;
  await emit({ type: "handoff", agent: lastAgent, taskId, projectId: t.project_id, detail: { from: lastAgent, to: "you", label: `Result ready: ${t.title}` } });
  await emit({ type: "task_finished", agent: "orchestrator", taskId, projectId: t.project_id, detail: { title: t.title } });
  await audit({ actor: "orchestrator", action: "task.done", entity: "task", entityId: taskId, projectId: t.project_id });
}

export function readStepOutput(state: StepState | undefined): string | null {
  if (!state?.outputPath || !fs.existsSync(state.outputPath)) return null;
  return fs.readFileSync(state.outputPath, "utf8");
}
