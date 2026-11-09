/**
 * The room itself: floor tiles, the floor slab edge, the two back walls, and things hung on the walls.
 * Drawn once into a cached layer and redrawn only when the layout or zoom changes.
 */
import { wallItemDef } from "@/lib/world/catalog";
import { toScreen, WALL_H } from "@/lib/world/iso";
import type { Layout, WallItem, WallSide } from "@/lib/world/layout";
import { alpha, darken, ellipse, lighten, line, mix, noise, onFace, poly, roundRect, SEG, type Ctx } from "./paint";

export const FLOOR_BASE: Record<string, string> = {
  oak: "#ead3a8",
  walnut: "#b98d66",
  carpet_indigo: "#cfd6ef",
  carpet_sage: "#d3e6d3",
  carpet_blush: "#f5d9df",
  carpet_butter: "#f7e8b6",
  tile_white: "#f2efe8",
  tile_check: "#f2efe8",
  concrete: "#d9d7d1",
  grass: "#b4d99d",
};

export const WALL_BASE: Record<string, string> = {
  cream: "#f4ecdd",
  sage: "#dcebd8",
  sky: "#dbe7f5",
  blush: "#f6e0e3",
  butter: "#f8eec8",
  navy: "#3a4c7e",
  stripes: "#f6efe2",
  dots: "#eef3f8",
  brick: "#d98d6e",
  panel: "#f4ecdd",
};

const P = toScreen;

function tile(ctx: Ctx, x: number, y: number, m: string) {
  const base = FLOOR_BASE[m] ?? FLOOR_BASE.tile_white;
  let fill = base;
  if (m === "tile_check" && (x + y) % 2) fill = "#cfd8ec";
  if (m === "oak" || m === "walnut") fill = mix(base, darken(base, 0.08), noise(x, y) * 0.6);
  if (m.startsWith("carpet")) fill = mix(base, darken(base, 0.04), noise(x, y, 3) * 0.5);
  const corners = [P(x, y), P(x + 1, y), P(x + 1, y + 1), P(x, y + 1)];
  // A hair of overlap hides the seams between tiles.
  poly(ctx, corners, fill, fill, 0.6);

  if (m === "oak" || m === "walnut") {
    const seam = alpha(darken(base, 0.22), 0.55);
    for (const k of [1 / 3, 2 / 3]) line(ctx, P(x, y + k), P(x + 1, y + k), seam, 0.8);
    for (let k = 0; k < 3; k++) {
      const u = 0.2 + noise(x, y, k + 7) * 0.6;
      line(ctx, P(x + u, y + k / 3), P(x + u, y + (k + 1) / 3), seam, 0.8);
    }
  } else if (m === "tile_white" || m === "tile_check") {
    poly(ctx, corners, null, alpha("#b9b2a2", 0.45), 0.8);
  } else if (m === "concrete") {
    for (let k = 0; k < 3; k++) {
      const c = P(x + noise(x, y, k) * 0.9 + 0.05, y + noise(x, y, k + 3) * 0.9 + 0.05);
      ellipse(ctx, c.x, c.y, 1.2, 0.7, alpha("#8d8a82", 0.35));
    }
  } else if (m.startsWith("carpet")) {
    for (let k = 0; k < 2; k++) {
      const c = P(x + noise(x, y, k + 11) * 0.9 + 0.05, y + noise(x, y, k + 13) * 0.9 + 0.05);
      ellipse(ctx, c.x, c.y, 1.4, 0.8, alpha(darken(base, 0.18), 0.35));
    }
  } else if (m === "grass") {
    for (let k = 0; k < 4; k++) {
      const c = P(x + noise(x, y, k) * 0.85 + 0.08, y + noise(x, y, k + 5) * 0.85 + 0.08);
      line(ctx, c, { x: c.x + 0.8, y: c.y - 3.5 }, alpha("#5f9e57", 0.6), 1);
    }
  }
}

function wallPattern(ctx: Ctx, style: string, offset: number, left: boolean) {
  const H = WALL_H;
  const base = WALL_BASE[style] ?? WALL_BASE.cream;
  const fill = left ? darken(base, 0.05) : base;
  ctx.fillStyle = fill;
  ctx.fillRect(-0.4, -H, SEG + 0.8, H);
  const ink = darken(fill, 0.1);
  if (style === "stripes") {
    ctx.fillStyle = alpha(mix(fill, "#e4cfae", 0.6), 0.9);
    for (let p = -((offset % 12) + 12); p < SEG; p += 12) ctx.fillRect(p, -H, 5, H);
  } else if (style === "dots") {
    ctx.fillStyle = alpha("#9fb8d6", 0.55);
    for (let p = -((offset % 10) + 10) + 5; p < SEG; p += 10) for (let q = -H + 8; q < -10; q += 12) ctx.fillRect(p + ((q / 12) % 2 ? 0 : 5), q, 2.2, 2.2);
  } else if (style === "brick") {
    ctx.strokeStyle = alpha("#f2d5c6", 0.9);
    ctx.lineWidth = 1.2;
    for (let q = -H, row = 0; q < 0; q += 10, row++) {
      ctx.beginPath();
      ctx.moveTo(0, q);
      ctx.lineTo(SEG, q);
      ctx.stroke();
      const shift = row % 2 ? 11 : 0;
      for (let p = -((offset + shift) % 22); p < SEG; p += 22) {
        ctx.beginPath();
        ctx.moveTo(p, q);
        ctx.lineTo(p, q + 10);
        ctx.stroke();
      }
    }
  } else if (style === "panel") {
    const wood = left ? "#c29770" : "#cba27a";
    ctx.fillStyle = wood;
    ctx.fillRect(-0.4, -50, SEG + 0.8, 50);
    ctx.fillStyle = darken(wood, 0.12);
    for (let p = -((offset % 18) + 18) + 9; p < SEG; p += 18) ctx.fillRect(p, -46, 1.2, 40);
    ctx.fillStyle = lighten(wood, 0.2);
    ctx.fillRect(-0.4, -52, SEG + 0.8, 3);
  }
  // Skirting board and top moulding.
  ctx.fillStyle = darken(fill, style === "navy" ? -0.2 : 0.16);
  ctx.fillRect(-0.4, -7, SEG + 0.8, 7);
  ctx.fillStyle = alpha(ink, 0.4);
  ctx.fillRect(-0.4, -H, SEG + 0.8, 2);
}

/** Where a wall item's own picture starts: bottom-left corner as the viewer sees it. */
export function wallItemOrigin(side: WallSide, at: number, span: number) {
  return side === "right" ? P(at, 0, 0) : P(0, at + span, 0);
}

export function wallItemDraw(ctx: Ctx, it: WallItem, side: WallSide, logo: HTMLImageElement | null) {
  const def = wallItemDef(it.kind);
  if (!def) return;
  const W = def.span * SEG;
  const top = -(def.z + def.h);
  const bottom = -def.z;
  onFace(ctx, wallItemOrigin(side, it.at, def.span), side === "right" ? "down" : "up", () => {
    const colors = def.colors ?? [];
    const accent = colors[it.color ?? 0] ?? "#5a9bd8";
    switch (it.kind) {
      case "window":
      case "window_wide": {
        const x = 5;
        const w = W - 10;
        roundRect(ctx, x - 2, top - 2, w + 4, def.h + 4, 4, "#fbfaf6", alpha("#9a9182", 0.5), 1);
        const g = ctx.createLinearGradient(0, top, 0, bottom);
        g.addColorStop(0, "#a9d6f7");
        g.addColorStop(1, "#e6f5ff");
        roundRect(ctx, x + 2, top + 2, w - 4, def.h - 4, 2, g);
        // A far-off skyline and soft clouds.
        ctx.fillStyle = alpha("#b8cde0", 0.9);
        for (let p = x + 3, i = 0; p < x + w - 6; p += 7, i++) {
          const hgt = 6 + ((i * 37 + it.at * 13) % 13);
          ctx.fillRect(p, bottom - 2 - hgt, 6, hgt);
        }
        ellipse(ctx, x + w * 0.3, top + 12, 7, 3.2, alpha("#ffffff", 0.95));
        ellipse(ctx, x + w * 0.38, top + 10, 5, 3, alpha("#ffffff", 0.95));
        if (def.span > 1) ellipse(ctx, x + w * 0.75, top + 18, 8, 3, alpha("#ffffff", 0.9));
        ctx.fillStyle = "#fbfaf6";
        ctx.fillRect(x + w / 2 - 1.2, top, 2.4, def.h);
        ctx.fillRect(x, top + def.h * 0.45, w, 2.2);
        roundRect(ctx, x - 4, bottom - 1, w + 8, 4, 1.5, "#efe8da", alpha("#9a9182", 0.4), 0.8);
        break;
      }
      case "art": {
        roundRect(ctx, 6, top, W - 12, def.h, 2, "#3b3a40");
        roundRect(ctx, 8.5, top + 2.5, W - 17, def.h - 5, 1, "#fbf7ee");
        ellipse(ctx, W * 0.62, top + def.h * 0.38, 5.5, 5.5, accent);
        poly(ctx, [{ x: 10, y: bottom - 4 }, { x: W * 0.4, y: top + def.h * 0.45 }, { x: W * 0.62, y: bottom - 4 }], mix(accent, "#3d4f8a", 0.5));
        poly(ctx, [{ x: W * 0.4, y: bottom - 4 }, { x: W * 0.7, y: top + def.h * 0.6 }, { x: W - 10, y: bottom - 4 }], lighten(accent, 0.25));
        break;
      }
      case "clock": {
        const c = { x: W / 2, y: top + def.h / 2 };
        ellipse(ctx, c.x, c.y, 12, 12, "#3d4f8a");
        ellipse(ctx, c.x, c.y, 10, 10, "#fffdf7");
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          ellipse(ctx, c.x + Math.sin(a) * 8, c.y - Math.cos(a) * 8, 0.8, 0.8, "#3d4f8a");
        }
        break;
      }
      case "logo": {
        roundRect(ctx, 4, top, W - 8, def.h, 5, "#0d1b3e");
        if (logo && logo.complete && logo.naturalWidth) {
          const ratio = logo.naturalWidth / logo.naturalHeight;
          const h = def.h - 14;
          const w = Math.min(W - 18, h * ratio);
          ctx.drawImage(logo, (W - w) / 2, top + (def.h - w / ratio) / 2, w, w / ratio);
        } else {
          ctx.fillStyle = "#ffffff";
          ctx.font = "600 9px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("NeuralBridge", W / 2, top + def.h / 2 + 3);
        }
        break;
      }
      case "noticeboard": {
        roundRect(ctx, 4, top, W - 8, def.h, 3, "#b98b5e");
        roundRect(ctx, 7, top + 3, W - 14, def.h - 6, 2, "#ddb88c");
        const notes = ["#fff4b8", "#ffd6dc", "#d4ecff", "#d9f2dc", "#fff4b8"];
        notes.forEach((n, i) => {
          const px = 11 + (i % 3) * ((W - 26) / 3);
          const py = top + 7 + Math.floor(i / 3) * 18 + (i % 2) * 3;
          ctx.save();
          ctx.translate(px + 7, py + 6);
          ctx.rotate(((i % 3) - 1) * 0.08);
          ctx.fillStyle = n;
          ctx.fillRect(-7, -6, 14, 12);
          ctx.fillStyle = alpha("#7b6f60", 0.5);
          ctx.fillRect(-4.5, -1.5, 9, 1.2);
          ctx.fillRect(-4.5, 1.5, 6, 1.2);
          ellipse(ctx, 0, -5, 1.5, 1.5, "#e07a5f");
          ctx.restore();
        });
        break;
      }
      case "wall_shelf": {
        ctx.fillStyle = "#b98b5e";
        ctx.fillRect(3, bottom - 4, W - 6, 4);
        ctx.fillStyle = "#e3a37f";
        ctx.fillRect(7, bottom - 13, 8, 9);
        ellipse(ctx, 11, bottom - 16, 6, 4.5, "#6fae86");
        ellipse(ctx, 9, bottom - 19, 3.5, 3, "#86c29b");
        ["#3d4f8a", "#e07a5f", "#f2c14e"].forEach((c, i) => {
          ctx.fillStyle = c;
          ctx.fillRect(20 + i * 4, bottom - 15 + (i === 1 ? 2 : 0), 3.4, 11 - (i === 1 ? 2 : 0));
        });
        break;
      }
      case "plan_board": {
        roundRect(ctx, 3, top, W - 6, def.h, 3, "#c9ced8");
        roundRect(ctx, 5, top + 2, W - 10, def.h - 4, 2, "#ffffff");
        const notes: [string, string][] = [["#fff1a8", "Job"], ["#ffd6dc", "Steps"], ["#d4e6ff", "Agents"]];
        const step = (W - 16) / 3;
        notes.forEach(([c, t], i) => {
          const px = 9 + i * step;
          ctx.fillStyle = c;
          ctx.fillRect(px, top + 12, step - 7, 20);
          ctx.fillStyle = "#3b3f52";
          ctx.font = "600 6.5px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(t, px + (step - 7) / 2, top + 24.5);
          if (i < 2) {
            ctx.strokeStyle = "#8a93a8";
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(px + step - 6, top + 22);
            ctx.lineTo(px + step - 1.5, top + 22);
            ctx.stroke();
          }
        });
        ctx.fillStyle = alpha("#8a93a8", 0.5);
        ctx.fillRect(10, top + 38, W * 0.5, 1.4);
        ctx.fillRect(10, top + 42, W * 0.35, 1.4);
        ctx.fillStyle = "#c9ced8";
        ctx.fillRect(W * 0.3, bottom - 1, W * 0.4, 3);
        break;
      }
    }
  });
}

/** Clock hands show the real time, so they are drawn every frame. */
export function clockHands(ctx: Ctx, it: WallItem, side: WallSide, date: Date) {
  const def = wallItemDef(it.kind);
  if (!def) return;
  const W = def.span * SEG;
  onFace(ctx, wallItemOrigin(side, it.at, def.span), side === "right" ? "down" : "up", () => {
    const c = { x: W / 2, y: -(def.z + def.h / 2) };
    const h = ((date.getHours() % 12) + date.getMinutes() / 60) / 12;
    const m = date.getMinutes() / 60;
    ctx.lineCap = "round";
    line(ctx, c, { x: c.x + Math.sin(h * Math.PI * 2) * 5, y: c.y - Math.cos(h * Math.PI * 2) * 5 }, "#1f2433", 1.6);
    line(ctx, c, { x: c.x + Math.sin(m * Math.PI * 2) * 7.5, y: c.y - Math.cos(m * Math.PI * 2) * 7.5 }, "#1f2433", 1.1);
    ellipse(ctx, c.x, c.y, 1.3, 1.3, "#e07a5f");
  });
}

/** Floor, slab edge and walls. The cached background of the room. */
export function drawRoom(ctx: Ctx, L: Layout, logo: HTMLImageElement | null) {
  const { cols, rows } = L;
  const T = 16; // thickness of the floor slab
  const WT = 0.14; // wall thickness in tiles

  // Floor slab edges (the diorama look).
  poly(ctx, [P(0, rows, 0), P(cols, rows, 0), P(cols, rows, -T), P(0, rows, -T)], "#d9ccb6");
  poly(ctx, [P(cols, 0, 0), P(cols, rows, 0), P(cols, rows, -T), P(cols, 0, -T)], "#c5b69e");
  line(ctx, P(0, rows, -T), P(cols, rows, -T), alpha("#8f8270", 0.5), 1);
  line(ctx, P(cols, rows, -T), P(cols, 0, -T), alpha("#8f8270", 0.5), 1);

  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) tile(ctx, x, y, L.floor[y * cols + x]);

  // Light from the windows falls on the floor.
  for (const it of L.wallItems) {
    if (it.kind !== "window" && it.kind !== "window_wide") continue;
    const span = wallItemDef(it.kind)?.span ?? 1;
    const pts =
      it.wall === "right"
        ? [P(it.at + 0.15, 0), P(it.at + span - 0.15, 0), P(it.at + span + 0.5, 1.7), P(it.at + 0.65, 1.7)]
        : [P(0, it.at + 0.15), P(0, it.at + span - 0.15), P(1.7, it.at + span + 0.5), P(1.7, it.at + 0.65)];
    poly(ctx, pts, "rgba(255,255,240,0.22)");
  }

  // Wall thickness: the tops and the open ends.
  const top = "#efe9de";
  const side = "#d4cbbb";
  poly(ctx, [P(-WT, -WT, WALL_H), P(cols, -WT, WALL_H), P(cols, 0, WALL_H), P(0, 0, WALL_H), P(0, rows, WALL_H), P(-WT, rows, WALL_H)], top);
  poly(ctx, [P(cols, 0, 0), P(cols, -WT, 0), P(cols, -WT, WALL_H), P(cols, 0, WALL_H)], side);
  poly(ctx, [P(0, rows, 0), P(-WT, rows, 0), P(-WT, rows, WALL_H), P(0, rows, WALL_H)], darken(side, 0.06));

  for (let i = 0; i < rows; i++) onFace(ctx, P(0, i + 1, 0), "up", () => wallPattern(ctx, L.wallLeft[i], (rows - i - 1) * SEG, true));
  for (let i = 0; i < cols; i++) onFace(ctx, P(i, 0, 0), "down", () => wallPattern(ctx, L.wallRight[i], i * SEG, false));
  // The corner where the two walls meet.
  line(ctx, P(0, 0, 0), P(0, 0, WALL_H), alpha("#8f8270", 0.35), 1);

  for (const it of L.wallItems) wallItemDraw(ctx, it, it.wall, logo);
}

/** The outline of one wall segment on screen, for clicking walls while painting. */
export function wallSegmentOutline(side: WallSide, i: number) {
  return side === "right"
    ? [P(i, 0, 0), P(i + 1, 0, 0), P(i + 1, 0, WALL_H), P(i, 0, WALL_H)]
    : [P(0, i, 0), P(0, i + 1, 0), P(0, i + 1, WALL_H), P(0, i, WALL_H)];
}

export function wallItemOutline(it: WallItem) {
  const def = wallItemDef(it.kind);
  const span = def?.span ?? 1;
  const z0 = def?.z ?? 0;
  const z1 = z0 + (def?.h ?? 20);
  return it.wall === "right"
    ? [P(it.at, 0, z0), P(it.at + span, 0, z0), P(it.at + span, 0, z1), P(it.at, 0, z1)]
    : [P(0, it.at, z0), P(0, it.at + span, z0), P(0, it.at + span, z1), P(0, it.at, z1)];
}

/** A small square of floor, for the editor's floor picker. */
export function drawFloorSwatch(ctx: Ctx, material: string) {
  for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) tile(ctx, x, y, material);
}

/** A strip of wall, for the editor's wall picker. */
export function drawWallSwatch(ctx: Ctx, style: string) {
  for (let i = 0; i < 2; i++) onFace(ctx, P(i, 0, 0), "down", () => wallPattern(ctx, style, i * SEG, false));
}
