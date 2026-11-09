import Link from "next/link";
import { ProjectHeader, loadProject } from "@/components/ProjectHeader";
import { ActionForm } from "@/components/ActionForm";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Empty, StatusBadge, formatDate } from "@/components/ui";
import { listTasks } from "@/lib/tasks/tasks";
import { createTaskAction } from "@/app/actions";

export default async function TasksPage({ params }: PageProps<"/projects/[id]/tasks">) {
  const { id } = await params;
  const project = await loadProject(id);
  const tasks = await listTasks(id);
  const busy = tasks.some((t) => t.status === "planning" || t.status === "running");

  return (
    <>
      <ProjectHeader project={project} active="tasks" />
      <AutoRefresh active={busy} />
      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <h2 className="mb-3 text-lg font-semibold">Agent tasks</h2>
          {tasks.length === 0 ? (
            <Empty>No tasks yet. Give the orchestrator a job: research, code, a draft email, a review.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {tasks.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                  <div>
                    <Link href={`/tasks/${t.id}`} className="font-medium hover:text-terra">{t.title}</Link>
                    <div className="text-xs text-ink-3">{formatDate(t.created_at)}</div>
                  </div>
                  <StatusBadge status={t.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card h-fit">
          <h2 className="mb-1 text-lg font-semibold">New task</h2>
          <p className="mb-3 text-xs text-ink-3">
            The orchestrator writes a plan first. Nothing runs until you approve it. Agents see this project&apos;s register and its text files.
          </p>
          <ActionForm action={createTaskAction} submit="Plan it" pending="Starting...">
            <input type="hidden" name="project_id" value={project.id} />
            <div>
              <label className="label" htmlFor="title">Title</label>
              <input id="title" name="title" required className="field" />
            </div>
            <div>
              <label className="label" htmlFor="instruction">What should be done</label>
              <textarea id="instruction" name="instruction" required rows={6} className="field" placeholder="Be specific about the outcome you want and any limits." />
            </div>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
