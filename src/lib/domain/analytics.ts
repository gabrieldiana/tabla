import type { Reservation, ReservationSource } from "./types";
import { dateKey } from "./time";

export type Kpis = {
  bookings: number;
  covers: number;
  noShowRate: number;
  cancellationRate: number;
  repeatRate: number;
  avgParty: number;
  spendAmd: number;
};

/** Headline numbers for a period. Rates are 0–100, no-shows over bookings that were due. */
export function bookingOutcomeCounts(reservations: readonly Reservation[]) {
 return {total:reservations.length,active:reservations.filter(r=>r.status!=="cancelled"&&r.status!=="no_show").length,cancelled:reservations.filter(r=>r.status==="cancelled").length,noShows:reservations.filter(r=>r.status==="no_show").length};
}
export function kpis(reservations: readonly Reservation[], now: Date): Kpis {
  const outcomes=bookingOutcomeCounts(reservations);
  const past = reservations.filter((r) => Date.parse(r.start) <= now.getTime());
  const attended = reservations.filter((r) => r.status === "completed" || r.status === "seated");
  const due = past.filter((r) => r.status !== "cancelled");
  const noShows = past.filter((r) => r.status === "no_show").length;
  const cancelled = outcomes.cancelled;
  const visitsByGuest = new Map<string, number>();
  for (const r of attended) if (r.guestId) visitsByGuest.set(r.guestId, (visitsByGuest.get(r.guestId) ?? 0) + 1);
  const repeat = [...visitsByGuest.values()].filter((n) => n >= 2).length;
  const live = reservations.filter((r) => r.status !== "cancelled" && r.status !== "no_show");
  return {
    bookings: outcomes.active,
    covers: live.reduce((a, r) => a + r.partySize, 0),
    noShowRate: due.length ? Math.round((noShows / due.length) * 1000) / 10 : 0,
    cancellationRate: reservations.length ? Math.round((cancelled / reservations.length) * 1000) / 10 : 0,
    repeatRate: visitsByGuest.size ? Math.round((repeat / visitsByGuest.size) * 1000) / 10 : 0,
    avgParty: live.length ? Math.round((live.reduce((a, r) => a + r.partySize, 0) / live.length) * 10) / 10 : 0,
    spendAmd: attended.reduce((a, r) => a + (r.spendAmd ?? 0), 0),
  };
}

export function coversByDay(reservations: readonly Reservation[]): { day: string; covers: number; noShows: number }[] {
  const map = new Map<string, { covers: number; noShows: number }>();
  for (const r of reservations) {
    const k = dateKey(new Date(r.start));
    const cur = map.get(k) ?? { covers: 0, noShows: 0 };
    if (r.status === "no_show") cur.noShows += r.partySize;
    else if (r.status !== "cancelled") cur.covers += r.partySize;
    map.set(k, cur);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, ...v }));
}

/** Count bookings, not party size; each booking belongs to exactly one outcome. */
export function bookingsByDay(reservations: readonly Reservation[]): { day: string; bookings: number; cancellations: number; noShows: number }[] {
  const map=new Map<string,Reservation[]>();
  for(const r of reservations){const day=dateKey(new Date(r.start));map.set(day,[...(map.get(day)??[]),r]);}
  return [...map].sort(([a],[b])=>a.localeCompare(b)).map(([day,rows])=>{const counts=bookingOutcomeCounts(rows);return {day,bookings:counts.active,cancellations:counts.cancelled,noShows:counts.noShows};});
}

/** Both daily outcome percentages use all bookings, including cancelled and missed ones. */
export function dailyBookingMetrics(reservations: readonly Reservation[]) {
  return bookingsByDay(reservations).map((day) => {
    const total = day.bookings + day.cancellations + day.noShows;
    return {
      ...day,
      total,
      cancellationPercent: total ? Math.round(day.cancellations / total * 1000) / 10 : 0,
      noShowPercent: total ? Math.round(day.noShows / total * 1000) / 10 : 0,
    };
  });
}

export function bySource(reservations: readonly Reservation[]): Record<ReservationSource, number> {
  const out: Record<ReservationSource, number> = { online: 0, phone: 0, walk_in: 0 };
  for (const r of reservations) if (r.status !== "cancelled") out[r.source] += 1;
  return out;
}

export function coversByHour(reservations: readonly Reservation[]): { hour: number; covers: number }[] {
  const map = new Map<number, number>();
  for (const r of reservations) {
    if (r.status === "cancelled" || r.status === "no_show") continue;
    const h = new Date(r.start).getHours();
    map.set(h, (map.get(h) ?? 0) + r.partySize);
  }
  return [...map.entries()].sort(([a], [b]) => a - b).map(([hour, covers]) => ({ hour, covers }));
}
