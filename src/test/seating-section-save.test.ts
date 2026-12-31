import { describe, expect, it } from "vitest";
import { seatingSectionChanged } from "@/components/seating/section-save";
import type { Floor } from "@/lib/domain/types";

const saved: Floor = {
  zones: ["a", "b"].map((id) => ({ id, restaurantId: "r", name: { am: id, en: id, ru: id }, sort: 0, backgroundUrl: null })),
  tables: ["a", "b"].map((id) => ({ id: `t-${id}`, restaurantId: "r", zoneId: id, label: id, shape: "round2", minSeats: 1, maxSeats: 2, x: 0, y: 0, w: 120, h: 120, rotation: 0, attributes: [], onlineBookable: true })),
  elements: [{ id: "e", restaurantId: "r", zoneId: "a", kind: "wall", label: "", x: 0, y: 0, w: 100, h: 12, rotation: 0 }],
  combinations: [{ id: "c", restaurantId: "r", name: "combo", tableIds: ["t-a"], minSeats: 1, maxSeats: 2 }],
};
describe("section-specific seating save controls", () => {
  it("enables only the edited zone, not other zones or combinations", () => {
    const draft = { ...saved, tables: saved.tables.map((t) => t.zoneId === "a" ? { ...t, label: "edited" } : t) };
    expect(seatingSectionChanged(saved, draft, { kind: "zone", id: "a" })).toBe(true);
    expect(seatingSectionChanged(saved, draft, { kind: "zone", id: "b" })).toBe(false);
    expect(seatingSectionChanged(saved, draft, { kind: "combinations" })).toBe(false);
    expect(seatingSectionChanged(saved, draft, { kind: "room" })).toBe(false);
    expect(seatingSectionChanged(saved, draft, { kind: "zones" })).toBe(false);
    expect(seatingSectionChanged(saved, draft, { kind: "table", id: "t-b" })).toBe(false);
  });
  it("enables room and map only for room edits in the selected zone", () => {
    const draft = { ...saved, elements: saved.elements.map((e) => ({ ...e, x: 20 })) };
    expect(seatingSectionChanged(saved, draft, { kind: "room", id: "a" })).toBe(true);
    expect(seatingSectionChanged(saved, draft, { kind: "map", id: "a" })).toBe(true);
    expect(seatingSectionChanged(saved, draft, { kind: "room", id: "b" })).toBe(false);
    expect(seatingSectionChanged(saved, draft, { kind: "tables" })).toBe(false);
  });
  it("enables combinations only after their limits change", () => {
    const draft = { ...saved, combinations: saved.combinations.map((c) => ({ ...c, maxSeats: 4 })) };
    expect(seatingSectionChanged(saved, draft, { kind: "combinations" })).toBe(true);
    expect(seatingSectionChanged(saved, draft, { kind: "zone", id: "a" })).toBe(false);
  });
  it("disables every section for unchanged, reverted, or freshly saved values", () => {
    for (const kind of ["zone", "table", "zones", "tables", "room", "map", "combinations"] as const) {
      expect(seatingSectionChanged(saved, structuredClone(saved), { kind, id: "a" })).toBe(false);
    }
  });
});