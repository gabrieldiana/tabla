import { tableState } from "./floor";
import { normalizePhone } from "./phone";
import type { DiningTable, Reservation, TableLiveStatus, WaitlistEntry } from "./types";

type Want = Pick<WaitlistEntry, "partySize" | "zoneId" | "tableId">;

export const MAX_WAITLIST_PARTY = 50;

/** Longest-waiting guest first. */
export function waitlistOrder<T extends Pick<WaitlistEntry, "addedAt">>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => a.addedAt.localeCompare(b.addedAt));
}

export function waitedMinutes(entry: Pick<WaitlistEntry, "addedAt">, now: Date): number {
  return Math.max(0, Math.round((now.getTime() - Date.parse(entry.addedAt)) / 60_000));
}

/**
 * Whether a table suits a waiting party: an assigned table is the only one that counts;
 * otherwise any table in the chosen zone (or any zone) with enough seats.
 */
export function tableSuits(entry: Want, table: Pick<DiningTable, "id" | "zoneId" | "maxSeats">): boolean {
  if (entry.tableId) return table.id === entry.tableId;
  if (table.maxSeats < entry.partySize) return false;
  return !entry.zoneId || table.zoneId === entry.zoneId;
}

/** Free = nobody seated, not being cleared, and no booking needs the table within `holdMinutes`. */
export function tableFreeFor(
  table: Pick<DiningTable, "id">,
  reservations: readonly Reservation[],
  live: readonly TableLiveStatus[],
  now: Date,
  holdMinutes: number,
  allowClearing = false,
): boolean {
  const state = tableState(table, reservations, live, now);
  if (state.status !== "available" && !(allowClearing && state.status === "clearing")) return false;
  return !state.next || Date.parse(state.next.start) >= now.getTime() + holdMinutes * 60_000;
}

/** Free tables that suit the party now, smallest first. */
export function freeTablesFor<T extends DiningTable>(
  entry: Want,
  tables: readonly T[],
  reservations: readonly Reservation[],
  live: readonly TableLiveStatus[],
  now: Date,
  holdMinutes: number,
): T[] {
  return tables
    .filter((t) => tableSuits(entry, t) && tableFreeFor(t, reservations, live, now, holdMinutes))
    .sort((a, b) => a.maxSeats - b.maxSeats || a.label.localeCompare(b.label, undefined, { numeric: true }));
}

/**
 * Who gets the automatic "table ready" message when `table` frees up: the longest-waiting guest
 * who asked for it, has a phone, was not told yet and fits the table.
 */
export function nextToNotify<T extends WaitlistEntry>(
  table: Pick<DiningTable, "id" | "zoneId" | "maxSeats">,
  entries: readonly T[],
  reservations: readonly Reservation[],
  live: readonly TableLiveStatus[],
  now: Date,
  holdMinutes: (partySize: number) => number,
): T | null {
  for (const e of waitlistOrder(entries)) {
    if (e.status !== "waiting" || !e.autoNotify || !e.phone || e.notifiedAt) continue;
    if (!tableSuits(e, table)) continue;
    if (!tableFreeFor(table, reservations, live, now, holdMinutes(e.partySize), true)) continue;
    return e;
  }
  return null;
}

export type WaitlistProblem = "invalid_name" | "invalid_phone" | "phone_required" | "too_large";

/** First problem with a waitlist entry, or null. */
export function waitlistProblem(input: { name: string; phone: string; partySize: number; autoNotify: boolean }): WaitlistProblem | null {
  if (!input.name.trim()) return "invalid_name";
  if (!Number.isInteger(input.partySize) || input.partySize < 1 || input.partySize > MAX_WAITLIST_PARTY) return "too_large";
  if (input.phone.trim() && !normalizePhone(input.phone)) return "invalid_phone";
  if (input.autoNotify && !input.phone.trim()) return "phone_required";
  return null;
}

/** "Ani Petrosyan" → first and last name for the guest profile. */
export function splitName(name: string): { firstName: string; lastName: string } {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  return { firstName: first, lastName: rest.join(" ") };
}
