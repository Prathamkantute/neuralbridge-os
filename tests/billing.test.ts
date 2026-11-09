import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

// Real database in a throwaway folder. Must be set before the app modules load.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nb-bill-"));
process.env.NB_DATA_DIR = tmp;
delete process.env.DATABASE_URL;

type Mods = {
  ws: typeof import("../src/lib/workspace");
  db: typeof import("../src/lib/db");
  bill: typeof import("../src/lib/billing/billing");
  biz: typeof import("../src/lib/business");
  wf: typeof import("../src/lib/workflow");
  fu: typeof import("../src/lib/followups");
  docs: typeof import("../src/lib/docs/documents");
};
let m: Mods;
let projectId: string;
let clientId: string;

const draft = (lines: { description: string; qty: string; rate: string }[], extra: Partial<import("../src/lib/billing/billing").DraftInput> = {}) => ({
  title: "Invoice: test",
  validUntil: "",
  dueDate: "2999-01-31",
  taxMode: "none",
  taxRate: "",
  notes: "",
  lines: lines.map((l) => ({ ...l, sac: "" })),
  ...extra,
});

beforeAll(async () => {
  m = {
    ws: await import("../src/lib/workspace"),
    db: await import("../src/lib/db"),
    bill: await import("../src/lib/billing/billing"),
    biz: await import("../src/lib/business"),
    wf: await import("../src/lib/workflow"),
    fu: await import("../src/lib/followups"),
    docs: await import("../src/lib/docs/documents"),
  };
  const client = await m.ws.createClient({ name: "Billing Client", contact_name: "Ravi", contact_email: "ravi@example.com" });
  clientId = client.id;
  projectId = (await m.ws.createProject(client.id, { name: "Billing Project" })).id;
});

describe("invoices", () => {
  it("refuses to issue without seller and buyer details (fails closed)", async () => {
    const id = await m.bill.createDraft("invoice", projectId, "");
    await m.bill.saveDraft(id, draft([{ description: "Discovery workshop", qty: "2", rate: "25,000" }]));
    await expect(m.bill.issueBill(id)).rejects.toThrow(/legal name/);
  });

  it("issues with a gap-free number, then freezes it", async () => {
    await m.biz.saveBusinessSettings({ legal_name: "NeuralBridge", address: "Amravati", state: "Maharashtra" });
    await m.ws.updateClient(clientId, {
      contact_name: "Ravi", contact_email: "ravi@example.com", phone: "", billing_name: "Billing Client Pvt Ltd",
      billing_address: "Pune", gstin: "", state: "Maharashtra", notes: "",
    });
    const id = await m.bill.createDraft("invoice", projectId, "");
    await m.bill.saveDraft(id, draft([{ description: "Build", qty: "1.5", rate: "1,00,000" }]));
    const number = await m.bill.issueBill(id);
    expect(number).toMatch(/^NB\/\d{4}-\d{2}\/0001$/);
    const got = (await m.bill.getBill(id))!;
    expect(got.bill.total_paise).toBe(15_000_000);
    expect(JSON.parse(got.bill.bill_to!).name).toBe("Billing Client Pvt Ltd");
    await expect(m.bill.saveDraft(id, draft([{ description: "x", qty: "1", rate: "1" }]))).rejects.toThrow(/Only drafts/);
    // The database itself refuses, even if code tried.
    await expect(m.db.run("UPDATE bills SET total_paise=1 WHERE id=?", [id])).rejects.toThrow(/frozen/);
    await expect(m.db.run("DELETE FROM bill_lines WHERE bill_id=?", [id])).rejects.toThrow(/draft/);
    await expect(m.db.run("DELETE FROM bills WHERE id=?", [id])).rejects.toThrow(/never deleted/);
  });

  it("refuses tax without a GSTIN, and the wrong tax type for the states", async () => {
    const id = await m.bill.createDraft("invoice", projectId, "");
    await m.bill.saveDraft(id, draft([{ description: "Build", qty: "1", rate: "1000" }], { taxMode: "igst", taxRate: "18" }));
    await expect(m.bill.issueBill(id)).rejects.toThrow(/GSTIN/);
    await m.biz.saveBusinessSettings({ gstin: "27ABCDE1234F1Z5" });
    await expect(m.bill.issueBill(id)).rejects.toThrow(/CGST \+ SGST/);
    await m.bill.saveDraft(id, draft([{ description: "Build", qty: "1", rate: "1000" }], { taxMode: "cgst_sgst", taxRate: "18" }));
    await m.bill.issueBill(id);
    const got = (await m.bill.getBill(id))!;
    expect(got.bill.tax_paise).toBe(18_000);
    expect(got.bill.number).toMatch(/0002$/);
  });

  it("records payments and TDS, refuses overpayment, never edits or deletes them", async () => {
    const id = await m.bill.createDraft("invoice", projectId, "");
    await m.bill.saveDraft(id, draft([{ description: "Support", qty: "1", rate: "10,000" }]));
    await m.bill.issueBill(id);
    const pay = { receivedOn: m.db.today(), method: "Bank", reference: "UTR1", note: "", reversal: false };
    await expect(m.bill.recordPayment(id, { ...pay, amount: "10,001", tds: "" })).rejects.toThrow(/more than is owed/);
    await m.bill.recordPayment(id, { ...pay, amount: "9,000", tds: "1,000" });
    let got = (await m.bill.getBill(id))!;
    expect(got.bill.balance_paise).toBe(0);
    expect(got.bill.state).toBe("paid");
    await expect(m.bill.cancelInvoice(id, "Raised by mistake")).rejects.toThrow(/has payments/);
    await expect(m.db.run("UPDATE payments SET amount_paise=1 WHERE bill_id=?", [id])).rejects.toThrow(/never edited/);
    await expect(m.db.run("DELETE FROM payments WHERE bill_id=?", [id])).rejects.toThrow(/never deleted/);
    await expect(m.bill.recordPayment(id, { ...pay, amount: "9,000", tds: "", reversal: true, note: "x" })).rejects.toThrow(/reason/);
    await m.bill.recordPayment(id, { ...pay, amount: "9,000", tds: "1,000", reversal: true, note: "Cheque bounced, money returned" });
    got = (await m.bill.getBill(id))!;
    expect(got.bill.balance_paise).toBe(1_000_000);
    await m.bill.cancelInvoice(id, "Cheque bounced and the work was redone");
    await expect(m.db.run("UPDATE bills SET status='issued' WHERE id=?", [id])).rejects.toThrow(/closed/);
  });
});

describe("quotes feed the workflow", () => {
  it("an accepted quote ticks the proposal items and becomes a draft invoice", async () => {
    await m.biz.saveBusinessSettings({ gstin: "" });
    const q = await m.bill.createDraft("quote", projectId, "Quote: build");
    await m.bill.saveDraft(q, draft([{ description: "Build", qty: "1", rate: "50,000" }], { validUntil: "2999-12-31", dueDate: "" }));
    await m.bill.issueBill(q);
    await expect(m.bill.setQuoteOutcome(q, "accepted", "")).rejects.toThrow(/how the client accepted/);
    await m.bill.setQuoteOutcome(q, "accepted", "Email from Ravi, 7 Oct");
    const facts = await m.wf.projectFacts(projectId);
    expect(facts.quotesSent).toBe(1);
    expect(facts.quotesAccepted).toBe(1);
    const inv = await m.bill.invoiceFromQuote(q);
    const got = (await m.bill.getBill(inv))!;
    expect(got.bill.status).toBe("draft");
    expect(got.lines).toHaveLength(1);
    expect(got.bill.total_paise).toBe(5_000_000);
  });
});

describe("stages and follow-ups", () => {
  it("a new project starts at Lead and the stage history is permanent", async () => {
    expect(await m.wf.currentStageId(projectId)).toBe("lead");
    await expect(m.wf.moveStage(projectId, "discovery", "advance", "")).rejects.toThrow(/Finish the checklist/);
    await expect(m.wf.tickItem(projectId, "lead", "contact", true, "")).rejects.toThrow(/worked out by the app/);
    await m.wf.tickItem(projectId, "lead", "fit", true, "Good fit");
    await expect(m.wf.moveStage(projectId, "discovery", "advance", "")).rejects.toThrow(/confirmed fact/);
    await m.wf.moveStage(projectId, "discovery", "skip", "Problem is clear from the first email, register to follow");
    expect(await m.wf.currentStageId(projectId)).toBe("discovery");
    await expect(m.db.run("DELETE FROM stage_moves WHERE project_id=?", [projectId])).rejects.toThrow(/never deleted/);
  });
  it("a tick from an earlier visit to a stage does not count after going back", async () => {
    await m.wf.tickItem(projectId, "discovery", "facts", true, "");
    expect((await m.wf.projectFacts(projectId)).ticks["discovery:facts"]?.done).toBe(true);
    await m.wf.moveStage(projectId, "lead", "back", "Client changed who decides");
    await m.wf.moveStage(projectId, "discovery", "skip", "Going straight back after the call with the new contact");
    expect((await m.wf.projectFacts(projectId)).ticks["discovery:facts"]).toBeUndefined();
  });
  it("follow-ups are finished, never deleted or rewritten", async () => {
    await m.fu.addFollowup({ projectId, dueOn: "2026-01-01", text: "Chase signed SOW" });
    const [f] = await m.fu.listFollowups({ open: true, projectId });
    expect(m.fu.followupBucket(f.due_on)).toBe("overdue");
    await expect(m.db.run("UPDATE followups SET text='x' WHERE id=?", [f.id])).rejects.toThrow(/never rewritten/);
    await m.fu.completeFollowup(f.id, "Received");
    await expect(m.fu.completeFollowup(f.id, "again")).rejects.toThrow(/Already done/);
    await expect(m.db.run("DELETE FROM followups WHERE id=?", [f.id])).rejects.toThrow(/never deleted/);
  });
});

describe("documents written outside the app", () => {
  it("arrive as unapproved drafts, once", async () => {
    const r = await m.docs.importDocument(projectId, "sow", "SOW from before the app", "# SOW\n\n## 1. The two companies\n\nText.\n", "sent 5 Oct");
    expect(r.created).toBe(true);
    const [v] = await m.docs.listVersions(r.id);
    expect(v.status).toBe("draft");
    expect(v.created_by).toBe("import");
    expect(v.approval_kind).toBeNull();
    const facts = await m.wf.projectFacts(projectId);
    expect(facts.docsApproved).not.toContain("sow");
    expect((await m.docs.importDocument(projectId, "sow", "SOW from before the app", "x", "")).created).toBe(false);
    await expect(m.docs.importDocument(projectId, "no-such-type", "X", "x", "")).rejects.toThrow();
  });
});
