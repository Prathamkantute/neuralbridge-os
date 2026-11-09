/**
 * The title block printed at the top of every client document (print, PDF and Word), in the style of
 * the Ashapura Release 1 Scope of Work. Made by code from the record, never written by a model.
 */
export type TitleBlock = { kicker: string; title: string; subtitle?: string; cells: [string, string][] };

function day(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

export function titleBlockFor(a: {
  templateTitle: string;
  docTitle: string;
  version: number;
  dateIso: string;
  projectName: string;
  clientName: string;
  companyName: string;
}): TitleBlock {
  const prefix = `${a.templateTitle}: `;
  const title = a.docTitle.startsWith(prefix) ? a.docTitle.slice(prefix.length) : a.docTitle;
  const subtitle = title.trim().toLowerCase() === a.projectName.trim().toLowerCase() ? a.clientName : `${a.projectName} · ${a.clientName}`;
  return {
    kicker: a.templateTitle,
    title,
    subtitle,
    cells: [
      ["Document", a.templateTitle],
      ["Version / date", `Version ${a.version} · ${day(a.dateIso)}`],
      ["Prepared for", a.clientName],
      ["Prepared by", a.companyName],
    ],
  };
}

/** Drop the document's own first "# Title" line when the title block already shows it. */
export function withoutLeadingTitle(markdown: string): string {
  return markdown.replace(/^\s*# [^\n]*\n+/, "");
}
