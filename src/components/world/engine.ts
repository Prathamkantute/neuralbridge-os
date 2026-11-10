/**
 * The studio engine: camera, the draw loop, everyone's movement, and mouse/touch handling for viewing and editing.
 *
 * Honesty (CLAUDE.md rule 6): what an agent does here follows its recorded status.
 * - Busy agents (thinking, working, failed) go to their desk and stay there.
 * - Typing happens only while an agent is working, and stops when it has gone quiet.
 * - Papers are carried only for a real handover event.
 * - Idle agents wander, sit in the lounge or get a coffee. None of that looks like work.
 * Pets react only to real things: something waiting for your approval, or a task finishing.
 */
import { elapsedText, silentFor, type Packet, type Station } from "@/lib/floor-state";
import { itemDef, wallItemDef } from "@/lib/world/catalog";
import * as ed from "@/lib/world/editor";
import { boxOutline, clampZoom, fitCamera, pointInPolygon, roomBounds, toScreen, toTile, viewToWorld, worldToView, zoomAt, type Camera, type Pt } from "@/lib/world/iso";
import {
  blockedGrid, deskSeat, footprint, local, loungeSeats, placementProblem, resolveSeats, useSpot, wallPlacementProblem, YOU,
  type FloorItem, type Layout, type Seat, type WallItem, type WallSide,
} from "@/lib/world/layout";
import { goesToMeeting, handoverStyle, needsDesk, petReaction, posture, QUIET_AFTER_SECONDS } from "@/lib/world/behaviour";
import { findPath, reachableTiles, type Tile } from "@/lib/world/path";
import {
  bubbleSize, drawBubble, drawDeskHands, drawHamster, drawHeart, drawJaguar, drawPanda, drawPerson, drawPersonHands, drawRobot, drawTag, drawZzz, FONT, tagSize,
  type BubbleTone, type PetPose, type TagTone,
} from "./draw-characters";
import { drawChair, drawItem } from "./draw-furniture";
import { clockHands, drawRoom, wallItemDraw, wallItemOutline, wallSegmentOutline } from "./draw-room";
import { alpha, ellipse, poly, roundRect, type Ctx } from "./paint";

/** How long a spoken office message stays above a robot. */
const SAID_MS = 9000;

export type EngineAgent = { name: string; label: string; color: string; badge?: string; note?: string };

export type Tool =
  | { kind: "select" }
  | { kind: "place"; item: string; rot: 0 | 1 }
  | { kind: "placeWall"; item: string }
  | { kind: "floor"; material: string; mode: "brush" | "fill" }
  | { kind: "wall"; style: string }
  | { kind: "seat"; who: string };

export type EditPick = { type: "item" | "wall"; id: string } | null;

export type EngineCallbacks = {
  onSelect(who: string | null): void;
  onLayout(L: Layout): void;
  onEditPick(p: EditPick): void;
  onEditError(msg: string): void;
  onPlaced(p: EditPick): void;
  /** You walked next to a teammate (or away: null). */
  onNear?(who: string | null): void;
};

type Goal =
  | { type: "desk" }
  | { type: "lounge"; seat: Seat; until: number }
  | { type: "spot"; tile: Tile; until: number }
  | { type: "wander"; tile: Tile; until: number }
  | { type: "meet"; tile: Tile }
  | { type: "deliver"; to: string; label: string; stage: "go" | "give" | "back"; until: number; target: Tile; dest: Pt };

type Actor = {
  id: string;
  label: string;
  color: string;
  badge?: string;
  /** Shown in the name tag instead of a status, e.g. "Not active yet". Never shown while the agent is busy. */
  note?: string;
  person: boolean;
  x: number;
  y: number;
  path: Pt[];
  facing: "left" | "right";
  back: boolean;
  walk: number;
  moving: boolean;
  seatedAt: Seat | null;
  sitOnItem: string | null;
  goal: Goal | null;
  nextIdleAt: number;
  celebrateUntil: number;
  lastPulse: number;
  queue: Packet[];
  blinkAt: number;
  stampUntil: number;
};

type PetMode = PetPose["mode"];
type PetActor = {
  id: string; kind: "jaguar" | "panda" | "hamster"; name: string; x: number; y: number; path: Pt[]; facing: "left" | "right";
  walk: number; moving: boolean; mode: PetMode; nextMode?: PetMode; until: number; roll: number; heartAt: number;
};

type Flight = { from: Pt; to: Pt; label: string; t0: number; dur: number };
type Drop = { at: Pt; t0: number };

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: T[]): T | undefined => xs[Math.floor(Math.random() * xs.length)];
const centre = (t: Tile): Pt => ({ x: t.x + 0.5, y: t.y + 0.5 });

export class StudioEngine {
  private canvas: HTMLCanvasElement;
  private ctx: Ctx;
  private cb: EngineCallbacks;
  /** You are walking around with the keyboard instead of sitting at your desk. */
  private roaming = false;
  private nearId: string | null = null;
  private dpr = 1;
  private vw = 0;
  private vh = 0;
  private cam: Camera = { x: 0, y: 0, zoom: 1 };
  /** Where the camera is gliding to (after clicking someone, or Fit). */
  private camGoal: Camera | null = null;
  private insets = { left: 0, right: 0, top: 0, bottom: 0 };
  private L: Layout;
  private agents: EngineAgent[] = [];
  private stations: Record<string, Station> = {};
  private waiting = 0;
  private actors = new Map<string, Actor>();
  private pets = new Map<string, PetActor>();
  private seats = new Map<string, Seat>();
  private blocked: Uint8Array;
  private free: Tile[] = [];
  private flights: Flight[] = [];
  private drops: Drop[] = [];
  private loungeTaken = new Map<string, string>();
  private raf = 0;
  private last = 0;
  private t = 0;
  private cache: HTMLCanvasElement | null = null;
  private cacheKey = "";
  private cacheScale = 1;
  private cacheOrigin = { x: 0, y: 0 };
  private layoutVersion = 0;
  private logo: HTMLImageElement | null = null;
  private reduce = false;
  private ro: ResizeObserver | null = null;
  private hits: { id: string; x0: number; y0: number; x1: number; y1: number; depth: number }[] = [];
  private hover: string | null = null;
  private clapUntil = 0;
  private fitted = false;
  /** Once the person pans or zooms, the camera stays where they put it. */
  private userMoved = false;
  // view state shared with the panels
  mode: "view" | "edit" = "view";
  tool: Tool = { kind: "select" };
  selected: string | null = null;
  editPick: EditPick = null;
  // pointer state
  private pointers = new Map<number, Pt>();
  private down: { at: Pt; button: number; moved: boolean; action: "pan" | "move" | "paint" | "pinch" | "none"; grab?: { dx: number; dy: number }; camAt?: Camera; pinchDist?: number } | null = null;
  private ghost: { x: number; y: number; ok: boolean } | null = null;
  private wallGhost: { wall: WallSide; at: number; ok: boolean } | null = null;
  private paintPreview: Layout | null = null;
  private moveGhost: { id: string; x: number; y: number; ok: boolean } | null = null;
  private wallMoveGhost: { id: string; wall: WallSide; at: number; ok: boolean } | null = null;
  private hoverTile: Tile | null = null;
  private hoverWall: { wall: WallSide; at: number } | null = null;

  constructor(canvas: HTMLCanvasElement, layout: Layout, cb: EngineCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    this.ctx = ctx;
    this.cb = cb;
    this.L = layout;
    this.blocked = blockedGrid(layout);
    this.reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const img = new Image();
    img.onload = () => {
      this.cacheKey = "";
    };
    img.src = "/brand/neuralbridge-logo-white.svg";
    this.logo = img;
    this.bindInput();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    this.unbind?.();
  }

  // ---------- inputs from the page ----------

  setInsets(i: { left: number; right: number; top: number; bottom: number }) {
    const changed = JSON.stringify(i) !== JSON.stringify(this.insets);
    this.insets = i;
    if (changed && !this.userMoved) this.fit();
  }

  setLayout(L: Layout) {
    this.L = L;
    this.layoutVersion++;
    this.cacheKey = "";
    this.blocked = blockedGrid(L);
    this.refreshSeats();
    this.refreshFree();
    // Anyone now standing inside furniture steps out; everyone re-plans their walk.
    for (const a of this.actors.values()) {
      a.path = [];
      const g = a.goal;
      if (g?.type === "lounge" && !L.items.some((i) => i.id === g.seat.itemId)) a.goal = null;
      if (!a.seatedAt) this.unstick(a);
    }
    this.loungeTaken.clear();
    for (const p of this.pets.values()) {
      p.path = [];
      this.unstick(p);
    }
    this.syncPets();
    if (!this.fitted) this.fit();
  }

  setAgents(list: EngineAgent[]) {
    this.agents = list;
    const want = new Set([YOU, ...list.map((a) => a.name)]);
    for (const id of [...this.actors.keys()]) if (!want.has(id)) this.actors.delete(id);
    this.refreshSeats();
    const mk = (id: string, label: string, color: string, person: boolean): Actor => {
      const seat = this.seats.get(id);
      const start = seat ? seat.pos : centre(pick(this.free) ?? { x: 1, y: 1 });
      return {
        id, label, color, person, x: start.x, y: start.y, path: [], facing: seat?.facing ?? "left", back: false, walk: 0, moving: false,
        seatedAt: seat ?? null, sitOnItem: null, goal: null, nextIdleAt: this.t + rand(4, 16), celebrateUntil: 0, lastPulse: -1, queue: [],
        blinkAt: this.t + rand(1, 5), stampUntil: 0,
      };
    };
    if (!this.actors.has(YOU)) this.actors.set(YOU, mk(YOU, "You", "#0d1b3e", true));
    for (const a of list) {
      const cur = this.actors.get(a.name);
      if (cur) {
        cur.label = a.label;
        cur.color = a.color;
        cur.badge = a.badge;
        cur.note = a.note;
      } else this.actors.set(a.name, { ...mk(a.name, a.label, a.color, false), badge: a.badge, note: a.note });
    }
  }

  setStations(st: Record<string, Station>) {
    this.stations = st;
  }

  setWaiting(n: number) {
    this.waiting = n;
  }

  /** A real handover event. The sender walks the work over if it is free to, otherwise it flies as a paper plane. */
  handoff(p: Packet) {
    if (p.from === p.to) return;
    const a = this.actors.get(p.from);
    const label = p.label || `${this.actors.get(p.from)?.label ?? p.from} to ${this.actors.get(p.to)?.label ?? p.to}`;
    const target = a && !a.person ? this.deliverySpot(p.to) : null;
    const style = handoverStyle({ senderIsAgent: !!a && !a.person, senderBusy: !!a && this.isBusy(a.id), senderDelivering: a?.goal?.type === "deliver", reducedMotion: this.reduce, canReach: !!target });
    if (style === "none") return;
    if (style === "fly" || !a || !target) {
      this.fly(p.from, p.to, label);
      return;
    }
    this.leaveSeat(a);
    a.goal = { type: "deliver", to: p.to, label, stage: "go", until: 0, target: target.tile, dest: target.dest };
    a.path = this.route(a, centre(target.tile));
  }

  taskFinished() {
    this.clapUntil = this.t + 3;
  }

  approved() {
    const you = this.actors.get(YOU);
    if (you) you.stampUntil = this.t + 1.4;
  }

  setMode(mode: "view" | "edit") {
    this.mode = mode;
    this.ghost = null;
    this.wallGhost = null;
    this.moveGhost = null;
    this.paintPreview = null;
    if (mode === "view") this.editPick = null;
  }

  setTool(tool: Tool) {
    this.tool = tool;
    this.ghost = null;
    this.wallGhost = null;
  }

  select(id: string | null, focus = false) {
    this.selected = id;
    if (focus && id) {
      const a = this.actors.get(id);
      const p = this.pets.get(id.replace(/^pet:/, ""));
      const pos = a ?? p;
      if (pos) {
        const s = toScreen(pos.x, pos.y, 30);
        const zoom = Math.max(this.cam.zoom, 1.05);
        const off = viewToWorld({ x: this.insets.left + (this.vw - this.insets.left - this.insets.right) / 2, y: this.insets.top + (this.vh - this.insets.top - this.insets.bottom) / 2 }, { zoom, x: 0, y: 0 }, this.vw, this.vh);
        this.camGoal = { zoom, x: s.x - off.x, y: s.y - off.y };
        if (this.reduce) this.cam = this.camGoal;
        this.userMoved = true;
      }
    }
  }

  zoomBy(f: number) {
    this.userMoved = true;
    const base = this.camGoal ?? this.cam;
    this.camGoal = zoomAt(base, f, { x: this.vw / 2, y: this.vh / 2 }, this.vw, this.vh);
    if (this.reduce) this.cam = this.camGoal;
  }

  fit(glide = false) {
    if (!this.vw || !this.vh) return;
    const goal = fitCamera(this.L.cols, this.L.rows, this.vw, this.vh, this.insets);
    if (glide && this.fitted && !this.reduce) this.camGoal = goal;
    else {
      this.cam = goal;
      this.camGoal = null;
    }
    this.fitted = true;
    this.userMoved = false;
  }

  // ---------- seats and walking ----------

  private refreshSeats() {
    this.seats = resolveSeats(this.L, this.agents.map((a) => a.name));
    for (const a of this.actors.values()) {
      const s = this.seats.get(a.id);
      if (a.seatedAt) {
        if (!s) a.seatedAt = null;
        else if (s.itemId !== a.seatedAt.itemId || s.pos.x !== a.seatedAt.pos.x || s.pos.y !== a.seatedAt.pos.y) {
          a.seatedAt = null;
          a.goal = null;
        }
      }
    }
  }

  private refreshFree() {
    const you = this.seats.get(YOU);
    const start = you ? you.access : { x: Math.floor(this.L.cols / 2), y: Math.floor(this.L.rows / 2) };
    this.free = reachableTiles(this.blocked, this.L.cols, this.L.rows, start);
    if (!this.free.length) {
      this.free = [];
      for (let y = 0; y < this.L.rows; y++) for (let x = 0; x < this.L.cols; x++) if (!this.blocked[y * this.L.cols + x]) this.free.push({ x, y });
    }
  }

  private unstick(a: { x: number; y: number }) {
    const tx = Math.floor(a.x);
    const ty = Math.floor(a.y);
    const inside = tx >= 0 && ty >= 0 && tx < this.L.cols && ty < this.L.rows;
    if (inside && !this.blocked[ty * this.L.cols + tx]) return;
    let best: Tile | null = null;
    let bd = Infinity;
    for (const t of this.free) {
      const d = Math.hypot(t.x + 0.5 - a.x, t.y + 0.5 - a.y);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    if (best) {
      a.x = best.x + 0.5;
      a.y = best.y + 0.5;
    }
  }

  private route(a: { x: number; y: number }, to: Pt): Pt[] {
    const from = { x: Math.floor(a.x), y: Math.floor(a.y) };
    const goalTile = { x: Math.floor(to.x), y: Math.floor(to.y) };
    const p = findPath(this.blocked, this.L.cols, this.L.rows, from, goalTile);
    if (!p) return [to];
    const pts = p.slice(1).map(centre);
    pts.push(to);
    return pts;
  }

  private leaveSeat(a: Actor) {
    if (a.seatedAt) {
      const acc = centre(a.seatedAt.access);
      a.seatedAt = null;
      a.path = [acc];
    }
    if (a.sitOnItem) {
      this.loungeTaken.delete(a.sitOnItem + a.id);
      for (const [k, v] of this.loungeTaken) if (v === a.id) this.loungeTaken.delete(k);
      a.sitOnItem = null;
    }
  }

  private deliverySpot(to: string): { tile: Tile; dest: Pt } | null {
    const s = this.seats.get(to);
    if (!s) return null;
    const desk = this.L.items.find((i) => i.id === s.itemId);
    if (!desk) return null;
    const f = footprint(desk);
    const def = itemDef(desk.kind);
    const front: Tile[] = [];
    const w = def?.w ?? 1;
    for (let u = 0; u < w; u++) {
      const p = local(desk, u, def?.d ?? 1);
      front.push({ x: Math.floor(p.x), y: Math.floor(p.y) });
    }
    const options = [...front, s.access];
    const okTile = options.find((t) => t.x >= 0 && t.y >= 0 && t.x < this.L.cols && t.y < this.L.rows && !this.blocked[t.y * this.L.cols + t.x]);
    if (!okTile) return null;
    const mid = { x: f.x + f.w / 2, y: f.y + f.d / 2 };
    return { tile: okTile, dest: mid };
  }

  private fly(from: string, to: string, label: string) {
    const a = this.seats.get(from);
    const b = this.seats.get(to);
    const pa = a?.pos ?? (this.actors.get(from) ? { x: this.actors.get(from)!.x, y: this.actors.get(from)!.y } : null);
    const pb = b?.pos ?? null;
    if (!pa || !pb) return;
    this.flights.push({ from: pa, to: pb, label, t0: this.t, dur: 1.8 });
    if (this.flights.length > 6) this.flights.shift();
  }

  private isBusy(id: string) {
    return needsDesk(this.stations[id]?.status);
  }

  private quiet(id: string): number | null {
    const st = this.stations[id];
    if (!st) return null;
    const s = silentFor(st, Date.now());
    return s != null && s >= QUIET_AFTER_SECONDS ? s : null;
  }

  // ---------- behaviour ----------

  private thinkActor(a: Actor) {
    if (a.person) {
      if (this.roaming) return;
      const seat = this.seats.get(YOU);
      if (seat && !a.seatedAt && !a.path.length) {
        if (Math.hypot(a.x - seat.pos.x, a.y - seat.pos.y) < 0.05) a.seatedAt = seat;
        else a.path = this.route(a, seat.pos);
      }
      return;
    }
    const st = this.stations[a.id];
    if (st && st.pulse !== a.lastPulse) {
      if (a.lastPulse >= 0 && st.status === "done") a.celebrateUntil = this.t + 2.6;
      a.lastPulse = st.pulse;
    }
    const busy = this.isBusy(a.id);
    const seat = this.seats.get(a.id);

    if (a.goal?.type === "deliver") return this.thinkDelivery(a);

    if (busy) {
      // Work has started: drop whatever it was doing and go straight to its desk.
      if (a.goal?.type !== "desk") {
        a.goal = { type: "desk" };
        // Already sitting at its own desk: stay put.
        if (!(a.seatedAt && seat && a.seatedAt.itemId === seat.itemId)) {
          const old = a.seatedAt;
          this.leaveSeat(a);
          const from = old ? centre(old.access) : { x: a.x, y: a.y };
          a.path = seat ? [...(old ? [from] : []), ...this.route(from, seat.pos)] : [];
        }
      }
      if (seat && !a.seatedAt && !a.path.length) this.sitAtDesk(a, seat);
      return;
    }
    // In a recorded boardroom meeting and not busy: stand at the meeting table until the decision.
    if (goesToMeeting(st?.status, st?.meetingSince, Date.now())) {
      if (a.goal?.type !== "meet") {
        const tile = this.meetingTile(a.id);
        if (tile) {
          this.leaveSeat(a);
          a.goal = { type: "meet", tile };
          a.path = this.route(a, centre(tile));
        }
      }
      return;
    }
    if (a.goal?.type === "meet") a.goal = null;
    // Idle (or finished): a little life, nothing that looks like work.
    if (a.goal?.type === "desk") {
      if (seat && !a.seatedAt && !a.path.length) this.sitAtDesk(a, seat);
      if (a.seatedAt && this.t > a.nextIdleAt && this.t > a.celebrateUntil) a.goal = null;
      return;
    }
    if (a.goal && "until" in a.goal) {
      if (!a.path.length && a.goal.type === "lounge" && !a.sitOnItem) {
        a.sitOnItem = a.goal.seat.itemId;
        a.facing = a.goal.seat.facing;
        a.back = false;
        a.x = a.goal.seat.pos.x;
        a.y = a.goal.seat.pos.y;
      }
      if (this.t < a.goal.until) return;
      this.leaveSeat(a);
      a.goal = null;
    }
    if (this.t < a.nextIdleAt || this.t < a.celebrateUntil || this.reduce) {
      if (!a.goal && seat && !a.seatedAt && !a.path.length) {
        a.goal = { type: "desk" };
        a.path = this.route(a, seat.pos);
      }
      return;
    }
    this.chooseIdle(a, seat);
  }

  /** A free tile next to a meeting table, not already taken by someone else in the meeting. */
  private meetingTile(who: string): Tile | null {
    const taken = new Set<string>();
    for (const [id, o] of this.actors) if (id !== who && o.goal?.type === "meet") taken.add(`${o.goal.tile.x}:${o.goal.tile.y}`);
    for (const it of this.L.items) {
      if (it.kind !== "meeting_table") continue;
      const f = footprint(it);
      for (let x = f.x - 1; x <= f.x + f.w; x++) {
        for (let y = f.y - 1; y <= f.y + f.d; y++) {
          const edge = x < f.x || x >= f.x + f.w || y < f.y || y >= f.y + f.d;
          if (!edge || x < 0 || y < 0 || x >= this.L.cols || y >= this.L.rows) continue;
          if (this.blocked[y * this.L.cols + x] || taken.has(`${x}:${y}`)) continue;
          return { x, y };
        }
      }
    }
    return null;
  }

  private chooseIdle(a: Actor, seat: Seat | undefined) {
    a.nextIdleAt = this.t + rand(6, 14);
    const r = Math.random();
    this.leaveSeat(a);
    if (r < 0.3 && seat) {
      a.goal = { type: "desk" };
      a.path = [...a.path, ...this.route(a.path.length ? a.path[a.path.length - 1] : a, seat.pos)];
      a.nextIdleAt = this.t + rand(10, 24);
      return;
    }
    if (r < 0.62) {
      const options: Seat[] = [];
      for (const it of this.L.items) for (const s of loungeSeats(it)) if (!this.loungeTaken.has(`${s.itemId}:${s.pos.x}:${s.pos.y}`)) options.push(s);
      const s = pick(options);
      if (s) {
        this.loungeTaken.set(`${s.itemId}:${s.pos.x}:${s.pos.y}`, a.id);
        a.goal = { type: "lounge", seat: s, until: this.t + rand(10, 22) };
        a.path = [...a.path, ...this.route(a.path.length ? a.path[a.path.length - 1] : a, centre(s.access)), s.pos];
        return;
      }
    }
    if (r < 0.82) {
      const spots = this.L.items.map((i) => useSpot(i)).filter((s): s is Tile => !!s && !this.blocked[s.y * this.L.cols + s.x]);
      const s = pick(spots);
      if (s) {
        a.goal = { type: "spot", tile: s, until: this.t + rand(5, 10) };
        a.path = [...a.path, ...this.route(a.path.length ? a.path[a.path.length - 1] : a, centre(s))];
        return;
      }
    }
    const tile = pick(this.free);
    if (tile) {
      a.goal = { type: "wander", tile, until: this.t + rand(3, 7) };
      a.path = [...a.path, ...this.route(a.path.length ? a.path[a.path.length - 1] : a, centre(tile))];
    }
  }

  private sitAtDesk(a: Actor, seat: Seat) {
    if (Math.hypot(a.x - seat.pos.x, a.y - seat.pos.y) > 0.05) {
      a.path = this.route(a, seat.pos);
      return;
    }
    a.seatedAt = seat;
    a.facing = seat.facing;
    a.back = false;
  }

  private thinkDelivery(a: Actor) {
    const g = a.goal;
    if (!g || g.type !== "deliver") return;
    if (g.stage === "go" && !a.path.length) {
      g.stage = "give";
      g.until = this.t + 0.9;
      // Turn towards the desk.
      const s = toScreen(g.dest.x - a.x, g.dest.y - a.y);
      a.facing = s.x < 0 ? "left" : "right";
      a.back = s.y < 0;
      this.drops.push({ at: g.dest, t0: this.t });
    } else if (g.stage === "give" && this.t >= g.until) {
      g.stage = "back";
      const next = a.queue.shift();
      if (next) {
        a.goal = null;
        this.handoff(next);
        return;
      }
      a.goal = null;
      a.nextIdleAt = this.t + rand(2, 6);
      const seat = this.seats.get(a.id);
      if (seat) {
        a.goal = { type: "desk" };
        a.path = this.route(a, seat.pos);
      }
    }
  }

  private thinkPet(p: PetActor) {
    const you = this.seats.get(YOU);
    const reaction = petReaction(p.kind, { waiting: this.waiting, taskJustFinished: this.t < this.clapUntil });
    if (reaction === "visit-you" && you) {
      // Something is waiting for you: the jaguar comes and sits by your desk until it is dealt with.
      const near = this.besideYou(p.id);
      if (near && (p.mode !== "sit" || Math.hypot(p.x - (near.x + 0.5), p.y - (near.y + 0.5)) > 0.3)) {
        if (!p.path.length && Math.hypot(p.x - (near.x + 0.5), p.y - (near.y + 0.5)) > 0.3) {
          p.mode = "walk";
          p.path = this.route(p, centre(near));
        } else if (!p.path.length) {
          p.mode = "sit";
          const d = toScreen(you.pos.x - p.x, you.pos.y - p.y);
          p.facing = d.x < 0 ? "left" : "right";
        }
      }
      p.until = this.t + 2;
      if (this.t > p.heartAt) p.heartAt = this.t + rand(3, 5);
      return;
    }
    if (reaction === "clap") {
      p.path = [];
      p.mode = "clap";
      p.until = this.clapUntil + 0.2;
      return;
    }
    if (p.path.length || this.t < p.until) return;
    const r = Math.random();
    const home = this.L.items.find((i) => itemDef(i.kind)?.petHome === p.kind);
    const homeTile = home ? this.nextTo(home) : null;
    if (this.reduce) {
      p.mode = p.kind === "panda" ? "eat" : "sleep";
      p.until = this.t + 60;
      return;
    }
    if (p.kind === "jaguar") {
      if (r < 0.35 && home) {
        const c = local(home, 0.5, 0.5);
        p.mode = "walk";
        p.path = this.route(p, c);
        p.until = this.t + rand(18, 32);
        p.nextMode = "sleep";
      } else if (r < 0.6) {
        p.mode = "sit";
        p.until = this.t + rand(4, 9);
      } else this.petWander(p, 6);
    } else if (p.kind === "panda") {
      if (r < 0.45 && homeTile) {
        p.mode = "walk";
        p.path = this.route(p, centre(homeTile));
        p.until = this.t + rand(10, 18);
        p.nextMode = "eat";
      } else if (r < 0.65) {
        p.mode = "sleep";
        p.until = this.t + rand(10, 20);
      } else this.petWander(p, 5);
    } else {
      if (r < 0.3 && homeTile) {
        p.mode = "roll";
        p.path = this.route(p, centre(homeTile));
        p.until = this.t + rand(10, 18);
        p.nextMode = "sleep";
      } else this.petWander(p, 3);
    }
  }

  private petWander(p: PetActor, rest: number) {
    const tile = pick(this.free);
    if (!tile) return;
    p.mode = p.kind === "hamster" ? "roll" : "walk";
    p.path = this.route(p, centre(tile));
    p.until = this.t + rand(1, rest);
    p.nextMode = p.kind === "hamster" ? "sit" : "sit";
  }

  private nextTo(item: FloorItem): Tile | null {
    const f = footprint(item);
    const cands: Tile[] = [];
    for (let x = f.x - 1; x <= f.x + f.w; x++) for (const y of [f.y - 1, f.y + f.d]) cands.push({ x, y });
    for (let y = f.y; y < f.y + f.d; y++) for (const x of [f.x - 1, f.x + f.w]) cands.push({ x, y });
    return cands.find((t) => t.x >= 0 && t.y >= 0 && t.x < this.L.cols && t.y < this.L.rows && !this.blocked[t.y * this.L.cols + t.x]) ?? null;
  }

  private besideYou(petId: string): Tile | null {
    const s = this.seats.get(YOU);
    if (!s) return null;
    const desk = this.L.items.find((i) => i.id === s.itemId);
    if (!desk) return null;
    const f = footprint(desk);
    const cands: Tile[] = [
      { x: f.x - 1, y: f.y }, { x: f.x + f.w, y: f.y }, { x: f.x, y: f.y - 1 }, { x: f.x - 1, y: f.y - 1 }, { x: f.x + f.w, y: f.y - 1 },
      { x: f.x, y: f.y + f.d }, { x: f.x + f.w - 1, y: f.y + f.d },
    ];
    const taken = new Set([...this.pets.values()].filter((p) => p.id !== petId && p.kind === "jaguar").map((p) => `${Math.floor(p.x)},${Math.floor(p.y)}`));
    return cands.find((t) => t.x >= 0 && t.y >= 0 && t.x < this.L.cols && t.y < this.L.rows && !this.blocked[t.y * this.L.cols + t.x] && !taken.has(`${t.x},${t.y}`) && !(t.x === s.access.x && t.y === s.access.y)) ?? null;
  }

  private syncPets() {
    const want = new Map(this.L.pets.map((p) => [p.id, p]));
    for (const id of [...this.pets.keys()]) if (!want.has(id)) this.pets.delete(id);
    for (const p of this.L.pets) {
      const cur = this.pets.get(p.id);
      if (cur) {
        cur.name = p.name;
        continue;
      }
      const home = this.L.items.find((i) => itemDef(i.kind)?.petHome === p.kind);
      const start = home ? (p.kind === "jaguar" ? local(home, 0.5, 0.5) : centre(this.nextTo(home) ?? pick(this.free) ?? { x: 1, y: 1 })) : centre(pick(this.free) ?? { x: 1, y: 1 });
      this.pets.set(p.id, {
        id: p.id, kind: p.kind, name: p.name, x: start.x, y: start.y, path: [], facing: Math.random() < 0.5 ? "left" : "right", walk: 0, moving: false,
        mode: p.kind === "panda" ? "eat" : "sleep", until: this.t + rand(5, 15), roll: 0, heartAt: 0,
      });
    }
  }

  // ---------- update ----------

  private step(dt: number) {
    for (const a of this.actors.values()) {
      this.thinkActor(a);
      // Busy agents hurry back to their desk; idle ones stroll.
      this.move(a, dt, this.isBusy(a.id) ? 5.5 : a.goal?.type === "deliver" ? 3.4 : 2.1);
      if (a.goal?.type === "deliver" && !a.path.length) this.thinkDelivery(a);
      if (this.t > a.blinkAt) a.blinkAt = this.t + rand(2.5, 6);
    }
    for (const p of this.pets.values()) {
      this.thinkPet(p);
      const was = p.path.length;
      this.move(p, dt, p.kind === "hamster" ? 2.6 : p.kind === "panda" ? 1.1 : 1.8);
      if (was && !p.path.length) {
        p.mode = p.nextMode ?? "sit";
        p.nextMode = undefined;
      }
    }
    this.flights = this.flights.filter((f) => this.t - f.t0 < f.dur);
    this.drops = this.drops.filter((d) => this.t - d.t0 < 2.5);
  }

  private move(a: { x: number; y: number; path: Pt[]; facing: "left" | "right"; walk: number; moving: boolean; back?: boolean; roll?: number }, dt: number, speed: number) {
    if (!a.path.length) {
      a.moving = false;
      return;
    }
    if (this.reduce) {
      const last = a.path[a.path.length - 1];
      a.x = last.x;
      a.y = last.y;
      a.path = [];
      a.moving = false;
      return;
    }
    let left = speed * dt;
    while (left > 0 && a.path.length) {
      const n = a.path[0];
      const dx = n.x - a.x;
      const dy = n.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d < 1e-3) {
        a.path.shift();
        continue;
      }
      const s = toScreen(dx, dy);
      a.facing = s.x < -0.5 ? "left" : s.x > 0.5 ? "right" : a.facing;
      if ("back" in a) a.back = s.y < -0.5;
      const k = Math.min(1, left / d);
      a.x += dx * k;
      a.y += dy * k;
      left -= d * k;
      if (k >= 1) a.path.shift();
    }
    a.moving = true;
    a.walk += dt * speed * 6;
    if (a.roll != null) a.roll += dt * speed * 4;
  }

  // ---------- frame ----------

  private frame = (ms: number) => {
    const dt = this.last ? Math.min(0.05, (ms - this.last) / 1000) : 0;
    this.last = ms;
    this.t += dt;
    if (this.camGoal) {
      const k = 1 - Math.exp(-dt * 7);
      const g = this.camGoal;
      this.cam = { x: this.cam.x + (g.x - this.cam.x) * k, y: this.cam.y + (g.y - this.cam.y) * k, zoom: this.cam.zoom + (g.zoom - this.cam.zoom) * k };
      if (Math.abs(g.x - this.cam.x) < 0.3 && Math.abs(g.y - this.cam.y) < 0.3 && Math.abs(g.zoom - this.cam.zoom) < 0.002) {
        this.cam = g;
        this.camGoal = null;
      }
    }
    try {
      this.step(dt);
      this.draw();
    } catch (e) {
      // Drawing must never take the page down.
      console.error(e);
    }
    this.raf = requestAnimationFrame(this.frame);
  };

  private resize() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.vw = Math.max(1, r.width);
    this.vh = Math.max(1, r.height);
    this.canvas.width = Math.round(this.vw * this.dpr);
    this.canvas.height = Math.round(this.vh * this.dpr);
    if (!this.fitted || !this.userMoved) this.fit();
  }

  private ensureCache(L: Layout) {
    const b = roomBounds(L.cols, L.rows);
    const pad = 24;
    const w = b.maxX - b.minX + pad * 2;
    const h = b.maxY - b.minY + pad * 2 + 20;
    const scale = Math.min(this.cam.zoom * this.dpr, 4096 / w, 4096 / h);
    const key = `${this.layoutVersion}:${scale.toFixed(3)}:${this.logo?.complete ? 1 : 0}:${L === this.paintPreview ? "p" : "l"}`;
    if (key === this.cacheKey && this.cache) return;
    const c = this.cache ?? document.createElement("canvas");
    c.width = Math.ceil(w * scale);
    c.height = Math.ceil(h * scale);
    const g = c.getContext("2d")!;
    g.setTransform(scale, 0, 0, scale, (-b.minX + pad) * scale, (-b.minY + pad) * scale);
    g.clearRect(b.minX - pad, b.minY - pad, w, h);
    drawRoom(g, L, this.logo);
    this.cache = c;
    this.cacheKey = key;
    this.cacheScale = scale;
    this.cacheOrigin = { x: b.minX - pad, y: b.minY - pad };
  }

  private draw() {
    const ctx = this.ctx;
    const L = this.paintPreview ?? this.L;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Background.
    const g = ctx.createLinearGradient(0, 0, 0, this.canvas.height);
    g.addColorStop(0, "#eef1f7");
    g.addColorStop(1, "#f6f2ea");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    const z = this.cam.zoom * this.dpr;
    const toCanvas = (p: Pt) => ({ x: ((p.x - this.cam.x) * this.cam.zoom + this.vw / 2) * this.dpr, y: ((p.y - this.cam.y) * this.cam.zoom + this.vh / 2) * this.dpr });
    const setWorld = () => ctx.setTransform(z, 0, 0, z, (-this.cam.x * this.cam.zoom + this.vw / 2) * this.dpr, (-this.cam.y * this.cam.zoom + this.vh / 2) * this.dpr);

    this.ensureCache(L);
    if (this.cache) {
      const o = toCanvas(this.cacheOrigin);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.cache, o.x, o.y, (this.cache.width / this.cacheScale) * z, (this.cache.height / this.cacheScale) * z);
    }
    setWorld();
    const now = new Date();
    for (const it of L.wallItems) if (it.kind === "clock") clockHands(ctx, it, it.wall, now);

    // Flat things (rugs) under everything.
    for (const it of L.items) if (itemDef(it.kind)?.flat) drawItem(ctx, it, { t: this.t });

    if (this.mode === "edit") this.drawEditFloor(ctx, L);

    // Everything else, back to front.
    type D = { depth: number; draw: () => void };
    const list: D[] = [];
    const occupied = new Map<string, Actor>();
    for (const a of this.actors.values()) if (a.seatedAt) occupied.set(a.seatedAt.itemId, a);
    for (const it of L.items) {
      const def = itemDef(it.kind);
      if (!def || def.flat) continue;
      const f = footprint(it);
      const moving = this.moveGhost?.id === it.id;
      const depth = f.x + f.w / 2 + f.y + f.d / 2;
      list.push({
        depth,
        draw: () => {
          if (moving) ctx.globalAlpha = 0.35;
          drawItem(ctx, it, { t: this.t, waiting: this.waiting });
          ctx.globalAlpha = 1;
          if (this.mode === "edit" && this.editPick?.type === "item" && this.editPick.id === it.id) this.outlineItem(ctx, it, "#f2c14e");
        },
      });
      const seat = deskSeat(it);
      if (seat) {
        const who = [...this.seats.entries()].find(([, s]) => s.itemId === it.id)?.[0];
        const accent = who ? this.actors.get(who)?.color ?? "#9aa3b8" : "#b9bec9";
        list.push({ depth: seat.pos.x + seat.pos.y - 0.05, draw: () => drawChair(ctx, seat, accent) });
        const sitter = occupied.get(it.id);
        if (sitter) {
          list.push({ depth: depth + 0.01, draw: () => this.drawHands(ctx, sitter, seat) });
        }
      }
    }
    this.hits = [];
    for (const a of this.actors.values()) {
      const depth = a.sitOnItem ? this.itemDepth(a.sitOnItem) + 0.02 : a.x + a.y;
      list.push({ depth, draw: () => this.drawActor(ctx, a, depth) });
    }
    for (const p of this.pets.values()) list.push({ depth: p.x + p.y + 0.01, draw: () => this.drawPet(ctx, p, p.x + p.y) });
    if (this.ghost && this.tool.kind === "place") {
      const it: FloorItem = { id: "ghost", kind: this.tool.item, x: this.ghost.x, y: this.ghost.y, rot: this.tool.rot };
      const f = footprint(it);
      list.push({ depth: f.x + f.w / 2 + f.y + f.d / 2 + 0.001, draw: () => this.drawGhostItem(ctx, it, this.ghost!.ok) });
    }
    if (this.moveGhost) {
      const src = L.items.find((i) => i.id === this.moveGhost!.id);
      if (src) {
        const it = { ...src, x: this.moveGhost.x, y: this.moveGhost.y };
        const f = footprint(it);
        list.push({ depth: f.x + f.w / 2 + f.y + f.d / 2 + 0.001, draw: () => this.drawGhostItem(ctx, it, this.moveGhost!.ok) });
      }
    }
    list.sort((a, b) => a.depth - b.depth);
    const editing = this.mode === "edit";
    for (const d of list) d.draw();
    if (editing) this.drawEditWalls(ctx, L);

    // Paper planes.
    for (const f of this.flights) this.drawFlight(ctx, f);
    for (const d of this.drops) {
      const k = (this.t - d.t0) / 2.5;
      const p = toScreen(d.at.x, d.at.y, 40 + k * 10);
      ctx.globalAlpha = 1 - k;
      roundRect(ctx, p.x - 6, p.y - 8, 12, 15, 1.5, "#ffffff", "#9aa3b8", 0.8);
      ctx.globalAlpha = 1;
    }

    // Tags and bubbles in screen pixels.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (!editing) this.drawLabels(ctx);
  }

  private itemDepth(id: string): number {
    const it = this.L.items.find((i) => i.id === id);
    if (!it) return 0;
    const f = footprint(it);
    return f.x + f.w / 2 + f.y + f.d / 2;
  }

  private postureOf(a: Actor) {
    return posture({
      status: this.stations[a.id]?.status,
      seatedAtDesk: !!a.seatedAt,
      onLoungeSeat: !!a.sitOnItem && !a.moving,
      moving: a.moving,
      delivering: a.goal?.type === "deliver" && a.goal.stage !== "back",
      celebrating: this.t < a.celebrateUntil,
      quiet: this.quiet(a.id) != null,
      reducedMotion: this.reduce,
    });
  }

  private drawActor(ctx: Ctx, a: Actor, depth: number) {
    const sitting = !!a.seatedAt || (!!a.sitOnItem && !a.moving);
    const p = toScreen(a.x, a.y, a.sitOnItem && !a.moving ? 8 : 0);
    const faded = this.mode === "edit";
    if (faded) ctx.globalAlpha = 0.45;
    if (this.selected === a.id && !faded) ellipse(ctx, p.x, p.y + (sitting ? -2 : 0), 18, 8, "rgba(242,193,78,0.55)");
    if (a.person) {
      const stamp = a.stampUntil > this.t ? 1 - (a.stampUntil - this.t) / 1.4 : 0;
      drawPerson(ctx, p.x, p.y, { facing: a.facing, back: a.back && !sitting, walk: a.moving ? a.walk : null, sitting, blink: this.t > a.blinkAt - 0.12, t: this.t, stamp });
    } else {
      const st = this.stations[a.id];
      const quiet = this.quiet(a.id) != null;
      // A role that is not active yet is drawn see-through while idle, so it never passes for working staff.
      if (a.note && (st?.status ?? "idle") === "idle") ctx.globalAlpha *= 0.55;
      drawRobot(ctx, p.x, p.y, {
        color: a.color,
        status: st?.status ?? "idle",
        facing: a.facing,
        back: a.back && !sitting,
        walk: a.moving ? a.walk : null,
        sitting,
        arms: this.postureOf(a).arms,
        blink: this.t > a.blinkAt - 0.12 && !quiet,
        t: quiet ? 0 : this.t,
        still: quiet || this.reduce,
        badge: a.badge,
      });
    }
    ctx.globalAlpha = 1;
    // Remember where it is, for clicks (in view pixels).
    const v = worldToView(p, this.cam, this.vw, this.vh);
    const s = this.cam.zoom;
    this.hits.push({ id: a.id, x0: v.x - 18 * s, x1: v.x + 18 * s, y0: v.y - (sitting ? 76 : 64) * s, y1: v.y + 4 * s, depth });
  }

  private drawHands(ctx: Ctx, a: Actor, seat: Seat) {
    const pose = this.postureOf(a);
    if (!a.person && pose.arms !== "desk") return;
    if (a.person && (a.goal?.type === "deliver" || this.t < a.celebrateUntil)) return;
    const fwd = 0.62;
    const side = 0.26;
    const pts = [-1, 1].map((k) => {
      const dx = seat.facing === "left" ? k * side : fwd;
      const dy = seat.facing === "left" ? fwd : k * side;
      return toScreen(seat.pos.x + dx, seat.pos.y + dy, 36);
    });
    if (this.mode === "edit") ctx.globalAlpha = 0.45;
    if (a.person) {
      if (a.stampUntil <= this.t) drawPersonHands(ctx, pts);
    } else {
      drawDeskHands(ctx, pts, a.color, pose.typing ? this.t * 14 : null);
    }
    ctx.globalAlpha = 1;
  }

  private drawPet(ctx: Ctx, p: PetActor, depth: number) {
    const s = toScreen(p.x, p.y, 0);
    if (this.mode === "edit") ctx.globalAlpha = 0.45;
    const mode: PetMode = p.moving ? (p.kind === "hamster" ? "roll" : "walk") : p.mode === "walk" || p.mode === "roll" ? (p.kind === "hamster" ? "sit" : "sit") : p.mode;
    const pose = { facing: p.facing, walk: p.moving ? p.walk : null, mode, t: this.reduce ? 0 : this.t };
    if (this.selected === `pet:${p.id}`) ellipse(ctx, s.x, s.y, 20, 8, "rgba(242,193,78,0.55)");
    if (p.kind === "jaguar") drawJaguar(ctx, s.x, s.y, pose);
    else if (p.kind === "panda") drawPanda(ctx, s.x, s.y, pose);
    else drawHamster(ctx, s.x, s.y, { ...pose, roll: p.roll });
    if (mode === "sleep" && !this.reduce) drawZzz(ctx, s.x + 10, s.y - (p.kind === "hamster" ? 12 : 22), this.t);
    if (p.kind === "jaguar" && this.waiting > 0 && !p.moving && p.mode === "sit" && !this.reduce) {
      const k = ((this.t % 3) / 3);
      ctx.globalAlpha = Math.max(0, 1 - k);
      drawHeart(ctx, s.x + 6, s.y - 40 - k * 12, 1.4);
      ctx.globalAlpha = 1;
    }
    ctx.globalAlpha = 1;
    const v = worldToView(s, this.cam, this.vw, this.vh);
    const z = this.cam.zoom;
    const h = p.kind === "hamster" ? 26 : 44;
    this.hits.push({ id: `pet:${p.id}`, x0: v.x - 24 * z, x1: v.x + 24 * z, y0: v.y - h * z, y1: v.y + 4 * z, depth });
  }

  private drawFlight(ctx: Ctx, f: Flight) {
    const k = Math.min(1, (this.t - f.t0) / f.dur);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    const a = toScreen(f.from.x, f.from.y, 50);
    const b = toScreen(f.to.x, f.to.y, 50);
    const c = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 90 };
    const u = 1 - e;
    const x = u * u * a.x + 2 * u * e * c.x + e * e * b.x;
    const y = u * u * a.y + 2 * u * e * c.y + e * e * b.y;
    const tx = 2 * u * (c.x - a.x) + 2 * e * (b.x - c.x);
    const ty = 2 * u * (c.y - a.y) + 2 * e * (b.y - c.y);
    ctx.save();
    ctx.globalAlpha = k < 0.08 ? k / 0.08 : k > 0.92 ? (1 - k) / 0.08 : 1;
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(ty, tx));
    poly(ctx, [{ x: 13, y: 0 }, { x: -11, y: -9 }, { x: -6, y: 0 }], "#ffffff");
    poly(ctx, [{ x: 13, y: 0 }, { x: -6, y: 0 }, { x: -11, y: 9 }], "#ffe08a");
    poly(ctx, [{ x: 13, y: 0 }, { x: -11, y: -9 }, { x: -6, y: 0 }, { x: -11, y: 9 }], null, "#1f2433", 1.4);
    ctx.restore();
    const v = worldToView({ x, y }, this.cam, this.vw, this.vh);
    this.pendingFlightLabels.push({ x: v.x, y: v.y + 22, text: f.label, alpha: ctx.globalAlpha });
  }

  private pendingFlightLabels: { x: number; y: number; text: string; alpha: number }[] = [];

  private drawLabels(ctx: Ctx) {
    type Label = { x: number; y: number; depth: number; w: number; h: number; draw: (y: number) => void };
    const labels: Label[] = [];
    const z = this.cam.zoom;
    const far = z < 0.5;
    for (const a of this.actors.values()) {
      // Zoomed far out (phones), only busy agents, you and the selected one keep their labels.
      const st0 = this.stations[a.id]?.status;
      if (far && !a.person && this.selected !== a.id && a.goal?.type !== "deliver" && (st0 === undefined || st0 === "idle" || st0 === "done")) continue;
      const sitting = !!a.seatedAt || !!a.sitOnItem;
      const foot = worldToView(toScreen(a.x, a.y, sitting ? 14 : 0), this.cam, this.vw, this.vh);
      const x = foot.x;
      const y = foot.y - 66 * z - 4;
      const sel = this.selected === a.id;
      let name = a.label;
      let status = "";
      let tone: TagTone = "idle";
      let bubble: { text: string; tone: BubbleTone; opts: { dots?: number | null; keep?: "start" | "end" } } | null = null;
      if (a.person) {
        name = "You";
        tone = "you";
        status = this.waiting ? `${this.waiting} waiting` : "";
        if (this.waiting > 0) bubble = { text: this.waiting === 1 ? "1 thing to approve" : `${this.waiting} things to approve`, tone: "you", opts: {} };
      } else {
        const st = this.stations[a.id];
        const quiet = this.quiet(a.id);
        const s = st?.status ?? "idle";
        tone = s;
        status = { idle: "", thinking: "Thinking", working: "Working", done: "Finished", failed: "Failed" }[s];
        if (s === "idle" && a.note) status = a.note;
        if (s === "thinking" || s === "working") {
          const e = elapsedText(st?.startedAt ?? null, Date.now());
          if (e) status += ` · ${e}`;
        }
        if (quiet != null) {
          tone = "quiet";
          status = `No update for ${quiet}s`;
        }
        if (a.goal?.type === "deliver" && a.goal.stage !== "back") bubble = { text: a.goal.label, tone: "carry", opts: {} };
        else if (s === "thinking") bubble = { text: st?.label ?? "", tone: "think", opts: { dots: this.reduce || quiet != null ? 0 : this.t } };
        else if (s === "working") bubble = { text: st?.ticker || st?.label || "Writing", tone: "say", opts: { keep: st?.ticker ? "end" : "start" } };
        else if (s === "failed") bubble = { text: st?.error ?? "Failed", tone: "error", opts: {} };
        // A real message from the office conversation, shown for a few seconds after it was said.
        else if (st?.said && Date.now() - Date.parse(st.said.at) < SAID_MS) bubble = { text: st.said.text, tone: "say", opts: {} };
      }
      const t = tagSize(ctx, name, status);
      const b = bubble ? bubbleSize(ctx, bubble.text, bubble.opts) : { w: 0, h: 0 };
      const bub = bubble;
      labels.push({
        x, y, depth: a.x + a.y, w: Math.max(t.w, b.w), h: t.h + (bub ? b.h + 2 : 0),
        draw: (yy) => {
          const h = drawTag(ctx, x, yy, name, status, tone, sel);
          if (bub) drawBubble(ctx, x, yy - h - 2, bub.text, bub.tone, bub.opts);
        },
      });
    }
    for (const p of this.pets.values()) {
      if (this.selected !== `pet:${p.id}` && this.hover !== `pet:${p.id}`) continue;
      const v = worldToView(toScreen(p.x, p.y, p.kind === "hamster" ? 26 : 48), this.cam, this.vw, this.vh);
      const kind = p.kind === "jaguar" ? "Jaguar" : p.kind === "panda" ? "Panda" : "Hamster";
      const t = tagSize(ctx, p.name, kind);
      labels.push({ x: v.x, y: v.y - 2, depth: p.x + p.y, w: t.w, h: t.h, draw: (yy) => drawTag(ctx, v.x, yy, p.name, kind, "pet", this.selected === `pet:${p.id}`) });
    }
    // Keep labels from covering each other: the nearest ones stay put, the ones behind move up a little.
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const order = [...labels].sort((a, b) => b.depth - a.depth);
    const finalY = new Map<Label, number>();
    for (const l of order) {
      let yy = l.y;
      for (let k = 0; k < 30; k++) {
        const r = { x0: l.x - l.w / 2 - 3, x1: l.x + l.w / 2 + 3, y0: yy - l.h - 3, y1: yy + 3 };
        const hit = placed.find((p) => r.x0 < p.x1 && p.x0 < r.x1 && r.y0 < p.y1 && p.y0 < r.y1);
        if (!hit) break;
        yy = Math.min(yy - 6, hit.y0 - 1);
        if (l.y - yy > 160) break;
      }
      placed.push({ x0: l.x - l.w / 2 - 3, x1: l.x + l.w / 2 + 3, y0: yy - l.h - 3, y1: yy + 3 });
      finalY.set(l, yy);
    }
    for (const l of [...labels].sort((a, b) => a.depth - b.depth)) {
      const yy = finalY.get(l) ?? l.y;
      if (l.y - yy > 6) {
        ctx.strokeStyle = "rgba(31,36,51,0.35)";
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(l.x, yy);
        ctx.lineTo(l.x, l.y + 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      l.draw(yy);
    }
    for (const f of this.pendingFlightLabels) {
      ctx.globalAlpha = f.alpha;
      ctx.font = `500 10.5px ${FONT}`;
      const text = f.text.length > 40 ? `${f.text.slice(0, 39)}…` : f.text;
      const w = ctx.measureText(text).width + 16;
      roundRect(ctx, f.x - w / 2, f.y, w, 18, 9, "#1f2433");
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.fillText(text, f.x, f.y + 12.5);
      ctx.globalAlpha = 1;
    }
    this.pendingFlightLabels = [];
  }

  // ---------- edit-mode drawing ----------

  private drawEditFloor(ctx: Ctx, L: Layout) {
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = "rgba(31,36,51,0.12)";
    ctx.beginPath();
    for (let x = 0; x <= L.cols; x++) {
      const a = toScreen(x, 0);
      const b = toScreen(x, L.rows);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    for (let y = 0; y <= L.rows; y++) {
      const a = toScreen(0, y);
      const b = toScreen(L.cols, y);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    if (this.tool.kind === "seat") {
      for (const it of L.items) {
        const seat = deskSeat(it);
        if (!seat) continue;
        this.outlineItem(ctx, it, "#5b8def");
      }
    }
    if (this.hoverTile && (this.tool.kind === "floor")) {
      const t = this.hoverTile;
      poly(ctx, [toScreen(t.x, t.y), toScreen(t.x + 1, t.y), toScreen(t.x + 1, t.y + 1), toScreen(t.x, t.y + 1)], "rgba(242,193,78,0.35)", "#c99a1d", 1.2);
    }
  }

  private drawEditWalls(ctx: Ctx, L: Layout) {
    if (this.tool.kind === "wall" && this.hoverWall) poly(ctx, wallSegmentOutline(this.hoverWall.wall, this.hoverWall.at), "rgba(242,193,78,0.25)", "#c99a1d", 1.5);
    if (this.editPick?.type === "wall") {
      const it = L.wallItems.find((w) => w.id === this.editPick!.id);
      if (it) poly(ctx, wallItemOutline(it), null, "#f2c14e", 2.5);
    }
    if (this.wallGhost && this.tool.kind === "placeWall") {
      const it: WallItem = { id: "ghost", kind: this.tool.item, wall: this.wallGhost.wall, at: this.wallGhost.at };
      ctx.globalAlpha = 0.7;
      wallItemDraw(ctx, it, it.wall, this.logo);
      ctx.globalAlpha = 1;
      poly(ctx, wallItemOutline(it), this.wallGhost.ok ? "rgba(111,174,134,0.25)" : "rgba(214,69,50,0.3)", this.wallGhost.ok ? "#2f7a52" : "#d64532", 1.5);
    }
    if (this.wallMoveGhost) {
      const src = L.wallItems.find((w) => w.id === this.wallMoveGhost!.id);
      if (src) {
        const it = { ...src, wall: this.wallMoveGhost.wall, at: this.wallMoveGhost.at };
        ctx.globalAlpha = 0.7;
        wallItemDraw(ctx, it, it.wall, this.logo);
        ctx.globalAlpha = 1;
        poly(ctx, wallItemOutline(it), this.wallMoveGhost.ok ? "rgba(111,174,134,0.25)" : "rgba(214,69,50,0.3)", this.wallMoveGhost.ok ? "#2f7a52" : "#d64532", 1.5);
      }
    }
  }

  private outlineItem(ctx: Ctx, it: FloorItem, color: string) {
    const f = footprint(it);
    poly(ctx, [toScreen(f.x, f.y), toScreen(f.x + f.w, f.y), toScreen(f.x + f.w, f.y + f.d), toScreen(f.x, f.y + f.d)], alpha(color, 0.18), color, 2);
  }

  private drawGhostItem(ctx: Ctx, it: FloorItem, ok: boolean) {
    const f = footprint(it);
    poly(ctx, [toScreen(f.x, f.y), toScreen(f.x + f.w, f.y), toScreen(f.x + f.w, f.y + f.d), toScreen(f.x, f.y + f.d)], ok ? "rgba(111,174,134,0.35)" : "rgba(214,69,50,0.35)", ok ? "#2f7a52" : "#d64532", 1.5);
    ctx.globalAlpha = 0.75;
    drawItem(ctx, it, { t: this.t });
    ctx.globalAlpha = 1;
  }

  // ---------- pointer input ----------

  private unbind: (() => void) | null = null;

  private viewPt(e: PointerEvent | WheelEvent): Pt {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private tileAt(v: Pt): Tile {
    const w = viewToWorld(v, this.cam, this.vw, this.vh);
    const t = toTile(w.x, w.y);
    return { x: Math.floor(t.x), y: Math.floor(t.y) };
  }

  private wallAt(v: Pt): { wall: WallSide; at: number } | null {
    const w = viewToWorld(v, this.cam, this.vw, this.vh);
    for (let i = 0; i < this.L.cols; i++) if (pointInPolygon(w, wallSegmentOutline("right", i))) return { wall: "right", at: i };
    for (let i = 0; i < this.L.rows; i++) if (pointInPolygon(w, wallSegmentOutline("left", i))) return { wall: "left", at: i };
    return null;
  }

  private pickAt(v: Pt): EditPick {
    const w = viewToWorld(v, this.cam, this.vw, this.vh);
    const items = [...this.L.items].sort((a, b) => {
      const fa = footprint(a);
      const fb = footprint(b);
      return fb.x + fb.w / 2 + fb.y + fb.d / 2 - (fa.x + fa.w / 2 + fa.y + fa.d / 2);
    });
    for (const it of items) {
      const def = itemDef(it.kind);
      if (!def) continue;
      const f = footprint(it);
      if (pointInPolygon(w, boxOutline(f.x, f.y, f.w, f.d, def.flat ? 1 : def.h))) {
        if (def.flat) continue;
        return { type: "item", id: it.id };
      }
    }
    for (const it of this.L.wallItems) if (pointInPolygon(w, wallItemOutline(it))) return { type: "wall", id: it.id };
    for (const it of items) {
      const def = itemDef(it.kind);
      const f = footprint(it);
      if (def?.flat && pointInPolygon(w, boxOutline(f.x, f.y, f.w, f.d, 1))) return { type: "item", id: it.id };
    }
    return null;
  }

  private hitActor(v: Pt): string | null {
    const hit = this.hits.filter((h) => v.x >= h.x0 && v.x <= h.x1 && v.y >= h.y0 && v.y <= h.y1).sort((a, b) => b.depth - a.depth)[0];
    return hit?.id ?? null;
  }

  private anchorFor(kind: string, rot: 0 | 1, t: Tile): Tile {
    const def = itemDef(kind);
    const w = rot === 1 ? def?.d ?? 1 : def?.w ?? 1;
    const d = rot === 1 ? def?.w ?? 1 : def?.d ?? 1;
    return { x: t.x - Math.floor((w - 1) / 2), y: t.y - Math.floor((d - 1) / 2) };
  }

  private bindInput() {
    const c = this.canvas;
    const onDown = (e: PointerEvent) => {
      c.setPointerCapture(e.pointerId);
      const v = this.viewPt(e);
      this.pointers.set(e.pointerId, v);
      if (this.pointers.size === 2) {
        const [p1, p2] = [...this.pointers.values()];
        this.down = { at: v, button: 0, moved: true, action: "pinch", camAt: { ...this.cam }, pinchDist: Math.hypot(p1.x - p2.x, p1.y - p2.y) };
        this.moveGhost = null;
        this.paintPreview = null;
        return;
      }
      let action: "pan" | "move" | "paint" | "none" = "pan";
      let grab: { dx: number; dy: number } | undefined;
      if (this.mode === "edit" && e.button === 0) {
        if (this.tool.kind === "select") {
          const p = this.pickAt(v);
          if (p) {
            action = "move";
            this.editPick = p;
            this.cb.onEditPick(p);
            if (p.type === "item") {
              const it = this.L.items.find((i) => i.id === p.id)!;
              const t = this.tileAt(v);
              grab = { dx: t.x - it.x, dy: t.y - it.y };
            }
          }
        } else if (this.tool.kind === "floor" || this.tool.kind === "wall") {
          action = "paint";
          this.paintPreview = this.L;
          this.paintAt(v);
        } else action = "none";
      }
      this.down = { at: v, button: e.button, moved: false, action, grab, camAt: { ...this.cam } };
    };
    const onMove = (e: PointerEvent) => {
      const v = this.viewPt(e);
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, v);
      const d = this.down;
      if (d?.action === "pinch" && this.pointers.size >= 2 && d.camAt && d.pinchDist) {
        const [p1, p2] = [...this.pointers.values()];
        const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
        const zoom = clampZoom(d.camAt.zoom * (dist / d.pinchDist));
        const before = viewToWorld(mid, d.camAt, this.vw, this.vh);
        const tmp = { ...d.camAt, zoom };
        const after = viewToWorld(mid, tmp, this.vw, this.vh);
        this.cam = { x: d.camAt.x + before.x - after.x, y: d.camAt.y + before.y - after.y, zoom };
        this.userMoved = true;
        return;
      }
      if (d) {
        if (Math.hypot(v.x - d.at.x, v.y - d.at.y) > 4) d.moved = true;
        if (!d.moved) return;
        if (d.action === "pan" && d.camAt) {
          this.userMoved = true;
          this.camGoal = null;
          this.cam = { ...d.camAt, x: d.camAt.x - (v.x - d.at.x) / this.cam.zoom, y: d.camAt.y - (v.y - d.at.y) / this.cam.zoom };
          this.canvas.style.cursor = "grabbing";
        } else if (d.action === "move" && this.editPick) {
          if (this.editPick.type === "item") {
            const it = this.L.items.find((i) => i.id === this.editPick!.id);
            if (it) {
              const t = this.tileAt(v);
              const x = t.x - (d.grab?.dx ?? 0);
              const y = t.y - (d.grab?.dy ?? 0);
              this.moveGhost = { id: it.id, x, y, ok: !placementProblem(this.L, { ...it, x, y }, it.id) };
            }
          } else {
            const wall = this.wallAt(v);
            const it = this.L.wallItems.find((i) => i.id === this.editPick!.id);
            if (wall && it) {
              const span = wallItemDef(it.kind)?.span ?? 1;
              const at = Math.max(0, wall.at - Math.floor((span - 1) / 2));
              this.wallMoveGhost = { id: it.id, wall: wall.wall, at, ok: !wallPlacementProblem(this.L, { ...it, wall: wall.wall, at }, it.id) };
            }
          }
        } else if (d.action === "paint") this.paintAt(v);
        return;
      }
      // Hovering
      if (this.mode === "edit") {
        const t = this.tileAt(v);
        this.hoverTile = t.x >= 0 && t.y >= 0 && t.x < this.L.cols && t.y < this.L.rows ? t : null;
        this.hoverWall = this.wallAt(v);
        if (this.tool.kind === "place") {
          const a = this.anchorFor(this.tool.item, this.tool.rot, t);
          const it: FloorItem = { id: "ghost", kind: this.tool.item, x: a.x, y: a.y, rot: this.tool.rot };
          this.ghost = { x: a.x, y: a.y, ok: !placementProblem(this.L, it) };
        } else if (this.tool.kind === "placeWall") {
          const w = this.hoverWall;
          if (w) {
            const span = wallItemDef(this.tool.item)?.span ?? 1;
            const at = Math.max(0, w.at - Math.floor((span - 1) / 2));
            this.wallGhost = { wall: w.wall, at, ok: !wallPlacementProblem(this.L, { id: "ghost", kind: this.tool.item, wall: w.wall, at }) };
          } else this.wallGhost = null;
        }
        const over = this.tool.kind === "select" ? this.pickAt(v) : null;
        this.canvas.style.cursor = over ? "move" : this.tool.kind === "select" ? "grab" : "crosshair";
      } else {
        const h = this.hitActor(v);
        this.hover = h;
        this.canvas.style.cursor = h ? "pointer" : "grab";
      }
    };
    const onUp = (e: PointerEvent) => {
      const v = this.viewPt(e);
      this.pointers.delete(e.pointerId);
      const d = this.down;
      this.down = null;
      this.canvas.style.cursor = "";
      if (!d) return;
      if (d.action === "pinch") {
        if (this.pointers.size === 0) this.down = null;
        return;
      }
      if (this.mode === "view") {
        if (!d.moved) {
          const h = this.hitActor(v);
          this.selected = h;
          this.cb.onSelect(h);
        }
        return;
      }
      // Edit mode
      if (d.action === "move" && this.editPick) {
        if (this.moveGhost) {
          const r = ed.moveItem(this.L, this.moveGhost.id, this.moveGhost.x, this.moveGhost.y);
          this.moveGhost = null;
          if (r.ok) this.cb.onLayout(r.layout);
          else this.cb.onEditError(r.error);
        } else if (this.wallMoveGhost) {
          const g = this.wallMoveGhost;
          this.wallMoveGhost = null;
          const r = ed.moveWallItem(this.L, g.id, g.wall, g.at);
          if (r.ok) this.cb.onLayout(r.layout);
          else this.cb.onEditError(r.error);
        }
        return;
      }
      if (d.action === "paint") {
        const L = this.paintPreview;
        this.paintPreview = null;
        if (L && L !== this.L) this.cb.onLayout(L);
        return;
      }
      if (d.moved) return;
      if (this.tool.kind === "select") {
        this.editPick = this.pickAt(v);
        this.cb.onEditPick(this.editPick);
      } else if (this.tool.kind === "place") {
        const a = this.anchorFor(this.tool.item, this.tool.rot, this.tileAt(v));
        const r = ed.placeItem(this.L, this.tool.item, a.x, a.y, this.tool.rot);
        if (r.ok) {
          this.cb.onLayout(r.layout);
          this.cb.onPlaced({ type: "item", id: r.id! });
        } else this.cb.onEditError(r.error);
      } else if (this.tool.kind === "placeWall") {
        const w = this.wallAt(v);
        if (!w) return this.cb.onEditError("Click on one of the back walls.");
        const span = wallItemDef(this.tool.item)?.span ?? 1;
        const r = ed.placeWallItem(this.L, this.tool.item, w.wall, Math.max(0, w.at - Math.floor((span - 1) / 2)));
        if (r.ok) {
          this.cb.onLayout(r.layout);
          this.cb.onPlaced({ type: "wall", id: r.id! });
        } else this.cb.onEditError(r.error);
      } else if (this.tool.kind === "seat") {
        const p = this.pickAt(v);
        const it = p?.type === "item" ? this.L.items.find((i) => i.id === p.id) : null;
        if (!it || !deskSeat(it)) return this.cb.onEditError("Click on a desk.");
        const r = ed.assignSeat(this.L, this.tool.who, it.id);
        if (r.ok) this.cb.onLayout(r.layout);
        else this.cb.onEditError(r.error);
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      this.userMoved = true;
      this.camGoal = null;
      this.cam = zoomAt(this.cam, f, this.viewPt(e), this.vw, this.vh);
    };
    const onLeave = () => {
      this.hover = null;
      this.hoverTile = null;
      this.hoverWall = null;
      this.ghost = null;
      this.wallGhost = null;
    };
    const onContext = (e: MouseEvent) => e.preventDefault();
    c.addEventListener("pointerdown", onDown);
    c.addEventListener("pointermove", onMove);
    c.addEventListener("pointerup", onUp);
    c.addEventListener("pointercancel", onUp);
    c.addEventListener("pointerleave", onLeave);
    c.addEventListener("wheel", onWheel, { passive: false });
    c.addEventListener("contextmenu", onContext);
    this.unbind = () => {
      c.removeEventListener("pointerdown", onDown);
      c.removeEventListener("pointermove", onMove);
      c.removeEventListener("pointerup", onUp);
      c.removeEventListener("pointercancel", onUp);
      c.removeEventListener("pointerleave", onLeave);
      c.removeEventListener("wheel", onWheel);
      c.removeEventListener("contextmenu", onContext);
    };
  }

  private paintAt(v: Pt) {
    const base = this.paintPreview ?? this.L;
    if (this.tool.kind === "floor") {
      const t = this.tileAt(v);
      if (t.x < 0 || t.y < 0 || t.x >= base.cols || t.y >= base.rows) return;
      const r = this.tool.mode === "fill" ? ed.fillFloor(base, t.x, t.y, this.tool.material) : ed.paintFloor(base, [t], this.tool.material);
      if (r.ok && r.layout !== base) {
        this.paintPreview = r.layout;
        this.cacheKey = "";
        this.layoutVersion++;
      }
    } else if (this.tool.kind === "wall") {
      const w = this.wallAt(v);
      if (!w) return;
      const r = ed.paintWall(base, w.wall, [w.at], this.tool.style);
      if (r.ok) {
        this.paintPreview = r.layout;
        this.cacheKey = "";
        this.layoutVersion++;
      }
    }
  }

  /** Canvas pixel position of an agent's head, for placing panels near it. */
  /** Walk your own character one tile. Screen directions: up, down, left, right. */
  walkYou(dir: "up" | "down" | "left" | "right") {
    const a = this.actors.get(YOU);
    if (!a || a.path.length > 1 || this.mode !== "view") return;
    const [dx, dy] = { up: [-1, -1], down: [1, 1], left: [-1, 1], right: [1, -1] }[dir];
    const free = (x: number, y: number) => x >= 0 && y >= 0 && x < this.L.cols && y < this.L.rows && !this.blocked[y * this.L.cols + x];
    const fx = Math.floor(a.x);
    const fy = Math.floor(a.y);
    // A screen direction is a diagonal on the grid; slide along furniture when the diagonal is blocked.
    const step = [[dx, dy], [dx, 0], [0, dy]].find(([sx, sy]) => free(fx + sx, fy + sy));
    if (!step) return this.updateNear(a.x, a.y);
    const x = fx + step[0];
    const y = fy + step[1];
    if (a.seatedAt) this.leaveSeat(a);
    this.roaming = true;
    a.path = [...a.path, centre({ x, y })];
    this.updateNear(x + 0.5, y + 0.5);
  }

  private updateNear(px: number, py: number) {
    let near: string | null = null;
    let best = 2.2;
    for (const [id, o] of this.actors) {
      if (o.person) continue;
      const d = Math.hypot(o.x - px, o.y - py);
      if (d < best) {
        best = d;
        near = id;
      }
    }
    if (near !== this.nearId) {
      this.nearId = near;
      this.cb.onNear?.(near);
    }
  }

  /** Back to your desk. */
  goHome() {
    const a = this.actors.get(YOU);
    if (!a || !this.roaming) return;
    this.roaming = false;
    a.path = [];
    this.nearId = null;
    this.cb.onNear?.(null);
  }

  screenOf(id: string): Pt | null {
    const a = this.actors.get(id);
    if (!a) return null;
    return worldToView(toScreen(a.x, a.y, 60), this.cam, this.vw, this.vh);
  }
}

