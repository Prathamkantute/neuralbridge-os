import { all, newId, now, one, run, today, tx } from "../db";
import { audit, operator } from "../audit";
import { getBusinessSettings, invoicePrefix, quotePrefix } from "../business";
import { getProject } from "../workspace";
import {
  balanceDue,
  computeTotals,
  financialYear,
  formatINR,
  invoiceState,
  lineAmount,
  nextNumber,
  parseQty,
  parseRatePercent,
  parseRupees,
  quoteState,
  type InvoiceState,
  type QuoteState,
  type TaxMode,
} from "./money";

export type BillKind = "quote" | "invoice";

export type Bill = {
  id: string;
  kind: BillKind;
  project_id: string;
  client_id: string;
  number: string | null;
  status: string;
  title: string;
  issue_date: string | null;
  valid_until: string | null;
  due_date: string | null;
  currency: string;
  tax_mode: TaxMode;
  tax_rate_bp: number;
  subtotal_paise: number;
  tax_paise: number;
  total_paise: number;
  notes: string | null;
  bill_from: string | null;
  bill_to: string | null;
  from_quote_id: string | null;
  status_note: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type BillLine = { id: string; bill_id: string; position: number; description: string; sac: string | null; qty_milli: number; unit_paise: number; amount_paise: number };

export type Payment = {
  id: string;
  bill_id: string;
  received_on: string;
  amount_paise: number;
  tds_paise: number;
  method: string | null;
  reference: string | null;
  note: string | null;
  recorded_by: string;
  recorded_at: string;
};

export type BillListRow = Bill & {
  project_name: string;
  client_name: string;
  received_paise: number;
  tds_paise_sum: number;
  balance_paise: number;
  state: InvoiceState | QuoteState;
};

export type Party = { name: string; address: string | null; gstin: string | null; state: string | null; email: string | null; phone: string | null; pan?: string | null; payment_details?: string | null };

// ---------- reading ----------

const LIST_SQL = `SELECT b.*, p.name AS project_name, c.name AS client_name,
  COALESCE((SELECT SUM(amount_paise) FROM payments WHERE bill_id=b.id),0) AS received_paise,
  COALESCE((SELECT SUM(tds_paise) FROM payments WHERE bill_id=b.id),0) AS tds_paise_sum
  FROM bills b JOIN projects p ON p.id=b.project_id JOIN clients c ON c.id=b.client_id`;

function withState(rows: (Bill & { project_name: string; client_name: string; received_paise: number; tds_paise_sum: number })[]): BillListRow[] {
  const t = today();
  return rows.map((b) => {
    const pays = [{ amount_paise: Number(b.received_paise), tds_paise: Number(b.tds_paise_sum) }];
    return {
      ...b,
      balance_paise: b.kind === "invoice" && b.status === "issued" ? balanceDue(b.total_paise, pays) : 0,
      state: b.kind === "invoice" ? invoiceState(b, pays, t) : quoteState(b, t),
    };
  });
}

export async function listBills(filter: { kind?: BillKind; projectId?: string; clientId?: string } = {}): Promise<BillListRow[]> {
  const where: string[] = [];
  const args: string[] = [];
  if (filter.kind) {
    where.push("b.kind=?");
    args.push(filter.kind);
  }
  if (filter.projectId) {
    where.push("b.project_id=?");
    args.push(filter.projectId);
  }
  if (filter.clientId) {
    where.push("b.client_id=?");
    args.push(filter.clientId);
  }
  const rows = await all<Bill & { project_name: string; client_name: string; received_paise: number; tds_paise_sum: number }>(
    `${LIST_SQL}${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY COALESCE(b.issue_date, substr(b.created_at,1,10)) DESC, b.created_at DESC`,
    args,
  );
  return withState(rows);
}

export async function getBill(id: string): Promise<{ bill: BillListRow; lines: BillLine[]; payments: Payment[] } | null> {
  const rows = await all<Bill & { project_name: string; client_name: string; received_paise: number; tds_paise_sum: number }>(`${LIST_SQL} WHERE b.id=?`, [id]);
  if (!rows.length) return null;
  const [bill] = withState(rows);
  const lines = await all<BillLine>("SELECT * FROM bill_lines WHERE bill_id=? ORDER BY position", [id]);
  const payments = await all<Payment>("SELECT * FROM payments WHERE bill_id=? ORDER BY received_on, recorded_at", [id]);
  return { bill, lines, payments };
}

export function parseParty(json: string | null): Party | null {
  if (!json) return null;
  try {
    return JSON.parse(json) as Party;
  } catch {
    return null;
  }
}

// ---------- tax place-of-supply rule ----------

/**
 * Same state: CGST + SGST. Different states: IGST. Unknown when either state is missing.
 * (For services to a registered business, the place of supply is normally where the client is.)
 */
export function expectedTaxMode(ourState: string | null, clientState: string | null): Exclude<TaxMode, "none"> | null {
  if (!ourState?.trim() || !clientState?.trim()) return null;
  return ourState.trim().toLowerCase() === clientState.trim().toLowerCase() ? "cgst_sgst" : "igst";
}

// ---------- drafts ----------

export async function createDraft(kind: BillKind, projectId: string, title: string): Promise<string> {
  const project = await getProject(projectId);
  if (!project) throw new Error("Project not found.");
  const id = newId();
  const at = now();
  const cleanTitle = title.trim() || `${kind === "quote" ? "Quote" : "Invoice"}: ${project.name}`;
  await run(
    `INSERT INTO bills (id, kind, project_id, client_id, status, title, created_by, created_at, updated_at) VALUES (?,?,?,?, 'draft', ?,?,?,?)`,
    [id, kind, projectId, project.client_id, cleanTitle, operator(), at, at],
  );
  await audit({ actor: operator(), action: `${kind}.create`, entity: "bill", entityId: id, projectId, detail: { title: cleanTitle } });
  return id;
}

export type DraftInput = {
  title: string;
  validUntil: string;
  dueDate: string;
  taxMode: string;
  taxRate: string;
  notes: string;
  lines: { description: string; sac: string; qty: string; rate: string }[];
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Replace a draft's lines and settings. All amounts are worked out here, by code. */
export async function saveDraft(id: string, input: DraftInput): Promise<void> {
  const found = await getBill(id);
  if (!found) throw new Error("Not found.");
  const { bill } = found;
  if (bill.status !== "draft") throw new Error("Only drafts can be edited. Issued quotes and invoices are frozen.");
  if (!input.title.trim()) throw new Error("Give it a title.");
  if (!["none", "igst", "cgst_sgst"].includes(input.taxMode)) throw new Error("Choose a tax type.");
  const taxMode = input.taxMode as TaxMode;
  const rateBp = taxMode === "none" ? 0 : parseRatePercent(input.taxRate);
  for (const d of [input.validUntil, input.dueDate]) if (d && !DATE_RE.test(d)) throw new Error("Dates must be in YYYY-MM-DD form.");

  const lines = input.lines
    .filter((l) => l.description.trim() || l.qty.trim() || l.rate.trim())
    .map((l, i) => {
      if (!l.description.trim()) throw new Error(`Line ${i + 1}: describe the work.`);
      const qtyMilli = parseQty(l.qty || "");
      const unitPaise = parseRupees(l.rate || "", { allowZero: true });
      const sac = l.sac.trim() || null;
      if (sac && !/^\d{4,8}$/.test(sac)) throw new Error(`Line ${i + 1}: SAC code must be 4 to 8 digits.`);
      return { description: l.description.trim(), sac, qtyMilli, unitPaise, amount: lineAmount(qtyMilli, unitPaise) };
    });
  const totals = computeTotals(lines, taxMode, rateBp);

  await tx([
    { sql: "DELETE FROM bill_lines WHERE bill_id=?", args: [id] },
    ...lines.map((l, i) => ({
      sql: "INSERT INTO bill_lines (id, bill_id, position, description, sac, qty_milli, unit_paise, amount_paise) VALUES (?,?,?,?,?,?,?,?)",
      args: [newId(), id, i + 1, l.description, l.sac, l.qtyMilli, l.unitPaise, l.amount],
    })),
    {
      sql: `UPDATE bills SET title=?, valid_until=?, due_date=?, tax_mode=?, tax_rate_bp=?, subtotal_paise=?, tax_paise=?, total_paise=?, notes=?, updated_at=? WHERE id=? AND status='draft'`,
      args: [input.title.trim(), input.validUntil || null, input.dueDate || null, taxMode, rateBp, totals.subtotal, totals.tax, totals.total, input.notes.trim() || null, now(), id],
    },
  ]);
  await audit({ actor: operator(), action: `${bill.kind}.edit`, entity: "bill", entityId: id, projectId: bill.project_id, detail: { lines: lines.length, total: totals.total } });
}

// ---------- issuing ----------

/**
 * Freeze the draft, give it the next number, and record exactly who it was from and to at this moment.
 * Fails closed: anything missing that belongs on a proper quote or invoice stops the issue.
 */
export async function issueBill(id: string): Promise<string> {
  const found = await getBill(id);
  if (!found) throw new Error("Not found.");
  const { bill, lines } = found;
  if (bill.status !== "draft") throw new Error("Already issued.");
  if (!lines.length) throw new Error("Add at least one line first.");
  if (bill.total_paise <= 0) throw new Error("The total is zero.");
  const biz = await getBusinessSettings();
  const client = await one<{ name: string; billing_name: string | null; billing_address: string | null; gstin: string | null; state: string | null; contact_email: string | null; phone: string | null }>(
    "SELECT name, billing_name, billing_address, gstin, state, contact_email, phone FROM clients WHERE id=?",
    [bill.client_id],
  );
  if (!client) throw new Error("Client not found.");

  const problems: string[] = [];
  if (!biz.legal_name) problems.push("your legal name (Settings → Business details)");
  if (!biz.address) problems.push("your business address (Settings → Business details)");
  if (bill.kind === "invoice") {
    if (!bill.due_date) problems.push("a due date");
    if (!client.billing_address) problems.push(`the client's billing address (client page → Billing details)`);
  } else if (!bill.valid_until) {
    problems.push("a 'valid until' date");
  }
  if (bill.tax_mode !== "none") {
    const expected = expectedTaxMode(biz.state, client.state);
    if (!biz.gstin) problems.push("your GSTIN. Tax can only be charged when you are GST registered");
    else if (!expected) problems.push("your state and the client's state, to decide IGST or CGST + SGST");
    else if (expected !== bill.tax_mode)
      throw new Error(`Tax type looks wrong: you are in ${biz.state}, the client is in ${client.state}, so it should be ${expected === "igst" ? "IGST" : "CGST + SGST"}.`);
  }
  if (problems.length) throw new Error(`Before issuing, add ${problems.join("; ")}.`);
  if (bill.due_date && bill.due_date < today() && bill.kind === "invoice") throw new Error("The due date is already in the past.");
  if (bill.valid_until && bill.valid_until < today() && bill.kind === "quote") throw new Error("The 'valid until' date is already in the past.");

  const from = { name: biz.legal_name!, address: biz.address, gstin: biz.gstin, state: biz.state, email: biz.email, phone: biz.phone, pan: biz.pan, payment_details: biz.payment_details } satisfies Party;
  const to = { name: client.billing_name || client.name, address: client.billing_address, gstin: client.gstin, state: client.state, email: client.contact_email, phone: client.phone } satisfies Party;
  const issueDate = today();
  const prefix = bill.kind === "invoice" ? invoicePrefix(biz) : quotePrefix(biz);

  // Retry if two issues ever race for the same number (the number column is unique).
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = (await all<{ number: string }>("SELECT number FROM bills WHERE kind=? AND number IS NOT NULL", [bill.kind])).map((r) => r.number);
    const number = nextNumber(prefix, financialYear(issueDate), existing);
    try {
      await run(
        `UPDATE bills SET status=?, number=?, issue_date=?, bill_from=?, bill_to=?, updated_at=? WHERE id=? AND status='draft'`,
        [bill.kind === "invoice" ? "issued" : "sent", number, issueDate, JSON.stringify(from), JSON.stringify(to), now(), id],
      );
      await audit({ actor: operator(), action: `${bill.kind}.issue`, entity: "bill", entityId: id, projectId: bill.project_id, detail: { number, total: bill.total_paise } });
      return number;
    } catch (e) {
      if (!/UNIQUE/i.test(String(e))) throw e;
    }
  }
  throw new Error("Could not assign a number. Try again.");
}

// ---------- after issue ----------

export async function setQuoteOutcome(id: string, outcome: "accepted" | "declined" | "withdrawn", note: string): Promise<void> {
  const found = await getBill(id);
  if (!found || found.bill.kind !== "quote") throw new Error("Quote not found.");
  if (found.bill.status !== "sent") throw new Error("Only a sent quote can be marked accepted, declined or withdrawn.");
  if (outcome === "accepted" && !note.trim()) throw new Error("Say how the client accepted (for example: email from Ravi on 12 Oct).");
  await run("UPDATE bills SET status=?, status_note=?, updated_at=? WHERE id=?", [outcome, note.trim() || null, now(), id]);
  await audit({ actor: operator(), action: `quote.${outcome}`, entity: "bill", entityId: id, projectId: found.bill.project_id, detail: { note } });
}

export async function invoiceFromQuote(quoteId: string): Promise<string> {
  const found = await getBill(quoteId);
  if (!found || found.bill.kind !== "quote") throw new Error("Quote not found.");
  if (found.bill.status !== "accepted") throw new Error("Only an accepted quote can become an invoice.");
  const { bill, lines } = found;
  const id = newId();
  const at = now();
  await tx([
    {
      sql: `INSERT INTO bills (id, kind, project_id, client_id, status, title, tax_mode, tax_rate_bp, subtotal_paise, tax_paise, total_paise, notes, from_quote_id, created_by, created_at, updated_at)
            VALUES (?, 'invoice', ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [id, bill.project_id, bill.client_id, bill.title.replace(/^Quote/i, "Invoice"), bill.tax_mode, bill.tax_rate_bp, bill.subtotal_paise, bill.tax_paise, bill.total_paise, bill.notes, bill.id, operator(), at, at],
    },
    ...lines.map((l) => ({
      sql: "INSERT INTO bill_lines (id, bill_id, position, description, sac, qty_milli, unit_paise, amount_paise) VALUES (?,?,?,?,?,?,?,?)",
      args: [newId(), id, l.position, l.description, l.sac, l.qty_milli, l.unit_paise, l.amount_paise],
    })),
  ]);
  await audit({ actor: operator(), action: "invoice.from_quote", entity: "bill", entityId: id, projectId: bill.project_id, detail: { quote: bill.number } });
  return id;
}

export async function discardDraft(id: string): Promise<void> {
  const found = await getBill(id);
  if (!found) throw new Error("Not found.");
  if (found.bill.status !== "draft") throw new Error("Only drafts can be discarded. Cancel an issued invoice instead.");
  await run("UPDATE bills SET status='discarded', updated_at=? WHERE id=?", [now(), id]);
  await audit({ actor: operator(), action: `${found.bill.kind}.discard`, entity: "bill", entityId: id, projectId: found.bill.project_id });
}

export async function cancelInvoice(id: string, reason: string): Promise<void> {
  const found = await getBill(id);
  if (!found || found.bill.kind !== "invoice") throw new Error("Invoice not found.");
  if (found.bill.status !== "issued") throw new Error("Only an issued invoice can be cancelled.");
  if (reason.trim().length < 10) throw new Error("Write why it is cancelled (at least 10 characters).");
  const net = found.payments.reduce((s, p) => s + p.amount_paise + p.tds_paise, 0);
  if (net !== 0) throw new Error("This invoice has payments. Record a reversal for each payment first, or issue a credit note outside the app.");
  await run("UPDATE bills SET status='cancelled', status_note=?, updated_at=? WHERE id=?", [reason.trim(), now(), id]);
  await audit({ actor: operator(), action: "invoice.cancel", entity: "bill", entityId: id, projectId: found.bill.project_id, detail: { reason } });
}

export type PaymentInput = { receivedOn: string; amount: string; tds: string; method: string; reference: string; note: string; reversal: boolean };

/** Payments are only ever added. A mistake is fixed with a reversal (a negative payment) that says why. */
export async function recordPayment(billId: string, input: PaymentInput): Promise<void> {
  const found = await getBill(billId);
  if (!found || found.bill.kind !== "invoice") throw new Error("Invoice not found.");
  if (found.bill.status !== "issued") throw new Error("Payments can only be recorded against an issued invoice.");
  if (!DATE_RE.test(input.receivedOn)) throw new Error("Enter the date the money arrived (YYYY-MM-DD).");
  if (input.receivedOn > today()) throw new Error("The payment date cannot be in the future.");
  let amount = parseRupees(input.amount || "0", { allowZero: true });
  let tds = input.tds.trim() ? parseRupees(input.tds, { allowZero: true }) : 0;
  if (amount + tds === 0) throw new Error("Enter the amount received, the TDS deducted, or both.");
  if (input.reversal) {
    if (input.note.trim().length < 10) throw new Error("A reversal needs a reason (at least 10 characters).");
    amount = -amount;
    tds = -tds;
    const received = found.payments.reduce((s, p) => s + p.amount_paise, 0);
    const tdsSoFar = found.payments.reduce((s, p) => s + p.tds_paise, 0);
    if (received + amount < 0 || tdsSoFar + tds < 0) throw new Error("A reversal cannot take back more than was recorded.");
  } else {
    const due = balanceDue(found.bill.total_paise, found.payments);
    if (amount + tds > due) throw new Error(`That is more than is owed. Balance due: ${formatINR(due)}.`);
  }
  await run(
    `INSERT INTO payments (id, bill_id, received_on, amount_paise, tds_paise, method, reference, note, recorded_by, recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [newId(), billId, input.receivedOn, amount, tds, input.method.trim() || null, input.reference.trim() || null, input.note.trim() || null, operator(), now()],
  );
  await audit({ actor: operator(), action: input.reversal ? "payment.reverse" : "payment.record", entity: "bill", entityId: billId, projectId: found.bill.project_id, detail: { amount, tds } });
}

// ---------- numbers for the dashboard ----------

export type MoneySummary = {
  fy: string;
  invoicedFy: number;
  receivedFy: number;
  tdsFy: number;
  outstanding: number;
  overdue: number;
  overdueCount: number;
  openQuotes: number;
  openQuotesCount: number;
};

export async function moneySummary(): Promise<MoneySummary> {
  const t = today();
  const fy = financialYear(t);
  const fyStart = `${fy.slice(0, 4)}-04-01`;
  const invoices = await listBills({ kind: "invoice" });
  const quotes = await listBills({ kind: "quote" });
  const issued = invoices.filter((b) => b.status === "issued");
  const pays = await all<{ amount_paise: number; tds_paise: number }>(
    "SELECT p.amount_paise, p.tds_paise FROM payments p WHERE p.received_on >= ?",
    [fyStart],
  );
  const open = quotes.filter((q) => q.state === "sent");
  return {
    fy,
    invoicedFy: issued.filter((b) => (b.issue_date ?? "") >= fyStart).reduce((s, b) => s + b.total_paise, 0),
    receivedFy: pays.reduce((s, p) => s + Number(p.amount_paise), 0),
    tdsFy: pays.reduce((s, p) => s + Number(p.tds_paise), 0),
    outstanding: issued.reduce((s, b) => s + Math.max(0, b.balance_paise), 0),
    overdue: issued.filter((b) => b.state === "overdue").reduce((s, b) => s + b.balance_paise, 0),
    overdueCount: issued.filter((b) => b.state === "overdue").length,
    openQuotes: open.reduce((s, q) => s + q.total_paise, 0),
    openQuotesCount: open.length,
  };
}
