import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { evaluateItem, evaluateStage, moveProblem, parseWorkflow, stageById, stageForDocType, type ProjectFacts } from "../src/lib/workflow";
import { expectedTaxMode } from "../src/lib/billing/billing";

const workflow = parseWorkflow(JSON.parse(fs.readFileSync(path.join(__dirname, "..", "config", "workflow.json"), "utf8")));

const empty: ProjectFacts = {
  clientHasContact: false,
  activeRegister: {},
  docsExisting: [],
  docsApproved: [],
  gatesCleared: [],
  nextGate: "G0",
  estimateSet: false,
  quotesSent: 0,
  quotesAccepted: 0,
  invoicesIssued: 0,
  invoicesUnpaid: 0,
  ticks: {},
  stageEnteredAt: null,
  docApprovedAt: {},
  lastInvoiceIssuedOn: null,
};

describe("workflow definition", () => {
  it("loads and every document template belongs to at most one stage", () => {
    expect(workflow.stages[0].id).toBe("lead");
    const docs = workflow.stages.flatMap((s) => s.docs);
    expect(new Set(docs).size).toBe(docs.length);
    expect(stageForDocType(workflow, "sow")?.id).toBe("contract");
  });
  it("rejects unknown checks and the reserved lost id", () => {
    expect(() => parseWorkflow({ stages: [{ id: "a", name: "A", goal: "g", checklist: [{ id: "x", text: "t", check: "magic" }] }, { id: "b", name: "B", goal: "g", checklist: [] }] })).toThrow(/Unknown check/);
    expect(() => parseWorkflow({ stages: [{ id: "lost", name: "A", goal: "g", checklist: [] }, { id: "b", name: "B", goal: "g", checklist: [] }] })).toThrow(/reserved/);
  });
});

describe("checklist evaluation", () => {
  it("works items out from real records only", () => {
    const lead = stageById(workflow, "lead")!;
    let st = evaluateStage(lead, empty);
    expect(st.ready).toBe(false);
    expect(st.next?.id).toBe("contact");
    st = evaluateStage(lead, {
      ...empty,
      clientHasContact: true,
      activeRegister: { CF: 2 },
      ticks: { "lead:fit": { done: true, note: null, by: "Pratham", at: "2026-10-07" } },
    });
    expect(st.ready).toBe(true); // the estimate item is optional
    // An untick (latest tick false) reopens the item.
    st = evaluateStage(lead, { ...empty, clientHasContact: true, activeRegister: { CF: 1 }, ticks: { "lead:fit": { done: false, note: null, by: "P", at: "x" } } });
    expect(st.ready).toBe(false);
  });
  it("counts only client-ready or override approvals, and open decisions block requirements", () => {
    const item = { id: "p", text: "t", check: "doc_approved:proposal", required: true };
    expect(evaluateItem("proposal", item, { ...empty, docsExisting: ["proposal"] }).done).toBe(false);
    expect(evaluateItem("proposal", item, { ...empty, docsExisting: ["proposal"], docsApproved: ["proposal"] }).done).toBe(true);
    const od = { id: "o", text: "t", check: "register_no_open:OD", required: true };
    expect(evaluateItem("requirements", od, { ...empty, activeRegister: { OD: 1 } }).done).toBe(false);
  });
  it("needs at least one invoice before 'all paid' counts", () => {
    const item = { id: "paid", text: "t", check: "invoices_paid", required: true };
    expect(evaluateItem("handover", item, empty).done).toBe(false);
    expect(evaluateItem("handover", item, { ...empty, invoicesIssued: 2, invoicesUnpaid: 1 }).done).toBe(false);
    expect(evaluateItem("handover", item, { ...empty, invoicesIssued: 2, invoicesUnpaid: 0 }).done).toBe(true);
  });
  it("fails closed on a check it does not know", () => {
    expect(evaluateItem("lead", { id: "x", text: "t", check: "nonsense", required: true }, empty).done).toBe(false);
  });
});

describe("moving between stages", () => {
  const contract = stageById(workflow, "contract")!;
  it("moves forward one stage at a time and only when the checklist is done", () => {
    const st = evaluateStage(stageById(workflow, "lead")!, empty);
    expect(moveProblem(workflow, "lead", "discovery", "advance", "", st)).toMatch(/Finish the checklist/);
    expect(moveProblem(workflow, "lead", "proposal", "advance", "", { ...st, ready: true, requiredOpen: [] })).toMatch(/one stage at a time/);
    expect(moveProblem(workflow, "lead", "discovery", "advance", "", { ...st, ready: true, requiredOpen: [] })).toBeNull();
  });
  it("allows a written skip, but never past a gate", () => {
    const lead = evaluateStage(stageById(workflow, "lead")!, empty);
    expect(moveProblem(workflow, "lead", "discovery", "skip", "short", lead)).toMatch(/20 characters/);
    expect(moveProblem(workflow, "lead", "discovery", "skip", "Referral from an existing contact, already qualified", lead)).toBeNull();
    const st = evaluateStage(contract, { ...empty, docsApproved: ["sow"], ticks: { "contract:signed": { done: true, note: null, by: "P", at: "x" } } });
    expect(moveProblem(workflow, "contract", "requirements", "skip", "Client is in a hurry and wants to start now", st)).toMatch(/gate cannot be skipped/);
  });
  it("needs reasons for going back, losing and reopening", () => {
    expect(moveProblem(workflow, "build", "requirements", "back", "", null)).toMatch(/why/);
    expect(moveProblem(workflow, "build", "requirements", "back", "Client changed the billing rules", null)).toBeNull();
    expect(moveProblem(workflow, "build", "handover", "back", "Client changed the billing rules", null)).toMatch(/earlier stage/);
    expect(moveProblem(workflow, "proposal", "lost", "lost", "", null)).toMatch(/why/);
    expect(moveProblem(workflow, "completed", "lost", "lost", "Not going ahead after all", null)).toMatch(/completed/);
    expect(moveProblem(workflow, "lost", "proposal", "reopen", "Client came back after budget approval", null)).toBeNull();
    expect(moveProblem(workflow, "proposal", "lead", "reopen", "Client came back after budget approval", null)).toMatch(/Only a lost/);
    expect(moveProblem(workflow, null, "contract", "start", "", null)).toBeNull();
    expect(moveProblem(workflow, "lead", "contract", "start", "", null)).toMatch(/already has a stage/);
  });
});

describe("reopening a delivered project for a change or fix", () => {
  const change = stageById(workflow, "change")!;
  it("only a completed project can be reopened, with a reason", () => {
    expect(change.name).toBe("Change or fix");
    expect(moveProblem(workflow, "completed", "change", "change", "", null)).toMatch(/what the client asked/);
    expect(moveProblem(workflow, "completed", "change", "change", "Login page shows wrong institute", null)).toBeNull();
    expect(moveProblem(workflow, "build", "change", "change", "Login page shows wrong institute", null)).toMatch(/Only a project at Completed/);
  });
  it("goes back to Completed only when its checklist is done, or with a written reason", () => {
    const open = evaluateStage(change, { ...empty, stageEnteredAt: "2026-10-07T10:00:00.000Z" });
    expect(moveProblem(workflow, "change", "completed", "advance", "", open)).toMatch(/Finish the checklist/);
    expect(moveProblem(workflow, "change", "completed", "skip", "short", open)).toMatch(/20 characters/);
    expect(moveProblem(workflow, "change", "completed", "skip", "Client withdrew the request by email on 8 Oct", open)).toBeNull();
    expect(moveProblem(workflow, "change", "build", "back", "Needs more work on the design", open)).toMatch(/back to Completed/);
    expect(moveProblem(workflow, "change", "lost", "lost", "Client went away completely", open)).toMatch(/back to Completed/);
  });
  it("counts documents and invoices only from this reopening", () => {
    const f = { ...empty, stageEnteredAt: "2026-10-07T10:00:00.000Z" };
    const cr = change.checklist.find((i) => i.id === "cr")!;
    const inv = change.checklist.find((i) => i.id === "invoiced")!;
    expect(evaluateItem("change", cr, { ...f, docApprovedAt: { "change-request": "2026-09-01T00:00:00.000Z" } }).done).toBe(false);
    expect(evaluateItem("change", cr, { ...f, docApprovedAt: { "change-request": "2026-10-08T00:00:00.000Z" } }).done).toBe(true);
    expect(evaluateItem("change", inv, { ...f, lastInvoiceIssuedOn: "2026-10-06" }).done).toBe(false);
    expect(evaluateItem("change", inv, { ...f, lastInvoiceIssuedOn: "2026-10-07" }).done).toBe(true);
  });
  it("rejects a workflow file that puts a gate in the change stage", () => {
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "config", "workflow.json"), "utf8"));
    raw.after_delivery.checklist.push({ id: "g", text: "t", check: "gate:G3" });
    expect(() => parseWorkflow(raw)).toThrow(/gate/);
  });
});

describe("GST place of supply", () => {
  it("same state is CGST + SGST, different states is IGST, unknown when missing", () => {
    expect(expectedTaxMode("Maharashtra", " maharashtra ")).toBe("cgst_sgst");
    expect(expectedTaxMode("Maharashtra", "Gujarat")).toBe("igst");
    expect(expectedTaxMode("Maharashtra", null)).toBeNull();
  });
});
