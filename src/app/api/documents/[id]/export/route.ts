import { getDocument, listVersions, readVersion } from "@/lib/docs/documents";
import { getProject } from "@/lib/workspace";
import { markdownToDocx, markingFor, stripRefs } from "@/lib/docs/export-docx";
import { readCompany } from "@/components/Letterhead";
import { audit, operator } from "@/lib/audit";
import { slugify } from "@/lib/paths";
import fs from "node:fs";
import path from "node:path";
import { getTemplate } from "@/lib/docs/templates";
import { titleBlockFor } from "@/lib/docs/title-block";

function logoPng(): Buffer | null {
  try {
    return fs.readFileSync(path.join(process.cwd(), "public", "brand", "neuralbridge-logo.png"));
  } catch {
    return null;
  }
}

/**
 * Word download of one stored version. ?v=<version> (default: latest), ?refs=1 keeps register references (internal copy).
 * The text is the stored version exactly; the DRAFT marking comes from the approval record, not from a choice.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/documents/[id]/export">) {
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const doc = await getDocument(id);
  if (!doc) return new Response("Not found", { status: 404 });
  const versions = await listVersions(id);
  const v = versions.find((x) => x.version === Number(url.searchParams.get("v"))) ?? versions[0];
  if (!v || v.status === "generating" || v.status === "failed") return new Response("This version has no finished text.", { status: 409 });
  const project = (await getProject(doc.project_id))!;
  const internal = url.searchParams.get("refs") === "1";
  const { content } = readVersion(v);
  const company = readCompany();
  const marking = markingFor(v);
  const buf = await markdownToDocx({
    markdown: internal ? content : stripRefs(content),
    title: doc.title,
    companyName: company.name,
    companyLine: [company.location, company.email, company.phone, company.website].filter(Boolean).join("  ·  "),
    headerRight: `${project.client_name} · Version ${v.version}${internal ? " · INTERNAL COPY" : ""}`,
    marking: internal ? [marking, "INTERNAL: contains register references"].filter(Boolean).join(" · ") : marking,
    reference: `${doc.id.slice(0, 8)}-v${v.version}`,
    logoPng: logoPng(),
    titleBlock: titleBlockFor({
      templateTitle: (() => {
        try {
          return getTemplate(doc.doc_type).title;
        } catch {
          return doc.doc_type;
        }
      })(),
      docTitle: doc.title,
      version: v.version,
      dateIso: v.approved_at ?? v.created_at,
      projectName: project.name,
      clientName: project.client_name,
      companyName: company.name,
    }),
  });
  await audit({ actor: operator(), action: "document.export", entity: "document_version", entityId: v.id, projectId: doc.project_id, detail: { format: "docx", internal, marking } });
  const name = `${slugify(doc.title)}-v${v.version}${marking ? "-draft" : ""}${internal ? "-internal" : ""}.docx`;
  return new Response(new Uint8Array(buf), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}
