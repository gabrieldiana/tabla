import type { DiningTable, FloorElement, FloorElementKind, TableShape, Zone } from "./types";
import { SHAPE_SIZE } from "./shapes";

export const CANVAS_W = 1000;
export const CANVAS_H = 620;

export type RoomSize = { width: number; height: number };
export function roomSize(zone?: Pick<Zone, "canvasWidth" | "canvasHeight">): RoomSize {
  return { width: zone?.canvasWidth ?? CANVAS_W, height: zone?.canvasHeight ?? CANVAS_H };
}
/** Never crop existing tables or room objects when changing the drawing size. */
export function resizedRoom(size: RoomSize, boxes: readonly { x: number; y: number; w: number; h: number }[]): RoomSize {
  return {
    width: Math.min(10000, Math.max(CANVAS_W, Math.round(size.width), ...boxes.map((b) => Math.ceil(b.x + b.w)))),
    height: Math.min(10000, Math.max(CANVAS_H, Math.round(size.height), ...boxes.map((b) => Math.ceil(b.y + b.h)))),
  };
}

/** Default footprint of each room element on the 1000×620 canvas. */
export const ELEMENT_SIZE: Record<FloorElementKind, { w: number; h: number }> = {
  wall: { w: 300, h: 14 },
  window: { w: 200, h: 12 },
  door: { w: 80, h: 80 },
  bar: { w: 320, h: 70 },
  terrace: { w: 420, h: 260 },
  pillar: { w: 36, h: 36 },
  plant: { w: 50, h: 50 },
  stage: { w: 240, h: 120 },
  service: { w: 200, h: 110 },
};

/** Smallest size an element can be resized to (walls and windows stay thin). */
export const MIN_ELEMENT = 12;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Keeps a box fully inside the canvas. */
export function clampBox<T extends { x: number; y: number; w: number; h: number }>(b: T, room: RoomSize = roomSize()): T {
  const w = clamp(b.w, MIN_ELEMENT, room.width);
  const h = clamp(b.h, MIN_ELEMENT, room.height);
  return { ...b, w, h, x: clamp(b.x, 0, room.width - w), y: clamp(b.y, 0, room.height - h) };
}

/**
 * Where a table added from the table list goes on the map: the first free spot of a simple grid,
 * so switching to the floor map later shows tables neatly spread out instead of piled up.
 */
export function nextFreeSpot(shape: TableShape, taken: readonly Pick<DiningTable, "x" | "y" | "w" | "h">[], size = SHAPE_SIZE[shape], room: RoomSize = roomSize()): { x: number; y: number } {
  const gap = 20;
  for (let y = gap; y + size.h <= room.height; y += 40) {
    for (let x = gap; x + size.w <= room.width; x += 40) {
      const hit = taken.some((t) => x < t.x + t.w + gap && x + size.w + gap > t.x && y < t.y + t.h + gap && y + size.h + gap > t.y);
      if (!hit) return { x, y };
    }
  }
  return { x: Math.round(room.width / 2 - size.w / 2), y: Math.round(room.height / 2 - size.h / 2) };
}

/** Next free table name: "1", "2"… skipping names already used anywhere in the restaurant. */
export function nextTableLabel(used: Iterable<string>, start = 1): string {
  const set = new Set(used);
  let n = start;
  while (set.has(String(n))) n++;
  return String(n);
}

export function makeElement(kind: FloorElementKind, zoneId: string, restaurantId: string, id: string, at?: { x: number; y: number }, room: RoomSize = roomSize()): FloorElement {
  const size = ELEMENT_SIZE[kind];
  return clampBox({
    id, restaurantId, zoneId, kind, label: "", rotation: 0, ...size,
    x: at?.x ?? Math.round(room.width / 2 - size.w / 2), y: at?.y ?? Math.round(room.height / 2 - size.h / 2),
  }, room);
}
