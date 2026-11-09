import Link from "next/link";
import type { Metadata } from "next";
import { projectRows, type ProjectRow } from "@/lib/overview";
import { Empty, PageTitle } from "@/components/ui";
import { ChecklistBar, Money, NextStep, StageChip } from "@/components/business-ui";

export const metadata: Metadata = { title: "Projects" };

const FILTERS: { key: string; label: string; match: (r: ProjectRow) => boolean }[] = [
  { key: "active", label: "Active", match: (r) => r.phase === "sales" || r.phase === "delivery" || r.phase === "unset" },
  { key: "sales", label: "Sales", match: (r) => r.phase === "sales" },
  { key: "delivery", label: "Delivery", match: (r) => r.phase === "delivery" },
  { key: "done", label: "Completed", match: (r) => r.phase === "done" },
  { key: "lost", label: "Lost", match: (r) => r.phase === "lost" },
  { key: "all", label: "All", match: () => true },
];

export default async function ProjectsPage({ searchParams }: PageProps<"/projects">) {
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f.key === sp.show) ?? FILTERS[0];
  const { rows } = await projectRows();
  const shown = rows.filter(filter.match);

  return (
    <>
      <PageTitle title="Projects" sub="Every engagement, its stage, and the one thing that moves it forward.">
        <Link href="/projects/new" className="btn">New project</Link>
      </PageTitle>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => {
          const n = rows.filter(f.match).length;
          return (
            <Link key={f.key} href={`/projects?show=${f.key}`} className={`chip px-3 py-1 text-xs ${f.key === filter.key ? "bg-ink text-paper" : "bg-white text-ink-2 ring-1 ring-line hover:ring-ink-3"}`}>
              {f.label} <span className="opacity-60">{n}</span>
            </Link>
          );
        })}
      </div>
      <section className="card">
        {shown.length === 0 ? (
          <Empty>No projects here.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Project</th><th>Stage</th><th>Next step</th><th>Register</th><th className="num">Value</th></tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.project.id}>
                    <td className="min-w-[200px]">
                      <Link href={`/projects/${r.project.id}`} className="font-medium hover:text-terra">{r.project.name}</Link>
                      <div className="text-xs text-ink-3"><Link href={`/clients/${r.project.client_id}`} className="hover:text-ink">{r.project.client_name}</Link></div>
                    </td>
                    <td><div className="flex flex-col items-start gap-1"><StageChip stage={r.stage} phase={r.phase} /><ChecklistBar row={r} /></div></td>
                    <td className="min-w-[220px] text-sm"><NextStep row={r} /></td>
                    <td className="text-xs text-ink-3 tnum">v{r.project.register_version}</td>
                    <td className="num"><Money paise={r.project.estimated_value_paise} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
