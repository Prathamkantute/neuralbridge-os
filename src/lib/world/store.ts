import { one, run, now } from "../db";
import { operator } from "../audit";
import { parseLayout, type Layout } from "./layout";

/** Largest layout we accept, so a broken browser cannot fill the database. */
export const MAX_LAYOUT_BYTES = 300_000;

/** Whose studio this is. Today it is the person running the app; with logins it becomes the signed-in person. */
export function studioOwner(floor?: number | null): string {
  // Each HQ floor is its own office, saved separately for the same person.
  return floor ? `${operator()}#floor-${floor}` : operator();
}

/** The saved studio for this person, or null if they have not saved one (they get the starting office). */
export async function loadStudioLayout(owner = studioOwner()): Promise<{ layout: Layout; updatedAt: string } | null> {
  const row = await one<{ layout: string; updated_at: string }>("SELECT layout, updated_at FROM studio_layouts WHERE owner=?", [owner]);
  if (!row) return null;
  try {
    const parsed = parseLayout(JSON.parse(row.layout));
    return parsed.ok ? { layout: parsed.layout, updatedAt: row.updated_at } : null;
  } catch {
    return null;
  }
}

export async function saveStudioLayout(raw: unknown, owner = studioOwner()): Promise<{ ok: true; updatedAt: string } | { ok: false; error: string }> {
  const text = JSON.stringify(raw ?? null);
  if (text.length > MAX_LAYOUT_BYTES) return { ok: false, error: "This layout is too big to save." };
  const parsed = parseLayout(raw);
  if (!parsed.ok) return parsed;
  const at = now();
  await run(
    "INSERT INTO studio_layouts (owner, layout, updated_at) VALUES (?,?,?) ON CONFLICT(owner) DO UPDATE SET layout=excluded.layout, updated_at=excluded.updated_at",
    [owner, JSON.stringify(parsed.layout), at],
  );
  return { ok: true, updatedAt: at };
}

/** Back to the starting office. */
export async function resetStudioLayout(owner = studioOwner()): Promise<void> {
  await run("DELETE FROM studio_layouts WHERE owner=?", [owner]);
}
