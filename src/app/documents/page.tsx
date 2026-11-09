import Link from "next/link";
import type { Metadata } from "next";
import { listAllDocuments } from "@/lib/docs/documents";
import { loadWorkflow, stageForDocType } from "@/lib/workflow";
import { DocTable } from "@/components/DocTable";
import { Card, Empty, PageTitle } from "@/components/ui";

export const metadata: Metadata = { title: "Documents" };

const STATUS_FILTERS = [
  { key: "all", label: "All" },
  { key: "approved", label: "Approved" },
  { key: "waiting", label: "Waiting for you" },
  { key: "drafting", label: "In progress" },
];

export default async function DocumentLibrary({ searchParams }: PageProps<"/documents">) {
  const sp = await searchParams;
  const wf = loadWorkflow();
  const stage = typeof sp.stage === "string" ? sp.stage : "all";
  const status = typeof sp.status === "string" ? sp.status : "all";
  const all = await listAllDocuments();
  const docs = all.filter((d) => {
    const st = stageForDocType(wf, d.doc_type)?.id ?? "other";
    if (stage !== "all" && st !== stage) return false;
    if (status === "approved") return d.approved_version != null;
    if (status === "waiting") return d.latest_status === "checked";
    if (status === "drafting") return ["generating", "checking", "draft"].includes(d.latest_status);
    return true;
  });
  const byClient = new Map<string, typeof docs>();
  for (const d of docs) byClient.set(d.client_name, [...(byClient.get(d.client_name) ?? []), d]);
  const stagesWithDocs = wf.stages.filter((s) => s.docs.length);
  const href = (k: string, v: string) => {
    const q = new URLSearchParams({ stage, status, [k]: v });
    return `/documents?${q.toString()}`;
  };

  return (
    <>
      <PageTitle title="Documents" sub="Every client document, by client and project. Downloads use the latest approved version when there is one; anything not approved is marked DRAFT on the page." />
      <div className="mb-3 flex flex-wrap gap-1.5">
        {[{ id: "all", name: "All stages" }, ...stagesWithDocs, { id: "other", name: "Other" }].map((s) => (
          <Link key={s.id} href={href("stage", s.id)} className={`chip px-3 py-1 text-xs ${stage === s.id ? "bg-ink text-paper" : "bg-white text-ink-2 ring-1 ring-line hover:ring-ink-3"}`}>{s.name}</Link>
        ))}
      </div>
      <div className="mb-6 flex flex-wrap gap-1.5">
        {STATUS_FILTERS.map((f) => (
          <Link key={f.key} href={href("status", f.key)} className={`chip px-3 py-1 text-xs ${status === f.key ? "bg-terra text-white" : "bg-white text-ink-2 ring-1 ring-line hover:ring-ink-3"}`}>{f.label}</Link>
        ))}
      </div>
      {docs.length === 0 ? (
        <Empty>No documents match. Documents are created inside a project, on its Documents tab.</Empty>
      ) : (
        <div className="space-y-6">
          {[...byClient.entries()].map(([client, rows]) => (
            <Card key={client} title={client} sub={`${rows.length} document${rows.length === 1 ? "" : "s"}`}>
              <DocTable docs={rows} />
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
