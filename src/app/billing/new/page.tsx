import Link from "next/link";
import type { Metadata } from "next";
import { projectRows } from "@/lib/overview";
import { ActionForm } from "@/components/ActionForm";
import { Empty, PageTitle } from "@/components/ui";
import { createBillAction } from "@/app/actions";

export const metadata: Metadata = { title: "New quote or invoice" };

export default async function NewBillPage({ searchParams }: PageProps<"/billing/new">) {
  const sp = await searchParams;
  const kind = sp.kind === "quote" ? "quote" : "invoice";
  const preset = typeof sp.project === "string" ? sp.project : "";
  const { rows } = await projectRows();
  const choices = rows.filter((r) => r.phase !== "lost");

  return (
    <>
      <PageTitle title={kind === "quote" ? "New quote" : "New invoice"} kicker={<Link href="/billing">Quotes & invoices</Link>} sub="Starts as a draft. You add the lines, check the totals, then issue it. Issuing gives it the next number and freezes it." />
      {choices.length === 0 ? (
        <Empty>Create a project first. <Link href="/projects/new" className="font-semibold text-terra underline">New project</Link></Empty>
      ) : (
        <div className="card max-w-xl">
          <ActionForm action={createBillAction} submit="Create draft" pending="Creating...">
            <div className="flex gap-2">
              {(["quote", "invoice"] as const).map((k) => (
                <label key={k} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm has-[:checked]:border-ink">
                  <input type="radio" name="kind" value={k} defaultChecked={k === kind} /> {k === "quote" ? "Quote" : "Invoice"}
                </label>
              ))}
            </div>
            <div>
              <label className="label" htmlFor="project_id">Project</label>
              <select id="project_id" name="project_id" required className="field" defaultValue={preset}>
                <option value="" disabled>Choose a project</option>
                {choices.map((r) => <option key={r.project.id} value={r.project.id}>{r.project.client_name} · {r.project.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="title">Title (optional)</label>
              <input id="title" name="title" className="field" placeholder="e.g. Advance: 30% of Phase 1" />
            </div>
          </ActionForm>
        </div>
      )}
    </>
  );
}
