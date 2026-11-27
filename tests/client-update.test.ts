import { describe, expect, it } from "vitest";
import { clientUpdateText } from "../src/lib/client-update";

const base = { contact: "Asha", project: "Fee App", stage: { name: "Build", goal: "We are building the agreed first part." }, ready: [], decisions: [], waiting: [], risks: [], sender: "Pratham Kantute" };

describe("client update", () => {
  it("lists only recorded items, with their register codes", () => {
    const t = clientUpdateText({
      ...base,
      ready: [{ title: "Scope of work v2", at: "2026-11-20T10:00:00Z" }],
      decisions: [{ code: "OD-1", text: "Choose SMS or WhatsApp for reminders" }],
      waiting: [{ code: "DEP-2", text: "List of students", owner: "School office" }],
    });
    expect(t).toContain("Hello Asha,");
    expect(t).toContain("- Scope of work v2 (2026-11-20)");
    expect(t).toContain("- Choose SMS or WhatsApp for reminders (OD-1)");
    expect(t).toContain("- List of students. Owner: School office (DEP-2)");
    expect(t).not.toContain("Nothing needs your attention");
  });
  it("marks a missing contact or stage instead of inventing one", () => {
    const t = clientUpdateText({ ...base, contact: null, stage: null });
    expect(t).toContain("[TO CONFIRM: contact name]");
    expect(t).toContain("[TO CONFIRM: stage not recorded yet]");
    expect(t).toContain("Nothing needs your attention right now.");
  });
});
