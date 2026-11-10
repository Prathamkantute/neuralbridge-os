import { describe, expect, it } from "vitest";
import { applyEvent, emptyFloor } from "../src/lib/floor-state";
import { toStaffEvent } from "../src/lib/org";

describe("the office talks", () => {
  it("a recorded message shows above the employee who said it", () => {
    const e = { id: 1, at: "2026-11-11T10:00:00Z", type: "message", agent: "office", run_id: null, task_id: "t", document_id: null, detail: { employee: "qas-rev", text: "2 problem(s) to fix." } };
    const { state } = applyEvent(emptyFloor(["qas-rev", "sal-prop"]), toStaffEvent(e, { checker: "qas-rev" }));
    expect(state.stations["qas-rev"].said).toEqual({ text: "2 problem(s) to fix.", at: e.at });
    expect(state.stations["sal-prop"].said).toBeNull();
    expect(state.stations["qas-rev"].status).toBe("idle");
  });
});
