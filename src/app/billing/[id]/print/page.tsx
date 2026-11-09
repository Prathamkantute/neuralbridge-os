import { notFound } from "next/navigation";
import { getBill, parseParty, type Party } from "@/lib/billing/billing";
import { getBusinessSettings } from "@/lib/business";
import { getClient } from "@/lib/workspace";
import { amountInWords, formatINR, formatQty, formatRate } from "@/lib/billing/money";
import { formatDay } from "@/components/ui";
import { Letterhead, Watermark, readCompany } from "@/components/Letterhead";
import { PrintButton } from "@/app/documents/[id]/print/PrintButton";

function PartyBlock({ label, p }: { label: string; p: Party | null }) {
  return (
    <div>
      <div className="mb-1 text-[10px] font-semibold tracking-widest text-ink-3 uppercase">{label}</div>
      {p ? (
        <div className="text-sm leading-6">
          <div className="font-semibold">{p.name}</div>
          {p.address && <div className="whitespace-pre-line">{p.address}</div>}
          {p.state && <div>State: {p.state}</div>}
          {p.gstin && <div>GSTIN: {p.gstin}</div>}
          {p.pan && <div>PAN: {p.pan}</div>}
          {(p.email || p.phone) && <div className="text-ink-2">{[p.email, p.phone].filter(Boolean).join(" · ")}</div>}
        </div>
      ) : (
        <div className="text-sm text-bad">[TO CONFIRM: details missing]</div>
      )}
    </div>
  );
}

export default async function BillPrintPage({ params }: PageProps<"/billing/[id]/print">) {
  const { id } = await params;
  const found = await getBill(id);
  if (!found || found.bill.status === "discarded") notFound();
  const { bill, lines } = found;
  const company = readCompany();
  const draft = bill.status === "draft";

  // Issued: print exactly the details frozen at issue. Draft: preview with today's details, marked DRAFT.
  let from = parseParty(bill.bill_from);
  let to = parseParty(bill.bill_to);
  if (draft) {
    const biz = await getBusinessSettings();
    const c = await getClient(bill.client_id);
    from = biz.legal_name ? { name: biz.legal_name, address: biz.address, gstin: biz.gstin, state: biz.state, email: biz.email, phone: biz.phone, pan: biz.pan, payment_details: biz.payment_details } : null;
    to = c ? { name: c.billing_name || c.name, address: c.billing_address, gstin: c.gstin, state: c.state, email: c.contact_email, phone: c.phone } : null;
  }
  const isQuote = bill.kind === "quote";
  const docTitle = isQuote ? "Quotation" : bill.tax_mode !== "none" ? "Tax Invoice" : "Invoice";
  const watermark = draft ? "DRAFT · NOT ISSUED" : bill.status === "cancelled" ? "CANCELLED" : null;
  const half = Math.floor(bill.tax_paise / 2);

  return (
    <div className="min-h-screen bg-paper-2 py-8 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 text-sm">
        <span className="text-ink-2">{draft ? "Preview of a draft. Prints with a DRAFT mark." : "Choose “Save as PDF” in the print window to get a PDF."}</span>
        <PrintButton />
      </div>
      <Watermark text={watermark} />
      <article className="print-sheet relative z-10 mx-auto max-w-[210mm] bg-white p-4 text-ink sm:p-[14mm]">
        <Letterhead
          company={company}
          right={
            <>
              <div className="font-serif text-xl font-semibold text-ink">{docTitle}</div>
              <div className="mt-1 whitespace-nowrap">No. <b className="text-ink">{bill.number ?? "Draft"}</b></div>
              <div>Date: {bill.issue_date ? formatDay(bill.issue_date) : "—"}</div>
              {!isQuote && bill.due_date && <div>Due: {formatDay(bill.due_date)}</div>}
              {isQuote && bill.valid_until && <div>Valid until: {formatDay(bill.valid_until)}</div>}
            </>
          }
        />

        <div className="mb-6 grid grid-cols-1 gap-6 sm:grid-cols-2 sm:gap-8 print:grid-cols-2">
          <PartyBlock label="From" p={from} />
          <PartyBlock label={isQuote ? "Prepared for" : "Bill to"} p={to} />
        </div>

        {bill.title && <p className="mb-3 text-sm font-semibold">{bill.title}</p>}

        <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-y border-ink text-left text-[11px] tracking-wide uppercase">
              <th className="py-2 pr-2">#</th>
              <th className="py-2 pr-2">Description</th>
              <th className="py-2 pr-2">SAC</th>
              <th className="py-2 pr-2 text-right">Qty</th>
              <th className="py-2 pr-2 text-right">Rate</th>
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id} className="border-b border-line align-top">
                <td className="py-2 pr-2 text-ink-3">{l.position}</td>
                <td className="py-2 pr-2">{l.description}</td>
                <td className="py-2 pr-2 text-ink-3">{l.sac ?? ""}</td>
                <td className="py-2 pr-2 text-right tnum">{formatQty(l.qty_milli)}</td>
                <td className="py-2 pr-2 text-right tnum">{formatINR(l.unit_paise)}</td>
                <td className="py-2 text-right tnum">{formatINR(l.amount_paise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>

        <div className="mt-4 flex justify-end">
          <dl className="w-72 space-y-1 text-sm tnum">
            <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatINR(bill.subtotal_paise)}</dd></div>
            {bill.tax_mode === "cgst_sgst" && (
              <>
                <div className="flex justify-between"><dt>CGST @ {formatRate(bill.tax_rate_bp / 2)}</dt><dd>{formatINR(half)}</dd></div>
                <div className="flex justify-between"><dt>SGST @ {formatRate(bill.tax_rate_bp / 2)}</dt><dd>{formatINR(bill.tax_paise - half)}</dd></div>
              </>
            )}
            {bill.tax_mode === "igst" && <div className="flex justify-between"><dt>IGST @ {formatRate(bill.tax_rate_bp)}</dt><dd>{formatINR(bill.tax_paise)}</dd></div>}
            <div className="flex justify-between border-t-2 border-ink pt-1.5 text-base font-semibold"><dt>Total</dt><dd>{formatINR(bill.total_paise)}</dd></div>
          </dl>
        </div>
        <p className="mt-2 text-right text-xs italic">{amountInWords(bill.total_paise)}</p>

        {bill.notes && (
          <section className="mt-6">
            <div className="mb-1 text-[10px] font-semibold tracking-widest text-ink-3 uppercase">Notes</div>
            <p className="text-sm whitespace-pre-line">{bill.notes}</p>
          </section>
        )}
        {!isQuote && from?.payment_details && (
          <section className="mt-6">
            <div className="mb-1 text-[10px] font-semibold tracking-widest text-ink-3 uppercase">Payment details</div>
            <p className="text-sm whitespace-pre-line">{from.payment_details}</p>
          </section>
        )}

        <footer className="mt-12 flex items-end justify-between gap-6 text-xs text-ink-3">
          <div>{isQuote ? "This quotation is not a tax invoice." : bill.tax_mode === "none" ? "No GST charged on this invoice." : ""}</div>
          <div className="text-right">
            <div className="mb-10">For {from?.name ?? company.name}</div>
            <div className="border-t border-ink-3 pt-1">Authorised signatory</div>
          </div>
        </footer>
      </article>
    </div>
  );
}
