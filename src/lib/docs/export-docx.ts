import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  LineRuleType,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TabStopType,
  TextRun,
  WidthType,
  type IRunOptions,
  type ParagraphChild,
} from "docx";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import type { PhrasingContent, Root, RootContent, TableRow as MdTableRow } from "mdast";

/**
 * Turns an approved (or draft) document into a Word file on the NeuralBridge letterhead.
 * Pure conversion: the text is exactly the stored version. Nothing is rewritten.
 */

export type DocxInput = {
  markdown: string;
  title: string;
  companyName: string;
  companyLine: string;
  /** Shown top right, e.g. client name and version. */
  headerRight: string;
  /** DRAFT / FOR DISCUSSION marking, or null for a final approved version. */
  marking: string | null;
  reference: string;
  /** NeuralBridge logo (PNG) for the header. Text name is used when missing. */
  logoPng?: Buffer | null;
  /** SOW-style title block made by code: kicker, title, subtitle and a row of labelled cells. */
  titleBlock?: { kicker: string; title: string; subtitle?: string; cells: [string, string][] } | null;
};

const INK = "191814";
const MUTED = "77756C";
const BRAND = "C2411F";
const RISK = "A3271A";
const BODY_FONT = "Calibri";
const HEAD_FONT = "Georgia";

/** [TO CONFIRM ...] and {parameter} stay visible and highlighted so nobody signs past them. */
const MARKER_RE = /(\[TO CONFIRM[^\]]*\]|\{[a-z][a-z0-9_]*\})/g;

type RunStyle = Pick<IRunOptions, "bold" | "italics" | "strike" | "font" | "color" | "underline">;

const IS_MARKER = /^(\[TO CONFIRM[^\]]*\]|\{[a-z][a-z0-9_]*\})$/;

function textRuns(text: string, style: RunStyle): TextRun[] {
  return text
    .split(MARKER_RE)
    .filter((p) => p !== "")
    .map((p) => (IS_MARKER.test(p) ? new TextRun({ ...style, text: p, highlight: "yellow", bold: true }) : new TextRun({ ...style, text: p })));
}

function phrasing(nodes: PhrasingContent[], style: RunStyle = {}): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  for (const n of nodes) {
    switch (n.type) {
      case "text":
        out.push(...textRuns(n.value, style));
        break;
      case "strong":
        out.push(...phrasing(n.children, { ...style, bold: true }));
        break;
      case "emphasis":
        out.push(...phrasing(n.children, { ...style, italics: true }));
        break;
      case "delete":
        out.push(...phrasing(n.children, { ...style, strike: true }));
        break;
      case "inlineCode":
        out.push(new TextRun({ ...style, text: n.value, font: "Consolas" }));
        break;
      case "link":
        // Plain underlined text plus the address, so the printed copy still shows where it goes.
        out.push(...phrasing(n.children, { ...style, underline: {}, color: BRAND }));
        if (/^https?:\/\//.test(n.url)) out.push(new TextRun({ ...style, text: ` (${n.url})`, color: MUTED }));
        break;
      case "break":
        out.push(new TextRun({ break: 1 }));
        break;
      default: {
        // Raw HTML is never rendered. Anything else unusual: keep its visible text only.
        const other = n as { type: string; value?: unknown; children?: PhrasingContent[] };
        if (other.type === "html") break;
        if (typeof other.value === "string") out.push(...textRuns(other.value, style));
        else if (other.children) out.push(...phrasing(other.children, style));
      }
    }
  }
  return out;
}

const HEADINGS = [HeadingLevel.TITLE, HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5];

function cellParagraphs(row: MdTableRow, header: boolean): TableCell[] {
  return row.children.map(
    (cell) =>
      new TableCell({
        children: [new Paragraph({ children: phrasing(cell.children, header ? { bold: true } : {}), spacing: { before: 40, after: 40 } })],
        shading: header ? { type: ShadingType.CLEAR, color: "auto", fill: "ECEBE5" } : undefined,
        margins: { top: 60, bottom: 60, left: 100, right: 100 },
      }),
  );
}

let listInstance = 0;

function blocks(nodes: RootContent[], ctx: { listLevel: number; quote: boolean }): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [];
  const quoteProps = ctx.quote ? { indent: { left: 400 }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: "F2C14E", space: 8 } } } : {};
  for (const n of nodes) {
    switch (n.type) {
      case "heading":
        out.push(new Paragraph({ heading: HEADINGS[Math.min(n.depth - 1, HEADINGS.length - 1)], children: phrasing(n.children) }));
        break;
      case "paragraph":
        out.push(new Paragraph({ children: phrasing(n.children), spacing: { after: 140 }, ...quoteProps }));
        break;
      case "list": {
        const instance = ++listInstance;
        for (const item of n.children) {
          let first = true;
          for (const child of item.children) {
            if (child.type === "paragraph") {
              out.push(
                new Paragraph({
                  children: phrasing(child.children),
                  numbering: first ? { reference: n.ordered ? "nb-numbers" : "nb-bullets", level: Math.min(ctx.listLevel, 3), instance: n.ordered ? instance : undefined } : undefined,
                  indent: first ? undefined : { left: 720 * (ctx.listLevel + 1) },
                  spacing: { after: 80 },
                }),
              );
              first = false;
            } else {
              out.push(...blocks([child], { ...ctx, listLevel: ctx.listLevel + 1 }));
            }
          }
        }
        break;
      }
      case "table": {
        const [head, ...rest] = n.children;
        if (!head) break;
        out.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [new TableRow({ tableHeader: true, children: cellParagraphs(head, true) }), ...rest.map((r) => new TableRow({ children: cellParagraphs(r, false) }))],
          }),
        );
        out.push(new Paragraph({ children: [], spacing: { after: 120 } }));
        break;
      }
      case "blockquote":
        out.push(...blocks(n.children, { ...ctx, quote: true }));
        break;
      case "code":
        for (const line of n.value.split("\n")) {
          out.push(new Paragraph({ children: [new TextRun({ text: line || " ", font: "Consolas", size: 18 })], shading: { type: ShadingType.CLEAR, color: "auto", fill: "F5F4F0" } }));
        }
        break;
      case "thematicBreak":
        out.push(new Paragraph({ children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "E3E1D9", space: 4 } }, spacing: { after: 160 } }));
        break;
      default:
        // html comments, definitions, footnotes: not part of the visible document.
        break;
    }
  }
  return out;
}

function titleBlockParts(tb: DocxInput["titleBlock"] | null): (Paragraph | Table)[] {
  if (!tb) return [];
  const cell = ([label, value]: [string, string]) =>
    new TableCell({
      children: [
        new Paragraph({ children: [new TextRun({ text: label.toUpperCase(), size: 14, bold: true, color: MUTED })], spacing: { after: 20 } }),
        new Paragraph({ children: [new TextRun({ text: value, size: 18 })] }),
      ],
      margins: { top: 80, bottom: 80, left: 110, right: 110 },
    });
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: tb.kicker.toUpperCase(), bold: true, size: 17, color: BRAND, characterSpacing: 40 })], spacing: { after: 80 } }),
    new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: tb.title, font: HEAD_FONT, bold: true, size: 40, color: INK })], spacing: { after: 60, line: 240, lineRule: LineRuleType.AUTO } }),
    ...(tb.subtitle ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: tb.subtitle, font: HEAD_FONT, size: 22, color: MUTED })], spacing: { after: 160 } })] : []),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ children: tb.cells.map(cell) })] }),
    new Paragraph({ children: [], spacing: { after: 200 } }),
  ];
}

export function parseMarkdown(markdown: string): Root {
  return fromMarkdown(markdown, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
}

export async function markdownToDocx(input: DocxInput): Promise<Buffer> {
  listInstance = 0;
  const tree = parseMarkdown(input.markdown);
  // When a title block is printed, the document's own "# Title" line would repeat it.
  const nodes = input.titleBlock && tree.children[0]?.type === "heading" && tree.children[0].depth === 1 ? tree.children.slice(1) : tree.children;
  const body = [...titleBlockParts(input.titleBlock ?? null), ...blocks(nodes, { listLevel: 0, quote: false })];

  const header = new Header({
    children: [
      new Paragraph({
        spacing: { before: 0, after: 80, line: 240, lineRule: LineRuleType.AUTO },
        children: [
          input.logoPng
            ? new ImageRun({ type: "png", data: input.logoPng, transformation: { width: 150, height: 38 }, altText: { name: input.companyName, description: `${input.companyName} logo`, title: input.companyName } })
            : new TextRun({ text: input.companyName, font: HEAD_FONT, bold: true, size: 28, color: INK }),
        ],
      }),
      new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: 9026 }],
        border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: INK, space: 6 } },
        spacing: { after: 200, line: 240, lineRule: LineRuleType.AUTO },
        children: [new TextRun({ text: input.companyLine, size: 16, color: MUTED }), new TextRun({ text: `\t${input.headerRight}`, size: 16, color: MUTED })],
      }),
      ...(input.marking
        ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: input.marking, bold: true, color: RISK, size: 20 })], spacing: { after: 120 } })]
        : []),
    ],
  });

  const footer = new Footer({
    children: [
      new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: 9026 }],
        border: { top: { style: BorderStyle.SINGLE, size: 4, color: "E3E1D9", space: 6 } },
        children: [
          new TextRun({ text: `${input.title} · Ref ${input.reference}${input.marking ? ` · ${input.marking}` : ""}`, size: 16, color: MUTED }),
          new TextRun({ children: ["\tPage ", PageNumber.CURRENT, " of ", PageNumber.TOTAL_PAGES], size: 16, color: MUTED }),
        ],
      }),
    ],
  });

  const doc = new Document({
    creator: input.companyName,
    title: input.title,
    styles: {
      default: { document: { run: { font: BODY_FONT, size: 22, color: INK }, paragraph: { spacing: { line: 276, lineRule: LineRuleType.AUTO } } } },
      paragraphStyles: [
        { id: "Title", name: "Title", basedOn: "Normal", next: "Normal", run: { font: HEAD_FONT, size: 44, bold: true, color: INK }, paragraph: { spacing: { after: 240 } } },
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: HEAD_FONT, size: 30, bold: true, color: INK }, paragraph: { spacing: { before: 360, after: 120 }, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "E3E1D9", space: 4 } } } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: HEAD_FONT, size: 25, bold: true, color: INK }, paragraph: { spacing: { before: 240, after: 80 } } },
        { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: BODY_FONT, size: 22, bold: true, color: INK }, paragraph: { spacing: { before: 200, after: 60 } } },
      ],
    },
    numbering: {
      config: [
        {
          reference: "nb-bullets",
          levels: [0, 1, 2, 3].map((level) => ({ level, format: LevelFormat.BULLET, text: ["•", "–", "▪", "•"][level], alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } } })),
        },
        {
          reference: "nb-numbers",
          levels: [0, 1, 2, 3].map((level) => ({ level, format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN, LevelFormat.DECIMAL][level], text: `%${level + 1}.`, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } } })),
        },
      ],
    },
    sections: [
      {
        properties: { page: { margin: { top: 1600, bottom: 1200, left: 1200, right: 1200, header: 450, footer: 500 } } },
        headers: { default: header },
        footers: { default: footer },
        children: body,
      },
    ],
  });
  return Packer.toBuffer(doc);
}

/** Register references are for NeuralBridge, not the client. Removed from client copies. */
export function stripRefs(markdown: string): string {
  return markdown.replace(/ ?\[(?:CF|OBS|AS|OD|DEP|RISK)-\d{2,}\]| ?\[SRC\]/g, "");
}

/** The marking printed on a version, decided by its approval record only. */
export function markingFor(v: { status: string; approval_kind: string | null }): string | null {
  if (v.status !== "approved") return "DRAFT · NOT APPROVED";
  if (v.approval_kind === "discussion") return "DRAFT FOR DISCUSSION · NOT FOR SIGNATURE";
  return null;
}
