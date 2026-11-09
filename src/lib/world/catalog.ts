/**
 * Everything that can be placed in the studio, with its size and how people use it.
 * Pure data. The drawings for each kind live in src/components/world/draw-furniture.ts.
 *
 * Sizes are in floor tiles for rotation 0. Rotation 1 is the mirror image (width and depth swap).
 * Positions inside an item ("local" u, v) are also for rotation 0.
 */

export type Category = "Desks" | "Seating" | "Tables" | "Plants" | "Storage" | "Kitchen" | "Decor" | "Pets" | "Signs";
export type WallCategory = "Windows" | "Wall decor";

/** Where a person sits: the exact spot, and the floor tile they walk to first. Everyone sits facing the front of the item. */
export type SeatDef = { pos: [number, number]; access: [number, number] };

export type ItemDef = {
  kind: string;
  label: string;
  category: Category;
  w: number;
  d: number;
  /** Height in pixels, for clicking and drawing order. */
  h: number;
  /** Blocks walking. */
  blocks: boolean;
  /** Lies flat on the floor (rugs). Drawn under everything and never blocks. */
  flat?: boolean;
  /** A work desk that one agent (or you) can be given. */
  desk?: SeatDef;
  /** Places anyone can sit while idle (sofas, chairs). */
  seats?: SeatDef[];
  /** A floor tile in front of it where an idle agent can stand and use it (coffee, water, window). */
  spot?: [number, number];
  /** Colour choices. The first is the default. */
  colors?: string[];
  /** Default text, for items that show text (signs). */
  text?: string;
  /** This item is a home for a pet. */
  petHome?: "jaguar" | "panda" | "hamster";
};

export type WallItemDef = {
  kind: string;
  label: string;
  category: WallCategory;
  /** Width in wall segments. */
  span: number;
  /** Bottom edge above the floor, in pixels. */
  z: number;
  /** Height in pixels. */
  h: number;
  colors?: string[];
};

const WOODS = ["#e8d5b0", "#f7f3ea", "#b98a5e", "#9fb3c4"];
const FABRICS = ["#e07a5f", "#5a9bd8", "#6fae86", "#8a76c7", "#f2c14e", "#3d4f8a", "#ec8fa3"];
const RUGS = ["#f0c9a6", "#c9d6ef", "#cfe5d4", "#f3d1db", "#f6e3a8", "#d9d2ef"];

export const ITEMS: ItemDef[] = [
  // Desks
  { kind: "desk", label: "Desk", category: "Desks", w: 2, d: 1, h: 34, blocks: true, desk: { pos: [1, -0.42], access: [0, -1] }, colors: WOODS },
  { kind: "boss_desk", label: "Big desk", category: "Desks", w: 3, d: 1, h: 36, blocks: true, desk: { pos: [1.5, -0.42], access: [1, -1] }, colors: WOODS },
  // Seating
  { kind: "sofa", label: "Sofa", category: "Seating", w: 2, d: 1, h: 30, blocks: true, seats: [{ pos: [0.55, 0.5], access: [0, 1] }, { pos: [1.45, 0.5], access: [1, 1] }], colors: FABRICS },
  { kind: "armchair", label: "Armchair", category: "Seating", w: 1, d: 1, h: 30, blocks: true, seats: [{ pos: [0.5, 0.5], access: [0, 1] }], colors: FABRICS },
  { kind: "beanbag", label: "Bean bag", category: "Seating", w: 1, d: 1, h: 20, blocks: true, seats: [{ pos: [0.5, 0.52], access: [0, 1] }], colors: FABRICS },
  { kind: "stool", label: "Stool", category: "Seating", w: 1, d: 1, h: 18, blocks: true, seats: [{ pos: [0.5, 0.5], access: [0, 1] }], colors: FABRICS },
  // Tables
  { kind: "coffee_table", label: "Coffee table", category: "Tables", w: 2, d: 1, h: 16, blocks: true, colors: WOODS },
  { kind: "meeting_table", label: "Meeting table", category: "Tables", w: 2, d: 2, h: 28, blocks: true, colors: WOODS },
  { kind: "side_table", label: "Side table", category: "Tables", w: 1, d: 1, h: 22, blocks: true, colors: WOODS },
  // Plants
  { kind: "plant_tall", label: "Tall plant", category: "Plants", w: 1, d: 1, h: 76, blocks: true, colors: ["#e3a37f", "#f7f3ea", "#8fa3b8", "#2f3640"] },
  { kind: "plant_round", label: "Round plant", category: "Plants", w: 1, d: 1, h: 46, blocks: true, colors: ["#e3a37f", "#f7f3ea", "#8fa3b8", "#2f3640"] },
  { kind: "cactus", label: "Cactus", category: "Plants", w: 1, d: 1, h: 42, blocks: true, colors: ["#e3a37f", "#f7f3ea", "#8fa3b8"] },
  { kind: "flowers", label: "Flowers", category: "Plants", w: 1, d: 1, h: 34, blocks: true, colors: ["#ec8fa3", "#f2c14e", "#8a76c7", "#e07a5f"] },
  { kind: "planter", label: "Planter box", category: "Plants", w: 2, d: 1, h: 34, blocks: true, colors: WOODS },
  // Storage
  { kind: "bookshelf", label: "Bookshelf", category: "Storage", w: 2, d: 1, h: 86, blocks: true, colors: WOODS },
  { kind: "register_shelf", label: "Register shelf", category: "Storage", w: 2, d: 1, h: 86, blocks: true, colors: WOODS },
  { kind: "cabinet", label: "Filing cabinet", category: "Storage", w: 1, d: 1, h: 52, blocks: true, colors: ["#c9d1dc", "#f7f3ea", "#3d4f8a", "#e07a5f"] },
  { kind: "printer", label: "Printer", category: "Storage", w: 1, d: 1, h: 40, blocks: true },
  // Kitchen
  { kind: "coffee", label: "Coffee machine", category: "Kitchen", w: 1, d: 1, h: 52, blocks: true, spot: [0, 1] },
  { kind: "water", label: "Water cooler", category: "Kitchen", w: 1, d: 1, h: 60, blocks: true, spot: [0, 1] },
  { kind: "fridge", label: "Fridge", category: "Kitchen", w: 1, d: 1, h: 88, blocks: true, colors: ["#f2f4f7", "#9fd3c7", "#f6c7c7", "#3d4f8a"] },
  { kind: "counter", label: "Kitchen counter", category: "Kitchen", w: 2, d: 1, h: 36, blocks: true, spot: [1, 1], colors: WOODS },
  // Decor
  { kind: "rug", label: "Rug", category: "Decor", w: 3, d: 2, h: 0, blocks: false, flat: true, colors: RUGS },
  { kind: "rug_round", label: "Round rug", category: "Decor", w: 2, d: 2, h: 0, blocks: false, flat: true, colors: RUGS },
  { kind: "lamp", label: "Floor lamp", category: "Decor", w: 1, d: 1, h: 74, blocks: true, colors: ["#f2c14e", "#f7f3ea", "#ec8fa3", "#9fd3c7"] },
  { kind: "whiteboard", label: "Whiteboard", category: "Decor", w: 2, d: 1, h: 80, blocks: true },
  { kind: "divider", label: "Glass divider", category: "Decor", w: 1, d: 1, h: 54, blocks: true },
  { kind: "fish_tank", label: "Fish tank", category: "Decor", w: 2, d: 1, h: 58, blocks: true, spot: [0, 1] },
  // Pets
  { kind: "jaguar_bed", label: "Jaguar bed", category: "Pets", w: 1, d: 1, h: 10, blocks: false, petHome: "jaguar", colors: ["#3d4f8a", "#e07a5f", "#6fae86", "#8a76c7"] },
  { kind: "bamboo", label: "Bamboo (panda snack)", category: "Pets", w: 1, d: 1, h: 92, blocks: true, petHome: "panda" },
  { kind: "hamster_home", label: "Hamster home", category: "Pets", w: 2, d: 1, h: 44, blocks: true, petHome: "hamster" },
  { kind: "pet_bowl", label: "Food bowl", category: "Pets", w: 1, d: 1, h: 8, blocks: false, colors: ["#e07a5f", "#5a9bd8", "#f2c14e"] },
  // Signs
  { kind: "sign", label: "Room sign", category: "Signs", w: 1, d: 1, h: 64, blocks: true, text: "Room", colors: ["#3d4f8a", "#c2411f", "#2f7a52", "#a87a00", "#8a76c7"] },
];

export const WALL_ITEMS: WallItemDef[] = [
  { kind: "window", label: "Window", category: "Windows", span: 1, z: 30, h: 56 },
  { kind: "window_wide", label: "Wide window", category: "Windows", span: 2, z: 30, h: 56 },
  { kind: "art", label: "Picture", category: "Wall decor", span: 1, z: 44, h: 38, colors: ["#e07a5f", "#5a9bd8", "#6fae86", "#8a76c7", "#f2c14e"] },
  { kind: "clock", label: "Clock", category: "Wall decor", span: 1, z: 58, h: 26 },
  { kind: "logo", label: "NeuralBridge sign", category: "Wall decor", span: 2, z: 44, h: 40 },
  { kind: "noticeboard", label: "Noticeboard", category: "Wall decor", span: 2, z: 38, h: 46 },
  { kind: "wall_shelf", label: "Wall shelf", category: "Wall decor", span: 1, z: 56, h: 26 },
  { kind: "plan_board", label: "Plan board", category: "Wall decor", span: 2, z: 34, h: 52 },
];

export const FLOORS: { id: string; label: string }[] = [
  { id: "oak", label: "Light wood" },
  { id: "walnut", label: "Dark wood" },
  { id: "carpet_indigo", label: "Blue carpet" },
  { id: "carpet_sage", label: "Green carpet" },
  { id: "carpet_blush", label: "Pink carpet" },
  { id: "carpet_butter", label: "Yellow carpet" },
  { id: "tile_white", label: "White tiles" },
  { id: "tile_check", label: "Checker tiles" },
  { id: "concrete", label: "Concrete" },
  { id: "grass", label: "Grass" },
];

export const WALLS: { id: string; label: string }[] = [
  { id: "cream", label: "Cream paint" },
  { id: "sage", label: "Green paint" },
  { id: "sky", label: "Blue paint" },
  { id: "blush", label: "Pink paint" },
  { id: "butter", label: "Yellow paint" },
  { id: "navy", label: "Navy paint" },
  { id: "stripes", label: "Stripes" },
  { id: "dots", label: "Dots" },
  { id: "brick", label: "Brick" },
  { id: "panel", label: "Wood panels" },
];

export const PET_KINDS = ["jaguar", "panda", "hamster"] as const;
export type PetKind = (typeof PET_KINDS)[number];
export const PET_LABEL: Record<PetKind, string> = { jaguar: "Jaguar", panda: "Panda", hamster: "Hamster" };

const BY_KIND = new Map(ITEMS.map((i) => [i.kind, i]));
const WALL_BY_KIND = new Map(WALL_ITEMS.map((i) => [i.kind, i]));
export const itemDef = (kind: string): ItemDef | undefined => BY_KIND.get(kind);
export const wallItemDef = (kind: string): WallItemDef | undefined => WALL_BY_KIND.get(kind);
export const FLOOR_IDS = new Set(FLOORS.map((f) => f.id));
export const WALL_IDS = new Set(WALLS.map((w) => w.id));
