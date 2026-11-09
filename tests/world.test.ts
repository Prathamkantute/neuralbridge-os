import { describe, expect, it } from "vitest";
import { ITEMS, itemDef } from "../src/lib/world/catalog";
import * as ed from "../src/lib/world/editor";
import { fitCamera, roomBounds, toScreen, toTile, viewToWorld, worldToView, zoomAt } from "../src/lib/world/iso";
import { blockedGrid, defaultLayout, deskSeat, footprint, parseLayout, placementProblem, resolveSeats, type Layout } from "../src/lib/world/layout";
import { findPath, reachableTiles } from "../src/lib/world/path";

const TEAM = ["orchestrator", "drafter", "checker", "cross_checker", "researcher", "coder", "local_helper", "quick_helper"];
const must = (r: ed.Result): Layout => {
  if (!r.ok) throw new Error(r.error);
  return r.layout;
};

describe("isometric maths", () => {
  it("turns screen points back into the same tile", () => {
    for (const [x, y] of [[0, 0], [3.5, 7.25], [23, 17]]) {
      const s = toScreen(x, y);
      const t = toTile(s.x, s.y);
      expect(t.x).toBeCloseTo(x);
      expect(t.y).toBeCloseTo(y);
    }
  });
  it("fits the whole room on screen and zooms around the cursor", () => {
    const cam = fitCamera(24, 18, 1400, 900);
    const b = roomBounds(24, 18);
    for (const p of [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }]) {
      const v = worldToView(p, cam, 1400, 900);
      expect(v.x).toBeGreaterThanOrEqual(0);
      expect(v.x).toBeLessThanOrEqual(1400);
      expect(v.y).toBeGreaterThanOrEqual(0);
      expect(v.y).toBeLessThanOrEqual(900);
    }
    const at = { x: 300, y: 200 };
    const before = viewToWorld(at, cam, 1400, 900);
    const after = viewToWorld(at, zoomAt(cam, 1.5, at, 1400, 900), 1400, 900);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });
});

describe("the starting office", () => {
  const L = defaultLayout(TEAM);
  it("is a valid layout, and every piece of furniture is placed legally", () => {
    expect(parseLayout(JSON.parse(JSON.stringify(L))).ok).toBe(true);
    for (const it of L.items) expect(placementProblem(L, it, it.id), it.id).toBeNull();
    expect(L.pets.map((p) => p.kind).sort()).toEqual(["hamster", "jaguar", "panda"]);
  });
  it("gives every agent and you a desk, and every desk can be walked to", () => {
    const seats = resolveSeats(L, TEAM);
    for (const a of [...TEAM, "you"]) expect(seats.get(a), a).toBeDefined();
    expect(L.items.find((i) => i.id === L.seats.you)?.kind).toBe("boss_desk");
    const blocked = blockedGrid(L);
    const start = seats.get("you")!.access;
    const reach = new Set(reachableTiles(blocked, L.cols, L.rows, start).map((t) => `${t.x},${t.y}`));
    for (const [who, s] of seats) expect(reach.has(`${s.access.x},${s.access.y}`), who).toBe(true);
  });
  it("finds a desk for an agent added later", () => {
    const seats = resolveSeats(L, [...TEAM, "tally_specialist"]);
    expect(seats.get("tally_specialist")).toBeDefined();
    const big = defaultLayout([...TEAM, "a1", "a2", "a3"]);
    expect(Object.keys(big.seats)).toEqual(expect.arrayContaining(["a1", "a2"]));
  });
});

describe("walking", () => {
  it("goes around furniture and never cuts a corner", () => {
    const cols = 6;
    const rows = 6;
    const blocked = new Uint8Array(cols * rows);
    for (let y = 0; y < 5; y++) blocked[y * cols + 2] = 1; // a wall with a gap at the bottom
    const p = findPath(blocked, cols, rows, { x: 0, y: 0 }, { x: 4, y: 0 })!;
    expect(p[0]).toEqual({ x: 0, y: 0 });
    expect(p.at(-1)).toEqual({ x: 4, y: 0 });
    for (const t of p) expect(blocked[t.y * cols + t.x]).toBe(0);
    for (let i = 1; i < p.length; i++) {
      const dx = p[i].x - p[i - 1].x;
      const dy = p[i].y - p[i - 1].y;
      if (dx && dy) {
        expect(blocked[p[i - 1].y * cols + p[i].x]).toBe(0);
        expect(blocked[p[i].y * cols + p[i - 1].x]).toBe(0);
      }
    }
  });
  it("says so when there is no way through", () => {
    const blocked = new Uint8Array(9);
    blocked[1] = blocked[4] = blocked[7] = 1;
    expect(findPath(blocked, 3, 3, { x: 0, y: 0 }, { x: 2, y: 2 })).toBeNull();
  });
});

describe("editing the studio", () => {
  const base = defaultLayout(TEAM);
  it("places, moves, turns and removes furniture, refusing overlaps", () => {
    let L = base;
    const r = ed.placeItem(L, "plant_round", 12, 12);
    expect(r.ok).toBe(true);
    L = must(r);
    const id = (r as { id: string }).id;
    expect(ed.moveItem(L, id, 2, 3).ok).toBe(false); // on the plan desk
    L = must(ed.moveItem(L, id, 13, 12));
    expect(L.items.find((i) => i.id === id)).toMatchObject({ x: 13, y: 12 });
    const desk = L.seats.drafter;
    const turned = ed.rotateItem(L, desk);
    if (turned.ok) expect(footprint(turned.layout.items.find((i) => i.id === desk)!).w).toBe(1);
    L = must(ed.removeItem(L, desk));
    expect(L.seats.drafter).toBeUndefined();
    expect(ed.placeItem(L, "sofa", 23, 3).ok).toBe(false); // would stick out of the room
  });
  it("does not let furniture block a seat", () => {
    const L = base;
    const s = deskSeat(L.items.find((i) => i.id === L.seats.drafter)!)!;
    expect(ed.placeItem(L, "plant_round", s.access.x, s.access.y).ok).toBe(false);
    expect(ed.placeItem(L, "rug_round", s.access.x, s.access.y).ok).toBe(true); // rugs may go anywhere
  });
  it("paints floors and walls", () => {
    let L = must(ed.paintFloor(base, [{ x: 0, y: 0 }], "grass"));
    expect(L.floor[0]).toBe("grass");
    L = must(ed.fillFloor(base, 2, 2, "tile_check"));
    expect(L.floor.filter((f) => f === "tile_check").length).toBe(7 * 8);
    L = must(ed.paintWall(base, "right", "all", "brick"));
    expect(new Set(L.wallRight)).toEqual(new Set(["brick"]));
    expect(ed.paintWall(base, "left", [0], "lava").ok).toBe(false);
    expect(ed.placeWallItem(base, "clock", "right", 17).ok).toBe(false); // clock already there
    expect(ed.placeWallItem(base, "clock", "right", 19).ok).toBe(true);
  });
  it("gives desks to people, one person per desk", () => {
    const deskOfCoder = base.seats.coder;
    const L = must(ed.assignSeat(base, "drafter", deskOfCoder));
    expect(L.seats.drafter).toBe(deskOfCoder);
    expect(L.seats.coder).toBeUndefined();
    expect(ed.assignSeat(base, "drafter", base.items.find((i) => i.kind === "sofa")!.id).ok).toBe(false);
  });
  it("adds, renames and removes pets", () => {
    let r = ed.addPet(base, "jaguar");
    let L = must(r);
    const id = (r as { id: string }).id;
    expect(L.pets.find((p) => p.id === id)?.name).toBe("Jaguar 2");
    L = must(ed.renamePet(L, id, "  Raja  "));
    expect(L.pets.find((p) => p.id === id)?.name).toBe("Raja");
    expect(ed.renamePet(L, id, "   ").ok).toBe(false);
    L = must(ed.removePet(L, id));
    expect(L.pets).toHaveLength(3);
    r = ed.addPet({ ...L, pets: Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, kind: "panda" as const, name: "x" })) }, "panda");
    expect(r.ok).toBe(false);
  });
  it("resizes the room only when everything still fits", () => {
    expect(ed.resizeRoom(base, 12, 12).ok).toBe(false);
    const L = must(ed.resizeRoom(base, 28, 20));
    expect(L.floor).toHaveLength(28 * 20);
    expect(L.wallRight).toHaveLength(28);
    expect(parseLayout(L).ok).toBe(true);
    expect(ed.resizeRoom(base, 5, 50).ok).toBe(false);
  });
  it("refuses a broken layout from the browser", () => {
    expect(parseLayout({ ...base, floor: base.floor.slice(1) }).ok).toBe(false);
    expect(parseLayout({ ...base, items: [...base.items, { id: "x-1", kind: "spaceship", x: 1, y: 1, rot: 0 }] }).ok).toBe(false);
    expect(parseLayout({ ...base, seats: { drafter: base.items.find((i) => i.kind === "sofa")!.id } }).ok).toBe(false);
    expect(parseLayout({ ...base, items: [...base.items, { ...base.items[0] }] }).ok).toBe(false);
    expect(parseLayout("nonsense").ok).toBe(false);
  });
  it("every catalog item has a sensible size", () => {
    for (const d of ITEMS) {
      expect(d.w).toBeGreaterThan(0);
      expect(d.d).toBeGreaterThan(0);
      if (d.desk) expect(itemDef(d.kind)?.desk?.access).toBeDefined();
    }
  });
});
