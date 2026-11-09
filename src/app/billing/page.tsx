import Link from "next/link";
import type { Metadata } from "next";
import { all } from "@/lib/db";
import { listBills, moneySummary } from "@/lib/billing/billing";
import { BillTable } from "@/components/BillTable";
import { Empty, Kpi, PageTitle, Tabs, formatDay } from "@/components/ui";
import { Money, shortINR } from "@/components/business-ui";

export const metadata: Metadata = { title: "Quotes & invoices" };

export default async function BillingPage({ searchParams }: PageProps<"/billing">) {
  const sp = await searchParams;
  const tab = sp.tab === "quotes" || sp.tab === "payments" ? sp.tab : "invoices";
  const money = await moneySummary();
  const invoices = await listBills({ kind: "invoice" });
  const quotes = await listBills({ kind: "quote" });
  const payments = await all<{ id: string; received_on: string; amount_paise: number; tds_paise: number; method: string | null; reference: string | null; note: string | null; bill_id: string; number: string; client_name: string }>(
    `SELECT pay.*, b.number, c.name AS client_name FROM payments pay JOIN bills b ON b.id=pay.bill_id JOIN clients c ON c.id=b.client_id
     ORDER BY pay.received_on DESC, pay.recorded_at DESC LIMIT 200`,
  );
  const hideClosed = (b: { status: string }) => b.status !== "discarded";

  return (
    <>
      <PageTitle title="Quotes & invoices" sub="All amounts are worked out by code, in paise, and issued documents are frozen. No AI touches money.">
        <Link href="/billing/new?kind=quote" className="btn btn-ghost">New quote</Link>
        <Link href="/billing/new?kind=invoice" className="btn">New invoice</Link>
      </PageTitle>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label={`Invoiced FY ${money.fy}`} value={shortINR(money.invoicedFy)} />
        <Kpi label={`Received FY ${money.fy}`} value={shortINR(money.receivedFy)} sub={money.tdsFy ? `+ ${shortINR(money.tdsFy)} TDS` : undefined} />
        <Kpi label="Outstanding" value={shortINR(money.outstanding)} sub={money.overdueCount ? `${money.overdueCount} overdue: ${shortINR(money.overdue)}` : "Nothing overdue"} tone={money.overdueCount ? "bad" : undefined} />
        <Kpi label="Open quotes" value={money.openQuotesCount} sub={money.openQuotesCount ? shortINR(money.openQuotes) : undefined} />
      </div>

      <Tabs
        active={tab}
        items={[
          { key: "invoices", label: "Invoices", href: "/billing", count: invoices.filter(hideClosed).length },
          { key: "quotes", label: "Quotes", href: "/billing?tab=quotes", count: quotes.filter(hideClosed).length },
          { key: "payments", label: "Payments", href: "/billing?tab=payments", count: payments.length },
        ]}
      />

      <section className="card">
        {tab === "invoices" && <BillTable bills={invoices.filter(hideClosed)} />}
        {tab === "quotes" && <BillTable bills={quotes.filter(hideClosed)} />}
        {tab === "payments" &&
          (payments.length === 0 ? (
            <Empty>No payments recorded yet.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Received</th><th>Invoice</th><th>Method / reference</th><th className="num">Amount</th><th className="num">TDS</th></tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap">{formatDay(p.received_on)}</td>
                      <td className="min-w-[160px]">
                        <Link href={`/billing/${p.bill_id}`} className="font-medium hover:text-terra">{p.number}</Link>
                        <div className="text-xs text-ink-3">{p.client_name}</div>
                      </td>
                      <td className="text-xs text-ink-2">{[p.method, p.reference].filter(Boolean).join(" · ") || "—"}{p.amount_paise < 0 && <div className="text-bad">Reversal: {p.note}</div>}</td>
                      <td className="num"><Money paise={p.amount_paise} /></td>
                      <td className="num"><Money paise={p.tds_paise} muted /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </section>
    </>
  );
}
