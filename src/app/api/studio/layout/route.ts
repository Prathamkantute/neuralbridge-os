import { loadStudioLayout, resetStudioLayout, saveStudioLayout, studioOwner } from "@/lib/world/store";

/** This person's studio layout. GET reads it (null = starting office), PUT saves it, DELETE goes back to the starting office. */
export async function GET() {
  const saved = await loadStudioLayout();
  return Response.json({ owner: studioOwner(), layout: saved?.layout ?? null, updatedAt: saved?.updatedAt ?? null }, { headers: { "cache-control": "no-store" } });
}

export async function PUT(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "The layout could not be read." }, { status: 400 });
  }
  const r = await saveStudioLayout((body as { layout?: unknown })?.layout);
  if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
  return Response.json({ updatedAt: r.updatedAt });
}

export async function DELETE() {
  await resetStudioLayout();
  return Response.json({ ok: true });
}
