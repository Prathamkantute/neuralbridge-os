import Link from "next/link";
import type { Metadata } from "next";
import { listClients } from "@/lib/workspace";
import { all } from "@/lib/db";
import { Empty, PageTitle } from "@/components/ui";
import { Money } from "@/components/business-ui";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage() {
  const clients = await listClients();
  const money = await all<{ client_id: string; invoiced: number; outstanding: number }>(
    `SELECT b.client_id, SUM(b.total_paise) AS invoiced,
       SUM(b.total_paise - COALESCE((SELECT SUM(amount_paise + tds_paise) FROM payments WHERE bill_id=b.id),0)) AS outstanding
     FROM bills b WHERE b.kind='invoice' AND b.status='issued' GROUP BY b.client_id`,
  );
  const byClient = new Map(money.map((m) => [m.client_id, m]));
  return (
    <>
      <PageTitle title="Clients" sub="Prospects and clients. Each holds its contacts, billing details, projects and money.">
        <Link href="/clients/new" className="btn">New client</Link>
      </PageTitle>
      <section className="card">
        {clients.length === 0 ? (
          <Empty>No clients yet.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Client</th><th>Contact</th><th>Projects</th><th className="num">Invoiced</th><th className="num">Outstanding</th></tr>
              </thead>
              <tbody>
                {clients.map((c) => {
                  const m = byClient.get(c.id);
                  return (
                    <tr key={c.id}>
                      <td className="min-w-[180px]">
                        <Link href={`/clients/${c.id}`} className="font-medium hover:text-terra">{c.name}</Link>
                        {c.gstin && <div className="text-[11px] text-ink-3">GSTIN {c.gstin}</div>}
                      </td>
                      <td className="min-w-[160px] text-sm">
                        {c.contact_name || <span className="text-ink-3">No contact</span>}
                        {c.contact_email && <div className="text-xs text-ink-3">{c.contact_email}</div>}
                      </td>
                      <td className="tnum">{c.project_count}</td>
                      <td className="num"><Money paise={m ? Number(m.invoiced) : null} /></td>
                      <td className="num">{m && Number(m.outstanding) > 0 ? <span className="text-bad"><Money paise={Number(m.outstanding)} /></span> : <span className="text-ink-3">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
