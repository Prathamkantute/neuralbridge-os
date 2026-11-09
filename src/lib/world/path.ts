/**
 * Shortest walk between two floor tiles, around furniture. A* on the tile grid.
 * Diagonal steps are allowed only when both side tiles are free, so nobody cuts through a corner.
 */

export type Tile = { x: number; y: number };

export function findPath(blocked: Uint8Array, cols: number, rows: number, from: Tile, to: Tile, maxNodes = 6000): Tile[] | null {
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows;
  const free = (x: number, y: number) => inside(x, y) && !blocked[y * cols + x];
  const sx = Math.round(from.x);
  const sy = Math.round(from.y);
  const tx = Math.round(to.x);
  const ty = Math.round(to.y);
  if (!inside(sx, sy) || !inside(tx, ty)) return null;
  if (sx === tx && sy === ty) return [{ x: tx, y: ty }];
  // The start may be inside furniture (someone standing up from a chair); the goal must be free.
  if (!free(tx, ty)) return null;

  const key = (x: number, y: number) => y * cols + x;
  const g = new Map<number, number>([[key(sx, sy), 0]]);
  const came = new Map<number, number>();
  const open: { k: number; f: number }[] = [{ k: key(sx, sy), f: 0 }];
  const closed = new Set<number>();
  const h = (x: number, y: number) => {
    const dx = Math.abs(x - tx);
    const dy = Math.abs(y - ty);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  let visited = 0;
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const { k } = open.splice(bi, 1)[0];
    if (closed.has(k)) continue;
    closed.add(k);
    if (++visited > maxNodes) return null;
    const cx = k % cols;
    const cy = Math.floor(k / cols);
    if (cx === tx && cy === ty) {
      const out: Tile[] = [];
      let c: number | undefined = k;
      while (c != null) {
        out.push({ x: c % cols, y: Math.floor(c / cols) });
        c = came.get(c);
      }
      return out.reverse();
    }
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (!free(nx, ny)) continue;
        if (dx && dy && (!free(cx + dx, cy) || !free(cx, cy + dy))) continue;
        const nk = key(nx, ny);
        if (closed.has(nk)) continue;
        const cost = (g.get(k) ?? 0) + (dx && dy ? Math.SQRT2 : 1);
        if (cost < (g.get(nk) ?? Infinity)) {
          g.set(nk, cost);
          came.set(nk, k);
          open.push({ k: nk, f: cost + h(nx, ny) });
        }
      }
    }
  }
  return null;
}

/** Free tiles that can be reached from a start tile (for picking places to wander to). */
export function reachableTiles(blocked: Uint8Array, cols: number, rows: number, from: Tile): Tile[] {
  const out: Tile[] = [];
  const seen = new Uint8Array(cols * rows);
  const sx = Math.round(from.x);
  const sy = Math.round(from.y);
  if (sx < 0 || sy < 0 || sx >= cols || sy >= rows) return out;
  const q: number[] = [sy * cols + sx];
  seen[q[0]] = 1;
  while (q.length) {
    const k = q.shift()!;
    const x = k % cols;
    const y = Math.floor(k / cols);
    if (!blocked[k]) out.push({ x, y });
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const nk = ny * cols + nx;
      if (seen[nk] || blocked[nk]) continue;
      seen[nk] = 1;
      q.push(nk);
    }
  }
  return out;
}
