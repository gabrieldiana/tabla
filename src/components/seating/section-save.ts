import type { ReactNode } from "react";
import type { Floor } from "@/lib/domain/types";

export type SeatingSaveScope = { kind: "zone" | "table" | "zones" | "tables" | "room" | "map" | "combinations"; id?: string };
export type SeatingSaveControl = (scope: SeatingSaveScope) => ReactNode;

/** Compare actual saved values, so undoing an edit disables that section again. */
export function seatingSectionChanged(saved: Floor, draft: Floor, scope: SeatingSaveScope): boolean {
  const contents = (floor: Floor) => {
    const tables = floor.tables.filter((t) => !scope.id || t.zoneId === scope.id);
    switch (scope.kind) {
      case "zone": return { zone: floor.zones.find((z) => z.id === scope.id), tables };
      case "table": return floor.tables.find((t) => t.id === scope.id);
      case "zones": return floor.zones.filter((z) => !scope.id || z.id === scope.id);
      case "tables": return tables;
      case "room": return floor.elements.filter((e) => !scope.id || e.zoneId === scope.id);
      case "combinations": return floor.combinations.filter((c) => !scope.id || c.tableIds.some((id) => tables.some((t) => t.id === id)));
      case "map": return {
        tables,
        elements: floor.elements.filter((e) => !scope.id || e.zoneId === scope.id),
        backgrounds: floor.zones.filter((z) => !scope.id || z.id === scope.id).map((z) => ({ id: z.id, backgroundUrl: z.backgroundUrl, canvasWidth: z.canvasWidth, canvasHeight: z.canvasHeight })),
      };
    }
  };
  return JSON.stringify(contents(saved)) !== JSON.stringify(contents(draft));
}