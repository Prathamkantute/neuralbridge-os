import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CONFIG_DIR, dataPath, ensureDir } from "./paths";

/**
 * Quality checks (evals): the same sample jobs, given to the same employees with their real prompts,
 * checked by code. Run them after changing a prompt, a playbook, a lesson or a model, and compare scores.
 * Inputs are made-up examples with no client information. Results are kept in data/evals/.
 */
const CaseSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  employee: z.string(),
  role: z.enum(["worker", "reviewer"]),
  title: z.string(),
  input: z.string().min(10),
  must: z.array(z.string()).default([]),
  must_not: z.array(z.string()).default([]),
});
export type EvalCase = z.infer<typeof CaseSchema>;
export type EvalResult = { id: string; employee: string; title: string; pass: boolean; failures: string[]; error?: string };
export type EvalRun = { at: string; mock: boolean; results: EvalResult[] };

export function loadCases(): EvalCase[] {
  const p = path.join(CONFIG_DIR, "evals", "cases.json");
  if (!fs.existsSync(p)) return [];
  return z.array(CaseSchema).parse(JSON.parse(fs.readFileSync(p, "utf8")));
}

/** Check one answer. Every "must" pattern has to appear and no "must_not" pattern may. Pure, tested. */
export function scoreAnswer(output: string, c: Pick<EvalCase, "must" | "must_not">): string[] {
  const failures: string[] = [];
  for (const m of c.must) if (!new RegExp(m, "i").test(output)) failures.push(`missing: /${m}/`);
  for (const m of c.must_not) if (new RegExp(m, "i").test(output)) failures.push(`must not contain: /${m}/`);
  return failures;
}

export function saveRun(run: EvalRun): string {
  const dir = ensureDir(dataPath("evals"));
  const file = path.join(dir, `${run.at.replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(file, JSON.stringify(run, null, 2), "utf8");
  return file;
}

/** The most recent run, or null. */
export function latestRun(): EvalRun | null {
  const dir = dataPath("evals");
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  if (!files.length) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, files[files.length - 1]), "utf8")) as EvalRun;
  } catch {
    return null;
  }
}
