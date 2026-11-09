/**
 * Deterministic document checks. No AI involved: these run the same way every time,
 * so they catch the mistakes a model checker might miss or be talked out of.
 */

export type Severity = "blocking" | "pending" | "warning";

export type Issue = {
  severity: Severity;
  rule: string;
  quote: string;
  problem: string;
  refs: string[];
};

export type RegisterLike = { code: string; text: string; source: string; consequence: string | null; owner: string | null; blocks: string | null; resolution: string | null; status: string; superseded_by_code: string | null };

export type PhraseRule = { pattern: string; severity: "blocking" | "warning"; reason: string };

export type RuleInput = {
  draft: string;
  requiredHeadings: string[];
  entries: RegisterLike[];
  sourceMaterial: string | null;
  /** Other trusted text numbers may come from: template standard wording, company details, today's date, titles. */
  trustedText: string[];
  phrases: PhraseRule[];
};

const CITE_RE = /\[((?:CF|OBS|AS|OD|DEP|RISK)-\d{2,})\]/g;
const BARE_ID_RE = /\b(?:CF|OBS|AS|OD|DEP|RISK)-\d{2,}\b/g;
/** References to parts of a document ("Section 12.2", "clause 4", "Stage 3") are not claims. */
const REF_RE = /\b(?:sections?|clauses?|schedule|stages?|steps?|items?|para(?:graph)?s?|parts?|rows?|tables?|options?|phases?)\s+\d+(?:\.\d+)*(?:\s*(?:,|and|to|-|–)\s*\d+(?:\.\d+)*)*/gi;
const PROPOSAL_RE = /\(NeuralBridge proposal\)/gi;
const PENDING_RE = /\[TO CONFIRM[^\]]*\]/gi;
const PARAM_RE = /\{[a-z][a-z0-9_]*\}/g;

function lineOf(text: string, index: number): string {
  const start = text.lastIndexOf("\n", index) + 1;
  const end = text.indexOf("\n", index);
  return text.slice(start, end === -1 ? undefined : end).trim().slice(0, 160);
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[‐-―]/g, "-").replace(/\s+/g, " ").trim();
}

export function checkCitations(input: RuleInput): Issue[] {
  const issues: Issue[] = [];
  const byCode = new Map(input.entries.map((e) => [e.code, e]));
  const seen = new Set<string>();
  for (const m of input.draft.matchAll(CITE_RE)) {
    const code = m[1];
    if (seen.has(code)) continue;
    seen.add(code);
    const e = byCode.get(code);
    if (!e) {
      issues.push({ severity: "blocking", rule: "citation", quote: lineOf(input.draft, m.index!), problem: `Cites ${code}, which does not exist in the register.`, refs: [code] });
    } else if (e.status === "superseded") {
      issues.push({
        severity: "blocking", rule: "citation", quote: lineOf(input.draft, m.index!),
        problem: `Cites ${code}, which was superseded by ${e.superseded_by_code}. The text must follow the newer entry.`, refs: [code, e.superseded_by_code ?? ""].filter(Boolean),
      });
    }
  }
  const srcRe = /\[SRC\]/g;
  const firstSrc = srcRe.exec(input.draft);
  if (firstSrc && !input.sourceMaterial?.trim()) {
    issues.push({ severity: "blocking", rule: "citation", quote: lineOf(input.draft, firstSrc.index), problem: "Cites [SRC], but this document has no source material.", refs: [] });
  }
  return issues;
}

export function checkHeadings(input: RuleInput): Issue[] {
  const found = [...input.draft.matchAll(/^## (.+)$/gm)].map((m) => norm(m[1]));
  const issues: Issue[] = [];
  let last = -1;
  for (const h of input.requiredHeadings) {
    const idx = found.indexOf(norm(h));
    if (idx === -1) {
      issues.push({ severity: "blocking", rule: "structure", quote: `## ${h}`, problem: `Required section "${h}" is missing.`, refs: [] });
    } else if (idx < last) {
      issues.push({ severity: "warning", rule: "structure", quote: `## ${h}`, problem: `Section "${h}" is out of the template's order.`, refs: [] });
    } else last = idx;
  }
  const required = new Set(input.requiredHeadings.map(norm));
  for (const h of found) {
    if (!required.has(h)) issues.push({ severity: "warning", rule: "structure", quote: `## ${h}`, problem: "Section is not in the template.", refs: [] });
  }
  if (!/^# .+/m.test(input.draft)) {
    issues.push({ severity: "warning", rule: "structure", quote: input.draft.slice(0, 60), problem: "Document has no '# ' title line.", refs: [] });
  }
  return issues;
}

export function checkPending(input: RuleInput): Issue[] {
  const issues: Issue[] = [];
  for (const m of input.draft.matchAll(PENDING_RE)) {
    issues.push({ severity: "pending", rule: "to-confirm", quote: m[0].slice(0, 160), problem: "Information still missing. Add it to the register and regenerate, or edit it in.", refs: [] });
  }
  for (const m of input.draft.matchAll(PROPOSAL_RE)) {
    issues.push({
      severity: "pending",
      rule: "proposal",
      quote: lineOf(input.draft, m.index!),
      problem: "NeuralBridge proposal, not yet agreed by the client. Once agreed, record it in the register and redraft.",
      refs: [],
    });
  }
  const seen = new Set<string>();
  for (const m of input.draft.matchAll(PARAM_RE)) {
    if (seen.has(m[0])) continue;
    seen.add(m[0]);
    issues.push({ severity: "pending", rule: "parameter", quote: lineOf(input.draft, m.index!), problem: `Parameter ${m[0]} has no confirmed value.`, refs: [] });
  }
  return issues;
}

/** Every number in the draft must appear somewhere in the register, the source material or trusted text. */
export function checkNumbers(input: RuleInput): Issue[] {
  const corpus = [
    ...input.entries.filter((e) => e.status !== "superseded").map((e) => [e.text, e.source, e.consequence, e.owner, e.blocks, e.resolution].filter(Boolean).join(" ")),
    input.sourceMaterial ?? "",
    ...input.trustedText,
  ]
    .join("\n")
    .replace(/(\d),(?=\d)/g, "$1");

  // Remove things that legitimately contain digits but are not claims.
  const cleaned = input.draft
    .replace(CITE_RE, " ")
    .replace(PENDING_RE, " ")
    .replace(PARAM_RE, " ")
    .replace(BARE_ID_RE, " ")
    .replace(REF_RE, " ")
    .replace(/^(\s*)\d+[.)]\s/gm, "$1")          // ordered-list markers
    .replace(/^(#{1,6} )\d+(\.\d+)*[A-Z]?[.)]?\s/gm, "$1") // numbered headings
    .replace(/^(\s*(?:[-*]\s+)?(?:\*\*)?)\d+(?:\.\d+)+[.)]?(?=[\s*])/gm, "$1") // numbered sub-clauses such as "**4.4 Billing**"
    .replace(/^(\s*(?:[-*]\s+)?)\(?[a-z]\)\s/gm, "$1")  // (a) (b) list markers
    .replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, "");     // table divider rows

  const issues: Issue[] = [];
  const seen = new Set<string>();
  const NUM_RE = /(₹|Rs\.?\s?|INR\s?|USD\s?|\$)?(\d[\d,]*(?:\.\d+)?)(\s?%)?/g;
  for (const m of cleaned.matchAll(NUM_RE)) {
    const digits = m[2].replace(/,/g, "").replace(/\.$/, "");
    if (!digits || seen.has(digits)) continue;
    seen.add(digits);
    const re = new RegExp(`(?<![\\d.])${digits.replace(".", "\\.")}(?![\\d]|\\.\\d)`);
    if (re.test(corpus)) continue;
    const money = Boolean(m[1]);
    const percent = Boolean(m[3]);
    const big = digits.replace(".", "").length >= 2;
    const severity: Severity = money || percent || big ? "blocking" : "warning";
    issues.push({
      severity,
      rule: "number",
      quote: lineOf(cleaned, m.index!),
      problem: `The number ${m[0].trim()} does not appear in the register or source material. Numbers cannot be invented.`,
      refs: [],
    });
  }
  return issues;
}

export function checkPhrases(input: RuleInput): Issue[] {
  const issues: Issue[] = [];
  for (const p of input.phrases) {
    let re: RegExp;
    try {
      re = new RegExp(p.pattern, "gi");
    } catch {
      continue;
    }
    for (const m of input.draft.matchAll(re)) {
      issues.push({ severity: p.severity, rule: "phrase", quote: lineOf(input.draft, m.index!), problem: p.reason, refs: [] });
    }
  }
  return issues;
}

export function runDeterministicChecks(input: RuleInput): Issue[] {
  return [...checkCitations(input), ...checkHeadings(input), ...checkPending(input), ...checkNumbers(input), ...checkPhrases(input)];
}

export function summarize(issues: Issue[]) {
  return {
    blocking: issues.filter((i) => i.severity === "blocking").length,
    pending: issues.filter((i) => i.severity === "pending").length,
    warning: issues.filter((i) => i.severity === "warning").length,
  };
}
