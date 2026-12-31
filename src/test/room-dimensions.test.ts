import { describe, expect, it } from "vitest";
import { clampBox, makeElement, nextFreeSpot, resizedRoom, roomSize } from "@/lib/domain/floor-elements";

describe("large-zone drawing dimensions", () => {
  it("keeps existing zones at their original size", () => {
    expect(roomSize()).toEqual({ width: 1000, height: 620 });
  });
  it("enlarges without repositioning existing objects and prevents cropping on shrink", () => {
    const boxes = [{ x: 1700, y: 1100, w: 120, h: 100 }];
    expect(resizedRoom({ width: 3000, height: 2000 }, boxes)).toEqual({ width: 3000, height: 2000 });
    expect(resizedRoom({ width: 1000, height: 620 }, boxes)).toEqual({ width: 1820, height: 1200 });
    expect(boxes[0]).toEqual({ x: 1700, y: 1100, w: 120, h: 100 });
  });
  it("allows placement and room elements beyond the old canvas boundary", () => {
    const room = { width: 3000, height: 2000 };
    expect(clampBox({ x: 1800, y: 1000, w: 120, h: 100 }, room).x).toBe(1800);
    expect(makeElement("plant", "z", "r", "p", undefined, room).x).toBe(1475);
    const occupied = [{ x: 0, y: 0, w: 1100, h: 620 }];
    expect(nextFreeSpot("square4", occupied, { w: 120, h: 100 }, room).x).toBeGreaterThan(1100);
  });
  it("limits drawing dimensions to the supported range", () => {
    expect(resizedRoom({ width: 20000, height: 0 }, [])).toEqual({ width: 10000, height: 620 });
  });
});