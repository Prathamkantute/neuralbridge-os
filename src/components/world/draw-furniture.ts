/**
 * Every piece of furniture, drawn in code. Each item is drawn in its own local space (u along its width,
 * v along its depth, rotation 0), and the helpers below turn and place it.
 */
import { itemDef } from "@/lib/world/catalog";
import { toScreen } from "@/lib/world/iso";
import { footprint, type FloorItem, type Seat } from "@/lib/world/layout";
import { alpha, box, cylinder, darken, ellipse, flat, lighten, line, mix, onFace, poly, roundRect, SEG, shadow, type Ctx } from "./paint";

export type ItemState = {
  /** Seconds since the studio opened, for gentle ambient things (fish). */
  t: number;
  /** For your desk: how many things wait for approval (sheets in the tray, bell). */
  waiting?: number;
};

const FOOT_WOOD = "#8c6a4f";

export function drawItem(ctx: Ctx, item: FloorItem, st: ItemState) {
  const def = itemDef(item.kind);
  if (!def) return;
  const colors = def.colors ?? [];
  const color = colors[item.color ?? 0] ?? colors[0] ?? "#d9cbb3";
  const r1 = item.rot === 1;
  const L = (u: number, v: number) => (r1 ? { x: item.x + v, y: item.y + u } : { x: item.x + u, y: item.y + v });
  const S = (u: number, v: number, z = 0) => {
    const p = L(u, v);
    return toScreen(p.x, p.y, z);
  };
  const B = (u: number, v: number, z: number, w: number, d: number, h: number, c: string) => {
    if (r1) box(ctx, item.x + v, item.y + u, z, d, w, h, c);
    else box(ctx, item.x + u, item.y + v, z, w, d, h, c);
  };
  const F = (u: number, v: number, z: number, w: number, d: number, c: string, stroke?: string) => {
    if (r1) flat(ctx, item.x + v, item.y + u, z, d, w, c, stroke);
    else flat(ctx, item.x + u, item.y + v, z, w, d, c, stroke);
  };
  const C = (u: number, v: number, z: number, r: number, h: number, c: string, top?: string, rTop?: number) => {
    const p = L(u, v);
    cylinder(ctx, p.x, p.y, z, r, h, c, top, rTop);
  };
  /** Draw on the front face (v = v1) between u0 and u1 as a flat picture. */
  const face = (v1: number, u0: number, u1: number, draw: (w: number) => void) => {
    if (r1) onFace(ctx, toScreen(item.x + v1, item.y + u1, 0), "up", () => draw((u1 - u0) * SEG));
    else onFace(ctx, toScreen(item.x + u0, item.y + v1, 0), "down", () => draw((u1 - u0) * SEG));
  };
  const f = footprint(item);
  const centre = { u: def.w / 2, v: def.d / 2 };

  if (!def.flat && def.h > 12) {
    const c = L(centre.u, centre.v);
    shadow(ctx, c.x, c.y, Math.min(1.2, Math.max(def.w, def.d) * 0.42), 0.1);
  }

  switch (item.kind) {
    case "desk":
    case "boss_desk": {
      const W = def.w;
      const leg = darken(color, 0.38);
      B(0.08, 0.1, 0, 0.08, 0.08, 30, leg);
      B(W - 0.16, 0.1, 0, 0.08, 0.08, 30, leg);
      B(W - 0.68, 0.1, 6, 0.58, 0.78, 24, lighten(color, 0.04));
      face(0.88, W - 0.68, W - 0.1, (w) => {
        ctx.fillStyle = alpha(darken(color, 0.3), 0.5);
        ctx.fillRect(4, -22, w - 8, 1);
        ctx.fillRect(4, -14, w - 8, 1);
        ctx.fillStyle = darken(color, 0.35);
        ctx.fillRect(w / 2 - 3, -19, 6, 1.6);
        ctx.fillRect(w / 2 - 3, -11, 6, 1.6);
      });
      B(0.08, 0.82, 0, 0.08, 0.08, 30, leg);
      B(0, 0, 30, W, 1, 4, color);
      // Laptop: we see the back of the lid, with the NeuralBridge rings on it.
      const lu = W / 2 - 0.38;
      B(lu, 0.2, 34, 0.76, 0.42, 2, "#c9ced8");
      B(lu, 0.6, 34, 0.76, 0.05, 17, "#e2e6ee");
      face(0.65, lu, lu + 0.76, (w) => {
        ctx.strokeStyle = "#9aa3b8";
        ctx.lineWidth = 1.2;
        ellipse(ctx, w / 2 - 4, -44, 2.4, 2.4, null, "#9aa3b8", 1.2);
        ellipse(ctx, w / 2 + 4, -44, 2.4, 2.4, null, "#9aa3b8", 1.2);
        line(ctx, { x: w / 2 - 1.6, y: -44 }, { x: w / 2 + 1.6, y: -44 }, "#9aa3b8", 1.2);
      });
      // A mug and a few papers.
      C(0.3, 0.6, 34, 0.07, 9, "#fdfbf6", "#6b4a33");
      B(W - 0.55, 0.3, 34, 0.34, 0.42, 2, "#ffffff");
      B(W - 0.53, 0.32, 36, 0.34, 0.42, 1.5, "#f6f3ec");
      if (item.kind === "boss_desk") {
        // Approval tray: one sheet for each thing waiting (up to five).
        const n = Math.min(st.waiting ?? 0, 5);
        B(0.18, 0.22, 34, 0.5, 0.5, 4, "#b9c6e4");
        for (let i = 0; i < n; i++) B(0.22 + (i % 2) * 0.02, 0.26, 38 + i * 2, 0.42, 0.42, 1.6, i % 2 ? "#f8f6f0" : "#ffffff");
        // Desk bell.
        const b = S(W - 0.75, 0.75, 34);
        const ring = (st.waiting ?? 0) > 0 ? Math.sin(st.t * 14) * Math.max(0, Math.sin(st.t * 2.2)) * 0.35 : 0;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ring);
        ellipse(ctx, 0, 0, 7, 2.6, "#b58f1f");
        ctx.beginPath();
        ctx.ellipse(0, -1, 6, 6, 0, Math.PI, 0);
        ctx.fillStyle = "#f2c14e";
        ctx.fill();
        ellipse(ctx, 0, -7.6, 1.4, 1.4, "#b58f1f");
        ctx.restore();
        // A small plant.
        C(W - 0.2, 0.2, 34, 0.08, 7, "#e3a37f");
        const pl = S(W - 0.2, 0.2, 44);
        ellipse(ctx, pl.x, pl.y, 6, 5, "#6fae86");
        ellipse(ctx, pl.x - 2, pl.y - 3, 3.5, 3, "#86c29b");
      }
      break;
    }
    case "sofa":
    case "armchair": {
      const W = def.w;
      const dark = darken(color, 0.12);
      B(0.04, 0.08, 0, 0.08, 0.08, 6, FOOT_WOOD);
      B(W - 0.12, 0.08, 0, 0.08, 0.08, 6, FOOT_WOOD);
      B(0.04, 0.84, 0, 0.08, 0.08, 6, FOOT_WOOD);
      B(W - 0.12, 0.84, 0, 0.08, 0.08, 6, FOOT_WOOD);
      B(0, 0.05, 6, W, 0.9, 10, dark);
      B(0, 0.05, 16, W, 0.32, 20, color); // back
      B(0, 0.05, 16, 0.2, 0.9, 12, color); // arm
      const seatW = (W - 0.4) / (item.kind === "sofa" ? 2 : 1);
      for (let k = 0; k < (item.kind === "sofa" ? 2 : 1); k++) B(0.2 + k * seatW + 0.01, 0.37, 16, seatW - 0.02, 0.56, 6, lighten(color, 0.06));
      B(W - 0.2, 0.05, 16, 0.2, 0.9, 12, color); // arm
      if (item.kind === "sofa") {
        // Two cushions.
        const c1 = S(0.5, 0.3, 30);
        roundRect(ctx, c1.x - 5.5, c1.y - 5, 11, 10, 4, "#fff4d6");
        const c2 = S(1.5, 0.3, 30);
        roundRect(ctx, c2.x - 5.5, c2.y - 5, 11, 10, 4, lighten(color, 0.45));
      }
      break;
    }
    case "beanbag": {
      const c = S(0.5, 0.52, 0);
      ellipse(ctx, c.x, c.y - 7, 22, 12, darken(color, 0.1));
      ellipse(ctx, c.x, c.y - 11, 19, 10, color);
      ellipse(ctx, c.x - 5, c.y - 14, 8, 4, alpha("#ffffff", 0.25));
      break;
    }
    case "stool": {
      C(0.5, 0.5, 0, 0.12, 14, "#7d7f8c");
      C(0.5, 0.5, 14, 0.24, 5, color);
      break;
    }
    case "coffee_table":
    case "side_table": {
      const W = def.w;
      const top = item.kind === "side_table" ? 20 : 12;
      const leg = darken(color, 0.38);
      B(0.12, 0.15, 0, 0.07, 0.07, top, leg);
      B(W - 0.19, 0.15, 0, 0.07, 0.07, top, leg);
      B(0.12, 0.78, 0, 0.07, 0.07, top, leg);
      B(W - 0.19, 0.78, 0, 0.07, 0.07, top, leg);
      B(0.05, 0.08, top, W - 0.1, 0.84, 4, color);
      if (item.kind === "coffee_table") {
        C(0.6, 0.5, top + 4, 0.07, 7, "#fdfbf6", "#6b4a33");
        B(1.1, 0.3, top + 4, 0.5, 0.36, 2, "#3d4f8a");
        B(1.12, 0.32, top + 6, 0.46, 0.32, 2, "#e07a5f");
      } else {
        C(0.5, 0.5, top + 4, 0.1, 10, "#e3a37f");
        const p = S(0.5, 0.5, top + 18);
        ellipse(ctx, p.x, p.y, 7, 6, "#ec8fa3");
      }
      break;
    }
    case "meeting_table": {
      C(1, 1, 0, 0.12, 26, darken(color, 0.3));
      ellipse(ctx, S(1, 1, 26).x, S(1, 1, 26).y + 2, 60, 30, darken(color, 0.15));
      ellipse(ctx, S(1, 1, 28).x, S(1, 1, 28).y, 60, 30, color);
      ellipse(ctx, S(1, 1, 28).x - 14, S(1, 1, 28).y - 6, 18, 6, alpha("#ffffff", 0.25));
      C(1, 1, 28, 0.1, 10, "#fdfbf6");
      const p = S(1, 1, 44);
      ellipse(ctx, p.x, p.y, 7, 6, "#6fae86");
      break;
    }
    case "plant_tall":
    case "plant_round":
    case "cactus":
    case "flowers": {
      const pot = item.kind === "flowers" ? "#f7f3ea" : color;
      C(0.5, 0.5, 0, 0.2, 18, pot, darken(pot, 0.3), 0.24);
      const top = S(0.5, 0.5, 18);
      if (item.kind === "plant_tall") {
        const leaves: [number, number, number][] = [[-0.9, 30, 12], [0.9, 30, 12], [-0.4, 44, 13], [0.4, 46, 13], [0, 56, 12], [-1.2, 20, 10], [1.2, 22, 10]];
        leaves.forEach(([a, h, len], i) => {
          ctx.save();
          ctx.translate(top.x + a * 4, top.y - h + 18);
          ctx.rotate(a * 0.6);
          ellipse(ctx, 0, -len / 2, 4.5, len, i % 2 ? "#5d9e6f" : "#76b886");
          line(ctx, { x: 0, y: 0 }, { x: 0, y: -len * 1.4 }, alpha("#3f7a50", 0.5), 0.7);
          ctx.restore();
        });
      } else if (item.kind === "plant_round") {
        ellipse(ctx, top.x, top.y - 10, 15, 13, "#5d9e6f");
        ellipse(ctx, top.x - 5, top.y - 15, 9, 8, "#76b886");
        ellipse(ctx, top.x + 6, top.y - 13, 7, 6, "#86c29b");
      } else if (item.kind === "cactus") {
        roundRect(ctx, top.x - 5, top.y - 26, 10, 26, 5, "#6aa37a");
        roundRect(ctx, top.x - 12, top.y - 18, 6, 10, 3, "#6aa37a");
        roundRect(ctx, top.x + 6, top.y - 22, 6, 11, 3, "#6aa37a");
        ellipse(ctx, top.x, top.y - 27, 2.4, 2.4, "#ec8fa3");
      } else {
        const petals = colors[item.color ?? 0] ?? "#ec8fa3";
        line(ctx, top, { x: top.x - 5, y: top.y - 12 }, "#5d9e6f", 1.6);
        line(ctx, top, { x: top.x + 4, y: top.y - 14 }, "#5d9e6f", 1.6);
        line(ctx, top, { x: top.x, y: top.y - 17 }, "#5d9e6f", 1.6);
        for (const [dx, dy] of [[-5, -13], [4, -15], [0, -18]]) {
          ellipse(ctx, top.x + dx, top.y + dy, 4, 4, petals);
          ellipse(ctx, top.x + dx, top.y + dy, 1.4, 1.4, "#fff4b8");
        }
      }
      break;
    }
    case "planter": {
      B(0.05, 0.15, 0, def.w - 0.1, 0.7, 22, color);
      for (let k = 0; k < 4; k++) {
        const p = S(0.3 + k * 0.48, 0.5, 22);
        ellipse(ctx, p.x, p.y - 6, 12, 9, k % 2 ? "#5d9e6f" : "#76b886");
      }
      break;
    }
    case "bookshelf":
    case "register_shelf": {
      const H = 84;
      B(0, 0.05, 0, def.w, 0.45, H, color);
      face(0.5, 0, def.w, (w) => {
        ctx.fillStyle = darken(color, 0.32);
        ctx.fillRect(3, -H + 3, w - 6, H - 6);
        const shelves = 4;
        const sh = (H - 6) / shelves;
        for (let s = 0; s < shelves; s++) {
          const y0 = -3 - s * sh;
          ctx.fillStyle = color;
          ctx.fillRect(3, y0 - 2, w - 6, 2);
          let px = 6;
          let k = 0;
          while (px < w - 8) {
            const bw = item.kind === "register_shelf" ? 6 : 3 + ((s * 7 + k * 5) % 4);
            const bh = item.kind === "register_shelf" ? sh - 6 : sh - 5 - ((s + k * 3) % 4);
            const tones = ["#3d4f8a", "#5fa37f", "#e07a5f", "#e3a93b", "#8a76c7", "#3f9c9a", "#ec8fa3"];
            ctx.fillStyle = tones[(s * 3 + k) % tones.length];
            ctx.fillRect(px, y0 - 2 - bh, bw, bh);
            if (item.kind === "register_shelf") {
              ctx.fillStyle = "#fffaf0";
              ctx.fillRect(px + 1.2, y0 - 2 - bh + 4, bw - 2.4, 5);
            }
            px += bw + 1;
            k++;
            if (item.kind !== "register_shelf" && k % 5 === 4) px += 6;
          }
        }
        if (item.kind === "register_shelf") {
          roundRect(ctx, w / 2 - 22, -H - 13, 44, 12, 3, "#2f7a52");
          ctx.fillStyle = "#ffffff";
          ctx.font = "700 7.5px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("REGISTER", w / 2, -H - 4.4);
        }
      });
      break;
    }
    case "cabinet": {
      B(0.15, 0.2, 0, 0.7, 0.6, 50, color);
      face(0.8, 0.15, 0.85, (w) => {
        for (let k = 0; k < 3; k++) {
          ctx.fillStyle = alpha(darken(color, 0.3), 0.6);
          ctx.fillRect(2, -16 * (k + 1) + 1, w - 4, 1);
          ctx.fillStyle = darken(color, 0.4);
          ctx.fillRect(w / 2 - 4, -16 * k - 9, 8, 2);
        }
      });
      break;
    }
    case "printer": {
      B(0.15, 0.2, 0, 0.7, 0.6, 24, "#d6d9e0");
      B(0.12, 0.17, 24, 0.76, 0.66, 12, "#f2f3f6");
      B(0.3, 0.55, 30, 0.4, 0.3, 2, "#ffffff");
      B(0.25, 0.2, 36, 0.5, 0.3, 3, "#3b3f52");
      const led = S(0.75, 0.25, 39);
      ellipse(ctx, led.x, led.y, 1.4, 1.4, "#6cc28a");
      break;
    }
    case "coffee": {
      B(0.05, 0.1, 0, 0.9, 0.8, 32, "#d7c2a0");
      B(0.05, 0.1, 32, 0.9, 0.8, 2, "#efe6d8");
      B(0.25, 0.2, 34, 0.5, 0.45, 18, "#3b3f52");
      B(0.32, 0.6, 38, 0.36, 0.06, 8, "#2b2e3b");
      C(0.5, 0.75, 34, 0.06, 6, "#ffffff", "#6b4a33");
      const l = S(0.65, 0.25, 50);
      ellipse(ctx, l.x, l.y, 1.4, 1.4, "#e07a5f");
      break;
    }
    case "water": {
      B(0.2, 0.2, 0, 0.6, 0.6, 36, "#eef1f5");
      C(0.5, 0.5, 36, 0.2, 22, "#a9d6f7", "#cfe9fb", 0.16);
      B(0.38, 0.75, 22, 0.24, 0.06, 6, "#5a9bd8");
      break;
    }
    case "fridge": {
      B(0.1, 0.12, 0, 0.8, 0.76, 86, color);
      face(0.88, 0.1, 0.9, (w) => {
        ctx.fillStyle = alpha(darken(color, 0.3), 0.6);
        ctx.fillRect(2, -56, w - 4, 1.2);
        ctx.fillStyle = darken(color, 0.35);
        ctx.fillRect(w - 7, -50, 2, 14);
        ctx.fillRect(w - 7, -70, 2, 10);
        ellipse(ctx, 8, -66, 2.2, 2.2, "#e07a5f");
        ellipse(ctx, 14, -72, 2.2, 2.2, "#f2c14e");
        ctx.fillStyle = "#fff4b8";
        ctx.fillRect(6, -46, 9, 9);
      });
      break;
    }
    case "counter": {
      B(0.02, 0.1, 0, def.w - 0.04, 0.8, 32, lighten(color, 0.05));
      face(0.9, 0.02, def.w - 0.02, (w) => {
        ctx.fillStyle = alpha(darken(color, 0.3), 0.6);
        ctx.fillRect(w / 2, -30, 1, 28);
        ctx.fillStyle = darken(color, 0.4);
        ctx.fillRect(w / 2 - 6, -24, 3, 6);
        ctx.fillRect(w / 2 + 3, -24, 3, 6);
      });
      B(0, 0.08, 32, def.w, 0.84, 4, "#efe6d8");
      // Fruit bowl and a kettle.
      const fb = S(0.5, 0.5, 36);
      ellipse(ctx, fb.x, fb.y, 10, 4, "#ffffff");
      ellipse(ctx, fb.x - 3, fb.y - 3, 3.2, 3.2, "#f2a33a");
      ellipse(ctx, fb.x + 2, fb.y - 3.6, 3.2, 3.2, "#e05a4f");
      ellipse(ctx, fb.x + 0, fb.y - 6.4, 3, 3, "#9acd52");
      C(1.45, 0.5, 36, 0.12, 12, "#e07a5f", "#c9583d");
      break;
    }
    case "rug": {
      const inset = 0.08;
      F(inset, inset, 0.5, def.w - 2 * inset, def.d - 2 * inset, color);
      F(inset + 0.18, inset + 0.18, 0.6, def.w - 2 * inset - 0.36, def.d - 2 * inset - 0.36, lighten(color, 0.25));
      F(inset + 0.32, inset + 0.32, 0.7, def.w - 2 * inset - 0.64, def.d - 2 * inset - 0.64, color);
      break;
    }
    case "rug_round": {
      const c = S(1, 1, 0.5);
      ellipse(ctx, c.x, c.y, 82, 41, color);
      ellipse(ctx, c.x, c.y, 62, 31, lighten(color, 0.25));
      ellipse(ctx, c.x, c.y, 42, 21, color);
      break;
    }
    case "lamp": {
      C(0.5, 0.5, 0, 0.16, 3, "#3b3f52");
      C(0.5, 0.5, 3, 0.025, 50, "#3b3f52");
      C(0.5, 0.5, 52, 0.22, 18, color, lighten(color, 0.4), 0.14);
      const g = S(0.5, 0.5, 52);
      ellipse(ctx, g.x, g.y + 2, 12, 5, alpha("#fff6c9", 0.6));
      break;
    }
    case "whiteboard": {
      B(0.2, 0.42, 0, 0.06, 0.16, 46, "#9aa3b8");
      B(def.w - 0.26, 0.42, 0, 0.06, 0.16, 46, "#9aa3b8");
      B(0.05, 0.45, 26, def.w - 0.1, 0.06, 52, "#c9ced8");
      face(0.51, 0.05, def.w - 0.05, (w) => {
        roundRect(ctx, 2, -76, w - 4, 48, 2, "#ffffff");
        const notes = ["#fff1a8", "#ffd6dc", "#d4e6ff", "#d9f2dc"];
        notes.forEach((c, i) => {
          ctx.fillStyle = c;
          ctx.fillRect(7 + i * ((w - 14) / 4), -70 + (i % 2) * 6, (w - 14) / 4 - 4, 14);
        });
        ctx.fillStyle = alpha("#8a93a8", 0.6);
        ctx.fillRect(8, -44, w * 0.55, 1.4);
        ctx.fillRect(8, -39, w * 0.35, 1.4);
      });
      break;
    }
    case "divider": {
      B(0, 0.45, 0, 1, 0.1, 4, "#9aa3b8");
      const pts = [S(0, 0.5, 4), S(1, 0.5, 4), S(1, 0.5, 52), S(0, 0.5, 52)];
      poly(ctx, pts, "rgba(190,222,240,0.38)", "rgba(140,170,190,0.7)", 1);
      line(ctx, S(0.15, 0.5, 44), S(0.35, 0.5, 20), alpha("#ffffff", 0.7), 1.2);
      B(0, 0.45, 52, 1, 0.1, 3, "#9aa3b8");
      break;
    }
    case "fish_tank": {
      B(0.02, 0.15, 0, def.w - 0.04, 0.7, 24, "#3d4f8a");
      const z0 = 24;
      const back = [S(0.06, 0.2, z0), S(def.w - 0.06, 0.2, z0), S(def.w - 0.06, 0.2, z0 + 32), S(0.06, 0.2, z0 + 32)];
      poly(ctx, back, "#8fd0ee");
      // Sand, weed and two fish that drift about (decoration, not work).
      B(0.06, 0.2, z0, def.w - 0.12, 0.6, 5, "#f1dfb1");
      for (const u of [0.35, 1.5]) {
        const p = S(u, 0.5, z0 + 5);
        ellipse(ctx, p.x, p.y - 8, 2.5, 9, "#5d9e6f");
      }
      [["#f2a33a", 0], ["#ec8fa3", 2.1]].forEach(([c, ph], i) => {
        const k = st.t * 0.35 + Number(ph);
        const u = 0.4 + (Math.sin(k) * 0.5 + 0.5) * (def.w - 0.8);
        const p = S(u, 0.5, z0 + 14 + i * 7 + Math.sin(k * 3) * 2);
        const dir = Math.cos(k) >= 0 ? 1 : -1;
        ellipse(ctx, p.x, p.y, 4.5, 2.6, String(c));
        poly(ctx, [{ x: p.x - dir * 4, y: p.y }, { x: p.x - dir * 8, y: p.y - 3 }, { x: p.x - dir * 8, y: p.y + 3 }], String(c));
        ellipse(ctx, p.x + dir * 2, p.y - 0.6, 0.8, 0.8, "#1f2433");
      });
      const front = [S(0.06, 0.8, z0), S(def.w - 0.06, 0.8, z0), S(def.w - 0.06, 0.8, z0 + 32), S(0.06, 0.8, z0 + 32)];
      poly(ctx, front, "rgba(170,220,245,0.35)", "rgba(120,170,200,0.8)", 1);
      const side = [S(def.w - 0.06, 0.2, z0), S(def.w - 0.06, 0.8, z0), S(def.w - 0.06, 0.8, z0 + 32), S(def.w - 0.06, 0.2, z0 + 32)];
      poly(ctx, side, "rgba(150,205,235,0.3)", "rgba(120,170,200,0.8)", 1);
      B(0, 0.18, z0 + 32, def.w, 0.64, 3, "#3d4f8a");
      break;
    }
    case "jaguar_bed": {
      const c = S(0.5, 0.5, 0);
      ellipse(ctx, c.x, c.y, 27, 14, darken(color, 0.12));
      ellipse(ctx, c.x, c.y - 3, 25, 12.5, color);
      ellipse(ctx, c.x, c.y - 2, 18, 8.5, lighten(color, 0.45));
      break;
    }
    case "bamboo": {
      C(0.5, 0.5, 0, 0.24, 14, "#7d6650", "#5a4636", 0.26);
      const top = S(0.5, 0.5, 14);
      const stalks: [number, number][] = [[-6, 78], [-1, 88], [5, 70], [9, 60]];
      stalks.forEach(([dx, h]) => {
        ctx.fillStyle = "#86b85c";
        ctx.fillRect(top.x + dx - 1.6, top.y - h, 3.2, h);
        ctx.fillStyle = "#5f9142";
        for (let k = 12; k < h; k += 14) ctx.fillRect(top.x + dx - 2, top.y - k, 4, 1.6);
        ellipse(ctx, top.x + dx + 5, top.y - h + 6, 6, 2, "#76b886", null, 1, -0.5);
        ellipse(ctx, top.x + dx - 5, top.y - h + 12, 6, 2, "#5d9e6f", null, 1, 0.5);
      });
      break;
    }
    case "hamster_home": {
      B(0.05, 0.15, 0, def.w - 0.1, 0.7, 6, "#e3a37f");
      B(0.07, 0.17, 6, def.w - 0.14, 0.66, 2, "#f6e7c8");
      // A tiny house and the wheel.
      B(0.2, 0.3, 8, 0.45, 0.4, 12, "#f2c14e");
      const roofA = S(0.2, 0.5, 26);
      const roofB = S(0.65, 0.5, 26);
      poly(ctx, [S(0.2, 0.3, 20), S(0.65, 0.3, 20), S(0.65, 0.7, 20), S(0.2, 0.7, 20)], "#e07a5f");
      line(ctx, roofA, roofB, alpha("#ffffff", 0.3), 1);
      const wc = S(1.4, 0.5, 22);
      ellipse(ctx, wc.x, wc.y, 13, 13, null, "#5a9bd8", 2.5);
      ellipse(ctx, wc.x, wc.y, 1.8, 1.8, "#5a9bd8");
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        line(ctx, wc, { x: wc.x + Math.cos(a) * 12, y: wc.y + Math.sin(a) * 12 }, alpha("#5a9bd8", 0.6), 0.8);
      }
      // Wire cage.
      const cage = [S(0.05, 0.15, 8), S(def.w - 0.05, 0.15, 8), S(def.w - 0.05, 0.85, 8), S(0.05, 0.85, 8)];
      const cageTop = [S(0.05, 0.15, 42), S(def.w - 0.05, 0.15, 42), S(def.w - 0.05, 0.85, 42), S(0.05, 0.85, 42)];
      ctx.lineWidth = 0.7;
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        const a = { x: cage[3].x + (cage[2].x - cage[3].x) * t, y: cage[3].y + (cage[2].y - cage[3].y) * t };
        const b = { x: cageTop[3].x + (cageTop[2].x - cageTop[3].x) * t, y: cageTop[3].y + (cageTop[2].y - cageTop[3].y) * t };
        line(ctx, a, b, alpha("#9aa3b8", 0.75), 0.7);
      }
      for (let k = 0; k <= 5; k++) {
        const t = k / 5;
        const a = { x: cage[1].x + (cage[2].x - cage[1].x) * t, y: cage[1].y + (cage[2].y - cage[1].y) * t };
        const b = { x: cageTop[1].x + (cageTop[2].x - cageTop[1].x) * t, y: cageTop[1].y + (cageTop[2].y - cageTop[1].y) * t };
        line(ctx, a, b, alpha("#9aa3b8", 0.75), 0.7);
      }
      poly(ctx, cageTop, "rgba(220,226,236,0.25)", "#9aa3b8", 1);
      break;
    }
    case "pet_bowl": {
      const c = S(0.5, 0.5, 0);
      ellipse(ctx, c.x, c.y, 10, 5, darken(color, 0.15));
      ellipse(ctx, c.x, c.y - 2.5, 9, 4.2, color);
      ellipse(ctx, c.x, c.y - 2.5, 6.5, 2.8, "#b57c4f");
      break;
    }
    case "sign": {
      // A little board on a pole, always facing you so it is easy to read.
      C(0.5, 0.5, 0, 0.13, 3, "#3b3f52");
      C(0.5, 0.5, 3, 0.025, 34, "#3b3f52");
      const text = (item.text ?? def.text ?? "").slice(0, 24);
      const top = S(0.5, 0.5, 40);
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      const tw = Math.max(30, ctx.measureText(text).width + 16);
      roundRect(ctx, top.x - tw / 2, top.y - 20, tw, 20, 6, darken(color, 0.2));
      roundRect(ctx, top.x - tw / 2, top.y - 22, tw, 20, 6, color);
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, top.x, top.y - 11.5);
      ctx.textBaseline = "alphabetic";
      break;
    }
    default:
      B(0, 0, 0, f.w, f.d, def.h, color);
  }
}

/** An office chair at a desk seat. Its back is behind whoever sits in it. */
export function drawChair(ctx: Ctx, seat: Seat, accent: string) {
  const r1 = seat.facing === "right";
  const back = r1 ? { x: seat.pos.x - 0.26, y: seat.pos.y } : { x: seat.pos.x, y: seat.pos.y - 0.26 };
  const c = toScreen(seat.pos.x, seat.pos.y, 0);
  shadow(ctx, seat.pos.x, seat.pos.y, 0.32, 0.12);
  ellipse(ctx, c.x, c.y - 1, 11, 5, "#4a5160");
  ctx.fillStyle = "#4a5160";
  ctx.fillRect(c.x - 1.5, c.y - 18, 3, 17);
  const b = toScreen(back.x, back.y, 22);
  roundRect(ctx, b.x - 10, b.y - 24, 20, 26, 7, mix(accent, "#3b3f52", 0.35));
  roundRect(ctx, b.x - 8, b.y - 22, 16, 21, 6, accent);
  ellipse(ctx, c.x, c.y - 19, 13, 6.5, mix(accent, "#3b3f52", 0.25));
  ellipse(ctx, c.x, c.y - 21, 12, 5.8, lighten(accent, 0.1));
}
