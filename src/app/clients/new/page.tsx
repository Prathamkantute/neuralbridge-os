import Link from "next/link";
import type { Metadata } from "next";
import { ActionForm } from "@/components/ActionForm";
import { PageTitle } from "@/components/ui";
import { createClientAction } from "@/app/actions";

export const metadata: Metadata = { title: "New client" };

export default function NewClientPage() {
  return (
    <>
      <PageTitle title="New client" kicker={<Link href="/clients">Clients</Link>} sub="Billing details (address, GSTIN, state) can be added later on the client page, before the first invoice." />
      <div className="card max-w-2xl">
        <ActionForm action={createClientAction} submit="Create client" pending="Creating...">
          <div>
            <label className="label" htmlFor="name">Client name</label>
            <input id="name" name="name" required className="field" placeholder="As the client writes it" />
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <label className="label" htmlFor="contact_name">Contact person</label>
              <input id="contact_name" name="contact_name" className="field" />
            </div>
            <div>
              <label className="label" htmlFor="contact_email">Contact email</label>
              <input id="contact_email" name="contact_email" type="email" className="field" />
            </div>
            <div>
              <label className="label" htmlFor="phone">Phone</label>
              <input id="phone" name="phone" type="tel" className="field" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="notes">Internal notes</label>
            <textarea id="notes" name="notes" rows={3} className="field" placeholder="Not shown to agents. Client facts go in a project's register." />
          </div>
        </ActionForm>
      </div>
    </>
  );
}
