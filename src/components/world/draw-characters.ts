/**
 * The robots (one per agent), you, the three pets, and the name tags and bubbles above them.
 * All drawn in code. Each character is drawn standing on a point (its feet), facing left or right,
 * from the front or (when walking away) from the back.
 */
import type { StationStatus } from "@/lib/floor-state";
import { alpha, darken, ellipse, lighten, line, mix, poly, roundRect, type Ctx } from "./paint";

export const INK = "#1f2433";
const CREAM = "#fff8ea";
const SKIN = "#f1c7a1";
const NAVY = "#0d1b3e";
const CHEEK = "#f59aa0";

export type Arms = "down" | "swing" | "desk" | "up" | "face" | "carry" | "chin";

export type RobotPose = {
  color: string;
  status: StationStatus;
  facing: "left" | "right";
  back: boolean;
  /** Walking phase in radians, or null when standing still. */
  walk: number | null;
  sitting: boolean;
  arms: Arms;
  blink: boolean;
  /** Seconds, for small idle motions. */
  t: number;
  /** Frozen when the agent has gone quiet. */
  still: boolean;
  /** Department code shown on the chest, e.g. "EN". */
  badge?: string;
};

const RING: Record<StationStatus, string> = { idle: CREAM, thinking: "#ffd25e", working: "#ffd25e", done: "#6cc28a", failed: "#ef6b5b" };

function capsule(ctx: Ctx, x: number, y: number, w: number, h: number, fill: string) {
  roundRect(ctx, x, y, w, h, Math.min(w, h) / 2, fill);
}

function arm(ctx: Ctx, sx: number, sy: number, angle: number, len: number, fill: string, hand = fill) {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(angle);
  capsule(ctx, -2.6, -1, 5.2, len, fill);
  ellipse(ctx, 0, len - 1.5, 3.3, 3.3, hand);
  ctx.restore();
}

/** A paper sheet held in front, for someone carrying work to the next desk. */
function paper(ctx: Ctx, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.12);
  roundRect(ctx, -7, -9, 14, 17, 1.5, "#ffffff", alpha("#9aa3b8", 0.9), 0.8);
  ctx.fillStyle = "#c9d1e3";
  ctx.fillRect(-4.5, -5, 9, 1.4);
  ctx.fillRect(-4.5, -2, 9, 1.4);
  ctx.fillRect(-4.5, 1, 6, 1.4);
  ctx.restore();
}

/** One robot. Draw at its feet. */
export function drawRobot(ctx: Ctx, x: number, y: number, p: RobotPose) {
  const dark = darken(p.color, 0.22);
  const lift = p.sitting ? -14 : 0;
  const bob = p.walk != null ? Math.abs(Math.sin(p.walk)) * -1.6 : p.status === "idle" && !p.still ? Math.sin(p.t * 1.6) * 0.6 : 0;
  ctx.save();
  ctx.translate(x, y + lift + bob);
  if (p.facing === "right") ctx.scale(-1, 1);
  if (!p.sitting) ellipse(ctx, 0, -bob - lift, 12, 4.5, "rgba(30,32,48,0.16)");

  // Legs
  if (!p.sitting) {
    const s = p.walk != null ? Math.sin(p.walk) : 0;
    capsule(ctx, -8, -10 - Math.max(0, s) * 3, 6, 10, dark);
    capsule(ctx, 2, -10 - Math.max(0, -s) * 3, 6, 10, dark);
  }

  const swing = p.walk != null ? Math.sin(p.walk) * 0.5 : 0;
  // Arms behind the body when seen from the back are drawn first.
  const drawArms = () => {
    switch (p.arms) {
      case "swing":
      case "down":
        arm(ctx, -12, -25, 0.12 + swing, 12, p.color, dark);
        arm(ctx, 12, -25, -0.12 - swing, 12, p.color, dark);
        break;
      case "up":
        arm(ctx, -12, -25, 2.5 + Math.sin(p.t * 9) * 0.15, 13, p.color, dark);
        arm(ctx, 12, -25, -2.5 - Math.sin(p.t * 9) * 0.15, 13, p.color, dark);
        break;
      case "face":
        arm(ctx, -12, -25, 2.75, 14, p.color, dark);
        arm(ctx, 12, -25, -2.75, 14, p.color, dark);
        break;
      case "chin":
        arm(ctx, -12, -25, 0.15, 12, p.color, dark);
        arm(ctx, 11, -24, -2.2, 12, p.color, dark);
        break;
      case "carry":
        arm(ctx, -12, -25, -0.5, 11, p.color, dark);
        arm(ctx, 12, -25, 0.5, 11, p.color, dark);
        break;
      case "desk":
        break; // hands are drawn on the desk, in front of it
    }
  };
  if (p.back) drawArms();

  // Body
  roundRect(ctx, -12, -29, 24, 21, 8, p.color);
  roundRect(ctx, -9, -27, 9, 3, 1.5, alpha("#ffffff", 0.25));
  if (!p.back) {
    line(ctx, { x: -3, y: -18 }, { x: 3, y: -18 }, CREAM, 1.6);
    ellipse(ctx, -4.6, -18, 2.4, 2.4, p.color, CREAM, 1.5);
    ellipse(ctx, 4.6, -18, 2.4, 2.4, p.color, CREAM, 1.5);
  } else {
    roundRect(ctx, -6, -24, 12, 9, 3, dark);
  }
  if (!p.back) drawArms();
  if (p.arms === "carry" && !p.back) paper(ctx, 0, -20);
  if (p.badge && !p.back) {
    // Department badge on the chest: a small cream plate with the code.
    roundRect(ctx, -7, -14.5, 14, 6.5, 2, alpha(CREAM, 0.92));
    ctx.fillStyle = NAVY;
    ctx.font = "bold 5px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(p.badge.slice(0, 2), 0, -11.2);
  }

  // Head
  const hx = 0;
  const hy = -54;
  ctx.fillStyle = dark;
  roundRect(ctx, -19, hy + 10, 5, 11, 2.5, dark);
  roundRect(ctx, 14, hy + 10, 5, 11, 2.5, dark);
  line(ctx, { x: hx, y: hy }, { x: hx, y: hy - 6 }, dark, 2.4);
  const busy = p.status === "thinking" || p.status === "working";
  if (busy && !p.still) {
    const k = (p.t * 1.2) % 1;
    ellipse(ctx, hx, hy - 9, 3.5 + k * 6, 3.5 + k * 6, alpha(RING[p.status], 0.55 * (1 - k)));
  }
  ellipse(ctx, hx, hy - 9, 3.6, 3.6, RING[p.status], dark, 1.8);
  roundRect(ctx, -16, hy, 32, 26, 11, p.color);
  roundRect(ctx, -11, hy + 2, 12, 3, 1.5, alpha("#ffffff", 0.3));

  if (p.back) {
    roundRect(ctx, -9, hy + 8, 18, 10, 4, dark);
    for (let k = 0; k < 3; k++) ctx.fillRect(-6, hy + 10.5 + k * 2.6, 12, 1);
  } else {
    const fx = -1.2; // faces turn a little towards where they are looking
    roundRect(ctx, -12 + fx, hy + 5, 24, 17, 7, CREAM);
    const ey = p.status === "thinking" ? -1.4 : p.status === "working" || p.arms === "desk" ? 1 : 0;
    const eyeY = hy + 12.5 + ey;
    const cheekA = p.status === "done" ? 0.85 : 0.5;
    ellipse(ctx, -8 + fx, hy + 17, 2.3, 2.3, alpha(CHEEK, cheekA));
    ellipse(ctx, 8 + fx, hy + 17, 2.3, 2.3, alpha(CHEEK, cheekA));
    if (p.status === "done") {
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-7 + fx, eyeY + 1);
      ctx.quadraticCurveTo(-5 + fx, eyeY - 2.5, -3 + fx, eyeY + 1);
      ctx.moveTo(3 + fx, eyeY + 1);
      ctx.quadraticCurveTo(5 + fx, eyeY - 2.5, 7 + fx, eyeY + 1);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-3.5 + fx, hy + 16);
      ctx.quadraticCurveTo(fx, hy + 21.5, 3.5 + fx, hy + 16);
      ctx.closePath();
      ctx.fillStyle = INK;
      ctx.fill();
    } else {
      const ry = p.blink ? 0.4 : p.status === "failed" ? 2.4 : 2.8;
      ellipse(ctx, -5 + fx, eyeY, 2.2, ry, INK);
      ellipse(ctx, 5 + fx, eyeY, 2.2, ry, INK);
      if (!p.blink) {
        ellipse(ctx, -4.2 + fx, eyeY - 1, 0.8, 0.8, "#ffffff");
        ellipse(ctx, 5.8 + fx, eyeY - 1, 0.8, 0.8, "#ffffff");
      }
      ctx.lineCap = "round";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      if (p.status === "failed") {
        ctx.moveTo(-8 + fx, eyeY - 4);
        ctx.lineTo(-3 + fx, eyeY - 5.5);
        ctx.moveTo(8 + fx, eyeY - 4);
        ctx.lineTo(3 + fx, eyeY - 5.5);
        ctx.moveTo(-3 + fx, hy + 18.5);
        ctx.quadraticCurveTo(-1.5 + fx, hy + 17, fx, hy + 18.5);
        ctx.quadraticCurveTo(1.5 + fx, hy + 20, 3 + fx, hy + 18.5);
      } else if (p.status === "thinking") {
        ctx.arc(1 + fx, hy + 18.3, 1.4, 0, Math.PI * 2);
      } else if (p.status === "working") {
        ctx.moveTo(-2 + fx, hy + 18);
        ctx.quadraticCurveTo(fx, hy + 19.3, 2 + fx, hy + 18);
      } else {
        ctx.moveTo(-3 + fx, hy + 17.4);
        ctx.quadraticCurveTo(fx, hy + 20.4, 3 + fx, hy + 17.4);
      }
      ctx.stroke();
    }
    if (p.status === "failed") {
      ctx.beginPath();
      ctx.moveTo(15, hy + 2);
      ctx.quadraticCurveTo(18, hy + 7, 15, hy + 8.5);
      ctx.quadraticCurveTo(12, hy + 7, 15, hy + 2);
      ctx.fillStyle = "#8fd0f5";
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Hands resting on (or typing at) the desk, drawn after the desk so they sit on top of it. */
export function drawDeskHands(ctx: Ctx, hands: { x: number; y: number }[], color: string, typing: number | null) {
  hands.forEach((h, i) => {
    const up = typing != null ? Math.max(0, Math.sin(typing + i * Math.PI)) * 2.6 : 0;
    ellipse(ctx, h.x, h.y - up, 4, 3.3, color, darken(color, 0.25), 1);
  });
}

export type PersonPose = { facing: "left" | "right"; back: boolean; walk: number | null; sitting: boolean; blink: boolean; t: number; stamp: number };

/** You. Navy hoodie with the NeuralBridge rings. */
export function drawPerson(ctx: Ctx, x: number, y: number, p: PersonPose) {
  const lift = p.sitting ? -14 : 0;
  const bob = p.walk != null ? Math.abs(Math.sin(p.walk)) * -1.6 : Math.sin(p.t * 1.4) * 0.5;
  ctx.save();
  ctx.translate(x, y + lift + bob);
  if (p.facing === "right") ctx.scale(-1, 1);
  if (!p.sitting) {
    ellipse(ctx, 0, -bob - lift, 12, 4.5, "rgba(30,32,48,0.16)");
    const s = p.walk != null ? Math.sin(p.walk) : 0;
    capsule(ctx, -7.5, -12 - Math.max(0, s) * 3, 6, 12, "#2f3a5a");
    capsule(ctx, 1.5, -12 - Math.max(0, -s) * 3, 6, 12, "#2f3a5a");
    ellipse(ctx, -4.5, -1 - Math.max(0, s) * 3, 4, 2.2, "#f7f3ea");
    ellipse(ctx, 4.5, -1 - Math.max(0, -s) * 3, 4, 2.2, "#f7f3ea");
  }
  const swing = p.walk != null ? Math.sin(p.walk) * 0.5 : 0;
  roundRect(ctx, -12, -33, 24, 23, 9, NAVY);
  if (!p.back) {
    ctx.beginPath();
    ctx.moveTo(-6, -33);
    ctx.quadraticCurveTo(0, -25, 6, -33);
    ctx.strokeStyle = "#2a3a66";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    line(ctx, { x: -2.6, y: -19 }, { x: 2.6, y: -19 }, "#ffffff", 1.4);
    ellipse(ctx, -4.2, -19, 2.2, 2.2, NAVY, "#ffffff", 1.3);
    ellipse(ctx, 4.2, -19, 2.2, 2.2, NAVY, "#ffffff", 1.3);
  } else {
    roundRect(ctx, -9, -33, 18, 7, 3, "#22305a");
  }
  if (!p.sitting || p.stamp > 0) {
    if (p.stamp > 0) {
      // Approving: a happy stamp in the air.
      arm(ctx, 12, -29, -2.6 + Math.sin(p.stamp * Math.PI) * 0.3, 13, NAVY, SKIN);
      roundRect(ctx, -2, -60 - Math.sin(p.stamp * Math.PI) * 4, 10, 6, 2, "#e07a5f");
      arm(ctx, -12, -29, 0.12, 13, NAVY, SKIN);
    } else {
      arm(ctx, -12, -29, 0.12 + swing, 13, NAVY, SKIN);
      arm(ctx, 12, -29, -0.12 - swing, 13, NAVY, SKIN);
    }
  }
  // Head
  const cy = -45;
  ellipse(ctx, -12.5, cy + 1, 3, 3.6, SKIN);
  ellipse(ctx, 12.5, cy + 1, 3, 3.6, SKIN);
  ellipse(ctx, 0, cy, 12.5, 12.5, SKIN);
  ctx.fillStyle = "#2d2a32";
  ctx.beginPath();
  if (p.back) {
    ctx.ellipse(0, cy - 1, 13, 12.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.moveTo(-13, cy + 1);
    ctx.bezierCurveTo(-14, cy - 14, -4, cy - 16, 1, cy - 15.5);
    ctx.bezierCurveTo(9, cy - 15, 14.5, cy - 9, 13, cy + 1);
    ctx.bezierCurveTo(11, cy - 6, 7, cy - 8.5, 3, cy - 9);
    ctx.bezierCurveTo(-1, cy - 5, -8, cy - 4, -13, cy + 1);
    ctx.fill();
    const ry = p.blink ? 0.4 : 1.9;
    ellipse(ctx, -4.5, cy + 2, 1.7, ry, INK);
    ellipse(ctx, 4.5, cy + 2, 1.7, ry, INK);
    ellipse(ctx, -7.5, cy + 6, 2.3, 1.8, alpha(CHEEK, 0.55));
    ellipse(ctx, 7.5, cy + 6, 2.3, 1.8, alpha(CHEEK, 0.55));
    ctx.beginPath();
    ctx.moveTo(-2.5, cy + 6.5);
    ctx.quadraticCurveTo(0, cy + 9, 2.5, cy + 6.5);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.3;
    ctx.lineCap = "round";
    ctx.stroke();
  }
  ctx.restore();
}

export function drawPersonHands(ctx: Ctx, hands: { x: number; y: number }[]) {
  for (const h of hands) ellipse(ctx, h.x, h.y, 4, 3.3, SKIN, "#d9a982", 1);
}

// ---------- pets ----------

export type PetPose = { facing: "left" | "right"; walk: number | null; mode: "walk" | "sit" | "sleep" | "eat" | "clap" | "roll"; t: number };

/** Sheru the jaguar. Golden coat with rosettes, long ringed tail. */
export function drawJaguar(ctx: Ctx, x: number, y: number, p: PetPose) {
  ctx.save();
  ctx.translate(x, y);
  if (p.facing === "left") ctx.scale(-1, 1);
  const coat = "#e9b04e";
  const belly = "#f8e3b6";
  const spot = "#7a4a1e";
  const s = p.walk != null ? Math.sin(p.walk) : 0;
  const rosette = (cx: number, cy: number, r = 1.6) => {
    ellipse(ctx, cx, cy, r, r * 0.8, null, alpha(spot, 0.85), 0.9);
  };
  if (p.mode === "sleep") {
    ellipse(ctx, 0, 0, 22, 6, "rgba(30,32,48,0.14)");
    ellipse(ctx, 0, -8, 19, 9, coat);
    ellipse(ctx, 2, -5, 13, 4.5, belly);
    for (const [cx, cy] of [[-10, -11], [-3, -13], [5, -12], [-6, -7], [11, -9]]) rosette(cx, cy);
    ctx.beginPath();
    ctx.moveTo(-17, -5);
    ctx.quadraticCurveTo(-24, 4, -6, 3);
    ctx.quadraticCurveTo(4, 3, 10, 1);
    ctx.strokeStyle = coat;
    ctx.lineWidth = 4.5;
    ctx.lineCap = "round";
    ctx.stroke();
    ellipse(ctx, 9, 1, 2.6, 2.4, spot);
    ellipse(ctx, 15, -8, 8, 7, coat);
    ellipse(ctx, 18.5, -6, 4, 3, belly);
    poly(ctx, [{ x: 10, y: -13 }, { x: 11, y: -18 }, { x: 14.5, y: -14.5 }], coat);
    poly(ctx, [{ x: 16, y: -14.5 }, { x: 19, y: -18 }, { x: 20, y: -13 }], coat);
    line(ctx, { x: 14.5, y: -9 }, { x: 17.5, y: -9 }, INK, 1.2);
    ellipse(ctx, 21.5, -7, 1.2, 1, "#c45f5f");
    ctx.restore();
    return;
  }
  const sitting = p.mode === "sit";
  ellipse(ctx, 0, 0, 22, 5.5, "rgba(30,32,48,0.14)");
  // Tail
  ctx.beginPath();
  const tw = Math.sin(p.t * (sitting ? 2 : 4)) * 3;
  ctx.moveTo(-15, sitting ? -8 : -15);
  ctx.bezierCurveTo(-26, sitting ? -6 : -18, -28, sitting ? -2 + tw : -26 + tw, -22, sitting ? 2 : -30 + tw);
  ctx.strokeStyle = coat;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.stroke();
  ellipse(ctx, -22, sitting ? 2 : -30 + tw, 2.4, 2.4, spot);
  if (sitting) {
    // Sitting up: rear on the floor, front legs straight.
    ellipse(ctx, -6, -9, 12, 9, coat);
    ellipse(ctx, 3, -16, 9, 12, coat);
    ellipse(ctx, 5, -12, 5, 8, belly);
    capsule(ctx, 3, -12, 4.2, 12, coat);
    capsule(ctx, 8, -12, 4.2, 12, lighten(coat, 0.05));
    for (const [cx, cy] of [[-10, -11], [-4, -14], [-1, -8], [1, -22]]) rosette(cx, cy);
  } else {
    capsule(ctx, -13, -10 + Math.max(0, s) * -2.5, 5, 10, darken(coat, 0.06));
    capsule(ctx, 6, -10 + Math.max(0, -s) * -2.5, 5, 10, darken(coat, 0.06));
    ellipse(ctx, 0, -15, 18, 8.5, coat);
    ellipse(ctx, 1, -11, 12, 3.6, belly);
    capsule(ctx, -9, -10 + Math.max(0, -s) * -2.5, 5, 10, coat);
    capsule(ctx, 10, -10 + Math.max(0, s) * -2.5, 5, 10, coat);
    for (const [cx, cy] of [[-11, -17], [-4, -20], [3, -18], [9, -20], [-7, -13], [5, -14]]) rosette(cx, cy);
  }
  // Head
  const hx = sitting ? 8 : 18;
  const hy = sitting ? -30 : -21;
  poly(ctx, [{ x: hx - 7, y: hy - 4 }, { x: hx - 6, y: hy - 11 }, { x: hx - 1.5, y: hy - 6.5 }], coat);
  poly(ctx, [{ x: hx + 1.5, y: hy - 6.5 }, { x: hx + 5.5, y: hy - 11 }, { x: hx + 7, y: hy - 4 }], coat);
  ellipse(ctx, hx - 4.6, hy - 6.2, 1.2, 1.4, "#c97b6d");
  ellipse(ctx, hx + 4.6, hy - 6.2, 1.2, 1.4, "#c97b6d");
  ellipse(ctx, hx, hy, 9, 8, coat);
  ellipse(ctx, hx + 3, hy + 3, 5.2, 3.8, belly);
  ellipse(ctx, hx + 5.5, hy + 1.4, 1.6, 1.2, "#c45f5f");
  const blink = Math.sin(p.t * 0.9 + 1) > 0.97;
  ellipse(ctx, hx + 1, hy - 2, 1.5, blink ? 0.3 : 2, INK);
  ellipse(ctx, hx + 6.6, hy - 2.4, 1.2, blink ? 0.3 : 1.8, INK);
  ellipse(ctx, hx - 4, hy + 1, 1.8, 1.5, alpha("#f59aa0", 0.5));
  rosette(hx - 4, hy - 4, 1.4);
  ctx.restore();
}

/** Momo the panda. */
export function drawPanda(ctx: Ctx, x: number, y: number, p: PetPose) {
  ctx.save();
  ctx.translate(x, y);
  if (p.facing === "left") ctx.scale(-1, 1);
  const W = "#fbfaf7";
  const K = "#2b2a30";
  ellipse(ctx, 0, 0, 15, 4.5, "rgba(30,32,48,0.14)");
  if (p.mode === "sleep") {
    ellipse(ctx, 0, -8, 15, 9, W);
    ellipse(ctx, -9, -4, 5, 4, K);
    ellipse(ctx, 8, -4, 5, 4, K);
    ellipse(ctx, 13, -11, 8, 7, W);
    ellipse(ctx, 9, -16, 3, 3, K);
    ellipse(ctx, 17, -16, 3, 3, K);
    ellipse(ctx, 12, -11, 2.6, 2, K);
    ellipse(ctx, 17, -11, 2.6, 2, K);
    line(ctx, { x: 11, y: -11 }, { x: 13, y: -11 }, W, 0.8);
    ellipse(ctx, 18.5, -8, 1.2, 0.9, K);
    ctx.restore();
    return;
  }
  const waddle = p.walk != null ? Math.sin(p.walk) * 0.08 : 0;
  ctx.rotate(waddle);
  const s = p.walk != null ? Math.sin(p.walk) : 0;
  capsule(ctx, -9, -9 + Math.max(0, s) * -2, 7, 9, K);
  capsule(ctx, 2, -9 + Math.max(0, -s) * -2, 7, 9, K);
  ellipse(ctx, 0, -14, 12.5, 11, W);
  ellipse(ctx, 0, -19, 13, 4.5, K); // shoulder band
  // Arms: clapping, eating bamboo, or by its side.
  if (p.mode === "clap") {
    const c = Math.abs(Math.sin(p.t * 12)) * 3;
    capsule(ctx, -3 - c, -30, 5, 10, K);
    capsule(ctx, -2 + c, -30, 5, 10, K);
  } else if (p.mode === "eat") {
    ctx.save();
    ctx.translate(7, -24);
    ctx.rotate(-0.5 + Math.sin(p.t * 5) * 0.08);
    ctx.fillStyle = "#86b85c";
    ctx.fillRect(-1.5, -12, 3, 22);
    ellipse(ctx, 3, -11, 5, 1.8, "#76b886", null, 1, -0.4);
    ctx.restore();
    capsule(ctx, 3, -24, 6, 9, K);
  } else {
    capsule(ctx, -14, -22, 6, 11, K);
    capsule(ctx, 8, -22, 6, 11, K);
  }
  // Head
  const hy = -31;
  ellipse(ctx, -8, hy - 8, 4, 4, K);
  ellipse(ctx, 8, hy - 8, 4, 4, K);
  ellipse(ctx, 0, hy, 11, 9.5, W);
  ellipse(ctx, -4.4, hy - 0.5, 3, 3.8, K, null, 1, 0.5);
  ellipse(ctx, 4.4, hy - 0.5, 3, 3.8, K, null, 1, -0.5);
  const blink = Math.sin(p.t * 0.8) > 0.97;
  ellipse(ctx, -4, hy - 1, 1.1, blink ? 0.2 : 1.3, "#ffffff");
  ellipse(ctx, 4, hy - 1, 1.1, blink ? 0.2 : 1.3, "#ffffff");
  ellipse(ctx, 0, hy + 3.5, 1.9, 1.3, K);
  ellipse(ctx, -7.5, hy + 3.5, 2, 1.4, alpha("#f59aa0", 0.45));
  ellipse(ctx, 7.5, hy + 3.5, 2, 1.4, alpha("#f59aa0", 0.45));
  if (p.mode === "eat") {
    ctx.beginPath();
    ctx.arc(0, hy + 6, 1.5 + Math.abs(Math.sin(p.t * 5)), 0, Math.PI);
    ctx.fillStyle = K;
    ctx.fill();
  }
  ctx.restore();
}

/** Laddoo the hamster, usually rolling about in a clear ball. */
export function drawHamster(ctx: Ctx, x: number, y: number, p: PetPose & { roll: number }) {
  ctx.save();
  ctx.translate(x, y);
  if (p.facing === "left") ctx.scale(-1, 1);
  const fur = "#e9a25f";
  const s = p.walk != null ? Math.sin(p.walk * 1.6) : 0;
  const hamster = (bx: number, by: number, sleeping: boolean) => {
    ellipse(ctx, bx, by, 6.5, 5.2, fur);
    ellipse(ctx, bx + 1.5, by + 1.6, 4, 3, "#fff3e2");
    ellipse(ctx, bx + 4.2, by - 2.4, 4, 3.6, fur);
    ellipse(ctx, bx + 2.6, by - 5.6, 1.6, 1.6, "#f2b6a6");
    ellipse(ctx, bx + 6.2, by - 1.6, 2.3, 1.8, "#fff3e2");
    if (sleeping) line(ctx, { x: bx + 4.4, y: by - 3 }, { x: bx + 6, y: by - 3 }, INK, 0.9);
    else ellipse(ctx, bx + 5.2, by - 3, 0.9, 1, INK);
    ellipse(ctx, bx + 8.1, by - 1.5, 0.7, 0.6, "#c45f5f");
    if (!sleeping) {
      ellipse(ctx, bx - 2 + s, by + 4.6, 1.4, 1, "#f2b6a6");
      ellipse(ctx, bx + 3 - s, by + 4.6, 1.4, 1, "#f2b6a6");
    }
  };
  if (p.mode === "roll") {
    ellipse(ctx, 0, 0, 11, 3.5, "rgba(30,32,48,0.14)");
    hamster(-1, -8, false);
    ellipse(ctx, 0, -11, 11.5, 11.5, "rgba(205,232,250,0.28)", "rgba(150,190,215,0.9)", 1.2);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, -11, 11, 11, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = "rgba(150,190,215,0.55)";
    ctx.lineWidth = 1;
    for (let k = 0; k < 2; k++) {
      ctx.beginPath();
      ctx.ellipse(0, -11, Math.abs(Math.cos(p.roll + k * 1.57)) * 11, 11, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(-3, -15, 5, Math.PI * 1.05, Math.PI * 1.45);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else {
    ellipse(ctx, 0, 0, 8, 2.6, "rgba(30,32,48,0.14)");
    hamster(0, -5, p.mode === "sleep");
  }
  ctx.restore();
}

// ---------- tags and bubbles (drawn in screen pixels, always on top) ----------

export const FONT = '"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';

export type TagTone = "idle" | "thinking" | "working" | "done" | "failed" | "quiet" | "you" | "pet";
const TONE: Record<TagTone, { dot: string; fg: string; bg: string }> = {
  idle: { dot: "#9a988f", fg: "#4b4a44", bg: "rgba(255,255,255,0.92)" },
  thinking: { dot: "#5b8def", fg: "#2b5785", bg: "rgba(236,243,252,0.96)" },
  working: { dot: "#e4572e", fg: "#a33518", bg: "rgba(253,236,229,0.96)" },
  done: { dot: "#3f9a5c", fg: "#2f6b3a", bg: "rgba(232,244,229,0.96)" },
  failed: { dot: "#d64532", fg: "#a3271a", bg: "rgba(250,229,223,0.97)" },
  quiet: { dot: "#c98a00", fg: "#8a5a00", bg: "rgba(252,243,214,0.97)" },
  you: { dot: "#0d1b3e", fg: "#0d1b3e", bg: "rgba(255,247,217,0.97)" },
  pet: { dot: "#e9b04e", fg: "#5c4300", bg: "rgba(255,255,255,0.92)" },
};

/** Width and height of a name tag, without drawing it. */
export function tagSize(ctx: Ctx, name: string, status: string): { w: number; h: number } {
  ctx.font = `600 11.5px ${FONT}`;
  const nw = ctx.measureText(name).width;
  ctx.font = `500 10.5px ${FONT}`;
  const sw = status ? ctx.measureText(status).width : 0;
  return { w: 22 + nw + (status ? sw + 8 : 0) + 8, h: 20 };
}

/** Name tag: coloured dot, name, and a short status. Returns its height. */
export function drawTag(ctx: Ctx, x: number, y: number, name: string, status: string, tone: TagTone, selected: boolean) {
  ctx.font = `600 11.5px ${FONT}`;
  const nw = ctx.measureText(name).width;
  ctx.font = `500 10.5px ${FONT}`;
  const sw = status ? ctx.measureText(status).width : 0;
  const w = 22 + nw + (status ? sw + 8 : 0) + 8;
  const h = 20;
  const t = TONE[tone];
  const left = x - w / 2;
  if (selected) roundRect(ctx, left - 3, y - h - 3, w + 6, h + 6, 13, "rgba(242,193,78,0.45)");
  roundRect(ctx, left, y - h, w, h, 10, t.bg, "rgba(31,36,51,0.12)", 1);
  ellipse(ctx, left + 11, y - h / 2, 3.4, 3.4, t.dot);
  ctx.fillStyle = INK;
  ctx.font = `600 11.5px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(name, left + 19, y - h / 2 + 0.5);
  if (status) {
    ctx.fillStyle = t.fg;
    ctx.font = `500 10.5px ${FONT}`;
    ctx.fillText(status, left + 19 + nw + 7, y - h / 2 + 0.5);
  }
  ctx.textBaseline = "alphabetic";
  return h;
}

export type BubbleTone = "think" | "say" | "error" | "you" | "carry";
const BUB: Record<BubbleTone, { bg: string; border: string; fg: string }> = {
  think: { bg: "#ffffff", border: "#cfd8ea", fg: INK },
  say: { bg: "#ffffff", border: "#e3dac8", fg: INK },
  error: { bg: "#fff3f0", border: "#efb7aa", fg: "#a3271a" },
  you: { bg: "#fff7d9", border: "#ecd27c", fg: "#5c4300" },
  carry: { bg: "#1f2433", border: "#1f2433", fg: "#ffffff" },
};

export function wrapLines(ctx: Ctx, text: string, maxW: number, maxLines: number, keep: "start" | "end"): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last != null && ctx.measureText(`${last} ${w}`).width <= maxW) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  const fit = (s: string, fromEnd: boolean) => {
    let t = s;
    while (t.length > 1 && ctx.measureText(fromEnd ? `…${t}` : `${t}…`).width > maxW) t = fromEnd ? t.slice(1) : t.slice(0, -1);
    return fromEnd ? `…${t}` : `${t}…`;
  };
  for (let i = 0; i < lines.length; i++) if (ctx.measureText(lines[i]).width > maxW) lines[i] = fit(lines[i], false).slice(0, -1);
  if (lines.length <= maxLines) return lines;
  if (keep === "start") {
    const out = lines.slice(0, maxLines);
    out[maxLines - 1] = fit(out[maxLines - 1], false);
    return out;
  }
  const out = lines.slice(-maxLines);
  out[0] = fit(out[0], true);
  return out;
}

/** Width and height (tail included) of a bubble, without drawing it. */
export function bubbleSize(ctx: Ctx, text: string, opts: { dots?: number | null; keep?: "start" | "end"; maxW?: number } = {}): { w: number; h: number } {
  ctx.font = `500 11px ${FONT}`;
  const lines = wrapLines(ctx, text, opts.maxW ?? 190, 2, opts.keep ?? "start");
  const dotsW = opts.dots != null ? 24 : 0;
  const tw = Math.max(0, ...lines.map((l) => ctx.measureText(l).width));
  return { w: Math.max(lines.length ? 40 : 34, tw + 20 + dotsW), h: (lines.length ? 10 + lines.length * 14 : 22) + 8 };
}

/** Speech or thought bubble whose tail points down at (x, y). */
export function drawBubble(ctx: Ctx, x: number, y: number, text: string, tone: BubbleTone, opts: { dots?: number | null; keep?: "start" | "end"; maxW?: number } = {}) {
  ctx.font = `500 11px ${FONT}`;
  const maxW = opts.maxW ?? 190;
  const lines = wrapLines(ctx, text, maxW, 2, opts.keep ?? "start");
  const dotsW = opts.dots != null ? 24 : 0;
  const tw = Math.max(0, ...lines.map((l) => ctx.measureText(l).width));
  const w = Math.max(lines.length ? 40 : 34, tw + 20 + dotsW);
  const h = lines.length ? 10 + lines.length * 14 : 22;
  const b = BUB[tone];
  const left = x - w / 2;
  const top = y - 8 - h;
  roundRect(ctx, left, top, w, h, 10, b.bg, b.border, 1.2);
  if (tone === "think") {
    ellipse(ctx, x - 2, y - 4, 3.4, 3.4, b.bg, b.border, 1.1);
    ellipse(ctx, x - 6, y + 1, 2, 2, b.bg, b.border, 1);
  } else {
    poly(ctx, [{ x: x - 5, y: top + h - 0.6 }, { x: x + 1, y: y - 0.5 }, { x: x + 5, y: top + h - 0.6 }], b.bg);
    line(ctx, { x: x - 5, y: top + h }, { x: x + 1, y: y - 0.5 }, b.border, 1.2);
    line(ctx, { x: x + 1, y: y - 0.5 }, { x: x + 5, y: top + h }, b.border, 1.2);
  }
  ctx.fillStyle = b.fg;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  lines.forEach((l, i) => ctx.fillText(l, left + 10, top + 17 + i * 14));
  if (opts.dots != null) {
    for (let i = 0; i < 3; i++) {
      const k = Math.max(0, Math.sin(opts.dots * 5 - i * 0.7));
      ellipse(ctx, left + w - 22 + i * 7, top + h / 2 - k * 2.5, 2.2, 2.2, mix("#7d8fb8", "#3d4f8a", k));
    }
  }
  return h + 8;
}

/** "Zzz" above a sleeping pet. */
export function drawZzz(ctx: Ctx, x: number, y: number, t: number) {
  ctx.font = `700 10px ${FONT}`;
  ctx.textAlign = "center";
  for (let i = 0; i < 3; i++) {
    const k = (t * 0.5 + i / 3) % 1;
    ctx.fillStyle = alpha("#3d4f8a", 0.8 * (1 - k));
    ctx.fillText("z", x + i * 5 + k * 6, y - k * 16 - i * 5);
  }
}

/** A heart, for a pet greeting you. */
export function drawHeart(ctx: Ctx, x: number, y: number, s: number, color = "#ec5f7d") {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(0, 3);
  ctx.bezierCurveTo(-6, -2, -3, -7, 0, -3.5);
  ctx.bezierCurveTo(3, -7, 6, -2, 0, 3);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}
