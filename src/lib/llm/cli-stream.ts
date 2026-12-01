/**
 * Parser for Claude Code's `--output-format stream-json` output.
 * Pure functions, no I/O, so it can be tested against a recorded stream.
 */

export type Progress = { kind: "text"; text: string } | { kind: "tool"; text: string };

export type CliResult = {
  result?: string;
  is_error?: boolean;
  total_cost_usd?: number;
  usage?: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };
  modelUsage?: Record<string, unknown>;
};

/** Plain-English description of a tool call, for the live ticker. */
export function describeTool(name: string, input: Record<string, unknown> | undefined): string {
  const i = input ?? {};
  const short = (v: unknown, n = 90) => String(v ?? "").replace(/\s+/g, " ").slice(0, n);
  const file = (v: unknown) => short(String(v ?? "").split(/[\\/]/).slice(-2).join("/"));
  switch (name) {
    case "WebSearch":
      return `Searching the web: ${short(i.query)}`;
    case "WebFetch":
      return `Reading web page: ${short(i.url)}`;
    case "Read":
      return `Reading ${file(i.file_path)}`;
    case "Edit":
      return `Editing ${file(i.file_path)}`;
    case "Write":
      return `Writing ${file(i.file_path)}`;
    case "Glob":
      return `Looking for files: ${short(i.pattern)}`;
    case "Grep":
      return `Searching code for: ${short(i.pattern)}`;
    default:
      return `Using ${name}`;
  }
}

/**
 * Feed one line of stream-json. Returns any progress to report and, on the final line, the result.
 * Unknown or malformed lines are ignored: the stream format grows over time.
 */
export function parseStreamLine(line: string): { progress: Progress[]; result?: CliResult } {
  const t = line.trim();
  if (!t) return { progress: [] };
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(t);
  } catch {
    return { progress: [] };
  }
  if (d.type === "result") return { progress: [], result: d as CliResult };
  if (d.type === "stream_event") {
    const ev = d.event as { type?: string; delta?: { type?: string; text?: string } } | undefined;
    if (ev?.type === "content_block_delta" && ev.delta?.type === "text_delta" && ev.delta.text) {
      return { progress: [{ kind: "text", text: ev.delta.text }] };
    }
    return { progress: [] };
  }
  if (d.type === "assistant") {
    const content = ((d.message as { content?: unknown[] } | undefined)?.content ?? []) as { type?: string; name?: string; input?: Record<string, unknown> }[];
    return {
      progress: content.filter((c) => c.type === "tool_use" && c.name).map((c) => ({ kind: "tool" as const, text: describeTool(c.name!, c.input) })),
    };
  }
  return { progress: [] };
}

/** The model that did the work: Claude Code also runs a small helper model, so pick the one with the most output. Pure, tested. */
export function mainModel(usage: Record<string, unknown> | undefined): string | null {
  let best: string | null = null;
  let most = -1;
  for (const [name, u] of Object.entries(usage ?? {})) {
    const out = Number((u as { outputTokens?: number } | null)?.outputTokens ?? 0);
    if (out > most) { most = out; best = name; }
  }
  return best;
}
