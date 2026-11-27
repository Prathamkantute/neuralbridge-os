import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { one } from "./db";
import { CONFIG_DIR } from "./paths";
import { indiaDayStart } from "./events";

/**
 * Spending limits for AI calls (config/budget.json). Only Pratham sets them; there is no default amount.
 * Null = no limit set (Settings says so). When a limit is set, every call checks it first, and a limit that
 * cannot be checked (a run with no known price) stops the call: "could not check" is never "within budget".
 */
const BudgetSchema = z.object({
  daily_usd: z.number().positive().nullable(),
  per_task_usd: z.number().positive().nullable(),
});
export type BudgetCaps = { dailyUsd: number | null; perTaskUsd: number | null };
export type Spend = { usd: number; unpriced: number };

export function loadBudget(): BudgetCaps {
  const p = path.join(CONFIG_DIR, "budget.json");
  if (!fs.existsSync(p)) return { dailyUsd: null, perTaskUsd: null };
  const parsed = BudgetSchema.safeParse(JSON.parse(fs.readFileSync(p, "utf8")));
  if (!parsed.success) throw new Error("config/budget.json is not valid: limits must be positive numbers or null.");
  return { dailyUsd: parsed.data.daily_usd, perTaskUsd: parsed.data.per_task_usd };
}

/**
 * Money left under the tightest limit, in micro-USD, or why nothing may run. Pure, tested.
 * remainingMicro null = no limit applies.
 */
export function budgetLeft(caps: BudgetCaps, today: Spend, task: Spend | null): { remainingMicro: number | null; block: string | null } {
  const limits: { name: string; cap: number; spend: Spend }[] = [];
  if (caps.dailyUsd != null) limits.push({ name: "today's limit", cap: caps.dailyUsd, spend: today });
  if (caps.perTaskUsd != null && task) limits.push({ name: "this task's limit", cap: caps.perTaskUsd, spend: task });
  if (!limits.length) return { remainingMicro: null, block: null };
  const unpriced = limits.find((l) => l.spend.unpriced > 0);
  if (unpriced) {
    return {
      remainingMicro: 0,
      block: `${unpriced.spend.unpriced} earlier run(s) have no known price, so ${unpriced.name} cannot be checked. Add prices in config/agents.json or raise the limit in config/budget.json.`,
    };
  }
  const tight = limits.reduce((a, b) => (b.cap - b.spend.usd < a.cap - a.spend.usd ? b : a));
  const left = tight.cap - tight.spend.usd;
  if (left <= 0) return { remainingMicro: 0, block: `The ${tight.name} ($${tight.cap}) is used up. Raise it in config/budget.json to continue.` };
  return { remainingMicro: Math.floor(left * 1_000_000), block: null };
}

const SPEND = `SELECT COALESCE(SUM(cost_usd), 0) AS usd,
  COALESCE(SUM(CASE WHEN cost_usd IS NULL AND status='done' THEN 1 ELSE 0 END), 0) AS unpriced
  FROM agent_runs WHERE provider != 'mock'`;

async function spend(where: string, args: string[]): Promise<Spend> {
  const r = await one<{ usd: number; unpriced: number }>(`${SPEND} AND ${where}`, args);
  return { usd: Number(r?.usd ?? 0), unpriced: Number(r?.unpriced ?? 0) };
}

export async function spendToday(): Promise<Spend> {
  return spend("created_at >= ?", [indiaDayStart()]);
}

export async function currentBudget(taskId: string | null): Promise<ReturnType<typeof budgetLeft> & { caps: BudgetCaps; today: Spend }> {
  const caps = loadBudget();
  const today = await spendToday();
  const task = taskId ? await spend("task_id = ?", [taskId]) : null;
  return { ...budgetLeft(caps, today, task), caps, today };
}
