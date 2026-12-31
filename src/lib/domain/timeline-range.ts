import type { Reservation, Shift } from "./types";
import { atMinutes, hmToMinutes } from "./time";

/** Minutes relative to the selected day, retaining bookings that end after midnight. */
export function timelineMinute(day: string, iso: string): number {
  return (Date.parse(iso) - atMinutes(day, 0).getTime()) / 60_000;
}

/** Opening hours shade the calendar; they must not clip existing bookings. */
export function timelineRange(day: string, shifts: Pick<Shift, "start" | "end">[], bookings: Pick<Reservation, "start" | "end" | "status">[]) {
  const starts = shifts.length ? shifts.map((s) => hmToMinutes(s.start)) : [720];
  const ends = shifts.length ? shifts.map((s) => hmToMinutes(s.end)) : [1440];
  for (const booking of bookings) {
    if (booking.status === "cancelled") continue;
    starts.push(timelineMinute(day, booking.start));
    ends.push(timelineMinute(day, booking.end));
  }
  return {
    from: Math.floor(Math.min(...starts) / 60) * 60,
    to: Math.ceil(Math.max(...ends) / 60) * 60,
  };
}