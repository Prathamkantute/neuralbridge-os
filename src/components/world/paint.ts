/**
 * Small drawing helpers for the studio canvas: colours, isometric boxes, cylinders, and flat "planes"
 * (a wall or the front of a cupboard) you can draw on as if it were a flat picture.
 * Everything here is our own code. Coordinates are tiles (x, y) plus height z in pixels.
 */
import { toScreen, type Pt } from "@/lib/world/iso";

export type Ctx = CanvasRenderingContext2D;

// ---------- colours ----------

function rgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [128, 128, 128];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const hex2 = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");
export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return `#${hex2(r1 + (r2 - r1) * t)}${hex2(g1 + (g2 - g1) * t)}${hex2(b1 + (b2 - b1) * t)}`;
}
export const lighten = (c: string, t: number) => mix(c, "#ffffff", t);
export const darken = (c: string, t: number) => mix(c, "#1b1d2a", t);
export function alpha(c: string, a: number): string {
  const [r, g, b] = rgb(c);
  return `rgba(${r},${g},${b},${a})`;
}

// ---------- shapes ----------

export function poly(ctx: Ctx, pts: Pt[], fill?: string | null, stroke?: string | null, lw = 1) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

export function line(ctx: Ctx, a: Pt, b: Pt, stroke: string, lw = 1) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lw;
  ctx.stroke();
}

export function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill?: string | CanvasGradient | null, stroke?: string | null, lw = 1) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

export function ellipse(ctx: Ctx, cx: number, cy: number, rx: number, ry: number, fill?: string | null, stroke?: string | null, lw = 1, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

/** Soft shadow on the floor under something, centred on a tile point. */
export function shadow(ctx: Ctx, x: number, y: number, rTiles: number, a = 0.13) {
  const c = toScreen(x, y, 0);
  ellipse(ctx, c.x, c.y, rTiles * 45, rTiles * 22.6, `rgba(30,32,48,${a})`);
}

export type BoxColors = { top: string; left: string; right: string };
export function shades(c: string): BoxColors {
  return { top: lighten(c, 0.14), left: c, right: darken(c, 0.13) };
}

/**
 * A box standing at height z with footprint (x..x+w, y..y+d) and height h pixels.
 * Only the three faces the viewer can see are drawn: top, front-left (+y) and front-right (+x).
 */
export function box(ctx: Ctx, x: number, y: number, z: number, w: number, d: number, h: number, color: string | BoxColors, edge = true) {
  const c = typeof color === "string" ? shades(color) : color;
  const P = (a: number, b: number, zz: number) => toScreen(a, b, zz);
  // front-left face (+y)
  poly(ctx, [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)], c.left);
  // front-right face (+x)
  poly(ctx, [P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)], c.right);
  // top
  poly(ctx, [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], c.top);
  if (edge && h > 0) {
    // A thin light edge on the front corners keeps shapes crisp at any size.
    ctx.lineJoin = "round";
    line(ctx, P(x, y + d, z + h), P(x + w, y + d, z + h), alpha("#ffffff", 0.45), 1);
    line(ctx, P(x + w, y + d, z + h), P(x + w, y, z + h), alpha("#ffffff", 0.3), 1);
  }
}

/** A flat rectangle lying at height z (a rug, a tabletop decal). */
export function flat(ctx: Ctx, x: number, y: number, z: number, w: number, d: number, fill: string, stroke?: string) {
  poly(ctx, [toScreen(x, y, z), toScreen(x + w, y, z), toScreen(x + w, y + d, z), toScreen(x, y + d, z)], fill, stroke ?? null);
}

/** Upright cylinder (pots, lamp poles, bins). r is the radius in tiles. */
export function cylinder(ctx: Ctx, x: number, y: number, z: number, r: number, h: number, color: string, topColor?: string, rTop?: number) {
  const b = toScreen(x, y, z);
  const t = toScreen(x, y, z + h);
  const rx = r * 45.25;
  const ry = r * 22.6;
  const rxT = (rTop ?? r) * 45.25;
  const ryT = (rTop ?? r) * 22.6;
  ctx.beginPath();
  ctx.moveTo(b.x - rx, b.y);
  ctx.ellipse(b.x, b.y, rx, ry, 0, Math.PI, 0, true);
  ctx.lineTo(t.x + rxT, t.y);
  ctx.lineTo(t.x - rxT, t.y);
  ctx.closePath();
  const g = ctx.createLinearGradient(b.x - rx, 0, b.x + rx, 0);
  g.addColorStop(0, lighten(color, 0.08));
  g.addColorStop(0.55, color);
  g.addColorStop(1, darken(color, 0.16));
  ctx.fillStyle = g;
  ctx.fill();
  ellipse(ctx, t.x, t.y, rxT, ryT, topColor ?? lighten(color, 0.18));
}

// ---------- drawing on a flat face as if it were a picture ----------

/** Length of one tile edge on screen, in pixels. */
export const SEG = Math.hypot(32, 16);

/**
 * Runs `draw` with the canvas set up so that (0, 0) is the bottom-left corner of a vertical face,
 * p runs to the right along the face (in pixels) and q runs down (so height z is at q = -z).
 * `dir` is the screen direction of "right" along the face: "down" (faces down-left, like the right-hand wall)
 * or "up" (faces down-right, like the left-hand wall). Text drawn this way reads correctly on the face.
 */
export function onFace(ctx: Ctx, origin: Pt, dir: "down" | "up", draw: () => void) {
  ctx.save();
  const a = 32 / SEG;
  const b = (dir === "down" ? 16 : -16) / SEG;
  ctx.transform(a, b, 0, 1, origin.x, origin.y);
  draw();
  ctx.restore();
}

/** Deterministic noise from a tile position, for speckles that do not flicker. */
export function noise(x: number, y: number, k = 0): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
