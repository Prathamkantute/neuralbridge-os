/**
 * Quality checks: give each sample job in config/evals/cases.json to its employee, with the employee's real
 * prompt (role + playbook + lessons), and check the answer with code. Compare scores after any change to
 * prompts, playbooks, lessons or models.
 * Usage:  npm run eval            (all cases)
 *         npm run eval -- <id>    (one case)
 * Costs real money with real keys. The inputs are made up; no client information is sent.
 */
import path from "node:path";

try {
  process.loadEnvFile(".env.local");
} catch {
  /* no .env.local: defaults apply */
}

async function main() {
  const { loadCases, scoreAnswer, saveRun } = await import("../src/lib/evals");
  const { hqData } = await import("../src/lib/org-store");
  const { trained, roleText, reviewerRole } = await import("../src/lib/tasks/tasks");
  const { callAgent } = await import("../src/lib/llm/run");
  const { isMockMode } = await import("../src/lib/llm/config");
  const { dataPath, ensureDir } = await import("../src/lib/paths");
  type AgentName = Parameters<typeof callAgent>[0];
  type Result = { id: string; employee: string; title: string; pass: boolean; failures: string[]; error?: string };

  const only = process.argv[2];
  const cases = loadCases().filter((c) => !only || c.id === only);
  if (!cases.length) throw new Error(only ? `No case "${only}" in config/evals/cases.json.` : "No cases in config/evals/cases.json.");
  const { staff } = await hqData();
  const at = new Date().toISOString();
  const logDir = ensureDir(dataPath("evals", "logs", at.replace(/[:.]/g, "-")));
  const results: Result[] = [];
  for (const c of cases) {
    const s = staff.find((x) => x.id === c.employee);
    let r: Result;
    if (!s?.runsOn || !s.active) {
      r = { id: c.id, employee: c.employee, title: c.title, pass: false, failures: [], error: `${c.employee} is not active.` };
    } else {
      try {
        const res = await callAgent(s.runsOn as AgentName, c.input, {
          logDir, employee: s.id, startedBy: "ceo", dataClass: "internal", label: `Quality check: ${c.title}`,
          extraSystem: await trained(s, c.role === "reviewer" ? reviewerRole(s) : roleText(s)),
        });
        const failures = scoreAnswer(res.text, c);
        r = { id: c.id, employee: c.employee, title: c.title, pass: failures.length === 0, failures };
      } catch (e) {
        r = { id: c.id, employee: c.employee, title: c.title, pass: false, failures: [], error: e instanceof Error ? e.message : String(e) };
      }
    }
    results.push(r);
    console.log(`${r.pass ? "PASS" : "FAIL"}  ${c.id} (${c.employee})${r.error ? `  ${r.error}` : ""}${r.failures.length ? `  ${r.failures.join("; ")}` : ""}`);
  }
  const mock = isMockMode();
  const file = saveRun({ at, mock, results });
  const passed = results.filter((r) => r.pass).length;
  console.log(`\n${mock ? "[MOCK] " : ""}${passed} of ${results.length} passed. Saved: ${path.relative(process.cwd(), file)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
