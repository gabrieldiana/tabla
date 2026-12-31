import { describe, expect, it } from "vitest";
import { CANVAS_H, CANVAS_W, nextFreeSpot } from "@/lib/domain/floor-elements";

describe("custom table placement", () => {
  it("uses the custom footprint when finding space instead of the shape default", () => {
    const taken = [{ x: 20, y: 20, w: 200, h: 120 }];
    const size = { w: 400, h: 100 };
    const spot = nextFreeSpot("round2", taken, size);
    expect(spot).toEqual({ x: 260, y: 20 });
    expect(spot.x + size.w).toBeLessThanOrEqual(CANVAS_W);
    expect(spot.y + size.h).toBeLessThanOrEqual(CANVAS_H);
  });
  it("keeps a full-map-sized table within the map", () => {
    expect(nextFreeSpot("square4", [], { w: CANVAS_W, h: CANVAS_H })).toEqual({ x: 0, y: 0 });
  });
});