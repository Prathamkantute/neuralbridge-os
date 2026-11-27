import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nb-lessons-"));
process.env.NB_DATA_DIR = tmp;
delete process.env.DATABASE_URL;

import { activeFrom, lessonsFor, lessonsText, playbook, retireLesson, teach, MAX_LESSONS, type LessonRow } from "../src/lib/lessons";
import { briefTitle, parseTarget } from "../src/lib/intake";

const row = (id: number, employee: string, text: string, retires: number | null = null): LessonRow => ({ id, at: "2026-11-27T10:00:00Z", employee, text, task_id: null, retires, by_who: "p" });

describe("employee lessons", () => {
  it("keeps lessons in force until a later row retires them, newest first", () => {
    const rows = [row(1, "eng-dev", "Write tests"), row(2, "eng-dev", "Small changes"), row(3, "qas-rev", "Quote exact words"), row(4, "eng-dev", "Retired: Write tests", 1)];
    expect(activeFrom(rows, "eng-dev").map((l) => l.text)).toEqual(["Small changes"]);
    expect(activeFrom(rows, "qas-rev").map((l) => l.text)).toEqual(["Quote exact words"]);
  });
  it("puts at most MAX_LESSONS into a prompt, and nothing when there are none", () => {
    expect(lessonsText([])).toBe("");
    const many = Array.from({ length: MAX_LESSONS + 5 }, (_, i) => ({ id: i, at: "", text: `L${i}`, taskId: null }));
    expect(lessonsText(many).split("\n").length).toBe(MAX_LESSONS + 1);
  });
  it("teaches and retires through the append-only table", async () => {
    await teach("eng-dev", "Always run the tests before the hand-over.");
    const [l] = await lessonsFor("eng-dev");
    expect(l.text).toBe("Always run the tests before the hand-over.");
    await retireLesson(l.id);
    expect(await lessonsFor("eng-dev")).toEqual([]);
    await expect(retireLesson(l.id)).rejects.toThrow();
    await expect(teach("eng-dev", "no")).rejects.toThrow();
  });
  it("has a playbook for every department, and refuses odd names", () => {
    const org = JSON.parse(fs.readFileSync(path.join("config", "org.json"), "utf8")) as { departments: { id: string }[] };
    for (const d of org.departments) expect(playbook(d.id), d.id).toMatch(/PLAYBOOK/);
    expect(playbook("../agents")).toBe("");
  });
});

describe("tell the office", () => {
  it("reads only the three kinds of target", () => {
    expect(parseTarget("new")).toEqual({ kind: "new" });
    expect(parseTarget("project:abc123")).toEqual({ kind: "project", id: "abc123" });
    expect(parseTarget("task:abc123")).toEqual({ kind: "task", id: "abc123" });
    expect(parseTarget("client:abc123")).toBeNull();
    expect(parseTarget("project:../x")).toBeNull();
    expect(parseTarget("")).toBeNull();
  });
  it("makes a short title from the first sentence", () => {
    expect(briefTitle("Build a booking app for Amba. It needs payments.")).toBe("Build a booking app for Amba.");
    expect(briefTitle("  \n")).toBe("");
    const long = briefTitle("a ".repeat(100));
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long.endsWith("...")).toBe(true);
  });
});

describe("lessons suggested by reviews", () => {
  const review = (lines: string[]) => `2 problem(s) to fix. Summary.\n${lines.join("\n")}`;
  it("suggests repeated blocking findings first, never warnings or the app's own test results", async () => {
    const { suggestFrom } = await import("../src/lib/lessons");
    const s = suggestFrom([
      review(["- (blocking) The scope has no exclusions section. [quote: \"Scope\"]", "- (warning) Could be shorter."]),
      review(["- (blocking) The scope has no exclusions section.", "- (blocking) The tests failed when the app ran them."]),
      review(["- (blocking) A date is not in the register."]),
    ], []);
    expect(s[0]).toEqual({ text: "The scope has no exclusions section.", times: 2 });
    expect(s.map((x) => x.text)).not.toContain("Could be shorter.");
    expect(s.some((x) => x.text.startsWith("The tests"))).toBe(false);
  });
  it("leaves out what was already taught", async () => {
    const { suggestFrom } = await import("../src/lib/lessons");
    expect(suggestFrom([review(["- (blocking) A date is not in the register."])], ["A date is not in the register."])).toEqual([]);
  });
});
