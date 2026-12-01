import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { describeTool, parseStreamLine } from "../src/lib/llm/cli-stream";

const fixture = fs.readFileSync(path.join(__dirname, "fixtures", "claude-stream.jsonl"), "utf8").split("\n");

describe("Claude Code stream-json parser", () => {
  const progress = fixture.flatMap((l) => parseStreamLine(l).progress);
  const results = fixture.map((l) => parseStreamLine(l).result).filter(Boolean);

  it("finds the final result even when other lines come after it", () => {
    expect(results).toHaveLength(1);
    expect(results[0]?.result).toContain("hello");
    expect(typeof results[0]?.total_cost_usd).toBe("number");
  });

  it("reports the tool call in plain words", () => {
    expect(progress.filter((p) => p.kind === "tool").map((p) => p.text)).toEqual(["Reading work/note.txt"]);
  });

  it("streams text deltas that join into the final answer", () => {
    const text = progress.filter((p) => p.kind === "text").map((p) => p.text).join("");
    expect(text).toBe(results[0]?.result);
  });

  it("ignores blank, broken and unknown lines", () => {
    expect(parseStreamLine("").progress).toEqual([]);
    expect(parseStreamLine("{not json").progress).toEqual([]);
    expect(parseStreamLine('{"type":"something_new"}').progress).toEqual([]);
  });

  it("describes web tools with their query", () => {
    expect(describeTool("WebSearch", { query: "Tally Prime XML API" })).toBe("Searching the web: Tally Prime XML API");
  });
});

describe("which model did the work", () => {
  it("picks the model with the most output, not the small helper listed first", async () => {
    const { mainModel } = await import("../src/lib/llm/cli-stream");
    expect(mainModel({ "claude-haiku-5-5": { outputTokens: 40 }, "claude-opus-5-5": { outputTokens: 6100 } })).toBe("claude-opus-5-5");
    expect(mainModel(undefined)).toBeNull();
  });
});
