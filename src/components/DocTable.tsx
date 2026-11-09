import Link from "next/link";
import type { LibraryRow } from "@/lib/docs/documents";
import { Badge, StatusBadge, formatDay } from "./ui";

function approvalLabel(kind: string | null): { text: string; tone: "ok" | "warn" | "bad" } | null {
  if (kind === "client_ready") return { text: "Client-ready", tone: "ok" };
  if (kind === "discussion") return { text: "Discussion draft", tone: "warn" };
  if (kind === "override") return { text: "Override", tone: "bad" };
  return null;
}

/** Document rows with the latest version, the latest approved version, and downloads. */
export function DocTable({ docs, showProject = true }: { docs: LibraryRow[]; showProject?: boolean }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Document</th>
            {showProject && <th>Client / project</th>}
            <th>Latest</th>
            <th>Approved</th>
            <th className="text-right">Download</th>
          </tr>
        </thead>
        <tbody>
          {docs.map((d) => {
            const a = approvalLabel(d.approved_kind);
            const v = d.approved_version ?? d.latest_version;
            const ready = !["generating", "failed"].includes(d.latest_status) || d.approved_version != null;
            return (
              <tr key={d.id}>
                <td className="min-w-[200px]">
                  <Link href={`/documents/${d.id}`} className="font-medium hover:text-terra">{d.title}</Link>
                  <div className="text-xs text-ink-3">{d.doc_type}</div>
                </td>
                {showProject && (
                  <td className="min-w-[160px]">
                    <div className="text-sm">{d.client_name}</div>
                    <div className="text-xs text-ink-3"><Link href={`/projects/${d.project_id}/documents`} className="hover:text-ink">{d.project_name}</Link></div>
                  </td>
                )}
                <td className="whitespace-nowrap">
                  <div className="flex items-center gap-1.5"><span className="text-xs text-ink-3">v{d.latest_version}</span><StatusBadge status={d.latest_status} /></div>
                  <div className="text-[11px] text-ink-3">{formatDay(d.latest_at)}</div>
                </td>
                <td className="whitespace-nowrap">
                  {a ? (
                    <>
                      <div className="flex items-center gap-1.5"><span className="text-xs text-ink-3">v{d.approved_version}</span><Badge tone={a.tone}>{a.text}</Badge></div>
                      <div className="text-[11px] text-ink-3">{formatDay(d.approved_at)}</div>
                    </>
                  ) : (
                    <span className="text-xs text-ink-3">Not yet</span>
                  )}
                </td>
                <td className="text-right whitespace-nowrap">
                  {ready ? (
                    <span className="inline-flex gap-1">
                      <a href={`/api/documents/${d.id}/export?v=${v}`} className="btn btn-ghost btn-sm" title={`Word, version ${v}`}>Word</a>
                      <Link href={`/documents/${d.id}/print?v=${v}`} target="_blank" className="btn btn-ghost btn-sm" title={`PDF, version ${v}`}>PDF</Link>
                    </span>
                  ) : (
                    <span className="text-xs text-ink-3">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
