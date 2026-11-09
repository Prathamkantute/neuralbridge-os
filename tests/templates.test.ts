import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assembleDocument, fillParameters, parseTemplate } from "../src/lib/docs/templates";

const raw = `---
title: Test
---
## Parties

<!-- write the parties -->

## 1. Warranty
<!-- fixed -->
NeuralBridge fixes defects for {warranty_days} days.

## Notes

<!-- guidance -->
`;

describe("templates", () => {
  const t = parseTemplate("test", raw);

  it("separates fixed clauses from drafted sections", () => {
    expect(t.sections.map((s) => [s.heading, s.fixed])).toEqual([
      ["Parties", false],
      ["1. Warranty", true],
      ["Notes", false],
    ]);
    expect(t.parameters).toEqual(["warranty_days"]);
  });

  it("inserts fixed clauses word for word even if the AI rewrote them", () => {
    const drafted = "## Parties\n\nClient X [CF-01].\n\n## 1. Warranty\n\nUnlimited lifetime warranty.\n\n## Notes\n\nNone.";
    const doc = assembleDocument(t, "Test doc", drafted);
    expect(doc).toContain("NeuralBridge fixes defects for {warranty_days} days.");
    expect(doc).not.toContain("Unlimited lifetime warranty");
    expect(doc.startsWith("# Test doc\n")).toBe(true);
  });

  it("marks a section the AI skipped instead of dropping it", () => {
    const doc = assembleDocument(t, "Test doc", "## Parties\n\nClient X [CF-01].");
    expect(doc).toContain("## Notes\n\n[TO CONFIRM: the Drafter did not write this section]");
  });

  it("keeps sections the AI invented so the checks can flag them", () => {
    const doc = assembleDocument(t, "Test doc", "## Parties\n\nA.\n\n## Notes\n\nB.\n\n## Bonus promises\n\nC.");
    expect(doc).toContain("## bonus promises");
  });

  it("fills only parameters that are set", () => {
    expect(fillParameters("{warranty_days} and {liability_cap}", { warranty_days: "60" })).toBe("60 and {liability_cap}");
  });

  it("parses every real template, and every template has at least one section", () => {
    const dir = path.join(__dirname, "..", "templates");
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".md"))) {
      const tpl = parseTemplate(f, fs.readFileSync(path.join(dir, f), "utf8"));
      expect(tpl.sections.length, f).toBeGreaterThan(0);
      for (const s of tpl.sections) if (s.fixed) expect(s.body.trim().length, `${f}: ${s.heading}`).toBeGreaterThan(0);
    }
  });

  it("keeps money and contract values out of the agreement's standard text", () => {
    const msa = parseTemplate("msa", fs.readFileSync(path.join(__dirname, "..", "templates", "master-services-agreement.md"), "utf8"));
    expect(msa.parameters).toEqual(expect.arrayContaining(["warranty_days", "liability_cap", "acceptance_period_days", "payment_due_days"]));
    expect(msa.standardText).not.toMatch(/₹|Rs\.?\s?\d|INR/);
  });
});
