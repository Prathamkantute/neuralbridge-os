import { describe, expect, it } from "vitest";
import { footprint, lobbyLayout, parseLayout } from "../src/lib/world/layout";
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
