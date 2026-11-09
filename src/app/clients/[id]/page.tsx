import Link from "next/link";
import { notFound } from "next/navigation";
import { getClient } from "@/lib/workspace";
import { projectRows } from "@/lib/overview";
import { listBills } from "@/lib/billing/billing";
import { listFollowups, followupBucket } from "@/lib/followups";
import { today } from "@/lib/db";
import { ActionForm } from "@/components/ActionForm";
import { BillTable } from "@/components/BillTable";
import { Badge, Card, Empty, Facts, PageTitle, formatDay } from "@/components/ui";
import { ChecklistBar, Money, NextStep, StageChip } from "@/components/business-ui";
import { addFollowupAction, completeFollowupAction, updateClientAction } from "@/app/actions";

export async function generateMetadata({ params }: PageProps<"/clients/[id]">) {
  const { id } = await params;
  return { title: (await getClient(id))?.name ?? "Client" };
}

export default async function ClientPage({ params }: PageProps<"/clients/[id]">) {
  const { id } = await params;
  const client = await getClient(id);
  if (!client) notFound();
  const { rows } = await projectRows({ clientId: id });
  const bills = (await listBills({ clientId: id })).filter((b) => b.status !== "discarded");
  const followups = await listFollowups({ clientId: id, open: true });
  const outstanding = bills.filter((b) => b.kind === "invoice" && b.status === "issued").reduce((s, b) => s + Math.max(0, b.balance_paise), 0);
  const billingReady = Boolean(client.billing_address);

  return (
    <>
      <PageTitle title={client.name} kicker={<Link href="/clients">Clients</Link>}>
        <Link href={`/projects/new?client=${client.id}`} className="btn">New project</Link>
      </PageTitle>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card title="Projects">
            {rows.length === 0 ? (
              <Empty>No projects yet. <Link href={`/projects/new?client=${client.id}`} className="text-terra underline">Create one</Link>.</Empty>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Project</th><th>Stage</th><th>Next step</th><th className="num">Value</th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.project.id}>
                        <td className="min-w-[160px]"><Link href={`/projects/${r.project.id}`} className="font-medium hover:text-terra">{r.project.name}</Link></td>
                        <td><div className="flex flex-col items-start gap-1"><StageChip stage={r.stage} phase={r.phase} /><ChecklistBar row={r} /></div></td>
                        <td className="min-w-[200px] text-sm"><NextStep row={r} /></td>
                        <td className="num"><Money paise={r.project.estimated_value_paise} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title="Quotes & invoices" sub={outstanding ? undefined : "Nothing outstanding."} action={outstanding ? <Badge tone="bad">Outstanding <Money paise={outstanding} /></Badge> : undefined}>
            <BillTable bills={bills} />
          </Card>
        </div>

        <div className="space-y-6">
          <section id="billing" className="card scroll-mt-20">
            <h2 className="card-title">Contact and billing details</h2>
            <p className="card-sub mt-0.5 mb-4">{billingReady ? "Issued invoices keep the details they were issued with." : "Add a billing address before the first invoice."}</p>
            <ActionForm action={updateClientAction} submit="Save details" className="space-y-3">
              <input type="hidden" name="client_id" value={client.id} />
              <div className="grid grid-cols-2 gap-2">
                <div><label className="label" htmlFor="contact_name">Contact</label><input id="contact_name" name="contact_name" defaultValue={client.contact_name ?? ""} className="field" /></div>
                <div><label className="label" htmlFor="phone">Phone</label><input id="phone" name="phone" defaultValue={client.phone ?? ""} className="field" /></div>
              </div>
              <div><label className="label" htmlFor="contact_email">Email</label><input id="contact_email" name="contact_email" type="email" defaultValue={client.contact_email ?? ""} className="field" /></div>
              <div><label className="label" htmlFor="billing_name">Legal name for invoices</label><input id="billing_name" name="billing_name" defaultValue={client.billing_name ?? ""} placeholder={client.name} className="field" /></div>
              <div><label className="label" htmlFor="billing_address">Billing address</label><textarea id="billing_address" name="billing_address" rows={3} defaultValue={client.billing_address ?? ""} className="field" /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="label" htmlFor="state">State</label><input id="state" name="state" defaultValue={client.state ?? ""} placeholder="e.g. Gujarat" className="field" /></div>
                <div><label className="label" htmlFor="gstin">GSTIN</label><input id="gstin" name="gstin" defaultValue={client.gstin ?? ""} placeholder="If registered" className="field uppercase" /></div>
              </div>
              <div><label className="label" htmlFor="notes">Internal notes</label><textarea id="notes" name="notes" rows={2} defaultValue={client.notes ?? ""} className="field" /></div>
            </ActionForm>
          </section>

          <Card title="Follow-ups">
            {followups.length > 0 ? (
              <ul className="mb-4 space-y-2">
                {followups.map((f) => {
                  const b = followupBucket(f.due_on);
                  return (
                    <li key={f.id} className="rounded-lg border border-line p-2.5 text-sm">
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0">{f.text}{f.project_name && <span className="block text-xs text-ink-3">{f.project_name}</span>}</span>
                        <Badge tone={b === "overdue" ? "bad" : b === "today" ? "warn" : "info"}>{b === "today" ? "Today" : formatDay(f.due_on)}</Badge>
                      </div>
                      <ActionForm action={completeFollowupAction} submit="Done" variant="ghost" className="mt-2 flex items-center gap-2">
                        <input type="hidden" name="followup_id" value={f.id} />
                      </ActionForm>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mb-3 text-sm text-ink-3">Nothing scheduled.</p>
            )}
            <ActionForm action={addFollowupAction} submit="Add follow-up" variant="ghost" resetOnOk className="space-y-2">
              <input type="hidden" name="client_id" value={client.id} />
              <input name="text" required className="field" placeholder="e.g. Send intro deck" />
              <input name="due_on" type="date" required className="field" defaultValue={today()} />
            </ActionForm>
          </Card>

          <Card title="Record">
            <Facts rows={[["Client since", formatDay(client.created_at)], ["Projects", rows.length], ["Folder", <code key="f" className="text-[11px]">clients/{client.slug}</code>]]} />
          </Card>
        </div>
      </div>
    </>
  );
}
