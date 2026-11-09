import type { Metadata } from "next";
import { connection } from "next/server";
import { isMockMode } from "@/lib/llm/config";
import { operator } from "@/lib/audit";
import { one, today } from "@/lib/db";
import { AppShell, type ShellCounts } from "@/components/AppShell";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "NeuralBridge OS", template: "%s · NeuralBridge OS" },
  description: "NeuralBridge's local workspace for clients, projects, documents, money and agents.",
};

async function shellCounts(): Promise<ShellCounts> {
  try {
    const t = today();
    const f = await one<{ n: number }>("SELECT COUNT(*) AS n FROM followups WHERE done_at IS NULL AND due_on <= ?", [t]);
    const docs = await one<{ n: number }>(
      `SELECT COUNT(*) AS n FROM document_versions v
       WHERE v.status='checked' AND v.version=(SELECT MAX(version) FROM document_versions WHERE document_id=v.document_id)`,
    );
    const tasks = await one<{ n: number }>("SELECT COUNT(*) AS n FROM tasks WHERE status='awaiting_approval'");
    const overdue = await one<{ n: number }>(
      `SELECT COUNT(*) AS n FROM bills b WHERE b.kind='invoice' AND b.status='issued' AND b.due_date < ?
       AND b.total_paise > COALESCE((SELECT SUM(amount_paise + tds_paise) FROM payments WHERE bill_id=b.id),0)`,
      [t],
    );
    return { followups: Number(f?.n ?? 0), approvals: Number(docs?.n ?? 0) + Number(tasks?.n ?? 0), overdue: Number(overdue?.n ?? 0) };
  } catch {
    return { followups: 0, approvals: 0, overdue: 0 };
  }
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Everything here reads live local data; never prerender it at build time.
  await connection();
  return (
    <html lang="en">
      <body className="min-h-screen">
        <AppShell counts={await shellCounts()} operator={operator()} mock={isMockMode()}>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
