import Link from "next/link";
import type { Metadata } from "next";
import { listClients } from "@/lib/workspace";
import { loadWorkflow } from "@/lib/workflow";
import { ActionForm } from "@/components/ActionForm";
import { Empty, PageTitle } from "@/components/ui";
import { createProjectAction } from "@/app/actions";

export const metadata: Metadata = { title: "New project" };

export default async function NewProjectPage({ searchParams }: PageProps<"/projects/new">) {
  const sp = await searchParams;
  const clients = await listClients();
  const stages = loadWorkflow().stages.filter((s) => s.id !== "completed");
  const preset = typeof sp.client === "string" ? sp.client : "";

  return (
    <>
      <PageTitle title="New project or lead" kicker={<Link href="/projects">Projects</Link>} sub="A lead is just a project at the Lead stage. It moves through the same stages until it is delivered." />
      {clients.length === 0 ? (
        <Empty>
          Add the client first. <Link href="/clients/new" className="font-semibold text-terra underline">New client</Link>
        </Empty>
      ) : (
        <div className="card max-w-2xl">
          <ActionForm action={createProjectAction} submit="Create" pending="Creating...">
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="label" htmlFor="client_id">Client</label>
                <select id="client_id" name="client_id" required className="field" defaultValue={preset}>
                  <option value="" disabled>Choose a client</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <Link href="/clients/new" className="mt-1 inline-block text-xs text-terra hover:underline">Client not listed? Add one</Link>
              </div>
              <div>
                <label className="label" htmlFor="stage">Where is it now?</label>
                <select id="stage" name="stage" className="field" defaultValue="lead">
                  {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="label" htmlFor="name">Project name</label>
              <input id="name" name="name" required className="field" placeholder="e.g. Field sales app" />
            </div>
            <div>
              <label className="label" htmlFor="summary">One-line summary</label>
              <input id="summary" name="summary" className="field" placeholder="What the client wants, in a sentence" />
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="label" htmlFor="estimate">Rough deal value in ₹ (optional)</label>
                <input id="estimate" name="estimate" inputMode="decimal" className="field" placeholder="Leave empty if unknown" />
              </div>
              <div>
                <label className="label" htmlFor="source">Lead source (optional)</label>
                <input id="source" name="source" className="field" placeholder="e.g. Referral from Ravi, LinkedIn" />
              </div>
            </div>
            <p className="text-xs text-ink-3">The value is your own estimate for the pipeline. It never goes into a client document; quotes and contracts use only confirmed figures.</p>
          </ActionForm>
        </div>
      )}
    </>
  );
}
