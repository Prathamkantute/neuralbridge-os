import fs from "node:fs";
import path from "node:path";
import { one } from "@/lib/db";
import { DATA_DIR } from "@/lib/paths";
import type { AgentRun } from "@/lib/llm/run";

/** Read a run's saved file, only if it sits inside the data folder. */
function readSaved(p: string | null, max = 60_000): string | null {
  if (!p) return null;
  const rel = path.relative(DATA_DIR, p);
  if (rel.startsWith("..") || path.isAbsolute(rel) || !fs.existsSync(p)) return null;
  const text = fs.readFileSync(p, "utf8");
  return text.length > max ? `[showing the last ${max} characters of ${text.length}]\n\n${text.slice(-max)}` : text;
}

/** One agent run with its saved input and output, for the Agent Floor side panel. ?file=input|output returns the raw file. */
export async function GET(req: Request, ctx: RouteContext<"/api/runs/[id]">) {
  const { id } = await ctx.params;
  const r = await one<AgentRun>("SELECT * FROM agent_runs WHERE id=?", [id]);
  if (!r) return Response.json({ error: "Run not found" }, { status: 404 });
  const file = new URL(req.url).searchParams.get("file");
  if (file === "input" || file === "output") {
    const text = readSaved(file === "input" ? r.input_path : r.output_path, Infinity);
    if (text == null) return new Response("Not saved yet", { status: 404 });
    return new Response(text, { headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff" } });
  }
  return Response.json(
    { run: r, input: readSaved(r.input_path), output: readSaved(r.output_path) },
    { headers: { "cache-control": "no-store" } },
  );
}
