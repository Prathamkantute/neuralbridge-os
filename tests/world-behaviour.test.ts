import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { goesToMeeting, handoverStyle, needsDesk, petReaction, posture, type PostureInput } from "../src/lib/world/behaviour";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nb-studio-"));
process.env.NB_DATA_DIR = tmp;
delete process.env.DATABASE_URL;

const base: PostureInput = { status: "idle", seatedAtDesk: false, onLoungeSeat: false, moving: false, delivering: false, celebrating: false, quiet: false, reducedMotion: false };

describe("the studio only shows work that was recorded", () => {
  it("sends busy agents to their desk and lets idle ones wander", () => {
    expect(needsDesk("thinking")).toBe(true);
    expect(needsDesk("working")).toBe(true);
    expect(needsDesk("failed")).toBe(true);
    expect(needsDesk("idle")).toBe(false);
    expect(needsDesk("done")).toBe(false);
    expect(needsDesk(undefined)).toBe(false);
  });
  it("types only while working at the desk and still sending updates", () => {
    expect(posture({ ...base, status: "working", seatedAtDesk: true }).typing).toBe(true);
    expect(posture({ ...base, status: "working", seatedAtDesk: true, quiet: true }).typing).toBe(false);
    expect(posture({ ...base, status: "working", seatedAtDesk: true, reducedMotion: true }).typing).toBe(false);
    expect(posture({ ...base, status: "working", seatedAtDesk: false, moving: true }).typing).toBe(false);
    for (const status of ["idle", "done", "thinking", "failed"] as const) {
      for (const seatedAtDesk of [true, false]) expect(posture({ ...base, status, seatedAtDesk }).typing).toBe(false);
    }
  });
  it("carries papers only for a handover, and shows thinking and failing honestly", () => {
    expect(posture({ ...base, delivering: true }).arms).toBe("carry");
    expect(posture({ ...base, moving: true }).arms).toBe("swing");
    expect(posture({ ...base, onLoungeSeat: true }).arms).toBe("down");
    expect(posture({ ...base, status: "thinking", seatedAtDesk: true }).arms).toBe("chin");
    expect(posture({ ...base, status: "failed", seatedAtDesk: true }).arms).toBe("face");
  });
  it("walks a handover over only when the sender is free", () => {
    const o = { senderIsAgent: true, senderBusy: false, senderDelivering: false, reducedMotion: false, canReach: true };
    expect(handoverStyle(o)).toBe("walk");
    expect(handoverStyle({ ...o, senderBusy: true })).toBe("fly");
    expect(handoverStyle({ ...o, senderDelivering: true })).toBe("fly");
    expect(handoverStyle({ ...o, canReach: false })).toBe("fly");
    expect(handoverStyle({ ...o, senderIsAgent: false })).toBe("fly");
    expect(handoverStyle({ ...o, reducedMotion: true })).toBe("none");
  });
  it("pets react only to real things", () => {
    expect(petReaction("jaguar", { waiting: 2, taskJustFinished: false })).toBe("visit-you");
    expect(petReaction("jaguar", { waiting: 0, taskJustFinished: true })).toBeNull();
    expect(petReaction("panda", { waiting: 0, taskJustFinished: true })).toBe("clap");
    expect(petReaction("panda", { waiting: 3, taskJustFinished: false })).toBeNull();
    expect(petReaction("hamster", { waiting: 3, taskJustFinished: true })).toBeNull();
  });
});

describe("each person's studio is saved separately", () => {
  it("saves, loads, refuses broken layouts and resets", async () => {
    const store = await import("../src/lib/world/store");
    const { defaultLayout } = await import("../src/lib/world/layout");
    expect(await store.loadStudioLayout("pratham")).toBeNull();
    const L = defaultLayout(["orchestrator", "drafter", "checker"]);
    const r = await store.saveStudioLayout({ ...L, pets: [{ id: "p1", kind: "panda", name: "Bao" }] }, "pratham");
    expect(r.ok).toBe(true);
    expect((await store.loadStudioLayout("pratham"))?.layout.pets[0].name).toBe("Bao");
    expect(await store.loadStudioLayout("someone-else")).toBeNull();
    expect((await store.saveStudioLayout({ ...L, cols: 99 }, "pratham")).ok).toBe(false);
    expect((await store.saveStudioLayout({ ...L, items: Array.from({ length: 5000 }, (_, i) => ({ id: `x-${i}`, kind: "plant_round", x: 0, y: 0, rot: 0 })) }, "pratham")).ok).toBe(false);
    await store.resetStudioLayout("pratham");
    expect(await store.loadStudioLayout("pratham")).toBeNull();
  });
});

describe("boardroom meetings on the floor", () => {
  const at = "2026-11-11T10:00:00Z";
  const t = Date.parse(at);
  it("only a recorded, recent meeting brings an idle employee to the table", () => {
    expect(goesToMeeting("idle", at, t + 60_000)).toBe(true);
    expect(goesToMeeting("idle", null, t)).toBe(false);
    expect(goesToMeeting("idle", at, t + 16 * 60_000)).toBe(false);
  });
  it("busy always goes to the desk", () => {
    expect(goesToMeeting("working", at, t + 1000)).toBe(false);
    expect(goesToMeeting("thinking", at, t + 1000)).toBe(false);
  });
});
