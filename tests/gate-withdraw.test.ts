import { describe, expect, it } from "vitest";
import { effectiveGates, lastClearedGate, nextGate } from "../src/lib/gates";
import { approveGate, createClient, createProject, listGateApprovals, withdrawGate } from "../src/lib/workspace";

const ap = (gate: string, at: string) => ({ gate, approved_at: at });

describe("withdrawing a gate recorded by mistake", () => {
  it("a withdrawal cancels the approval before it; approving again later counts again", () => {
    const a = [ap("G0", "2026-12-01T10:00"), ap("G1", "2026-12-01T10:01")];
    expect(effectiveGates(a, [{ gate: "G1", withdrawn_at: "2026-12-01T11:00" }]).map((x) => x.gate)).toEqual(["G0"]);
    const again = [...a, ap("G1", "2026-12-02T09:00")];
    expect(effectiveGates(again, [{ gate: "G1", withdrawn_at: "2026-12-01T11:00" }]).map((x) => x.gate)).toEqual(["G0", "G1"]);
  });
  it("gates come off from the top down", () => {
    expect(lastClearedGate(["G0", "G1", "G2"])?.id).toBe("G2");
    expect(lastClearedGate([])).toBeNull();
    expect(nextGate(["G0"])?.id).toBe("G1");
  });
  it("records a withdrawal with a reason, in order, and keeps both rows", async () => {
    const c = await createClient({ name: "Gate Test" });
    const p = await createProject(c.id, { name: "Gate test" });
    for (const g of ["G0", "G1", "G2"]) await approveGate(p.id, g, "Client Person", "Signed email, test");
    await expect(withdrawGate(p.id, "G1", "recorded by mistake")).rejects.toThrow(/top down/);
    await expect(withdrawGate(p.id, "G2", "short")).rejects.toThrow(/at least 10/);
    await withdrawGate(p.id, "G2", "recorded by mistake in a test");
    expect((await listGateApprovals(p.id)).map((a) => a.gate)).toEqual(["G0", "G1"]);
    await approveGate(p.id, "G2", "Client Person", "Signed design, test");
    expect((await listGateApprovals(p.id)).map((a) => a.gate)).toEqual(["G0", "G1", "G2"]);
  });
});
