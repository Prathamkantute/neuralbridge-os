import { all, newId, now, run } from "./db";
import { audit, operator } from "./audit";

/**
 * NeuralBridge's own details printed on quotes and invoices. Stored in the database (inside the data folder,
 * never in git) because they include bank details. Every change is a new row; the latest value wins.
 */
export const BUSINESS_FIELDS = [
  { key: "legal_name", label: "Legal name on invoices", hint: "e.g. NeuralBridge (proprietor: your name)", required: true },
  { key: "address", label: "Business address", hint: "Full postal address", required: true, multiline: true },
  { key: "state", label: "State", hint: "e.g. Maharashtra. Decides IGST or CGST + SGST.", required: false },
  { key: "gstin", label: "GSTIN", hint: "Leave empty if not GST registered. Tax can only be charged when this is set.", required: false },
  { key: "pan", label: "PAN", hint: "Optional", required: false },
  { key: "email", label: "Billing email", hint: "", required: false },
  { key: "phone", label: "Billing phone", hint: "", required: false },
  { key: "payment_details", label: "Payment details", hint: "Bank name, account name, account number, IFSC, UPI ID", required: false, multiline: true },
  { key: "invoice_prefix", label: "Invoice number prefix", hint: "Up to 3 letters, e.g. NB → NB/2026-27/0001", required: false },
  { key: "quote_prefix", label: "Quote number prefix", hint: "Up to 4 letters, e.g. NBQ → NBQ/2026-27/0001", required: false },
] as const;

export type BusinessKey = (typeof BUSINESS_FIELDS)[number]["key"];
export type BusinessSettings = Record<BusinessKey, string | null>;

export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;

export async function getBusinessSettings(): Promise<BusinessSettings> {
  const rows = await all<{ key: string; value: string }>(
    `SELECT key, value FROM business_settings b
     WHERE set_at=(SELECT MAX(set_at) FROM business_settings WHERE key=b.key)`,
  );
  const out = Object.fromEntries(BUSINESS_FIELDS.map((f) => [f.key, null])) as BusinessSettings;
  for (const r of rows) if (r.key in out) out[r.key as BusinessKey] = r.value === "" ? null : r.value;
  return out;
}

export function invoicePrefix(s: BusinessSettings): string {
  return s.invoice_prefix || "NB";
}

export function quotePrefix(s: BusinessSettings): string {
  return s.quote_prefix || "NBQ";
}

/** Save only the fields that changed. Validates formats so a typo never reaches an invoice. */
export async function saveBusinessSettings(values: Partial<Record<BusinessKey, string>>): Promise<number> {
  const current = await getBusinessSettings();
  const clean: Partial<Record<BusinessKey, string>> = {};
  for (const f of BUSINESS_FIELDS) {
    if (!(f.key in values)) continue;
    let v = (values[f.key] ?? "").replace(/\r\n/g, "\n").trim();
    if (f.key === "gstin" || f.key === "pan" || f.key === "invoice_prefix" || f.key === "quote_prefix") v = v.toUpperCase();
    if (f.key === "gstin" && v && !GSTIN_RE.test(v)) throw new Error("GSTIN must be 15 characters in the official format, e.g. 27ABCDE1234F1Z5.");
    if (f.key === "pan" && v && !PAN_RE.test(v)) throw new Error("PAN must be 10 characters, e.g. ABCDE1234F.");
    if (f.key === "invoice_prefix" && v && !/^[A-Z0-9]{1,3}$/.test(v)) throw new Error("Invoice prefix: 1 to 3 letters or digits. GST rules allow at most 16 characters in an invoice number.");
    if (f.key === "quote_prefix" && v && !/^[A-Z0-9]{1,4}$/.test(v)) throw new Error("Quote prefix: 1 to 4 letters or digits.");
    if ((current[f.key] ?? "") !== v) clean[f.key] = v;
  }
  const at = now();
  for (const [key, value] of Object.entries(clean)) {
    await run("INSERT INTO business_settings (id, key, value, set_by, set_at) VALUES (?,?,?,?,?)", [newId(), key, value ?? "", operator(), at]);
  }
  const changed = Object.keys(clean);
  if (changed.length) await audit({ actor: operator(), action: "business.settings", entity: "business", detail: { changed } });
  return changed.length;
}
