import type { Reservation } from "./types";
import { minutesOfDay } from "./time";

/** Keep the full day; locate the first ongoing or upcoming booking by clock time. */
export function currentBookingIndex(bookings: Pick<Reservation, "start" | "end">[], now: Date): number {
  const minute = minutesOfDay(now);
  const index = bookings.findIndex((booking) => {
    const start = new Date(booking.start), end = new Date(booking.end);
    return minutesOfDay(start) >= minute || (minutesOfDay(start) <= minute && (minutesOfDay(end) > minute || end.toDateString() !== start.toDateString()));
  });
  return index < 0 ? Math.max(0, bookings.length - 1) : index;
}