/**
 * Isometric maths for the NeuralBridge Studio. Pure functions, unit-tested.
 *
 * Tile (x, y) is a floor square. x runs along the right-hand back wall, y along the left-hand back wall.
 * The back corner of the room is tile (0, 0); the front corner, nearest the viewer, is (cols, rows).
 * z is height above the floor in screen pixels.
 */

export const TILE_W = 64;
export const TILE_H = 32;
export const WALL_H = 112;
const HW = TILE_W / 2;
const HH = TILE_H / 2;

export type Pt = { x: number; y: number };

/** World point (in tile units, plus height in pixels) to world screen pixels (before camera). */
export function toScreen(x: number, y: number, z = 0): Pt {
  return { x: (x - y) * HW, y: (x + y) * HH - z };
}

/** Screen pixels on the floor (z = 0) back to tile units. */
export function toTile(sx: number, sy: number): Pt {
  const a = sx / HW;
  const b = sy / HH;
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

/** The pixel box that holds the whole room, walls included. */
export function roomBounds(cols: number, rows: number): { minX: number; minY: number; maxX: number; maxY: number } {
  return { minX: -rows * HW, maxX: cols * HW, minY: -WALL_H, maxY: (cols + rows) * HH };
}

/** Drawing order: things further back are drawn first. */
export function depthOf(x: number, y: number): number {
  return x + y;
}

export type Camera = { x: number; y: number; zoom: number };

/** World screen pixels to canvas pixels for a camera centred on (cam.x, cam.y). */
export function worldToView(p: Pt, cam: Camera, vw: number, vh: number): Pt {
  return { x: (p.x - cam.x) * cam.zoom + vw / 2, y: (p.y - cam.y) * cam.zoom + vh / 2 };
}

export function viewToWorld(p: Pt, cam: Camera, vw: number, vh: number): Pt {
  return { x: (p.x - vw / 2) / cam.zoom + cam.x, y: (p.y - vh / 2) / cam.zoom + cam.y };
}

export const MIN_ZOOM = 0.35;
export const MAX_ZOOM = 2.6;
export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** Camera that shows the whole room in a view, leaving room for panels at the sides. */
export function fitCamera(cols: number, rows: number, vw: number, vh: number, pad = { left: 0, right: 0, top: 0, bottom: 0 }): Camera {
  const b = roomBounds(cols, rows);
  const aw = Math.max(80, vw - pad.left - pad.right);
  const ah = Math.max(80, vh - pad.top - pad.bottom);
  const zoom = clampZoom(Math.min(aw / (b.maxX - b.minX + 60), ah / (b.maxY - b.minY + 60)));
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  // Shift so the room sits in the free area between the panels.
  return { x: cx - (pad.left - pad.right) / 2 / zoom, y: cy - (pad.top - pad.bottom) / 2 / zoom, zoom };
}

/** Zoom by a factor while keeping the point under the cursor still. */
export function zoomAt(cam: Camera, factor: number, at: Pt, vw: number, vh: number): Camera {
  const before = viewToWorld(at, cam, vw, vh);
  const zoom = clampZoom(cam.zoom * factor);
  const after = viewToWorld(at, { ...cam, zoom }, vw, vh);
  return { x: cam.x + before.x - after.x, y: cam.y + before.y - after.y, zoom };
}

export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Outline of a box standing on the floor, as seen on screen (for clicking on furniture). */
export function boxOutline(x: number, y: number, w: number, d: number, h: number): Pt[] {
  return [
    toScreen(x, y, h),
    toScreen(x + w, y, h),
    toScreen(x + w, y, 0),
    toScreen(x + w, y + d, 0),
    toScreen(x, y + d, 0),
    toScreen(x, y + d, h),
  ];
}
