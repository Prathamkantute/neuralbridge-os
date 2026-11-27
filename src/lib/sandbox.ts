import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { z } from "zod";
import { CONFIG_DIR } from "./paths";
import type { Review } from "./tasks/office";

/**
 * The testing team's real hands. After an employee changes a project's workspace:
 *  1. every change is committed to a local git history in that workspace (who, which step), so any change
 *     can be seen and undone. Nothing is ever pushed anywhere.
 *  2. if the workspace has nb-test.json, the app itself runs the tests inside Docker with no network,
 *     and the result goes to the reviewer. A failed test, or tests that could not run, is a blocking problem
 *     added by code, not by the model: "could not check" is never "passed" (CLAUDE.md rule 3).
 * Only Docker images Pratham allowed in config/sandbox.json may run (a new image is a new tool).
 */
export type IssueRow = Review["issues"][number];
export type TestConfig = { image: string; command: string; timeoutS: number };
export type TestRun = { status: "passed" | "failed" | "not_run"; reason: string; output: string };

const TestFileSchema = z.object({
  image: z.string().min(1).max(200),
  command: z.string().min(1).max(500),
  timeout_seconds: z.number().int().positive().max(3600).optional(),
});

export const TEST_FILE = "nb-test.json";

export function allowedImages(): string[] {
  const p = path.join(CONFIG_DIR, "sandbox.json");
  if (!fs.existsSync(p)) return [];
  const j = JSON.parse(fs.readFileSync(p, "utf8")) as { allowed_images?: unknown };
  return Array.isArray(j.allowed_images) ? j.allowed_images.filter((x): x is string => typeof x === "string") : [];
}

/** Read nb-test.json against the allowed images. Pure, tested. */
export function parseTestConfig(raw: string, allowed: string[]): { ok: true; config: TestConfig } | { ok: false; reason: string } {
  let j: unknown;
  try {
    j = JSON.parse(raw);
  } catch {
    return { ok: false, reason: `${TEST_FILE} is not valid JSON.` };
  }
  const r = TestFileSchema.safeParse(j);
  if (!r.success) return { ok: false, reason: `${TEST_FILE} needs "image" and "command" (and optional "timeout_seconds").` };
  if (!allowed.includes(r.data.image)) {
    return { ok: false, reason: `The Docker image "${r.data.image}" is not allowed yet. Pratham adds it to allowed_images in config/sandbox.json.` };
  }
  return { ok: true, config: { image: r.data.image, command: r.data.command, timeoutS: r.data.timeout_seconds ?? 600 } };
}

/** What the test run adds to the review. Pure, tested. */
export function testIssue(r: TestRun | null, codeChanged: boolean): IssueRow | null {
  if (!r) {
    return codeChanged
      ? { severity: "warning", quote: "", problem: `Code changed but the workspace has no ${TEST_FILE}, so the app could not run any tests. Add one (image and command).`, refs: [] }
      : null;
  }
  if (r.status === "passed") return null;
  if (r.status === "failed") return { severity: "blocking", quote: "", problem: `The tests failed when the app ran them in the sandbox. Fix them. Last output:\n${r.output.slice(-1500)}`, refs: [] };
  return { severity: "blocking", quote: "", problem: `The tests could not run: ${r.reason} Not run is never passed.`, refs: [] };
}

const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|cs|php|rb|swift|dart|sql|vue|svelte)$/i;
export const isCode = (files: string[]) => files.some((f) => CODE.test(f));

function exec(cmd: string, args: string[], opts: { cwd?: string; timeoutMs: number }): Promise<{ code: number; out: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd: opts.cwd, timeout: opts.timeoutMs, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      const e = err as (NodeJS.ErrnoException & { code?: number | string; killed?: boolean }) | null;
      const out = `${stdout ?? ""}${stderr ?? ""}`;
      if (!e) return resolve({ code: 0, out, timedOut: false });
      resolve({ code: typeof e.code === "number" ? e.code : -1, out: out || e.message, timedOut: !!e.killed });
    });
  });
}

/** Run the workspace's tests in Docker. Null when the workspace has no nb-test.json. */
export async function runProjectTests(dir: string): Promise<TestRun | null> {
  const file = path.join(dir, TEST_FILE);
  if (!fs.existsSync(file)) return null;
  const cfg = parseTestConfig(fs.readFileSync(file, "utf8"), allowedImages());
  if (!cfg.ok) return { status: "not_run", reason: cfg.reason, output: "" };
  const ping = await exec("docker", ["version", "--format", "{{.Server.Version}}"], { timeoutMs: 15000 });
  if (ping.code !== 0) return { status: "not_run", reason: "Docker is not running on this computer. Start Docker Desktop.", output: ping.out.slice(-800) };
  const { image, command, timeoutS } = cfg.config;
  const r = await exec(
    "docker",
    ["run", "--rm", "--network", "none", "--memory", "2g", "--cpus", "2", "--pids-limit", "512", "-v", `${path.resolve(dir)}:/work`, "-w", "/work", image, "sh", "-c", command],
    { timeoutMs: timeoutS * 1000 },
  );
  if (r.timedOut) return { status: "failed", reason: `The tests took longer than ${timeoutS} seconds.`, output: r.out.slice(-8000) };
  return r.code === 0 ? { status: "passed", reason: "", output: r.out.slice(-8000) } : { status: "failed", reason: `exit code ${r.code}`, output: r.out.slice(-8000) };
}

/** Record the workspace's current state in its own local git history. Returns the commit id, or null. */
export async function commitWorkspace(dir: string, message: string): Promise<string | null> {
  if (!fs.existsSync(dir)) return null;
  const g = (args: string[]) => exec("git", ["-c", "user.name=NeuralBridge OS", "-c", "user.email=office@neuralbridge.local", "-c", "core.autocrlf=false", ...args], { cwd: dir, timeoutMs: 60000 });
  if (!fs.existsSync(path.join(dir, ".git")) && (await g(["init", "-q"])).code !== 0) return null;
  if ((await g(["add", "-A"])).code !== 0) return null;
  const c = await g(["commit", "-q", "--no-verify", "-m", message.slice(0, 200)]);
  if (c.code !== 0) return null; // nothing to commit, or git refused: the step's files are still on disk
  const h = await g(["rev-parse", "--short", "HEAD"]);
  return h.code === 0 ? h.out.trim() : null;
}
