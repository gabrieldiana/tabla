import type { GuestWithStats, Reservation } from "./types";
import { addDays, dateKey, monthDay } from "./time";
import { reviewRequestAt } from "./reviews";

/** Guests whose birthday is exactly `daysBefore` days from today (and who agreed to messages). */
export function birthdayAudience(guests: readonly GuestWithStats[], today: Date, daysBefore: number): GuestWithStats[] {
  const target = addDays(dateKey(today), daysBefore).slice(5);
  return guests.filter((g) => g.marketingConsent && g.birthday === target);
}

/** Regulars (2+ visits) who haven't visited for at least `days` days and have nothing booked. */
export function winbackAudience(guests: readonly GuestWithStats[], today: Date, days: number): GuestWithStats[] {
  const cutoff = today.getTime() - days * 86_400_000;
  return guests.filter(
    (g) =>
      g.marketingConsent &&
      g.stats.visits >= 2 &&
      g.stats.upcoming === 0 &&
      g.stats.lastVisit !== null &&
      Date.parse(g.stats.lastVisit) <= cutoff,
  );
}

/** Guests whose review request (sent `daysAfter` days after a completed visit) goes out today. */
export function postVisitAudience(
  guests: readonly GuestWithStats[],
  reservations: readonly Reservation[],
  today: Date,
  daysAfter: number,
): GuestWithStats[] {
  const day = dateKey(today);
  const ids = new Set(
    reservations.filter((r) => r.status === "completed" && dateKey(reviewRequestAt(r.end, daysAfter)) === day).map((r) => r.guestId),
  );
  return guests.filter((g) => ids.has(g.id));
}

export const isBirthdayToday = (birthday: string | null, today: Date) => birthday !== null && birthday === monthDay(today);
