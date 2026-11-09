import { describe, expect, it } from "vitest";
import { applyEvent, emptyFloor, fromSnapshot, replayDelays, silentFor, type FloorEvent } from "../src/lib/floor-state";

let id = 0;
const ev = (type: string, agent: string | null, detail: Record<string, unknown> = {}, run = "r1", at = "2026-10-07T10:00:00.000Z"): FloorEvent => ({
  id: ++id, at, type, agent, run_id: run, task_id: "t1", document_id: null, detail,
});

describe("Agent Floor state", () => {
  it("moves a station through thinking, working and done only on real events", () => {
    let s = emptyFloor();
    s = applyEvent(s, ev("run_started", "drafter", { label: "Drafting SOW", model: "m" })).state;
    expect(s.stations.drafter.status).toBe("thinking");
    s = applyEvent(s, ev("output_chunk", "drafter", { text: "# Statement of Work" })).state;
    expect(s.stations.drafter.status).toBe("working");
    expect(s.stations.drafter.ticker).toBe("# Statement of Work");
    s = applyEvent(s, ev("run_finished", "drafter", { tokensIn: 10, tokensOut: 20 })).state;
    expect(s.stations.drafter.status).toBe("done");
    expect(s.stations.drafter.tokensOut).toBe(20);
    expect(s.stations.drafter.pulse).toBe(1);
  });

  it("ignores chunks from an old run", () => {
    let s = emptyFloor();
    s = applyEvent(s, ev("run_started", "coder", {}, "new")).state;
    s = applyEvent(s, ev("output_chunk", "coder", { text: "stale" }, "old")).state;
    expect(s.stations.coder.status).toBe("thinking");
    expect(s.stations.coder.ticker).toBe("");
  });

  it("marks failures and keeps the error", () => {
    let s = emptyFloor();
    s = applyEvent(s, ev("run_started", "researcher")).state;
    s = applyEvent(s, ev("run_failed", "researcher", { error: "timeout" })).state;
    expect(s.stations.researcher.status).toBe("failed");
    expect(s.stations.researcher.error).toBe("timeout");
  });

  it("turns handoffs into packets and logs them", () => {
    const r = applyEvent(emptyFloor(), ev("handoff", "drafter", { from: "drafter", to: "checker", label: "SOW v1" }));
    expect(r.packets).toEqual([expect.objectContaining({ from: "drafter", to: "checker" })]);
    expect(r.state.log[0].text).toContain("Drafter handed over to Checker");
  });

  it("never applies the same event twice", () => {
    const e = ev("run_started", "drafter");
    const once = applyEvent(emptyFloor(), e).state;
    const twice = applyEvent(once, e);
    expect(twice.state).toBe(once);
    expect(twice.packets).toEqual([]);
  });

  it("rejects handoffs with malformed agent names", () => {
    expect(applyEvent(emptyFloor(), ev("handoff", "X!", { from: "X!", to: "drafter" })).packets).toEqual([]);
  });

  it("starts from a snapshot of running work", () => {
    const s = fromSnapshot(
      [{ agent: "checker", runId: "r9", provider: "anthropic", model: "m", startedAt: "2026-10-07T10:00:00.000Z", label: "Checking", tail: "", lastEventAt: "2026-10-07T10:00:00.000Z", taskId: null, documentId: "d" }],
      55,
    );
    expect(s.stations.checker.status).toBe("thinking");
    expect(s.lastId).toBe(55);
  });

  it("reports silence honestly while active", () => {
    let s = emptyFloor();
    s = applyEvent(s, ev("run_started", "drafter", {}, "r1", "2026-10-07T10:00:00.000Z")).state;
    expect(silentFor(s.stations.drafter, Date.parse("2026-10-07T10:00:25.000Z"))).toBe(25);
    expect(silentFor(s.stations.coder, Date.now())).toBeNull();
  });

  it("speeds up replays and shortens long pauses", () => {
    const d = replayDelays([{ at: "2026-10-07T10:00:00Z" }, { at: "2026-10-07T10:00:02Z" }, { at: "2026-10-07T10:05:00Z" }], 4);
    expect(d).toEqual([0, 500, 750]);
  });
});
