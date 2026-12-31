import { BLOCKING_STATUSES, type BookingSettings, type Reservation, type SeatingSettings } from "./types";
import { minutesOfDay, overlaps } from "./time";

export const DEFAULT_SEATING: SeatingSettings = { mode: "floor", totalSeats: 60, maxNewCovers: 16, pacingMinutes: 30 };
export const PACING_CHOICES = [15, 30, 60] as const;

/** Seating settings with defaults filled in (restaurants saved before seating levels existed use the floor map). */
export function seatingOf(booking: Pick<BookingSettings, "seating">): SeatingSettings {
  const s = booking.seating;
  if (!s) return DEFAULT_SEATING;
  return {
    mode: s.mode === "covers" || s.mode === "tables" ? s.mode : "floor",
    totalSeats: Math.max(1, Math.round(s.totalSeats || DEFAULT_SEATING.totalSeats)),
    maxNewCovers: s.maxNewCovers === null ? null : Math.max(1, Math.round(s.maxNewCovers || 1)),
    pacingMinutes: PACING_CHOICES.includes(s.pacingMinutes as 15 | 30 | 60) ? s.pacingMinutes : 30,
  };
}

/** True when bookings get real tables (table list or floor map); false for cover-based seating. */
export const usesTables = (s: Pick<SeatingSettings, "mode">) => s.mode !== "covers";

const blocking = (reservations: readonly Reservation[], excludeId?: string) =>
  reservations.filter((r) => r.id !== excludeId && BLOCKING_STATUSES.includes(r.status));

/** Most guests sitting at the same moment during [start, end). */
export function peakSeatsUsed(reservations: readonly Reservation[], start: Date, end: Date, excludeId?: string): number {
  const s = start.getTime();
  const e = end.getTime();
  const during = blocking(reservations, excludeId).filter((r) => overlaps(s, e, Date.parse(r.start), Date.parse(r.end)));
  // Occupancy only rises when a party arrives, so checking the range start and every arrival inside it is enough.
  const points = [s, ...during.map((r) => Date.parse(r.start)).filter((t) => t > s && t < e)];
  let peak = 0;
  for (const p of points) {
    const at = during.filter((r) => Date.parse(r.start) <= p && Date.parse(r.end) > p).reduce((sum, r) => sum + r.partySize, 0);
    peak = Math.max(peak, at);
  }
  return peak;
}

/** Pacing window a start time falls into, counted from midnight: with 30 minutes, 19:10 → 19:00–19:29. */
export function pacingWindowStart(start: Date, pacingMinutes: number): number {
  const m = minutesOfDay(start);
  return m - (m % pacingMinutes);
}

/** Guests already arriving in the same pacing window on the same day. */
export function newCoversInWindow(reservations: readonly Reservation[], start: Date, pacingMinutes: number, excludeId?: string): number {
  const day = start.toDateString();
  const w = pacingWindowStart(start, pacingMinutes);
  return blocking(reservations, excludeId)
    .filter((r) => {
      const rs = new Date(r.start);
      return rs.toDateString() === day && pacingWindowStart(rs, pacingMinutes) === w;
    })
    .reduce((sum, r) => sum + r.partySize, 0);
}

export type CoversCheck = { ok: true } | { ok: false; reason: "seats" | "pacing" };

/**
 * Cover-based seating (level 1): a party fits when the restaurant never holds more than its total seats
 * during the visit and the pacing window has room for more arriving guests. Hosts may skip pacing.
 */
export function coversFit(input: {
  partySize: number;
  start: Date;
  end: Date;
  seating: SeatingSettings;
  reservations: readonly Reservation[];
  excludeReservationId?: string;
  ignorePacing?: boolean;
}): CoversCheck {
  const { seating, partySize } = input;
  if (peakSeatsUsed(input.reservations, input.start, input.end, input.excludeReservationId) + partySize > seating.totalSeats) {
    return { ok: false, reason: "seats" };
  }
  if (!input.ignorePacing && seating.maxNewCovers !== null) {
    const arriving = newCoversInWindow(input.reservations, input.start, seating.pacingMinutes, input.excludeReservationId);
    if (arriving + partySize > seating.maxNewCovers) return { ok: false, reason: "pacing" };
  }
  return { ok: true };
}
