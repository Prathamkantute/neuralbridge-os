/**
 * Changes a person can make to their studio. Each returns a new layout, or a plain-English reason it cannot be done.
 * Pure functions, unit-tested. Nothing here touches business records.
 */
import { FLOOR_IDS, itemDef, PET_LABEL, WALL_IDS, wallItemDef, type PetKind } from "./catalog";
import {
  footprint, MAX_SIZE, MIN_SIZE, placementProblem, wallLength, wallPlacementProblem,
  type FloorItem, type Layout, type WallItem, type WallSide,
} from "./layout";

export type Result = { ok: true; layout: Layout; id?: string } | { ok: false; error: string };

const ok = (layout: Layout, id?: string): Result => ({ ok: true, layout, id });
const no = (error: string): Result => ({ ok: false, error });

function newId(L: Layout, base: string): string {
  const used = new Set([...L.items.map((i) => i.id), ...L.wallItems.map((i) => i.id), ...L.pets.map((p) => p.id)]);
  const stem = base.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "item";
  for (let n = 1; ; n++) if (!used.has(`${stem}-${n}`)) return `${stem}-${n}`;
}

// ---------- furniture ----------

export function placeItem(L: Layout, kind: string, x: number, y: number, rot: 0 | 1 = 0): Result {
  const def = itemDef(kind);
  if (!def) return no("Unknown item.");
  const item: FloorItem = { id: newId(L, kind), kind, x, y, rot, ...(def.text ? { text: def.text } : {}) };
  const p = placementProblem(L, item);
  return p ? no(p) : ok({ ...L, items: [...L.items, item] }, item.id);
}

export function moveItem(L: Layout, id: string, x: number, y: number): Result {
  const it = L.items.find((i) => i.id === id);
  if (!it) return no("That item is no longer there.");
  const moved = { ...it, x, y };
  const p = placementProblem(L, moved, id);
  return p ? no(p) : ok({ ...L, items: L.items.map((i) => (i.id === id ? moved : i)) });
}

/** Turns an item to face the other way. If it no longer fits where it is, it stays as it was. */
export function rotateItem(L: Layout, id: string): Result {
  const it = L.items.find((i) => i.id === id);
  if (!it) return no("That item is no longer there.");
  const turned: FloorItem = { ...it, rot: it.rot === 1 ? 0 : 1 };
  const p = placementProblem(L, turned, id);
  return p ? no(`It cannot turn here: ${p.charAt(0).toLowerCase()}${p.slice(1)}`) : ok({ ...L, items: L.items.map((i) => (i.id === id ? turned : i)) });
}

export function removeItem(L: Layout, id: string): Result {
  if (!L.items.some((i) => i.id === id)) return no("That item is no longer there.");
  const seats = Object.fromEntries(Object.entries(L.seats).filter(([, d]) => d !== id));
  return ok({ ...L, items: L.items.filter((i) => i.id !== id), seats });
}

export function setItemColor(L: Layout, id: string, color: number): Result {
  const it = L.items.find((i) => i.id === id);
  const n = it ? itemDef(it.kind)?.colors?.length ?? 0 : 0;
  if (!it || color < 0 || color >= n) return no("That colour is not available for this item.");
  return ok({ ...L, items: L.items.map((i) => (i.id === id ? { ...i, color } : i)) });
}

export function setItemText(L: Layout, id: string, text: string): Result {
  const it = L.items.find((i) => i.id === id);
  if (!it || !itemDef(it.kind)?.text) return no("Only signs have text.");
  const t = text.replace(/\s+/g, " ").slice(0, 24);
  return ok({ ...L, items: L.items.map((i) => (i.id === id ? { ...i, text: t } : i)) });
}

// ---------- floors and walls ----------

export function paintFloor(L: Layout, tiles: { x: number; y: number }[], material: string): Result {
  if (!FLOOR_IDS.has(material)) return no("Unknown floor.");
  const floor = [...L.floor];
  for (const t of tiles) if (t.x >= 0 && t.y >= 0 && t.x < L.cols && t.y < L.rows) floor[t.y * L.cols + t.x] = material;
  return ok({ ...L, floor });
}

/** Repaints the connected patch of the same floor, like a paint bucket. */
export function fillFloor(L: Layout, x: number, y: number, material: string): Result {
  if (!FLOOR_IDS.has(material)) return no("Unknown floor.");
  if (x < 0 || y < 0 || x >= L.cols || y >= L.rows) return no("That is outside the room.");
  const from = L.floor[y * L.cols + x];
  if (from === material) return ok(L);
  const floor = [...L.floor];
  const q = [[x, y]];
  while (q.length) {
    const [cx, cy] = q.pop()!;
    if (cx < 0 || cy < 0 || cx >= L.cols || cy >= L.rows) continue;
    const k = cy * L.cols + cx;
    if (floor[k] !== from) continue;
    floor[k] = material;
    q.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }
  return ok({ ...L, floor });
}

export function paintWall(L: Layout, wall: WallSide, at: number[] | "all", style: string): Result {
  if (!WALL_IDS.has(style)) return no("Unknown wall style.");
  const key = wall === "left" ? "wallLeft" : "wallRight";
  const segs = [...L[key]];
  const which = at === "all" ? segs.map((_, i) => i) : at;
  for (const i of which) if (i >= 0 && i < segs.length) segs[i] = style;
  return ok({ ...L, [key]: segs });
}

export function placeWallItem(L: Layout, kind: string, wall: WallSide, at: number): Result {
  if (!wallItemDef(kind)) return no("Unknown wall item.");
  const it: WallItem = { id: newId(L, `w-${kind}`), kind, wall, at };
  const p = wallPlacementProblem(L, it);
  return p ? no(p) : ok({ ...L, wallItems: [...L.wallItems, it] }, it.id);
}

export function moveWallItem(L: Layout, id: string, wall: WallSide, at: number): Result {
  const it = L.wallItems.find((i) => i.id === id);
  if (!it) return no("That item is no longer there.");
  const moved = { ...it, wall, at };
  const p = wallPlacementProblem(L, moved, id);
  return p ? no(p) : ok({ ...L, wallItems: L.wallItems.map((i) => (i.id === id ? moved : i)) });
}

export function removeWallItem(L: Layout, id: string): Result {
  if (!L.wallItems.some((i) => i.id === id)) return no("That item is no longer there.");
  return ok({ ...L, wallItems: L.wallItems.filter((i) => i.id !== id) });
}

export function setWallItemColor(L: Layout, id: string, color: number): Result {
  const it = L.wallItems.find((i) => i.id === id);
  const n = it ? wallItemDef(it.kind)?.colors?.length ?? 0 : 0;
  if (!it || color < 0 || color >= n) return no("That colour is not available for this item.");
  return ok({ ...L, wallItems: L.wallItems.map((i) => (i.id === id ? { ...i, color } : i)) });
}

// ---------- who sits where ----------

/** Gives a desk to an agent (or you). Whoever sat there before loses it. Pass null to clear their seat. */
export function assignSeat(L: Layout, who: string, deskId: string | null): Result {
  const seats = { ...L.seats };
  if (deskId == null) {
    delete seats[who];
    return ok({ ...L, seats });
  }
  const desk = L.items.find((i) => i.id === deskId);
  if (!desk || !itemDef(desk.kind)?.desk) return no("Pick a desk.");
  for (const [k, v] of Object.entries(seats)) if (v === deskId) delete seats[k];
  seats[who] = deskId;
  return ok({ ...L, seats });
}

// ---------- pets ----------

export function addPet(L: Layout, kind: PetKind, name?: string): Result {
  if (L.pets.length >= 12) return no("That is a lot of pets already (12 is the most).");
  const n = L.pets.filter((p) => p.kind === kind).length + 1;
  const label = (name ?? "").trim().slice(0, 20) || `${PET_LABEL[kind]} ${n}`;
  const id = newId(L, `pet-${kind}`);
  return ok({ ...L, pets: [...L.pets, { id, kind, name: label }] }, id);
}

export function renamePet(L: Layout, id: string, name: string): Result {
  const t = name.replace(/\s+/g, " ").trim().slice(0, 20);
  if (!t) return no("Give the pet a name.");
  if (!L.pets.some((p) => p.id === id)) return no("That pet is no longer here.");
  return ok({ ...L, pets: L.pets.map((p) => (p.id === id ? { ...p, name: t } : p)) });
}

export function removePet(L: Layout, id: string): Result {
  if (!L.pets.some((p) => p.id === id)) return no("That pet is no longer here.");
  return ok({ ...L, pets: L.pets.filter((p) => p.id !== id) });
}

// ---------- room size ----------

/** Makes the room bigger or smaller. New floor copies the nearest edge. Refuses if furniture would end up outside. */
export function resizeRoom(L: Layout, cols: number, rows: number): Result {
  if (cols < MIN_SIZE || rows < MIN_SIZE || cols > MAX_SIZE || rows > MAX_SIZE) return no(`The room can be ${MIN_SIZE} to ${MAX_SIZE} tiles each way.`);
  for (const it of L.items) {
    const f = footprint(it);
    if (f.x + f.w > cols || f.y + f.d > rows) return no(`Move the ${itemDef(it.kind)?.label.toLowerCase() ?? "item"} first: it would end up outside.`);
  }
  for (const it of L.wallItems) {
    const span = wallItemDef(it.kind)?.span ?? 1;
    if (it.at + span > (it.wall === "left" ? rows : cols)) return no(`Move the ${wallItemDef(it.kind)?.label.toLowerCase() ?? "wall item"} first: it would end up off the wall.`);
  }
  const floor: string[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) floor.push(L.floor[Math.min(y, L.rows - 1) * L.cols + Math.min(x, L.cols - 1)]);
  }
  const grow = (segs: string[], n: number) => Array.from({ length: n }, (_, i) => segs[Math.min(i, segs.length - 1)]);
  const next: Layout = { ...L, cols, rows, floor, wallLeft: grow(L.wallLeft, rows), wallRight: grow(L.wallRight, cols) };
  // A seat or use-spot pushed outside the new edge means the item no longer works there.
  for (const it of next.items) {
    const p = placementProblem(next, it, it.id);
    if (p) return no(`The ${itemDef(it.kind)?.label.toLowerCase() ?? "item"} would not work at the new size: ${p.charAt(0).toLowerCase()}${p.slice(1)}`);
  }
  return ok(next);
}

export const wallSegments = (L: Layout, wall: WallSide) => wallLength(L, wall);
