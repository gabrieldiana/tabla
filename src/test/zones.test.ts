import { describe, expect, it } from "vitest";
import { removeZone } from "@/lib/domain/zones";
import type { Floor } from "@/lib/domain/types";
const floor: Floor = {
  zones: ["a", "b"].map((id) => ({ id, restaurantId: "r", name: { am: id, en: id, ru: id }, sort: 0, backgroundUrl: null })),
  tables: [{ id: "t", restaurantId: "r", zoneId: "a", label: "1", shape: "round2", minSeats: 1, maxSeats: 2, x: 0, y: 0, w: 120, h: 120, rotation: 0, attributes: [], onlineBookable: true }],
  elements: [{ id: "e", restaurantId: "r", zoneId: "a", kind: "wall", label: "", x: 0, y: 0, w: 100, h: 12, rotation: 0 }],
  combinations: [{ id: "c", restaurantId: "r", name: "combo", tableIds: ["t"], minSeats: 1, maxSeats: 2 }],
};
describe("restaurant-defined zones", () => {
  it("moves tables and room features without changing table IDs or combinations", () => {
    const result = removeZone(floor, "a", "b");
    expect(result.zones.map((z) => z.id)).toEqual(["b"]);
    expect(result.tables).toEqual([{ ...floor.tables[0], zoneId: "b" }]);
    expect(result.elements).toEqual([{ ...floor.elements[0], zoneId: "b" }]);
    expect(result.combinations).toEqual(floor.combinations);
    expect(floor.tables[0]?.zoneId).toBe("a");
  });
  it("rejects removal of populated zones without a valid destination", () => {
    for (const target of [undefined, "a", "missing"]) expect(() => removeZone(floor, "a", target)).toThrow("Choose another zone");
  });
  it("allows deleting an empty last zone without inserting standard zones", () => {
    expect(removeZone({ zones: [floor.zones[0]!], tables: [], elements: [], combinations: [] }, "a").zones).toEqual([]);
  });
});
