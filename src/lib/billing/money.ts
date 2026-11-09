/**
 * Money maths for quotes and invoices. Pure functions, no AI anywhere near them. Unit-tested in tests/money.test.ts.
 *
 * - Money is whole paise (1 rupee = 100 paise). Never floating point.
 * - Quantities are thousandths (1.5 days = 1500).
 * - Tax rates are basis points (18% = 1800).
 * - Rounding: half up, to the nearest paisa, done once per line and once per tax head.
 */

export type TaxMode = "none" | "igst" | "cgst_sgst";

export type LineInput = { qtyMilli: number; unitPaise: number };

export type Totals = {
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  tax: number;
  total: number;
};

/** Round a/b half up for non-negative whole numbers, exactly (BigInt, so large amounts never lose precision). */
function divRoundHalfUp(a: bigint, b: bigint): bigint {
  return (a * BigInt(2) + b) / (b * BigInt(2));
}

function toSafe(n: bigint): number {
  if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Amount is too large.");
  return Number(n);
}

export function lineAmount(qtyMilli: number, unitPaise: number): number {
  if (!Number.isInteger(qtyMilli) || qtyMilli <= 0) throw new Error("Quantity must be more than zero.");
  if (!Number.isInteger(unitPaise) || unitPaise < 0) throw new Error("Rate cannot be negative.");
  return toSafe(divRoundHalfUp(BigInt(qtyMilli) * BigInt(unitPaise), BigInt(1000)));
}

export function computeTotals(lines: LineInput[], mode: TaxMode, rateBp: number): Totals {
  if (!Number.isInteger(rateBp) || rateBp < 0 || rateBp > 10000) throw new Error("Tax rate must be between 0% and 100%.");
  if (mode === "none" && rateBp !== 0) throw new Error("A tax rate needs a tax type (IGST, or CGST + SGST).");
  if (mode !== "none" && rateBp === 0) throw new Error("Choose a tax rate, or set the tax type to No tax.");
  if (mode === "cgst_sgst" && rateBp % 2 !== 0) throw new Error("CGST + SGST splits the rate in two equal halves, so the rate must be even in basis points.");
  const subtotal = lines.reduce((sum, l) => sum + lineAmount(l.qtyMilli, l.unitPaise), 0);
  const base = BigInt(subtotal);
  let cgst = 0, sgst = 0, igst = 0;
  if (mode === "igst") igst = toSafe(divRoundHalfUp(base * BigInt(rateBp), BigInt(10000)));
  if (mode === "cgst_sgst") {
    cgst = toSafe(divRoundHalfUp(base * BigInt(rateBp / 2), BigInt(10000)));
    sgst = cgst;
  }
  const tax = cgst + sgst + igst;
  return { subtotal, cgst, sgst, igst, tax, total: subtotal + tax };
}

/**
 * Parse an amount typed in rupees ("1,25,000", "1250.5", "₹ 99.99") into paise. Strict: at most 2 decimals, no letters.
 */
export function parseRupees(input: string, opts: { allowNegative?: boolean; allowZero?: boolean } = {}): number {
  const raw = input.replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(raw)) throw new Error(`"${input}" is not an amount in rupees (for example 125000 or 1,25,000.50).`);
  const negative = raw.startsWith("-");
  if (negative && !opts.allowNegative) throw new Error("The amount cannot be negative.");
  const [whole, frac = ""] = raw.replace("-", "").split(".");
  const paise = BigInt(whole) * BigInt(100) + BigInt((frac + "00").slice(0, 2));
  const value = toSafe(paise) * (negative ? -1 : 1);
  if (value === 0 && !opts.allowZero) throw new Error("The amount cannot be zero.");
  return value;
}

/** Parse a quantity ("1", "2.5", "0.125") into thousandths. */
export function parseQty(input: string): number {
  const raw = input.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d{1,3})?$/.test(raw)) throw new Error(`"${input}" is not a quantity (up to 3 decimals, for example 1 or 2.5).`);
  const [whole, frac = ""] = raw.split(".");
  const milli = toSafe(BigInt(whole) * BigInt(1000) + BigInt((frac + "000").slice(0, 3)));
  if (milli <= 0) throw new Error("Quantity must be more than zero.");
  return milli;
}

/** Parse a tax rate in percent ("18", "5", "0.25") into basis points. */
export function parseRatePercent(input: string): number {
  const raw = input.replace(/[%\s]/g, "");
  if (raw === "") return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) throw new Error(`"${input}" is not a tax rate in percent.`);
  const [whole, frac = ""] = raw.split(".");
  const bp = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  if (bp > 10000) throw new Error("Tax rate cannot be more than 100%.");
  return bp;
}

/** ₹1,25,000.50 (Indian grouping). */
export function formatINR(paise: number): string {
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const p = String(abs % 100).padStart(2, "0");
  const s = String(rupees);
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3);
  const grouped = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + last3 : last3;
  return `${negative ? "-" : ""}₹${grouped}.${p}`;
}

export function formatQty(milli: number): string {
  const whole = Math.floor(milli / 1000);
  const frac = String(milli % 1000).padStart(3, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : String(whole);
}

export function formatRate(bp: number): string {
  const whole = Math.floor(bp / 100);
  const frac = String(bp % 100).padStart(2, "0").replace(/0+$/, "");
  return `${frac ? `${whole}.${frac}` : whole}%`;
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function below100(n: number): string {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
}

function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", r ? below100(r) : ""].filter(Boolean).join(" ");
}

/** Indian number words: crore, lakh, thousand. */
function indianWords(n: number): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 1_00_00_000);
  n %= 1_00_00_000;
  const lakh = Math.floor(n / 1_00_000);
  n %= 1_00_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${indianWords(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (n) parts.push(below1000(n));
  return parts.join(" ");
}

/** "Rupees One Lakh Twenty-Five Thousand and Fifty Paise Only" */
export function amountInWords(paise: number): string {
  if (paise < 0) return `Minus ${amountInWords(-paise)}`;
  const rupees = Math.floor(paise / 100);
  const p = paise % 100;
  return `Rupees ${indianWords(rupees)}${p ? ` and ${below100(p)} Paise` : ""} Only`;
}

/** Indian financial year for a YYYY-MM-DD date: April to March, e.g. "2026-27". */
export function financialYear(isoDate: string): string {
  const [y, m] = isoDate.split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** Next number in a series such as NB/2026-27/0007. Numbers are given only when a quote or invoice is issued, so there are no gaps. */
export function nextNumber(prefix: string, fy: string, existing: string[]): string {
  const head = `${prefix}/${fy}/`;
  const max = existing
    .filter((n) => n.startsWith(head))
    .map((n) => Number(n.slice(head.length)))
    .filter((n) => Number.isInteger(n))
    .reduce((a, b) => Math.max(a, b), 0);
  return `${head}${String(max + 1).padStart(4, "0")}`;
}

export type PaymentRow = { amount_paise: number; tds_paise: number };

/** What is still owed: total minus money received minus tax the client deducted at source (TDS). */
export function balanceDue(totalPaise: number, payments: PaymentRow[]): number {
  return totalPaise - payments.reduce((s, p) => s + p.amount_paise + p.tds_paise, 0);
}

export type InvoiceState = "draft" | "unpaid" | "part_paid" | "paid" | "overpaid" | "overdue" | "cancelled" | "discarded";

export function invoiceState(bill: { status: string; total_paise: number; due_date: string | null }, payments: PaymentRow[], today: string): InvoiceState {
  if (bill.status === "draft") return "draft";
  if (bill.status === "cancelled") return "cancelled";
  if (bill.status === "discarded") return "discarded";
  const due = balanceDue(bill.total_paise, payments);
  if (due < 0) return "overpaid";
  if (due === 0) return "paid";
  if (bill.due_date && bill.due_date < today) return "overdue";
  return due < bill.total_paise ? "part_paid" : "unpaid";
}

export type QuoteState = "draft" | "sent" | "expired" | "accepted" | "declined" | "withdrawn" | "discarded";

export function quoteState(bill: { status: string; valid_until: string | null }, today: string): QuoteState {
  if (bill.status === "sent" && bill.valid_until && bill.valid_until < today) return "expired";
  return bill.status as QuoteState;
}
