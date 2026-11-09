import { all, now, run } from "../db";
import type { Candidate, FailureKind, HealthEvent, HealthKind, RoutePlan } from "./router";

/** Record how a model call went. Append-only; the router's rest periods are worked out from these rows. */
export async function recordHealth(key: string, kind: FailureKind, retryAfterSeconds: number | null, detail?: string): Promise<void> {
  // A bad request or refusal says nothing about whether the model is up, so it does not affect its health.
  if (kind === "bad_request" || kind === "refusal") return;
  try {
    await run("INSERT INTO provider_health (at, model_key, kind, retry_after_s, detail) VALUES (?,?,?,?,?)", [
      now(), key, kind, retryAfterSeconds, detail ? detail.slice(0, 300) : null,
    ]);
  } catch {
    // Health is advisory. Failing to write it must never break the real work.
  }
}

/** Health rows for these models in the last day, oldest first. */
export async function recentHealth(keys: string[], sinceMs = Date.now() - 86_400_000): Promise<HealthEvent[]> {
  if (!keys.length) return [];
  const rows = await all<{ model_key: string; at: string; kind: HealthKind; retry_after_s: number | null }>(
    `SELECT model_key, at, kind, retry_after_s FROM provider_health WHERE model_key IN (${keys.map(() => "?").join(",")}) AND at >= ? ORDER BY id`,
    [...keys, new Date(sinceMs).toISOString()],
  );
  return rows.map((r) => ({ key: r.model_key, at: Date.parse(r.at), kind: r.kind, retryAfterSeconds: r.retry_after_s }));
}

/** Keep the router's reasoning for every call, so any choice can be explained later. */
export async function logRoute(r: {
  runId: string | null;
  agent: string;
  cls: string | null;
  dataClass: string;
  critical: boolean;
  startedBy: string;
  plan: RoutePlan;
  used: Candidate | null;
  fallbacks: number;
  downgraded: boolean;
}): Promise<void> {
  try {
    await run(
      `INSERT INTO route_decisions (at, run_id, agent, routing_class, data_class, critical, started_by, considered, used_key, fallbacks, downgraded, est_cost_micro)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        now(), r.runId, r.agent, r.cls, r.dataClass, r.critical ? 1 : 0, r.startedBy, JSON.stringify(r.plan.considered),
        r.used?.key ?? null, r.fallbacks, r.downgraded ? 1 : 0, r.used?.estCostMicro ?? null,
      ],
    );
  } catch {
    // Same as health: never break the real work over a log row.
  }
}
