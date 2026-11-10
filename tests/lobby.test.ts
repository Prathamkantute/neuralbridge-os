import { describe, expect, it } from "vitest";
import { defaultLayout, footprint, lobbyLayout, parseLayout } from "../src/lib/world/layout";
import { itemDef } from "../src/lib/world/catalog";

describe("HQ lobby", () => {
  const L = lobbyLayout(["del-mgr", "del-impl", "del-sup", "del-tech", "del-doc"]);
  it("is a valid studio layout", () => {
    expect(parseLayout(L).ok).toBe(true);
  });
  it("gives every lobby employee a reception desk and no furniture overlaps", () => {
    expect(Object.keys(L.seats)).toEqual(expect.arrayContaining(["del-mgr", "del-doc"]));
    const cells = new Map<string, string>();
    for (const it of L.items) {
      if (!itemDef(it.kind)?.blocks) continue;
      const f = footprint(it);
      for (let x = f.x; x < f.x + f.w; x++) for (let y = f.y; y < f.y + f.d; y++) {
        expect(cells.get(`${x},${y}`), `${it.id} overlaps`).toBeUndefined();
        cells.set(`${x},${y}`, it.id);
      }
    }
  });
});

describe("HQ boardroom (top floor)", () => {
  const L = defaultLayout(["exe-coo", "exe-cto", "qas-checker"], { title: "Executive floor", planner: "exe-coo", boardroom: true });
  it("is a valid layout with a signed boardroom and a long table", () => {
    expect(parseLayout(L).ok).toBe(true);
    expect(L.items.some((i) => i.kind === "sign" && i.text === "Boardroom")).toBe(true);
    expect(L.items.filter((i) => i.kind === "meeting_table").length).toBeGreaterThanOrEqual(3);
    expect(L.items.some((i) => i.kind === "sign" && i.text === "3 Check")).toBe(false);
  });
  it("still gives everyone a desk, with no overlaps", () => {
    expect(Object.keys(L.seats)).toEqual(expect.arrayContaining(["exe-coo", "exe-cto", "qas-checker"]));
    const cells = new Set<string>();
    for (const it of L.items) {
      if (!itemDef(it.kind)?.blocks) continue;
      const f = footprint(it);
      for (let x = f.x; x < f.x + f.w; x++) for (let y = f.y; y < f.y + f.d; y++) {
        expect(cells.has(`${x},${y}`), `${it.id} overlaps`).toBe(false);
        cells.add(`${x},${y}`);
      }
    }
  });
});
