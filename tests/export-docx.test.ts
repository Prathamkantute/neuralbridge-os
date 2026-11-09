import { describe, expect, it } from "vitest";
import { markdownToDocx, markingFor, parseMarkdown, stripRefs } from "../src/lib/docs/export-docx";

describe("Word export", () => {
  it("builds a real .docx from the stored text", async () => {
    const md = [
      "# Statement of Work",
      "## Scope",
      "We will build the order app [CF-01]. Fee: {fee_total}. Start date [TO CONFIRM: start date from client].",
      "1. First",
      "2. Second",
      "- a bullet with **bold** and *italic*",
      "| Item | Owner |\n|---|---|\n| Data export | Client [DEP-02] |",
    ].join("\n\n");
    const buf = await markdownToDocx({
      markdown: stripRefs(md),
      title: "SOW",
      companyName: "NeuralBridge",
      companyLine: "Amravati",
      headerRight: "Client · v3",
      marking: markingFor({ status: "checked", approval_kind: null }),
      reference: "abc-v3",
    });
    // A .docx is a zip file: it starts with "PK".
    expect(buf.subarray(0, 2).toString()).toBe("PK");
    expect(buf.length).toBeGreaterThan(5000);
  });

  it("removes register references only from client copies and marks unapproved versions", () => {
    expect(stripRefs("Fact [CF-01] and source [SRC].")).toBe("Fact and source.");
    expect(markingFor({ status: "approved", approval_kind: "client_ready" })).toBeNull();
    expect(markingFor({ status: "approved", approval_kind: "override" })).toBeNull();
    expect(markingFor({ status: "approved", approval_kind: "discussion" })).toMatch(/DISCUSSION/);
    expect(markingFor({ status: "checked", approval_kind: null })).toMatch(/DRAFT/);
  });

  it("parses tables and lists", () => {
    const t = parseMarkdown("| a | b |\n|---|---|\n| 1 | 2 |\n\n- x\n- y");
    expect(t.children.map((c) => c.type)).toEqual(["table", "list"]);
  });
});
