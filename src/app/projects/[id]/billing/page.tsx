import Link from "next/link";
import { ProjectHeader, loadProject } from "@/components/ProjectHeader";
import { listBills } from "@/lib/billing/billing";
import { BillTable } from "@/components/BillTable";
import { Card } from "@/components/ui";

export default async function ProjectBillingPage({ params }: PageProps<"/projects/[id]/billing">) {
  const { id } = await params;
  const project = await loadProject(id);
  const bills = await listBills({ projectId: id });
  const live = bills.filter((b) => b.status !== "discarded");
  return (
    <>
      <ProjectHeader project={project} active="billing" />
      <div className="space-y-6">
        <Card
          title="Quotes"
          sub="A quote is the priced offer. When the client accepts in writing, turn it into an invoice."
          action={<Link href={`/billing/new?kind=quote&project=${project.id}`} className="btn btn-ghost btn-sm">New quote</Link>}
        >
          <BillTable bills={live.filter((b) => b.kind === "quote")} showProject={false} />
        </Card>
        <Card
          title="Invoices"
          sub="Payments and TDS are recorded against each invoice. Balances are worked out from those records."
          action={<Link href={`/billing/new?kind=invoice&project=${project.id}`} className="btn btn-sm">New invoice</Link>}
        >
          <BillTable bills={live.filter((b) => b.kind === "invoice")} showProject={false} />
        </Card>
      </div>
    </>
  );
}
