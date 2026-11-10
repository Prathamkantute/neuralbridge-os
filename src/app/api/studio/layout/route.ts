import { loadStudioLayout, resetStudioLayout, saveStudioLayout, studioOwner } from "@/lib/world/store";

/** ?floor=6 picks one HQ floor's office (1 to 99). Anything else is the main studio. */
function ownerOf(req: Request): string {
  const f = Number(new URL(req.url).searchParams.get("floor"));
  return studioOwner(Number.isInteger(f) && f >= 1 && f <= 99 ? f : null);
}

/** This person's studio layout. GET reads it (null = starting office), PUT saves it, DELETE goes back to the starting office. */
export async function GET(req: Request) {
  const owner = ownerOf(req);
  const saved = await loadStudioLayout(owner);
  // Show the person, not the per-floor storage key.
  return Response.json({ owner: studioOwner(), layout: saved?.layout ?? null, updatedAt: saved?.updatedAt ?? null }, { headers: { "cache-control": "no-store" } });
}

export async function PUT(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "The layout could not be read." }, { status: 400 });
  }
  const r = await saveStudioLayout((body as { layout?: unknown })?.layout, ownerOf(req));
  if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
  return Response.json({ updatedAt: r.updatedAt });
}

export async function DELETE(req: Request) {
  await resetStudioLayout(ownerOf(req));
  return Response.json({ ok: true });
}
