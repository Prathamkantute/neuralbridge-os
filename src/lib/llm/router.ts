/**
 * Model router. Plain deterministic code, no AI (docs/hq ADR-7).
 * Picks which models an agent call may use, in order, and explains every model it dropped.
 * Pure: everything it needs is passed in, so every rule is unit-tested (tests/router.test.ts).
 */
import { PROVIDERS, type ProviderId } from "./catalog";

/** How sensitive the input is. Decides which providers are allowed before price is even considered. */
export type DataClass = "public" | "internal" | "client" | "restricted";

export const ROUTING_CLASSES = ["R1", "R2", "R3", "R4", "R5", "R6", "R7"] as const;
export type RoutingClass = (typeof ROUTING_CLASSES)[number];

export type PricePoint = { from: string | null; in: number; out: number; longOver?: number; inLong?: number; outLong?: number };

export type ModelRow = {
  key: string;
  provider: ProviderId;
  model: string;
  tier: number;
  ctx: number | null;
  status: "active" | "candidate" | "retired";
  prices: PricePoint[];
  source: string;
  verified: string;
};

export type ClassPolicy = { label?: string; candidates: string[]; publicExtra?: string[]; minTierCritical: number };
export type RoutingPolicy = { minSamplesToReorder: number; classes: Record<RoutingClass, ClassPolicy> };

export type HealthKind = "ok" | "rate_limit" | "quota" | "server" | "network" | "unavailable" | "auth";
export type HealthEvent = { key: string; at: number; kind: HealthKind; retryAfterSeconds?: number | null };
export type Outcome = { accepted: number; attempts: number };

export type Candidate = { provider: ProviderId; model: string | null; key: string; tier: number | null; estCostMicro: number | null };

export type RouteInput = {
  /** Routing class of the agent, or null for "this agent's own model only". */
  cls: RoutingClass | null;
  /** The agent's own model from agents.json. Tried first. */
  preferred: { provider: ProviderId; model: string | null } | null;
  dataClass: DataClass;
  critical: boolean;
  /** True only when you started this job yourself. Claude Code on your login is never used otherwise. */
  ceoStarted: boolean;
  estTokensIn: number;
  estTokensOut: number;
  registry: ModelRow[];
  policy: RoutingPolicy;
  health: HealthEvent[];
  outcomes: Record<string, Outcome>;
  env: Record<string, string | undefined>;
  now: number;
  /** Money left in the tightest budget that applies, in micro-USD. Null = no budget set. */
  budgetRemainingMicro: number | null;
};

export type RoutePlan = {
  ordered: Candidate[];
  considered: { key: string; kept: boolean; reason: string }[];
  /** Why nothing can run, in plain words. Null when at least one model is usable. */
  escalate: string | null;
};

/** At most this many models are tried for one call (docs/hq 02-design section 7). */
export const MAX_CANDIDATES = 3;

export function modelKey(provider: string, model: string | null): string {
  return `${provider}:${model ?? "default"}`;
}

/** The price in force at a moment: the last entry whose 'from' date has passed. */
export function priceAt(row: Pick<ModelRow, "prices">, now: number): PricePoint | null {
  let best: PricePoint | null = null;
  for (const p of row.prices) {
    const starts = p.from ? Date.parse(p.from) : -Infinity;
    if (starts <= now && (!best || starts >= (best.from ? Date.parse(best.from) : -Infinity))) best = p;
  }
  return best;
}

/**
 * Estimated cost in whole micro-USD. Prices are USD per 1M tokens, so tokens × price = micro-USD.
 * An estimate only: real cost comes from the provider's reported usage.
 */
export function estimateCostMicro(row: Pick<ModelRow, "prices">, tokensIn: number, tokensOut: number, now: number): number | null {
  const p = priceAt(row, now);
  if (!p) return null;
  const long = p.longOver != null && tokensIn > p.longOver;
  const pin = long ? (p.inLong ?? p.in) : p.in;
  const pout = long ? (p.outLong ?? p.out) : p.out;
  return Math.round(tokensIn * pin + tokensOut * pout);
}

/**
 * Is a model resting after failures? Looks only at failures since its last success.
 * - Rate limit or quota: rest for the provider's retry-after, else 60s, doubling up to 1 hour.
 * - Three server or network failures in a row: rest 5 minutes.
 * - Key rejected: rest until a call succeeds again (fix the key, then Test connection).
 */
export function circuit(events: HealthEvent[], now: number): { open: boolean; reason: string } {
  let since: HealthEvent[] = [];
  for (const e of [...events].sort((a, b) => a.at - b.at)) since = e.kind === "ok" ? [] : [...since, e];
  if (since.some((e) => e.kind === "auth")) return { open: true, reason: "The key was rejected. Fix it in .env.local, then use Test connection." };
  const limits = since.filter((e) => e.kind === "rate_limit" || e.kind === "quota");
  if (limits.length) {
    const last = limits[limits.length - 1];
    const waitS = last.retryAfterSeconds ?? Math.min(60 * 2 ** (limits.length - 1), 3600);
    const until = last.at + waitS * 1000;
    if (now < until) return { open: true, reason: `Rate limited. Resting for ${Math.ceil((until - now) / 1000)}s more.` };
  }
  const fails = since.filter((e) => e.kind === "server" || e.kind === "network" || e.kind === "unavailable");
  if (fails.length >= 3) {
    const until = fails[fails.length - 1].at + 300_000;
    if (now < until) return { open: true, reason: `Failed ${fails.length} times in a row. Resting for ${Math.ceil((until - now) / 1000)}s more.` };
  }
  return { open: false, reason: "" };
}

function successRate(o: Outcome | undefined): number {
  return ((o?.accepted ?? 0) + 1) / ((o?.attempts ?? 0) + 2);
}

/** Choose the models a call may use, best first, and say why each other model was dropped. */
export function chooseModel(i: RouteInput): RoutePlan {
  const considered: RoutePlan["considered"] = [];
  if (i.dataClass === "restricted") {
    return { ordered: [], considered, escalate: "This work contains restricted data (keys, passwords, bank or ID details). It never goes to an AI model." };
  }
  const byKey = new Map(i.registry.map((r) => [r.key, r]));
  const prefKey = i.preferred ? modelKey(i.preferred.provider, i.preferred.model) : null;
  const pol = i.cls ? i.policy.classes[i.cls] : null;
  const keys = [...(prefKey ? [prefKey] : []), ...(pol?.candidates ?? []), ...(pol && i.dataClass === "public" ? (pol.publicExtra ?? []) : [])];
  const minTier = i.critical && pol ? pol.minTierCritical : null;

  const kept: Candidate[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    const isPref = key === prefKey;
    const row = byKey.get(key);
    if (!row && !isPref) {
      considered.push({ key, kept: false, reason: "Not listed in config/models.json." });
      continue;
    }
    const provider = (row?.provider ?? i.preferred!.provider) as ProviderId;
    const model = row?.model ?? i.preferred!.model;
    const tier = row?.tier ?? null;
    const cost = row ? estimateCostMicro(row, i.estTokensIn, i.estTokensOut, i.now) : null;
    const info = PROVIDERS[provider];
    const drop = (reason: string) => considered.push({ key, kept: false, reason });

    if (row?.status === "retired") { drop("Retired."); continue; }
    if (row && row.status !== "active" && !isPref) { drop("Waits for the evaluation set before automatic use."); continue; }
    if (!info) { drop(`Unknown provider "${provider}".`); continue; }
    if (provider === "claude-cli" && !i.ceoStarted) { drop("Claude Code runs on your own login, so only for jobs you start yourself."); continue; }
    if (provider !== "claude-cli" && !model) { drop("No model id set."); continue; }
    if (info.keyEnv && !i.env[info.keyEnv]) { drop(`${info.keyEnv} is not set in .env.local.`); continue; }
    if (i.dataClass !== "public") {
      const p = info.privacy(i.env);
      if (!p.ok) { drop(`Not cleared for ${i.dataClass} information. ${p.note}`); continue; }
    }
    const c = circuit(i.health.filter((h) => h.key === key), i.now);
    if (c.open) { drop(c.reason); continue; }
    if (row?.ctx != null && i.estTokensIn + i.estTokensOut > row.ctx) { drop("Too long for this model's context window."); continue; }
    if (minTier != null && !isPref && (tier ?? 0) < minTier) { drop(`Below the tier needed for critical work (${minTier}).`); continue; }
    if (i.budgetRemainingMicro != null) {
      if (cost == null) { drop("A budget is set and this model's price is not known."); continue; }
      if (cost > i.budgetRemainingMicro) { drop("Would go over the budget."); continue; }
    }
    considered.push({ key, kept: true, reason: isPref ? "This agent's own model." : `Fallback from ${i.cls}.` });
    kept.push({ provider, model, key, tier, estCostMicro: cost });
  }

  // With enough reviewed results for every model, cost per accepted result beats the hand-written order.
  const measured = kept.length > 1 && kept.every((k) => (i.outcomes[k.key]?.attempts ?? 0) >= i.policy.minSamplesToReorder);
  const ordered = measured
    ? [...kept].sort((a, b) => (a.estCostMicro ?? Infinity) / successRate(i.outcomes[a.key]) - (b.estCostMicro ?? Infinity) / successRate(i.outcomes[b.key]))
    : kept;

  let escalate: string | null = null;
  if (!ordered.length) {
    const why = considered.map((c) => `${c.key}: ${c.reason}`).join(" ");
    escalate = i.critical ? `No suitable model is free for this critical work, so it needs you. ${why}` : `No model is available right now. ${why}`;
  }
  return { ordered: ordered.slice(0, MAX_CANDIDATES), considered, escalate };
}

// ---------- failures ----------

/** A provider error with the HTTP status and the provider's retry-after, when it sent one. */
export class ProviderError extends Error {
  constructor(message: string, readonly status: number | null, readonly retryAfterSeconds: number | null = null) {
    super(message);
  }
}

/** "120" or an HTTP date → seconds from now. */
export function parseRetryAfter(v: string | null | undefined, now = Date.now()): number | null {
  if (!v) return null;
  const n = Number(v);
  if (Number.isFinite(n) && n >= 0) return Math.ceil(n);
  const t = Date.parse(v);
  return Number.isFinite(t) ? Math.max(0, Math.ceil((t - now) / 1000)) : null;
}

export type FailureKind = HealthKind | "bad_request" | "refusal";

/** Failures worth trying the next model for. A bad request or a refusal would just repeat. */
export const TRY_NEXT: ReadonlySet<FailureKind> = new Set(["rate_limit", "quota", "server", "network", "unavailable", "auth"]);

function headerValue(h: unknown, name: string): string | null {
  if (!h) return null;
  if (typeof (h as Headers).get === "function") return (h as Headers).get(name);
  const v = (h as Record<string, unknown>)[name];
  return typeof v === "string" ? v : null;
}

export function classifyError(e: unknown): { kind: FailureKind; retryAfterSeconds: number | null } {
  const msg = e instanceof Error ? e.message : String(e);
  const any = e as { status?: unknown; headers?: unknown; retryAfterSeconds?: unknown };
  const status = typeof any?.status === "number" ? any.status : Number(msg.match(/\berror (\d{3})\b/i)?.[1] ?? NaN);
  const retryAfterSeconds =
    (typeof any?.retryAfterSeconds === "number" ? any.retryAfterSeconds : null) ?? parseRetryAfter(headerValue(any?.headers, "retry-after"));
  if (/declined this request|refus/i.test(msg)) return { kind: "refusal", retryAfterSeconds };
  if (/cut off at max_tokens|token limit/i.test(msg)) return { kind: "bad_request", retryAfterSeconds };
  if (status === 429) return { kind: /quota|credit|billing|exhaust/i.test(msg) ? "quota" : "rate_limit", retryAfterSeconds };
  if (status === 402) return { kind: "quota", retryAfterSeconds };
  if (status === 401 || status === 403) return { kind: "auth", retryAfterSeconds };
  if (status === 404) return { kind: "unavailable", retryAfterSeconds };
  if (status >= 500) return { kind: "server", retryAfterSeconds };
  if (status >= 400) return { kind: "bad_request", retryAfterSeconds };
  if (/could not reach|could not start|fetch failed|ECONN|ETIMEDOUT|ENOTFOUND|socket|network|did not finish within/i.test(msg)) return { kind: "network", retryAfterSeconds };
  if (/empty answer/i.test(msg)) return { kind: "unavailable", retryAfterSeconds };
  return { kind: "bad_request", retryAfterSeconds };
}

/**
 * Try models in order. Moves on only for failures another model might not have (busy, down, key problem).
 * Never retries the same model; its circuit decides when it is tried again.
 */
export async function tryInOrder<T>(
  cands: Candidate[],
  attempt: (c: Candidate, index: number, lastFailure: string | null) => Promise<T>,
  onFailure: (c: Candidate, kind: FailureKind, retryAfterSeconds: number | null, message: string) => Promise<void> | void,
): Promise<{ value: T; used: Candidate; index: number }> {
  const failures: string[] = [];
  let last: string | null = null;
  for (let i = 0; i < cands.length; i++) {
    try {
      return { value: await attempt(cands[i], i, last), used: cands[i], index: i };
    } catch (e) {
      const { kind, retryAfterSeconds } = classifyError(e);
      const msg = e instanceof Error ? e.message : String(e);
      await onFailure(cands[i], kind, retryAfterSeconds, msg);
      failures.push(`${cands[i].key}: ${msg}`);
      last = msg;
      if (!TRY_NEXT.has(kind) || i === cands.length - 1) {
        if (failures.length === 1) throw e;
        throw new Error(`Tried ${failures.length} models, all failed. ${failures.join(" | ")}`);
      }
    }
  }
  throw new Error("No model to try.");
}
