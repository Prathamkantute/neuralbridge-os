import { dayHistory, eventsAfter, snapshot, taskHistory, type Scope } from "@/lib/events";

/**
 * JSON access to events.
 * ?task=<id>&replay=1 -> every event of that task (for replay).
 * ?day=1 -> everything recorded today, India time (the HQ time-lapse).
 * Otherwise -> events after ?after=<id> plus a fresh snapshot (polling fallback when SSE is blocked).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  if (url.searchParams.get("day") === "1") return Response.json({ events: await dayHistory() }, { headers: { "cache-control": "no-store" } });
  const taskId = url.searchParams.get("task") || undefined;
  if (taskId && url.searchParams.get("replay") === "1") {
    return Response.json({ events: await taskHistory(taskId) });
  }
  const scope: Scope = { projectId: url.searchParams.get("project") || undefined, taskId };
  const after = Number(url.searchParams.get("after") ?? 0) || 0;
  const [events, snap] = await Promise.all([eventsAfter(scope, after), snapshot(scope)]);
  return Response.json({ events, snapshot: snap }, { headers: { "cache-control": "no-store" } });
}
