import { BLOCKING_STATUSES, type DiningTable, type Reservation, type TableCombination } from "./types";
import { overlaps } from "./time";

export type AssignInput = {
  partySize: number;
  start: Date;
  end: Date;
  tables: readonly DiningTable[];
  combinations: readonly TableCombination[];
  reservations: readonly Reservation[];
  /** Ignore this reservation (when moving it). */
  excludeReservationId?: string;
  /** Online bookings only use tables marked bookable online. */
  onlineOnly?: boolean;
  /** Restrict to one zone (host preference). */
  zoneId?: string;
};

/** Table ids busy at any moment of [start, end). */
export function busyTableIds(
  reservations: readonly Reservation[],
  start: Date,
  end: Date,
  excludeReservationId?: string,
): Set<string> {
  const busy = new Set<string>();
  const s = start.getTime();
  const e = end.getTime();
  for (const r of reservations) {
    if (r.id === excludeReservationId) continue;
    if (!BLOCKING_STATUSES.includes(r.status)) continue;
    if (!overlaps(s, e, Date.parse(r.start), Date.parse(r.end))) continue;
    for (const t of r.tableIds) busy.add(t);
  }
  return busy;
}

/**
 * Picks tables for a party: the smallest single table that fits, otherwise the smallest
 * free combination (e.g. 5 + 6 → 8-top). Returns null when nothing fits.
 * The database's create_reservation() follows the same order and re-checks with row locks.
 */
export function assignTables(input: AssignInput): string[] | null {
  const { partySize, tables, combinations } = input;
  const busy = busyTableIds(input.reservations, input.start, input.end, input.excludeReservationId);
  const usable = (t: DiningTable) =>
    !busy.has(t.id) && (!input.onlineOnly || t.onlineBookable) && (!input.zoneId || t.zoneId === input.zoneId);

  const single = tables
    .filter((t) => usable(t) && partySize >= t.minSeats && partySize <= t.maxSeats)
    .sort((a, b) => a.maxSeats - b.maxSeats || a.label.localeCompare(b.label, undefined, { numeric: true }));
  const first = single[0];
  if (first) return [first.id];

  const byId = new Map(tables.map((t) => [t.id, t]));
  const combos = combinations
    .filter((c) => partySize >= c.minSeats && partySize <= c.maxSeats)
    .filter((c) =>
      c.tableIds.every((id) => {
        const t = byId.get(id);
        return t !== undefined && usable(t);
      }),
    )
    .sort((a, b) => a.maxSeats - b.maxSeats || a.tableIds.length - b.tableIds.length);
  const combo = combos[0];
  return combo ? [...combo.tableIds] : null;
}

/** True when the given tables are all free for the range (used when a host picks tables by hand). */
export function tablesFree(
  tableIds: readonly string[],
  reservations: readonly Reservation[],
  start: Date,
  end: Date,
  excludeReservationId?: string,
): boolean {
  const busy = busyTableIds(reservations, start, end, excludeReservationId);
  return tableIds.every((id) => !busy.has(id));
}
