import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { commitWorkspace, isCode, parseTestConfig, runProjectTests, testIssue } from "../src/lib/sandbox";

describe("test sandbox rules", () => {
  it("runs only images Pratham allowed", () => {
    const raw = JSON.stringify({ image: "node:22", command: "npm test" });
    expect(parseTestConfig(raw, []).ok).toBe(false);
    const ok = parseTestConfig(raw, ["node:22"]);
    expect(ok.ok && ok.config).toEqual({ image: "node:22", command: "npm test", timeoutS: 600 });
    expect(parseTestConfig("{oops", ["node:22"]).ok).toBe(false);
  });
  it("failed or unrun tests are blocking; passing adds nothing", () => {
    expect(testIssue({ status: "passed", reason: "", output: "" }, true)).toBeNull();
    expect(testIssue({ status: "failed", reason: "exit code 1", output: "1 failing" }, true)?.severity).toBe("blocking");
    expect(testIssue({ status: "not_run", reason: "Docker is not running.", output: "" }, true)?.severity).toBe("blocking");
  });
  it("code with no test setup is a warning, a document change is nothing", () => {
    expect(testIssue(null, true)?.severity).toBe("warning");
    expect(testIssue(null, false)).toBeNull();
    expect(isCode(["src/app.ts"])).toBe(true);
    expect(isCode(["SOW.md"])).toBe(false);
  });
  it("a workspace without a test file has no test run; one with a disallowed image is not run", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nb-sbx-"));
    expect(await runProjectTests(dir)).toBeNull();
    fs.writeFileSync(path.join(dir, "nb-test.json"), JSON.stringify({ image: "not-allowed:1", command: "true" }));
    const r = await runProjectTests(dir);
    expect(r?.status).toBe("not_run");
  });
  it("keeps every change in the workspace's own git history", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nb-git-"));
    fs.writeFileSync(path.join(dir, "a.txt"), "one");
    const first = await commitWorkspace(dir, "Step 1 by tester");
    expect(first).toMatch(/^[0-9a-f]{6,}$/);
    expect(await commitWorkspace(dir, "nothing changed")).toBeNull();
    fs.writeFileSync(path.join(dir, "a.txt"), "two");
    expect(await commitWorkspace(dir, "Step 2")).not.toBe(first);
  });
});
