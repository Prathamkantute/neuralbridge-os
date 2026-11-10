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

describe("boardroom on the floor", () => {
  const ev = (id: number, employee: string, to: string) =>
    toStaffEvent({ id, at: `2026-11-11T10:0${id}:00Z`, type: "message", agent: "office", run_id: null, task_id: "t", document_id: null, detail: { employee, to, kind: "meeting", text: "x" } }, {});
  it("speaking to the team joins the meeting; the decision ends it for everyone", () => {
    let s = emptyFloor(["qas-rev", "sal-prop", "eng-mgr"]);
    s = applyEvent(s, ev(1, "qas-rev", "team")).state;
    s = applyEvent(s, ev(2, "sal-prop", "team")).state;
    expect(s.stations["qas-rev"].meetingSince).toBe("2026-11-11T10:01:00Z");
    expect(s.stations["sal-prop"].meetingSince).toBe("2026-11-11T10:02:00Z");
    expect(s.stations["eng-mgr"].meetingSince).toBeNull();
    s = applyEvent(s, ev(3, "eng-mgr", "sal-prop")).state;
    expect(Object.values(s.stations).every((x) => x.meetingSince === null)).toBe(true);
  });
});
