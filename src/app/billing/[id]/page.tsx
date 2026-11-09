import Link from "next/link";
import { notFound } from "next/navigation";
import { expectedTaxMode, getBill, parseParty } from "@/lib/billing/billing";
import { getBusinessSettings } from "@/lib/business";
import { getClient } from "@/lib/workspace";
import { today } from "@/lib/db";
import { amountInWords, balanceDue, formatINR, formatQty, formatRate } from "@/lib/billing/money";
import { ActionForm } from "@/components/ActionForm";
import { BillEditor } from "@/components/BillEditor";
import { Card, Empty, Facts, PageTitle, StatusBadge, formatDate, formatDay } from "@/components/ui";
import { Money } from "@/components/business-ui";
import {
  cancelInvoiceAction,
  discardDraftAction,
  invoiceFromQuoteAction,
  issueBillAction,
  quoteOutcomeAction,
  recordPaymentAction,
} from "@/app/actions";

function paiseToInput(p: number): string {
  const r = `${Math.floor(p / 100)}.${String(p % 100).padStart(2, "0")}`;
  return r.replace(/\.00$/, "");
}

export async function generateMetadata({ params }: PageProps<"/billing/[id]">) {
  const { id } = await params;
  const found = await getBill(id);
  return { title: found?.bill.number ?? "Draft" };
}

export default async function BillPage({ params }: PageProps<"/billing/[id]">) {
  const { id } = await params;
  const found = await getBill(id);
  if (!found) notFound();
  const { bill, lines, payments } = found;
  const isQuote = bill.kind === "quote";
  const label = isQuote ? "quote" : "invoice";
  const biz = await getBusinessSettings();
  const client = await getClient(bill.client_id);
  const from = parseParty(bill.bill_from);
  const to = parseParty(bill.bill_to);
  const due = bill.kind === "invoice" && bill.status === "issued" ? balanceDue(bill.total_paise, payments) : 0;
  const half = Math.floor(bill.tax_paise / 2);

  return (
    <>
      <PageTitle
        kicker={
          <>
            <Link href="/billing" className="hover:text-ink">Quotes & invoices</Link> /{" "}
            <Link href={`/projects/${bill.project_id}/billing`} className="hover:text-ink">{bill.client_name} · {bill.project_name}</Link>
          </>
        }
        title={bill.number ?? (bill.status === "discarded" ? `Discarded ${label} draft` : `Draft ${label}`)}
        sub={bill.title}
      >
        <StatusBadge status={bill.state} />
        {bill.status !== "discarded" && (
          <Link href={`/billing/${bill.id}/print`} target="_blank" className="btn btn-ghost">{bill.status === "draft" ? "Preview" : "Print / save PDF"}</Link>
        )}
      </PageTitle>

      {bill.status === "draft" ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <Card title="Edit draft" className="xl:col-span-2">
            <BillEditor
              billId={bill.id}
              kind={bill.kind}
              title={bill.title}
              validUntil={bill.valid_until ?? ""}
              dueDate={bill.due_date ?? ""}
              taxMode={bill.tax_mode}
              taxRate={bill.tax_rate_bp ? formatRate(bill.tax_rate_bp).replace("%", "") : ""}
              notes={bill.notes ?? ""}
              lines={lines.map((l) => ({ description: l.description, sac: l.sac ?? "", qty: formatQty(l.qty_milli), rate: paiseToInput(l.unit_paise) }))}
              suggestedTax={expectedTaxMode(biz.state, client?.state ?? null)}
              gstRegistered={Boolean(biz.gstin)}
            />
          </Card>
          <div className="space-y-6">
            <Card title={`Issue this ${label}`} sub={`Gives it the next ${label} number for this financial year and freezes it. Save the draft first.`}>
              <Facts
                rows={[
                  ["Saved total", <Money key="t" paise={bill.total_paise} />],
                  ["Your details", biz.legal_name && biz.address ? "Set" : <Link key="b" href="/settings#business" className="text-bad underline">Missing</Link>],
                  ["Client billing address", client?.billing_address ? "Set" : <Link key="c" href={`/clients/${bill.client_id}#billing`} className={isQuote ? "text-ink-3 underline" : "text-bad underline"}>{isQuote ? "Not set (optional)" : "Missing"}</Link>],
                ]}
              />
              <div className="mt-4">
                <ActionForm action={issueBillAction} submit={`Issue ${label}`} variant="terra" confirm={`Issue this ${label}? It gets a number and can no longer be edited.`}>
                  <input type="hidden" name="bill_id" value={bill.id} />
                </ActionForm>
              </div>
            </Card>
            <Card title="Discard draft" sub="Drafts are never deleted; a discarded draft stays in the history and never gets a number.">
              <ActionForm action={discardDraftAction} submit="Discard" variant="ghost" confirm="Discard this draft?">
                <input type="hidden" name="bill_id" value={bill.id} />
              </ActionForm>
            </Card>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="space-y-6 xl:col-span-2">
            <section className="card">
              <div className="mb-5 grid gap-4 md:grid-cols-2">
                <div>
                  <div className="label">From</div>
                  {from ? (
                    <div className="text-sm">
                      <div className="font-semibold">{from.name}</div>
                      <div className="whitespace-pre-line text-ink-2">{from.address}</div>
                      {from.gstin && <div className="text-xs text-ink-3">GSTIN {from.gstin}</div>}
                    </div>
                  ) : <p className="text-sm text-ink-3">Not issued.</p>}
                </div>
                <div>
                  <div className="label">{isQuote ? "For" : "Bill to"}</div>
                  {to ? (
                    <div className="text-sm">
                      <div className="font-semibold">{to.name}</div>
                      <div className="whitespace-pre-line text-ink-2">{to.address}</div>
                      {to.gstin && <div className="text-xs text-ink-3">GSTIN {to.gstin}</div>}
                    </div>
                  ) : <p className="text-sm text-ink-3">Not issued.</p>}
                </div>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr><th>#</th><th>Description</th><th>SAC</th><th className="num">Qty</th><th className="num">Rate</th><th className="num">Amount</th></tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => (
                      <tr key={l.id}>
                        <td className="text-ink-3">{l.position}</td>
                        <td className="min-w-[200px]">{l.description}</td>
                        <td className="text-xs text-ink-3">{l.sac ?? ""}</td>
                        <td className="num">{formatQty(l.qty_milli)}</td>
                        <td className="num">{formatINR(l.unit_paise)}</td>
                        <td className="num font-medium">{formatINR(l.amount_paise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <dl className="mt-4 ml-auto max-w-xs space-y-1.5 text-sm tnum">
                <div className="flex justify-between"><dt className="text-ink-3">Subtotal</dt><dd>{formatINR(bill.subtotal_paise)}</dd></div>
                {bill.tax_mode === "cgst_sgst" && (
                  <>
                    <div className="flex justify-between"><dt className="text-ink-3">CGST {formatRate(bill.tax_rate_bp / 2)}</dt><dd>{formatINR(half)}</dd></div>
                    <div className="flex justify-between"><dt className="text-ink-3">SGST {formatRate(bill.tax_rate_bp / 2)}</dt><dd>{formatINR(bill.tax_paise - half)}</dd></div>
                  </>
                )}
                {bill.tax_mode === "igst" && <div className="flex justify-between"><dt className="text-ink-3">IGST {formatRate(bill.tax_rate_bp)}</dt><dd>{formatINR(bill.tax_paise)}</dd></div>}
                <div className="flex justify-between border-t border-line pt-2 text-base font-semibold"><dt>Total</dt><dd>{formatINR(bill.total_paise)}</dd></div>
              </dl>
              <p className="mt-2 text-right text-xs text-ink-3">{amountInWords(bill.total_paise)}</p>
              {bill.notes && <p className="mt-4 rounded-lg bg-paper px-3 py-2 text-sm whitespace-pre-line text-ink-2">{bill.notes}</p>}
            </section>

            {bill.kind === "invoice" && (
              <Card title="Payments" sub="Added only. A mistake is fixed with a reversal that says why.">
                {payments.length === 0 ? (
                  <Empty>No payments yet.</Empty>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead><tr><th>Date</th><th>Method / reference</th><th className="num">Received</th><th className="num">TDS</th></tr></thead>
                      <tbody>
                        {payments.map((p) => (
                          <tr key={p.id}>
                            <td className="whitespace-nowrap">{formatDay(p.received_on)}<div className="text-[11px] text-ink-3">by {p.recorded_by}</div></td>
                            <td className="text-xs">{[p.method, p.reference].filter(Boolean).join(" · ") || "—"}{p.note && <div className={p.amount_paise < 0 || p.tds_paise < 0 ? "text-bad" : "text-ink-3"}>{p.note}</div>}</td>
                            <td className="num"><Money paise={p.amount_paise} /></td>
                            <td className="num"><Money paise={p.tds_paise} muted /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {bill.status === "issued" && (
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <div className="rounded-lg border border-line p-3">
                      <div className="mb-2 text-sm font-semibold">Record a payment</div>
                      <ActionForm action={recordPaymentAction} submit="Record payment" resetOnOk className="space-y-2">
                        <input type="hidden" name="bill_id" value={bill.id} />
                        <div className="grid grid-cols-2 gap-2">
                          <input name="received_on" type="date" required defaultValue={today()} className="field" aria-label="Date received" />
                          <input name="amount" inputMode="decimal" className="field" placeholder="Received ₹" aria-label="Amount received" />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <input name="tds" inputMode="decimal" className="field" placeholder="TDS deducted ₹" aria-label="TDS deducted" />
                          <input name="method" className="field" placeholder="Method, e.g. NEFT" />
                        </div>
                        <input name="reference" className="field" placeholder="Reference, e.g. UTR number" />
                        <input name="note" className="field" placeholder="Note (optional)" />
                      </ActionForm>
                    </div>
                    <details className="rounded-lg border border-line p-3">
                      <summary className="cursor-pointer text-sm font-semibold">Record a reversal</summary>
                      <p className="mt-1 text-xs text-ink-3">For a bounced payment or a typing mistake. Enter the amounts to take back as positive numbers.</p>
                      <ActionForm action={recordPaymentAction} submit="Record reversal" variant="ghost" resetOnOk className="mt-2 space-y-2">
                        <input type="hidden" name="bill_id" value={bill.id} />
                        <input type="hidden" name="reversal" value="1" />
                        <div className="grid grid-cols-2 gap-2">
                          <input name="received_on" type="date" required defaultValue={today()} className="field" aria-label="Date" />
                          <input name="amount" inputMode="decimal" className="field" placeholder="Amount ₹" aria-label="Amount to reverse" />
                        </div>
                        <input name="tds" inputMode="decimal" className="field" placeholder="TDS ₹ to reverse" aria-label="TDS to reverse" />
                        <input name="method" type="hidden" value="" />
                        <input name="reference" className="field" placeholder="Reference (optional)" />
                        <input name="note" required className="field" placeholder="Why (required)" />
                      </ActionForm>
                    </details>
                  </div>
                )}
              </Card>
            )}
          </div>

          <div className="space-y-6">
            <Card title="Summary">
              <Facts
                rows={[
                  ["Number", bill.number ?? "—"],
                  ["Issued", bill.issue_date ? formatDay(bill.issue_date) : "—"],
                  ...(isQuote ? [["Valid until", bill.valid_until ? formatDay(bill.valid_until) : "—"] as [string, string]] : [["Due", bill.due_date ? formatDay(bill.due_date) : "—"] as [string, string]]),
                  ["Total", <Money key="t" paise={bill.total_paise} />],
                  ...(bill.kind === "invoice" && bill.status === "issued"
                    ? [["Balance due", <span key="d" className={due > 0 ? "font-semibold text-bad" : "text-ok"}>{formatINR(due)}</span>] as [string, React.ReactNode]]
                    : []),
                ]}
              />
              {bill.status_note && <p className="mt-3 rounded-lg bg-paper px-3 py-2 text-xs text-ink-2">{bill.status_note}</p>}
              {bill.from_quote_id && <p className="mt-3 text-xs"><Link href={`/billing/${bill.from_quote_id}`} className="text-terra underline">Made from a quote</Link></p>}
            </Card>

            {isQuote && bill.status === "sent" && (
              <Card title="Client's answer" sub="Record what the client said, with where it is in writing.">
                <ActionForm action={quoteOutcomeAction} submit="Save answer" className="space-y-2">
                  <input type="hidden" name="bill_id" value={bill.id} />
                  <select name="outcome" className="field" defaultValue="accepted">
                    <option value="accepted">Accepted</option>
                    <option value="declined">Declined</option>
                    <option value="withdrawn">Withdrawn by us</option>
                  </select>
                  <input name="note" className="field" placeholder="e.g. Accepted by email from Ravi, 12 Oct" />
                </ActionForm>
              </Card>
            )}
            {isQuote && bill.status === "accepted" && (
              <Card title="Invoice it" sub="Copies the lines into a new draft invoice. Change the amounts there if you bill in parts.">
                <ActionForm action={invoiceFromQuoteAction} submit="Create draft invoice" variant="terra">
                  <input type="hidden" name="bill_id" value={bill.id} />
                </ActionForm>
              </Card>
            )}
            {bill.kind === "invoice" && bill.status === "issued" && (
              <details className="card">
                <summary className="cursor-pointer card-title">Cancel invoice</summary>
                <p className="mt-2 text-xs text-ink-3">Only when no money is recorded against it. The number stays used so the series has no gaps.</p>
                <ActionForm action={cancelInvoiceAction} submit="Cancel invoice" variant="ghost" className="mt-3 space-y-2" confirm="Cancel this invoice? This cannot be undone.">
                  <input type="hidden" name="bill_id" value={bill.id} />
                  <textarea name="reason" rows={2} required className="field" placeholder="Why" />
                </ActionForm>
              </details>
            )}
            <p className="text-xs text-ink-3">Created by {bill.created_by} on {formatDate(bill.created_at)}.</p>
          </div>
        </div>
      )}
    </>
  );
}
