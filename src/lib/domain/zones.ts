import type { Floor } from "./types";

/** Preserve table IDs and bookings when removing a populated zone. */
export function removeZone(floor: Floor, id: string, destination?: string): Floor {
  if (!floor.zones.some((z) => z.id === id)) return floor;
  const occupied = floor.tables.some((t) => t.zoneId === id) || floor.elements.some((e) => e.zoneId === id);
  if (occupied && (!destination || destination === id || !floor.zones.some((z) => z.id === destination))) throw new Error("Choose another zone");
  return {
    ...floor,
    zones: floor.zones.filter((z) => z.id !== id),
    tables: floor.tables.map((t) => t.zoneId === id && destination ? { ...t, zoneId: destination } : t),
    elements: floor.elements.map((e) => e.zoneId === id && destination ? { ...e, zoneId: destination } : e),
  };
}
