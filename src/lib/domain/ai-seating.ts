import { SHAPE_SIZE } from "./shapes";
import { CANVAS_H, CANVAS_W, clampBox, nextTableLabel } from "./floor-elements";
import { FLOOR_ELEMENT_KINDS, TABLE_SHAPES, type DiningTable, type FloorElement, type FloorElementKind, type TableShape } from "./types";

/**
 * What the AI reads from a room photo or drawing. Positions and sizes are percentages (0–100)
 * of the image width and height, measured to the centre of each item.
 */
export type SuggestedTable = { label: string; shape: TableShape; seats: number; cx: number; cy: number; w: number; h: number };
export type SuggestedElement = { kind: FloorElementKind; label: string; cx: number; cy: number; w: number; h: number; rotation: number };
export type SeatingSuggestion = { tables: SuggestedTable[]; elements: SuggestedElement[]; notes: string };

export const MAX_SUGGESTED_TABLES = 80;
export const MAX_SUGGESTED_ELEMENTS = 60;

const num = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.min(hi, Math.max(lo, n));
};
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Drops anything malformed from the AI answer and keeps numbers in range. */
export function cleanSuggestion(raw: unknown): SeatingSuggestion {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []).filter((x): x is Record<string, unknown> => !!x && typeof x === "object");
  const tables = list(o["tables"])
    .filter((t) => TABLE_SHAPES.includes(t["shape"] as TableShape))
    .slice(0, MAX_SUGGESTED_TABLES)
    .map((t): SuggestedTable => ({
      label: str(t["label"], 12),
      shape: t["shape"] as TableShape,
      seats: Math.round(num(t["seats"], 1, 30, 4)),
      cx: num(t["cx"], 0, 100, 50), cy: num(t["cy"], 0, 100, 50),
      w: num(t["w"], 1, 100, 8), h: num(t["h"], 1, 100, 8),
    }));
  const elements = list(o["elements"])
    .filter((e) => FLOOR_ELEMENT_KINDS.includes(e["kind"] as FloorElementKind))
    .slice(0, MAX_SUGGESTED_ELEMENTS)
    .map((e): SuggestedElement => ({
      kind: e["kind"] as FloorElementKind,
      label: str(e["label"], 40),
      cx: num(e["cx"], 0, 100, 50), cy: num(e["cy"], 0, 100, 50),
      w: num(e["w"], 0.5, 100, 10), h: num(e["h"], 0.5, 100, 2),
      rotation: Math.round(num(e["rotation"], -180, 180, 0)),
    }));
  return { tables, elements, notes: str(o["notes"], 400) };
}

/** Seat range for a suggested table: e.g. a 4-seat table takes 2–4 guests. */
export function seatRange(seats: number): { minSeats: number; maxSeats: number } {
  const maxSeats = Math.max(1, Math.round(seats));
  return { minSeats: maxSeats <= 2 ? 1 : Math.max(1, Math.ceil(maxSeats / 2)), maxSeats };
}

/** Area of the canvas the room image covers when shown "contained" (same as the editor background). */
export function imageFrame(imageAspect: number): { x: number; y: number; w: number; h: number } {
  const canvasAspect = CANVAS_W / CANVAS_H;
  if (!(imageAspect > 0)) return { x: 0, y: 0, w: CANVAS_W, h: CANVAS_H };
  if (imageAspect > canvasAspect) {
    const h = CANVAS_W / imageAspect;
    return { x: 0, y: (CANVAS_H - h) / 2, w: CANVAS_W, h };
  }
  const w = CANVAS_H * imageAspect;
  return { x: (CANVAS_W - w) / 2, y: 0, w, h: CANVAS_H };
}

/**
 * Turns the AI suggestion into tables and room elements for one zone, lined up with the room image.
 * Tables keep their illustrated icon proportions, scaled together so the room's density matches the photo.
 */
export function layoutFromSuggestion(input: {
  suggestion: SeatingSuggestion;
  imageAspect: number;
  zoneId: string;
  restaurantId: string;
  usedLabels: Iterable<string>;
  newId: () => string;
}): { tables: DiningTable[]; elements: FloorElement[] } {
  const f = imageFrame(input.imageAspect);
  const px = (pct: number) => f.x + (pct / 100) * f.w;
  const py = (pct: number) => f.y + (pct / 100) * f.h;
  const sx = (pct: number) => (pct / 100) * f.w;
  const sy = (pct: number) => (pct / 100) * f.h;

  const ratios = input.suggestion.tables
    .map((t) => Math.max(sx(t.w) / SHAPE_SIZE[t.shape].w, sy(t.h) / SHAPE_SIZE[t.shape].h))
    .sort((a, b) => a - b);
  const median = ratios.length ? (ratios[Math.floor(ratios.length / 2)] ?? 1) : 1;
  const k = Math.min(1.1, Math.max(0.45, median));

  const used = new Set(input.usedLabels);
  const tables = input.suggestion.tables.map((t): DiningTable => {
    let label = t.label && !used.has(t.label) ? t.label : nextTableLabel(used);
    if (used.has(label)) label = nextTableLabel(used);
    used.add(label);
    const w = Math.round(SHAPE_SIZE[t.shape].w * k);
    const h = Math.round(SHAPE_SIZE[t.shape].h * k);
    const box = clampBox({ x: Math.round(px(t.cx) - w / 2), y: Math.round(py(t.cy) - h / 2), w, h });
    return {
      id: input.newId(), restaurantId: input.restaurantId, zoneId: input.zoneId, label, shape: t.shape,
      ...seatRange(t.seats), ...box, rotation: 0, attributes: [], onlineBookable: true,
    };
  });
  const elements = input.suggestion.elements.map((e): FloorElement => {
    const w = Math.round(sx(e.w));
    const h = Math.round(sy(e.h));
    const box = clampBox({ x: Math.round(px(e.cx) - w / 2), y: Math.round(py(e.cy) - h / 2), w, h });
    return { id: input.newId(), restaurantId: input.restaurantId, zoneId: input.zoneId, kind: e.kind, label: e.label, ...box, rotation: e.rotation };
  });
  return { tables, elements };
}
