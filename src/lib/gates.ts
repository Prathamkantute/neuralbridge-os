/** NeuralBridge phase gates. Nothing crosses a gate without a written, dated approval from a named person. */
export const GATES = [
  {
    id: "G0",
    name: "Engagement defined",
    exit: "Boundary agreed, register accepted, named client contact, commercial arrangement in place.",
  },
  {
    id: "G1",
    name: "Requirements baselined",
    exit: "Written client answers for this increment's blocking items; bounded requirements document signed.",
  },
  {
    id: "G2",
    name: "Design approved",
    exit: "UX, architecture, data model and integration specification signed for this increment.",
  },
  {
    id: "G3",
    name: "Increment accepted",
    exit: "Built, tested, UAT passed, signed.",
  },
  {
    id: "G4",
    name: "Pilot validated",
    exit: "Real data from real sources; any calculation parallel-run against manual calculation and reconciled.",
  },
  {
    id: "G5",
    name: "Release and handover",
    exit: "Documentation, training, agreed support terms, source handover.",
  },
] as const;

export type GateId = (typeof GATES)[number]["id"];

/** The next gate to clear is the first one without an approval. Gates are cleared in order. */
/**
 * Which gate approvals still stand. An approval stops counting once a withdrawal of the same gate is recorded at or
 * after it; approving the gate again later counts again. Pure, tested.
 */
export function effectiveGates<A extends { gate: string; approved_at: string }>(approvals: A[], withdrawals: { gate: string; withdrawn_at: string }[]): A[] {
  return approvals.filter((a) => !withdrawals.some((w) => w.gate === a.gate && w.withdrawn_at >= a.approved_at));
}

/** The gate that may be withdrawn now: the highest one still cleared (gates come off in reverse order). Pure, tested. */
export function lastClearedGate(cleared: string[]): (typeof GATES)[number] | null {
  for (let i = GATES.length - 1; i >= 0; i--) if (cleared.includes(GATES[i].id)) return GATES[i];
  return null;
}

export function nextGate(approvedGateIds: string[]): (typeof GATES)[number] | null {
  for (const g of GATES) if (!approvedGateIds.includes(g.id)) return g;
  return null;
}
