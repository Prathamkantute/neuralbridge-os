import Link from "next/link";
import type { BillListRow } from "@/lib/billing/billing";
import { Empty, StatusBadge, formatDay } from "./ui";
import { Money } from "./business-ui";

/** One table for quotes and invoices. Status comes from records (payments, dates), never typed in. */
export function BillTable({ bills, showProject = true }: { bills: BillListRow[]; showProject?: boolean }) {
  if (!bills.length) return <Empty>Nothing here yet.</Empty>;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Number</th>
            <th>{showProject ? "Client / project" : "Title"}</th>
            <th>Status</th>
            <th>Date</th>
            <th className="num">Total</th>
            <th className="num">Balance</th>
          </tr>
        </thead>
        <tbody>
          {bills.map((b) => (
            <tr key={b.id}>
              <td className="whitespace-nowrap">
                <Link href={`/billing/${b.id}`} className="font-medium hover:text-terra">{b.number ?? (b.status === "discarded" ? "Discarded draft" : "Draft")}</Link>
                <div className="text-[11px] text-ink-3 uppercase">{b.kind}</div>
              </td>
              <td className="min-w-[180px]">
                {showProject ? (
                  <>
                    <div className="font-medium">{b.client_name}</div>
                    <div className="text-xs text-ink-3">{b.project_name}</div>
                  </>
                ) : (
                  <div className="text-sm">{b.title}</div>
                )}
              </td>
              <td><StatusBadge status={b.state} /></td>
              <td className="text-xs whitespace-nowrap text-ink-3">
                {b.issue_date ? formatDay(b.issue_date) : "Not issued"}
                {b.kind === "invoice" && b.due_date && b.status === "issued" && <div>Due {formatDay(b.due_date)}</div>}
                {b.kind === "quote" && b.valid_until && b.status === "sent" && <div>Valid to {formatDay(b.valid_until)}</div>}
              </td>
              <td className="num"><Money paise={b.total_paise} /></td>
              <td className="num">{b.kind === "invoice" && b.status === "issued" ? <Money paise={b.balance_paise} muted={b.balance_paise === 0} /> : <span className="text-ink-3">—</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
