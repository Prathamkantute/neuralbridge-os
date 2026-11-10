/**
 * The studio layout: room size, floors, walls, furniture, who sits where, and the pets.
 * Saved per person. Pure functions, unit-tested.
 */
import { z } from "zod";
import { FLOOR_IDS, ITEMS, itemDef, PET_KINDS, WALL_IDS, wallItemDef, type ItemDef, type PetKind, type SeatDef } from "./catalog";

export type FloorItem = { id: string; kind: string; x: number; y: number; rot: 0 | 1; color?: number; text?: string };
export type WallSide = "left" | "right";
export type WallItem = { id: string; kind: string; wall: WallSide; at: number; color?: number };
export type Pet = { id: string; kind: PetKind; name: string };

export type Layout = {
  version: 1;
  cols: number;
  rows: number;
  /** Floor material per tile, row by row (index y * cols + x). */
  floor: string[];
  /** Wall style per segment: left wall has one per row, right wall one per column. */
  wallLeft: string[];
  wallRight: string[];
  items: FloorItem[];
  wallItems: WallItem[];
  /** Who sits at which desk: agent name (or "you") -> desk item id. */
  seats: Record<string, string>;
  pets: Pet[];
};

export const MIN_SIZE = 10;
export const MAX_SIZE = 40;
export const YOU = "you";

// ---------- geometry ----------

export type Rect = { x: number; y: number; w: number; d: number };

export function footprint(item: Pick<FloorItem, "x" | "y" | "rot" | "kind">): Rect {
  const def = itemDef(item.kind);
  const w = def?.w ?? 1;
  const d = def?.d ?? 1;
  return item.rot === 1 ? { x: item.x, y: item.y, w: d, d: w } : { x: item.x, y: item.y, w, d };
}

/** A point given for rotation 0, moved to where it is for this item. Rotation 1 is the mirror image. */
export function local(item: Pick<FloorItem, "x" | "y" | "rot">, u: number, v: number): { x: number; y: number } {
  return item.rot === 1 ? { x: item.x + v, y: item.y + u } : { x: item.x + u, y: item.y + v };
}

/** Which way someone faces when seated at this item. Rotation 0 faces down-left on screen, rotation 1 down-right. */
export const facingOf = (item: Pick<FloorItem, "rot">): "left" | "right" => (item.rot === 1 ? "right" : "left");

export type Seat = { pos: { x: number; y: number }; access: { x: number; y: number }; facing: "left" | "right"; itemId: string };

function seatOf(item: FloorItem, s: SeatDef): Seat {
  return { pos: local(item, s.pos[0], s.pos[1]), access: local(item, s.access[0], s.access[1]), facing: facingOf(item), itemId: item.id };
}

export function deskSeat(item: FloorItem): Seat | null {
  const def = itemDef(item.kind);
  return def?.desk ? seatOf(item, def.desk) : null;
}

export function loungeSeats(item: FloorItem): Seat[] {
  return (itemDef(item.kind)?.seats ?? []).map((s) => seatOf(item, s));
}

/** The tile in front of a coffee machine, water cooler and so on. */
export function useSpot(item: FloorItem): { x: number; y: number } | null {
  const s = itemDef(item.kind)?.spot;
  return s ? local(item, s[0], s[1]) : null;
}

const inside = (L: Pick<Layout, "cols" | "rows">, x: number, y: number) => x >= 0 && y >= 0 && x < L.cols && y < L.rows;

/** Tiles nobody can walk on. */
export function blockedGrid(L: Layout, ignoreId?: string): Uint8Array {
  const g = new Uint8Array(L.cols * L.rows);
  for (const it of L.items) {
    if (it.id === ignoreId) continue;
    const def = itemDef(it.kind);
    if (!def?.blocks) continue;
    const f = footprint(it);
    for (let x = f.x; x < f.x + f.w; x++) for (let y = f.y; y < f.y + f.d; y++) if (inside(L, x, y)) g[y * L.cols + x] = 1;
  }
  return g;
}

/** Why an item cannot go here, or null if it can. Seats and use-spots must stay reachable. */
export function placementProblem(L: Layout, item: FloorItem, ignoreId?: string): string | null {
  const def = itemDef(item.kind);
  if (!def) return "Unknown item.";
  const f = footprint(item);
  if (f.x < 0 || f.y < 0 || f.x + f.w > L.cols || f.y + f.d > L.rows) return "It does not fit inside the room there.";
  const others = L.items.filter((o) => o.id !== ignoreId && o.id !== item.id);
  // Flat items (rugs) may lie under anything; everything else needs its own floor.
  if (!def.flat) {
    for (const o of others) {
      const od = itemDef(o.kind);
      if (!od || od.flat) continue;
      const g = footprint(o);
      if (f.x < g.x + g.w && g.x < f.x + f.w && f.y < g.y + g.d && g.y < f.y + f.d) return `It overlaps the ${od.label.toLowerCase()}.`;
    }
  }
  if (def.blocks) {
    // Must not stand on the spot where someone sits or stands to use something.
    for (const o of others) {
      for (const t of accessTiles(o)) {
        if (t.x >= f.x && t.x < f.x + f.w && t.y >= f.y && t.y < f.y + f.d) return `It would block the ${itemDef(o.kind)?.label.toLowerCase() ?? "item"}.`;
      }
    }
  }
  // Its own seats and spots must be on free floor inside the room.
  const blocked = blockedGrid({ ...L, items: others });
  for (const t of accessTiles(item)) {
    if (!inside(L, t.x, t.y)) return "Its seat would be outside the room.";
    if (blocked[t.y * L.cols + t.x]) return "Its seat would be blocked by other furniture.";
  }
  return null;
}

function accessTiles(item: FloorItem): { x: number; y: number }[] {
  const def = itemDef(item.kind);
  if (!def) return [];
  const out: { x: number; y: number }[] = [];
  if (def.desk) out.push(local(item, def.desk.access[0], def.desk.access[1]));
  for (const s of def.seats ?? []) out.push(local(item, s.access[0], s.access[1]));
  if (def.spot) out.push(local(item, def.spot[0], def.spot[1]));
  return out;
}

export function wallLength(L: Pick<Layout, "cols" | "rows">, wall: WallSide): number {
  return wall === "left" ? L.rows : L.cols;
}

export function wallPlacementProblem(L: Layout, it: WallItem, ignoreId?: string): string | null {
  const def = wallItemDef(it.kind);
  if (!def) return "Unknown wall item.";
  if (it.at < 0 || it.at + def.span > wallLength(L, it.wall)) return "It does not fit on that wall there.";
  for (const o of L.wallItems) {
    if (o.id === ignoreId || o.id === it.id || o.wall !== it.wall) continue;
    const od = wallItemDef(o.kind);
    if (!od) continue;
    if (it.at < o.at + od.span && o.at < it.at + def.span) return `It overlaps the ${od.label.toLowerCase()}.`;
  }
  return null;
}

// ---------- who sits where ----------

/**
 * Seats for everyone on screen. Saved choices come first; anyone without a desk gets the next free one,
 * so a newly added agent always has somewhere to work. Nothing here is saved until the person saves.
 */
export function resolveSeats(L: Layout, agents: string[]): Map<string, Seat> {
  const desks = L.items.filter((i) => itemDef(i.kind)?.desk);
  const byId = new Map(desks.map((d) => [d.id, d]));
  const taken = new Set<string>();
  const out = new Map<string, Seat>();
  const people = [YOU, ...agents.filter((a) => a !== YOU)];
  for (const p of people) {
    const id = L.seats[p];
    const desk = id ? byId.get(id) : undefined;
    if (desk && !taken.has(desk.id)) {
      taken.add(desk.id);
      out.set(p, deskSeat(desk)!);
    }
  }
  for (const p of people) {
    if (out.has(p)) continue;
    const pref = p === YOU ? desks.filter((d) => d.kind === "boss_desk") : desks.filter((d) => d.kind !== "boss_desk");
    const free = [...pref, ...desks].find((d) => !taken.has(d.id));
    if (!free) continue;
    taken.add(free.id);
    out.set(p, deskSeat(free)!);
  }
  return out;
}

// ---------- validation ----------

const ID = z.string().regex(/^[a-z0-9_-]{1,40}$/);
const LayoutSchema = z.object({
  version: z.literal(1),
  cols: z.number().int().min(MIN_SIZE).max(MAX_SIZE),
  rows: z.number().int().min(MIN_SIZE).max(MAX_SIZE),
  floor: z.array(z.string()),
  wallLeft: z.array(z.string()),
  wallRight: z.array(z.string()),
  items: z.array(z.object({ id: ID, kind: z.string(), x: z.number().int(), y: z.number().int(), rot: z.union([z.literal(0), z.literal(1)]), color: z.number().int().min(0).optional(), text: z.string().max(24).optional() })).max(400),
  wallItems: z.array(z.object({ id: ID, kind: z.string(), wall: z.enum(["left", "right"]), at: z.number().int(), color: z.number().int().min(0).optional() })).max(120),
  seats: z.record(z.string().regex(/^[a-z][a-z0-9_-]{0,40}$/), ID),
  pets: z.array(z.object({ id: ID, kind: z.enum(PET_KINDS), name: z.string().trim().min(1).max(20) })).max(12),
});

/** Checks a layout from the browser before it is saved. Returns the layout or a plain-English reason. */
export function parseLayout(raw: unknown): { ok: true; layout: Layout } | { ok: false; error: string } {
  const r = LayoutSchema.safeParse(raw);
  if (!r.success) return { ok: false, error: "The layout is not in the expected shape." };
  const L = r.data as Layout;
  if (L.floor.length !== L.cols * L.rows || L.floor.some((f) => !FLOOR_IDS.has(f))) return { ok: false, error: "The floor does not match the room size." };
  if (L.wallLeft.length !== L.rows || L.wallRight.length !== L.cols || [...L.wallLeft, ...L.wallRight].some((w) => !WALL_IDS.has(w))) return { ok: false, error: "The walls do not match the room size." };
  const ids = new Set<string>();
  for (const it of L.items) {
    const def = itemDef(it.kind);
    if (!def) return { ok: false, error: `Unknown item "${it.kind}".` };
    if (ids.has(it.id)) return { ok: false, error: "Two items share an id." };
    ids.add(it.id);
    if (it.color != null && it.color >= (def.colors?.length ?? 0)) return { ok: false, error: `Unknown colour on ${def.label}.` };
    const f = footprint(it);
    if (f.x < 0 || f.y < 0 || f.x + f.w > L.cols || f.y + f.d > L.rows) return { ok: false, error: `${def.label} is outside the room.` };
  }
  for (const it of L.wallItems) {
    if (ids.has(it.id)) return { ok: false, error: "Two items share an id." };
    ids.add(it.id);
    const p = wallPlacementProblem(L, it);
    if (p) return { ok: false, error: p };
  }
  const desks = new Set(L.items.filter((i) => itemDef(i.kind)?.desk).map((i) => i.id));
  const used = new Set<string>();
  for (const [who, id] of Object.entries(L.seats)) {
    if (!desks.has(id)) return { ok: false, error: `${who} is given a seat that is not a desk.` };
    if (used.has(id)) return { ok: false, error: "Two people are given the same desk." };
    used.add(id);
  }
  const petIds = new Set<string>();
  for (const p of L.pets) {
    if (petIds.has(p.id)) return { ok: false, error: "Two pets share an id." };
    petIds.add(p.id);
  }
  return { ok: true, layout: L };
}

// ---------- the HQ lobby (floor 1) ----------

/**
 * The starting lobby: branded walls, reception counters with the delivery team behind them, a waiting area,
 * the lift corner and the entrance. Same studio artwork as every floor; only the arrangement differs.
 */
export function lobbyLayout(agents: string[]): Layout {
  const cols = 24;
  const rows = 18;
  const floor = new Array<string>(cols * rows).fill("tile_check");
  const paint = (x0: number, y0: number, x1: number, y1: number, m: string) => {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) floor[y * cols + x] = m;
  };
  paint(6, 0, 17, 7, "oak");
  paint(0, 9, 8, 17, "carpet_indigo");
  paint(18, 0, 23, 7, "concrete");
  paint(10, 13, 14, 17, "concrete");

  const wallRight = Array.from({ length: cols }, (_, x) => (x >= 18 ? "panel" : x >= 6 ? "navy" : "cream"));
  const wallLeft = Array.from({ length: rows }, (_, y) => (y <= 8 ? "cream" : "sky"));

  const d: Draft = { items: [], wallItems: [], seats: {} };
  let n = 0;
  const add = (kind: string, x: number, y: number, extra: Partial<FloorItem> = {}) => {
    const id = `${kind.replace(/_/g, "-")}-${++n}`;
    d.items.push({ id, kind, x, y, rot: 0, ...extra });
    return id;
  };
  const wall = (kind: string, side: WallSide, at: number, color?: number) => d.wallItems.push({ id: `w-${kind.replace(/_/g, "-")}-${++n}`, kind, wall: side, at, ...(color != null ? { color } : {}) });

  // Branded walls
  wall("window_wide", "right", 2);
  wall("logo", "right", 8);
  wall("clock", "right", 11);
  wall("logo", "right", 13);
  wall("noticeboard", "right", 16);
  wall("window", "right", 21);
  wall("art", "left", 2, 1);
  wall("window_wide", "left", 5);
  wall("window", "left", 10);
  wall("art", "left", 13, 2);
  wall("wall_shelf", "left", 15);

  // Reception: the delivery team works behind the counters
  const deskSlots: [number, number][] = [[8, 2], [11, 2], [14, 2], [8, 4], [11, 4], [14, 4]];
  const desks = deskSlots.map(([x, y]) => add("desk", x, y, { color: 2 }));
  for (const x of [8, 10, 12, 14]) add("counter", x, 6);
  add("plant_round", 7, 6);
  add("plant_tall", 16, 1);
  add("sign", 16, 6, { text: "Reception", color: 1 });

  // Lift corner
  for (const y of [0, 1, 2, 3]) add("divider", 18, y);
  add("sign", 20, 4, { text: "Lift", color: 0 });
  add("plant_tall", 23, 0);
  add("water", 22, 5);

  // Waiting area, coffee and the pets
  add("bamboo", 0, 1);
  add("coffee", 0, 4);
  add("counter", 1, 6);
  add("fish_tank", 0, 9);
  add("sofa", 2, 10, { color: 3 });
  add("rug", 2, 12, { color: 1 });
  add("coffee_table", 2, 13);
  add("armchair", 5, 12, { color: 4 });
  add("lamp", 5, 10);
  add("sofa", 2, 15, { color: 3 });
  add("plant_tall", 0, 16);
  add("jaguar_bed", 5, 16);
  add("hamster_home", 6, 14);
  add("pet_bowl", 7, 16);
  add("sign", 7, 9, { text: "Waiting area", color: 4 });

  // Entrance and a table for client visits
  add("planter", 8, 15);
  add("planter", 15, 15);
  add("sign", 12, 11, { text: "Welcome to NeuralBridge", color: 1 });
  add("meeting_table", 16, 11);
  add("flowers", 18, 11);
  add("plant_round", 15, 9);

  // Your desk when you are down here
  const yourDesk = add("boss_desk", 19, 14, { color: 2 });
  add("sign", 22, 13, { text: "CEO desk", color: 3 });
  add("lamp", 23, 16);

  d.seats[YOU] = yourDesk;
  agents.filter((a) => a !== YOU).forEach((a, i) => {
    if (desks[i]) d.seats[a] = desks[i];
  });

  return {
    version: 1, cols, rows, floor, wallLeft, wallRight, items: d.items, wallItems: d.wallItems, seats: d.seats,
    pets: [
      { id: "pet-jaguar", kind: "jaguar", name: "Sheru" },
      { id: "pet-panda", kind: "panda", name: "Momo" },
      { id: "pet-hamster", kind: "hamster", name: "Laddoo" },
    ],
  };
}

// ---------- the starting office ----------

type Draft = { items: FloorItem[]; wallItems: WallItem[]; seats: Record<string, string> };

/**
 * The office everyone starts with. Five areas: 1 Plan, 2 Work, 3 Check, the lounge (pets live here) and your office.
 * Every agent gets a desk; extra agents get extra desks.
 */
/**
 * The starting office. With opts (an HQ floor): the floor name goes on the work-area sign and the floor's
 * manager gets the planning desk.
 */
export function defaultLayout(agents: string[], opts: { title?: string; planner?: string; boardroom?: boolean } = {}): Layout {
  const cols = 24;
  const rows = 18;
  const floor = new Array<string>(cols * rows).fill("tile_white");
  const paint = (x0: number, y0: number, x1: number, y1: number, m: string) => {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) floor[y * cols + x] = m;
  };
  paint(0, 0, 6, 7, "carpet_indigo");
  paint(7, 0, 16, 7, "oak");
  paint(17, 0, 23, 7, opts.boardroom ? "carpet_indigo" : "carpet_sage");
  paint(0, 10, 8, 17, "walnut");
  paint(15, 10, 23, 17, "carpet_butter");

  const wallRight = Array.from({ length: cols }, (_, x) => (x <= 6 ? "sky" : x <= 16 ? "cream" : "sage"));
  const wallLeft = Array.from({ length: rows }, (_, y) => (y <= 7 ? "sky" : "panel"));

  const d: Draft = { items: [], wallItems: [], seats: {} };
  let n = 0;
  const add = (kind: string, x: number, y: number, extra: Partial<FloorItem> = {}) => {
    const id = `${kind.replace(/_/g, "-")}-${++n}`;
    d.items.push({ id, kind, x, y, rot: 0, ...extra });
    return id;
  };
  const wall = (kind: string, side: WallSide, at: number, color?: number) => d.wallItems.push({ id: `w-${kind.replace(/_/g, "-")}-${++n}`, kind, wall: side, at, ...(color != null ? { color } : {}) });

  // Walls
  wall("plan_board", "right", 1);
  wall("window", "right", 6);
  wall("window_wide", "right", 8);
  wall("logo", "right", 11);
  wall("window_wide", "right", 14);
  wall("clock", "right", 17);
  wall("noticeboard", "right", 21);
  wall("art", "left", 2, 1);
  wall("window", "left", 5);
  wall("window_wide", "left", 9);
  wall("art", "left", 12, 2);
  wall("wall_shelf", "left", 14);
  wall("window", "left", 16);

  // 1 Plan
  const planDesk = add("desk", 2, 3, { color: 1 });
  add("bookshelf", 3, 0);
  add("plant_tall", 0, 0);
  add("meeting_table", 3, 5);
  add("plant_round", 0, 7);
  add("sign", 6, 6, { text: "1 Plan", color: 0 });

  // 2 Work
  const workSlots: [number, number][] = [[8, 2], [11, 2], [14, 2], [8, 6], [11, 6], [14, 6]];
  const workDesks = workSlots.map(([x, y]) => add("desk", x, y));
  add("printer", 7, 0);
  add("water", 16, 0);
  add("plant_round", 16, 4);
  add("plant_tall", 7, 7);
  add("sign", 10, 7, { text: (opts.title ?? "2 Work").slice(0, 24), color: 1 });

  // 3 Check, or on the executive floor the boardroom: one long table where the team meets.
  if (opts.boardroom) {
    add("meeting_table", 19, 1);
    add("meeting_table", 19, 3);
    add("meeting_table", 19, 5);
    add("whiteboard", 22, 0);
    add("plant_tall", 17, 0);
    add("plant_tall", 23, 7);
    add("sign", 17, 7, { text: "Boardroom", color: 0 });
  }
  if (!opts.boardroom) add("register_shelf", 18, 0);
  const checkSlots: [number, number][] = [[19, 3], [19, 6], [22, 3]];
  const checkDesks: string[] = [];
  if (!opts.boardroom) {
    add("cabinet", 23, 6);
    add("plant_tall", 23, 0);
    add("sign", 17, 7, { text: "3 Check", color: 2 });
  }

  // Lounge
  add("counter", 0, 9, { rot: 1 });
  add("coffee", 0, 11, { rot: 1 });
  add("fridge", 0, 12, { rot: 1 });
  add("rug", 2, 12, { color: 0 });
  add("sofa", 2, 12, { color: 1 });
  add("coffee_table", 2, 14);
  add("armchair", 5, 12, { color: 4 });
  add("lamp", 1, 14);
  add("fish_tank", 6, 10);
  add("beanbag", 6, 15, { color: 6 });
  add("jaguar_bed", 4, 16);
  add("bamboo", 0, 16);
  add("hamster_home", 1, 17);
  add("pet_bowl", 6, 17);
  add("flowers", 8, 17);
  add("sign", 9, 11, { text: "Lounge", color: 4 });

  // Your office
  const yourDesk = add("boss_desk", 18, 13, { color: 2 });
  add("plant_tall", 15, 10);
  add("lamp", 22, 12, { color: 1 });
  add("bookshelf", 23, 14, { rot: 1, color: 2 });
  add("armchair", 20, 16, { color: 5 });
  add("plant_round", 23, 17);
  add("flowers", 15, 17);
  add("sign", 16, 12, { text: "4 Your office", color: 3 });

  // Desks for everyone.
  d.seats[YOU] = yourDesk;
  const planner = opts.planner && agents.includes(opts.planner) ? opts.planner : agents.includes("orchestrator") ? "orchestrator" : null;
  if (planner) d.seats[planner] = planDesk;
  const order = ["drafter", "researcher", "coder"];
  const workers = agents.filter((a) => a !== planner && a !== YOU && !a.includes("checker")).sort((a, b) => rank(order, a) - rank(order, b));
  const checkers = agents.filter((a) => a.includes("checker")).sort((a, b) => rank(["checker", "cross_checker"], a) - rank(["checker", "cross_checker"], b));
  const extraWork: [number, number][] = [[10, 10], [10, 14], [12, 17]];
  workers.forEach((a, i) => {
    let id = workDesks[i];
    if (!id) {
      const slot = extraWork[i - workDesks.length];
      if (!slot) return;
      id = add("desk", slot[0], slot[1]);
    }
    d.seats[a] = id;
  });
  // The boardroom has no check desks; anyone who would sit there gets an extra work desk instead.
  if (opts.boardroom) checkers.splice(0).forEach((a) => workers.push(a));
  workers.forEach((a, i) => {
    if (d.seats[a]) return;
    let id = workDesks[i];
    if (!id) {
      const slot = extraWork[i - workDesks.length];
      if (!slot) return;
      id = add("desk", slot[0], slot[1]);
    }
    d.seats[a] = id;
  });
  checkers.forEach((a, i) => {
    const slot = checkSlots[i];
    if (!slot) return;
    const id = add("desk", slot[0], slot[1], { color: 3 });
    checkDesks.push(id);
    d.seats[a] = id;
  });
  if (!checkDesks.length && !opts.boardroom) add("desk", checkSlots[0][0], checkSlots[0][1], { color: 3 });

  return {
    version: 1,
    cols,
    rows,
    floor,
    wallLeft,
    wallRight,
    items: d.items,
    wallItems: d.wallItems,
    seats: d.seats,
    pets: [
      { id: "pet-jaguar", kind: "jaguar", name: "Sheru" },
      { id: "pet-panda", kind: "panda", name: "Momo" },
      { id: "pet-hamster", kind: "hamster", name: "Laddoo" },
    ],
  };
}

const rank = (order: string[], a: string) => (order.includes(a) ? order.indexOf(a) : order.length);

/** Every item kind, for the editor palette. */
export const PLACEABLE: ItemDef[] = ITEMS;
