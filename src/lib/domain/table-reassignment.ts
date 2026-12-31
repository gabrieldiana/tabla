import type { DiningTable, Reservation } from "./types";

/** Capacity is a suggestion, never a restriction for a manual host assignment. */
export function reassignmentSuggestions(tables: readonly DiningTable[], booking: Pick<Reservation, "tableIds" | "partySize">) {
  const currentCapacity = tables.filter((t) => booking.tableIds.includes(t.id)).reduce((sum, t) => sum + t.maxSeats, 0) || booking.partySize;
  return [...tables].sort((a, b) =>
    Number(booking.partySize < a.minSeats || booking.partySize > a.maxSeats) - Number(booking.partySize < b.minSeats || booking.partySize > b.maxSeats)
    || Math.abs(a.maxSeats - currentCapacity) - Math.abs(b.maxSeats - currentCapacity)
    || a.label.localeCompare(b.label, undefined, { numeric: true }));
}