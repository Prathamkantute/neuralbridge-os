import Link from "next/link";
import { officeTargets } from "@/lib/intake";
import { OfficeBox } from "@/components/OfficeBox";
import { PageTitle } from "@/components/ui";

/** Tell the office: one box, typed or spoken, for new clients, new projects, new work and notes to work in progress. */
export default async function OfficePage() {
  const targets = await officeTargets();
  return (
    <>
      <PageTitle title="Tell the office" kicker="One box for everything">
        <Link href="/floor" className="btn btn-ghost">Watch the floor</Link>
      </PageTitle>
      <div className="card max-w-3xl">
        <OfficeBox targets={targets} />
      </div>
      <ol className="mt-6 max-w-3xl list-decimal space-y-1 pl-5 text-sm text-ink-2">
        <li>Say what you need. For a new client or project, give the names; your words are saved as its first file.</li>
        <li>The COO plans who does what and asks you anything it is missing. You approve the plan.</li>
        <li>Each employee does its own step and hands over. A different employee reviews it. Stuck steps go to a boardroom meeting.</li>
        <li>The result comes to you. Ask for changes, or teach an employee a lesson so it does better every time after.</li>
        <li>While work is going on, pick the task in this box to add a change or an idea. To stop a task, use Cancel on its page.</li>
      </ol>
    </>
  );
}
