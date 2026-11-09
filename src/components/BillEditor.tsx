"use client";

import { useMemo, useState } from "react";
import { ActionForm } from "./ActionForm";
import { saveDraftAction } from "@/app/actions";
import { computeTotals, formatINR, lineAmount, parseQty, parseRatePercent, parseRupees, type TaxMode } from "@/lib/billing/money";

type Line = { key: number; description: string; sac: string; qty: string; rate: string };

export type BillEditorProps = {
  billId: string;
  kind: "quote" | "invoice";
  title: string;
  validUntil: string;
  dueDate: string;
  taxMode: TaxMode;
  taxRate: string;
  notes: string;
  lines: { description: string; sac: string; qty: string; rate: string }[];
  /** Suggested tax type from the two states, if both are known. */
  suggestedTax: TaxMode | null;
  gstRegistered: boolean;
};

/** Edits a draft. The totals shown here are a preview using the same maths as the server, which recomputes on save. */
export function BillEditor(p: BillEditorProps) {
  const [lines, setLines] = useState<Line[]>(() =>
    (p.lines.length ? p.lines : [{ description: "", sac: "", qty: "1", rate: "" }]).map((l, i) => ({ ...l, key: i })),
  );
  const [taxMode, setTaxMode] = useState<TaxMode>(p.taxMode);
  const [taxRate, setTaxRate] = useState(p.taxRate);
  const [nextKey, setNextKey] = useState(lines.length);

  const preview = useMemo(() => {
    const amounts: (number | null)[] = [];
    const ok: { qtyMilli: number; unitPaise: number }[] = [];
    for (const l of lines) {
      try {
        if (!l.qty.trim() && !l.rate.trim()) {
          amounts.push(null);
          continue;
        }
        const q = parseQty(l.qty);
        const r = parseRupees(l.rate, { allowZero: true });
        amounts.push(lineAmount(q, r));
        ok.push({ qtyMilli: q, unitPaise: r });
      } catch {
        amounts.push(null);
      }
    }
    let totals = null;
    let error: string | null = null;
    try {
      totals = computeTotals(ok, taxMode, taxMode === "none" ? 0 : parseRatePercent(taxRate));
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    return { amounts, totals, error };
  }, [lines, taxMode, taxRate]);

  const update = (key: number, field: keyof Omit<Line, "key">, value: string) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, [field]: value } : l)));

  return (
    <ActionForm action={saveDraftAction} submit="Save draft" pending="Saving..." className="space-y-5">
      <input type="hidden" name="bill_id" value={p.billId} />
      <div className="grid gap-3 md:grid-cols-3">
        <div className="md:col-span-2">
          <label className="label" htmlFor="title">Title</label>
          <input id="title" name="title" required defaultValue={p.title} className="field" />
        </div>
        {p.kind === "invoice" ? (
          <div>
            <label className="label" htmlFor="due_date">Due date</label>
            <input id="due_date" name="due_date" type="date" defaultValue={p.dueDate} className="field" />
            <input type="hidden" name="valid_until" value="" />
          </div>
        ) : (
          <div>
            <label className="label" htmlFor="valid_until">Valid until</label>
            <input id="valid_until" name="valid_until" type="date" defaultValue={p.validUntil} className="field" />
            <input type="hidden" name="due_date" value="" />
          </div>
        )}
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="label mb-0">Lines</span>
          <span className="text-xs text-ink-3">Amounts are worked out by the app: quantity × rate, rounded to the paisa.</span>
        </div>
        <div className="space-y-2">
          {lines.map((l, i) => (
            <div key={l.key} className="grid grid-cols-12 gap-2 rounded-lg border border-line p-2 md:border-0 md:p-0">
              <input name="line_description" value={l.description} onChange={(e) => update(l.key, "description", e.target.value)} placeholder={`Line ${i + 1}: what the work is`} className="field col-span-12 md:col-span-5" aria-label="Description" />
              <input name="line_sac" value={l.sac} onChange={(e) => update(l.key, "sac", e.target.value)} placeholder="SAC" inputMode="numeric" className="field col-span-4 md:col-span-1" aria-label="SAC code" />
              <input name="line_qty" value={l.qty} onChange={(e) => update(l.key, "qty", e.target.value)} placeholder="Qty" inputMode="decimal" className="field col-span-3 md:col-span-1" aria-label="Quantity" />
              <input name="line_rate" value={l.rate} onChange={(e) => update(l.key, "rate", e.target.value)} placeholder="Rate ₹" inputMode="decimal" className="field col-span-5 md:col-span-2" aria-label="Rate in rupees" />
              <div className="col-span-9 flex items-center justify-end text-sm font-medium tnum md:col-span-2">
                {preview.amounts[i] != null ? formatINR(preview.amounts[i]!) : <span className="text-ink-3">—</span>}
              </div>
              <button
                type="button"
                onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : ls))}
                className="col-span-3 rounded-lg text-xs text-ink-3 hover:text-bad md:col-span-1"
                aria-label={`Remove line ${i + 1}`}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            setLines((ls) => [...ls, { key: nextKey, description: "", sac: "", qty: "1", rate: "" }]);
            setNextKey((k) => k + 1);
          }}
          className="btn btn-ghost btn-sm mt-2"
        >
          Add line
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label" htmlFor="tax_mode">Tax</label>
              <select id="tax_mode" name="tax_mode" value={taxMode} onChange={(e) => setTaxMode(e.target.value as TaxMode)} className="field">
                <option value="none">No tax</option>
                <option value="cgst_sgst">CGST + SGST (same state)</option>
                <option value="igst">IGST (other state)</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="tax_rate">Rate %</label>
              <input id="tax_rate" name="tax_rate" value={taxMode === "none" ? "" : taxRate} onChange={(e) => setTaxRate(e.target.value)} disabled={taxMode === "none"} inputMode="decimal" placeholder="You enter it" className="field" />
            </div>
          </div>
          {!p.gstRegistered && taxMode !== "none" && <p className="text-xs text-bad">You have no GSTIN in Settings, so this cannot be issued with tax.</p>}
          {p.suggestedTax && taxMode !== "none" && taxMode !== p.suggestedTax && (
            <p className="text-xs text-bad">From the two states this should be {p.suggestedTax === "igst" ? "IGST" : "CGST + SGST"}.</p>
          )}
          <div>
            <label className="label" htmlFor="notes">Notes printed on the {p.kind}</label>
            <textarea id="notes" name="notes" rows={3} defaultValue={p.notes} className="field" placeholder="e.g. Payment terms as agreed in SOW v2. No values here that are not agreed." />
          </div>
        </div>
        <div className="rounded-lg bg-paper p-4 text-sm">
          {preview.error ? (
            <p className="text-bad">{preview.error}</p>
          ) : preview.totals ? (
            <dl className="space-y-1.5 tnum">
              <div className="flex justify-between"><dt className="text-ink-3">Subtotal</dt><dd>{formatINR(preview.totals.subtotal)}</dd></div>
              {taxMode === "cgst_sgst" && (
                <>
                  <div className="flex justify-between"><dt className="text-ink-3">CGST</dt><dd>{formatINR(preview.totals.cgst)}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink-3">SGST</dt><dd>{formatINR(preview.totals.sgst)}</dd></div>
                </>
              )}
              {taxMode === "igst" && <div className="flex justify-between"><dt className="text-ink-3">IGST</dt><dd>{formatINR(preview.totals.igst)}</dd></div>}
              <div className="flex justify-between border-t border-line pt-2 text-base font-semibold"><dt>Total</dt><dd>{formatINR(preview.totals.total)}</dd></div>
            </dl>
          ) : null}
          <p className="mt-3 text-[11px] text-ink-3">Preview. Saved totals are recomputed by the server.</p>
        </div>
      </div>
    </ActionForm>
  );
}
