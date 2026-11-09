import { activeTasks, eventsAfter, snapshot, waitingItems, type Scope } from "@/lib/events";

/**
 * Server-Sent Events stream of real agent activity.
 * Query: ?project=<id> or ?task=<id>; nothing = everything.
 * Sends a snapshot first, then new events as they are written, plus the waiting list when it changes.
 * Supports Last-Event-ID so a reconnect misses nothing.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const scope: Scope = { projectId: url.searchParams.get("project") || undefined, taskId: url.searchParams.get("task") || undefined };
  const resumeFrom = Number(req.headers.get("last-event-id") ?? url.searchParams.get("after") ?? NaN);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      // The loop runs detached: start() must return at once or the stream never begins flowing.
      void pump(controller);
    },
  });

  async function pump(controller: ReadableStreamDefaultController<Uint8Array>) {
    {
      let closed = false;
      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
        }
      };
      req.signal.addEventListener("abort", () => {
        closed = true;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });

      const snap = await snapshot(scope);
      let lastId = Number.isFinite(resumeFrom) ? resumeFrom : snap.lastId;
      send(`event: snapshot\ndata: ${JSON.stringify(snap)}\n\n`);
      let waitingKey = JSON.stringify(snap.waiting);
      let tasksKey = JSON.stringify(snap.tasks);
      let lastBeat = Date.now();

      while (!closed) {
        await new Promise((r) => setTimeout(r, 700));
        if (closed) break;
        try {
          const events = await eventsAfter(scope, lastId);
          for (const e of events) {
            lastId = e.id;
            send(`id: ${e.id}\nevent: agent\ndata: ${JSON.stringify(e)}\n\n`);
          }
          if (events.some((e) => e.type === "awaiting_approval" || e.type === "approved" || e.type === "task_finished") || Date.now() - lastBeat > 5000) {
            const waiting = await waitingItems(scope);
            const key = JSON.stringify(waiting);
            if (key !== waitingKey) {
              waitingKey = key;
              send(`event: waiting\ndata: ${key}\n\n`);
            }
          }
          if (events.some((e) => e.type === "run_started" || e.type === "run_finished" || e.type === "run_failed" || e.type === "handoff" || e.type === "awaiting_approval" || e.type === "approved" || e.type === "task_finished") || Date.now() - lastBeat > 5000) {
            const key = JSON.stringify(await activeTasks(scope));
            if (key !== tasksKey) {
              tasksKey = key;
              send(`event: tasks\ndata: ${key}\n\n`);
            }
          }
          if (Date.now() - lastBeat > 15000) {
            lastBeat = Date.now();
            send(`: keep-alive\n\n`);
          }
        } catch {
          // Database busy for a moment; try again on the next tick.
        }
      }
    }
  }

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
