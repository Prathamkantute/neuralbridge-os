import fs from "node:fs";
import path from "node:path";
import { getFile } from "@/lib/workspace";
import { DATA_DIR } from "@/lib/paths";

export async function GET(_req: Request, ctx: RouteContext<"/api/files/[id]">) {
  const { id } = await ctx.params;
  const file = await getFile(id);
  if (!file) return new Response("Not found", { status: 404 });
  const rel = path.relative(DATA_DIR, file.stored_path);
  if (rel.startsWith("..") || path.isAbsolute(rel) || !fs.existsSync(file.stored_path)) {
    return new Response("File missing", { status: 404 });
  }
  const data = fs.readFileSync(file.stored_path);
  return new Response(data, {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "x-content-type-options": "nosniff",
    },
  });
}
