import fs from "node:fs";
import path from "node:path";
import { TEMPLATES_DIR } from "../paths";

export type TemplateSection = {
  heading: string;
  /** Fixed sections are NeuralBridge standard wording, inserted word for word by code. The AI never rewrites them. */
  fixed: boolean;
  /** Raw section text, including guidance comments. */
  body: string;
};

export type Template = {
  type: string;
  title: string;
  description: string;
  body: string;
  sections: TemplateSection[];
  /** Required "## " headings, in order. */
  headings: string[];
  /** Text the client will see that comes from the template itself, not the AI. */
  standardText: string;
  /** Every {parameter} used anywhere in the template. */
  parameters: string[];
};

const PARAM_RE = /\{([a-z][a-z0-9_]*)\}/g;

export function stripComments(text: string): string {
  return text.replace(/<!--[\s\S]*?-->/g, "").replace(/\n{3,}/g, "\n\n").trim();
}

export function parseTemplate(type: string, raw: string): Template {
  const normalised = raw.replace(/\r\n/g, "\n");
  const fm = normalised.match(/^---\n([\s\S]*?)\n---\n/);
  const meta: Record<string, string> = {};
  if (fm) {
    for (const line of fm[1].split("\n")) {
      const i = line.indexOf(":");
      if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
  const body = fm ? normalised.slice(fm[0].length) : normalised;
  const parts = body.split(/^## (.+)$/m);
  const sections: TemplateSection[] = [];
  for (let i = 1; i < parts.length; i += 2) {
    const heading = parts[i].trim();
    const text = parts[i + 1] ?? "";
    const fixed = /^\s*<!--\s*fixed\s*-->/i.test(text);
    sections.push({ heading, fixed, body: fixed ? text.replace(/^\s*<!--\s*fixed\s*-->/i, "") : text });
  }
  const standardText = sections
    .map((s) => (s.fixed ? stripComments(s.body) : stripComments(s.body)))
    .filter(Boolean)
    .join("\n\n");
  const parameters = [...new Set([...body.matchAll(PARAM_RE)].map((m) => m[1]))];
  return {
    type,
    title: meta.title || type,
    description: meta.description || "",
    body,
    sections,
    headings: sections.map((s) => s.heading),
    standardText,
    parameters,
  };
}

export function listTemplates(): Template[] {
  return fs
    .readdirSync(TEMPLATES_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => parseTemplate(f.replace(/\.md$/, ""), fs.readFileSync(path.join(TEMPLATES_DIR, f), "utf8")))
    .sort((a, b) => a.title.localeCompare(b.title));
}

export function getTemplate(type: string): Template {
  if (!/^[a-z0-9-]+$/.test(type)) throw new Error("Unknown document type.");
  const file = path.join(TEMPLATES_DIR, `${type}.md`);
  if (!fs.existsSync(file)) throw new Error(`No template for "${type}".`);
  return parseTemplate(type, fs.readFileSync(file, "utf8"));
}

/** Split a drafted Markdown document into its "## " sections. */
export function splitSections(markdown: string): Map<string, string> {
  const out = new Map<string, string>();
  const parts = markdown.replace(/\r\n/g, "\n").split(/^## (.+)$/m);
  for (let i = 1; i < parts.length; i += 2) out.set(normHeading(parts[i]), (parts[i + 1] ?? "").trim());
  return out;
}

export function normHeading(h: string): string {
  return h.toLowerCase().replace(/[‐-―]/g, "-").replace(/\s+/g, " ").trim();
}

/**
 * Build the final document: fixed sections from the template word for word, drafted sections from the AI,
 * in template order. A section the AI did not write is marked, never silently dropped.
 * Extra sections the AI invented are kept at the end so the checks flag them.
 */
export function assembleDocument(template: Template, title: string, drafted: string): string {
  const got = splitSections(drafted);
  const used = new Set<string>();
  const out: string[] = [`# ${title}`, ""];
  for (const s of template.sections) {
    const key = normHeading(s.heading);
    out.push(`## ${s.heading}`, "");
    if (s.fixed) {
      out.push(stripComments(s.body), "");
    } else if (got.has(key)) {
      used.add(key);
      out.push(got.get(key) || "[TO CONFIRM: this section was left empty]", "");
    } else {
      out.push("[TO CONFIRM: the Drafter did not write this section]", "");
    }
  }
  for (const [k, v] of got) {
    if (!used.has(k) && !template.sections.some((s) => normHeading(s.heading) === k)) out.push(`## ${k}`, "", v, "");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

/** Replace {parameter} tokens with confirmed values. Unset parameters stay visible as {name}. */
export function fillParameters(text: string, values: Record<string, string>): string {
  return text.replace(PARAM_RE, (m, name: string) => (Object.prototype.hasOwnProperty.call(values, name) ? values[name] : m));
}
