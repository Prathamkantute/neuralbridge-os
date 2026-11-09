import { notFound } from "next/navigation";
import { getProject } from "@/lib/workspace";
import { getDocument, listVersions, readVersion } from "@/lib/docs/documents";
import { markingFor, stripRefs } from "@/lib/docs/export-docx";
import { Markdown, formatDay } from "@/components/ui";
import { Letterhead, Watermark, readCompany } from "@/components/Letterhead";
import { PrintButton } from "./PrintButton";
import { getTemplate } from "@/lib/docs/templates";
import { titleBlockFor, withoutLeadingTitle } from "@/lib/docs/title-block";

export default async function PrintPage({ params, searchParams }: PageProps<"/documents/[id]/print">) {
  const { id } = await params;
  const sp = await searchParams;
  const doc = await getDocument(id);
  if (!doc) notFound();
  const project = (await getProject(doc.project_id))!;
  const versions = await listVersions(id);
  const v = versions.find((x) => x.version === Number(sp.v)) ?? versions[0];
  const { content: raw } = readVersion(v);
  // Register IDs are for us, not the client. Shown only when asked for with ?refs=1.
  const showRefs = sp.refs === "1";
  const content = showRefs ? raw : stripRefs(raw);
  const company = readCompany();
  const marking = markingFor(v);
  let templateTitle = doc.doc_type;
  try {
    templateTitle = getTemplate(doc.doc_type).title;
  } catch {
    /* template removed later: fall back to the type id */
  }
  const tb = titleBlockFor({
    templateTitle,
    docTitle: doc.title,
    version: v.version,
    dateIso: v.approved_at ?? v.created_at,
    projectName: project.name,
    clientName: project.client_name,
    companyName: company.name,
  });
  const watermark = v.status !== "approved" ? "DRAFT" : v.approval_kind === "discussion" ? "FOR DISCUSSION" : null;

  return (
    <div className="min-h-screen bg-paper-2 py-8 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-4 text-sm">
        <span className="text-ink-2">
          {marking ? `Prints marked “${marking}”.` : "Approved version."}{" "}
          <a className="underline" href={`?v=${v.version}${showRefs ? "" : "&refs=1"}`}>{showRefs ? "Hide" : "Show"} register references</a>
          {" · "}
          <a className="underline" href={`/api/documents/${doc.id}/export?v=${v.version}${showRefs ? "&refs=1" : ""}`}>Download Word</a>
        </span>
        <PrintButton />
      </div>
      <Watermark text={watermark} />
      <article className="print-sheet relative z-10 mx-auto max-w-[210mm] bg-white p-5 sm:p-[16mm]">
        <Letterhead
          company={company}
          right={
            <>
              <div className="font-semibold text-ink">{project.client_name}</div>
              <div>Version {v.version}</div>
              <div>{v.approved_at ? `Approved ${formatDay(v.approved_at)}` : "Not approved"}</div>
              {marking && <div className="mt-1 font-semibold text-bad">{marking}</div>}
            </>
          }
        />
        <div className="mb-8 text-center">
          <div className="text-[11px] font-bold tracking-[0.2em] text-terra uppercase">{tb.kicker}</div>
          <h1 className="mt-2 font-serif text-[26px] leading-tight font-semibold text-ink">{tb.title}</h1>
          {tb.subtitle && <div className="mt-1 font-serif text-[15px] text-ink-3">{tb.subtitle}</div>}
          <div className="mt-5 grid grid-cols-2 border border-line text-left sm:grid-cols-4 print:grid-cols-4">
            {tb.cells.map(([label, value]) => (
              <div key={label} className="border-line px-3 py-2 not-last:border-r max-sm:odd:border-r max-sm:[&:nth-child(-n+2)]:border-b print:not-last:border-r">
                <div className="text-[9px] font-bold tracking-widest text-ink-3 uppercase">{label}</div>
                <div className="text-[12px] text-ink">{value}</div>
              </div>
            ))}
          </div>
        </div>
        <Markdown text={withoutLeadingTitle(content)} />
        <footer className="mt-12 border-t border-line pt-2 text-[10px] text-ink-3">
          {doc.title} · Ref {doc.id.slice(0, 8)}-v{v.version} · register v{v.register_version}{showRefs ? " · INTERNAL COPY with register references" : ""}
        </footer>
      </article>
    </div>
  );
}
