import type {
  BookingSettings,
  DiningTable,
  Reservation,
  Shift,
  SpecialDay,
  TableCombination,
} from "./types";
import { closureOverlaps } from "./opening-hours";
import { BLOCKING_STATUSES } from "./types";
import { addMinutes, atMinutes, hmToMinutes, overlaps } from "./time";
import { assignTables } from "./table-assign";
import { turnTimeFor } from "./turn-time";
import { coversFit, seatingOf, usesTables } from "./seating";
import { restaurantAt } from "./restaurant-time";
import { effectiveVisits } from "./visit-time";

export type Slot = { time: string; minutes: number; shiftId: string; durationMinutes?: number; departure?: string; short?: boolean };

/** Start times offered on a day: every interval from shift start up to last seating. */
export function shiftSlots(day: string, shifts: readonly Shift[], specialDays: readonly SpecialDay[]): Slot[] {
  if (specialDays.some((s) => s.date === day && s.closed)) return [];
  const weekday = atMinutes(day, 0).getDay();
  const out: Slot[] = [];
  for (const shift of shifts) {
    if (!shift.weekdays.includes(weekday)) continue;
    const from = hmToMinutes(shift.start);
    const last = hmToMinutes(shift.lastSeating);
    const step = Math.max(5, shift.intervalMinutes);
    for (let m = from; m <= last; m += step) {
      if (out.some((s) => s.minutes === m) || closureOverlaps(specialDays, atMinutes(day, m), atMinutes(day, m + 1))) continue;
      const h = String(Math.floor(m / 60)).padStart(2, "0");
      const mm = String(m % 60).padStart(2, "0");
      out.push({ time: `${h}:${mm}`, minutes: m, shiftId: shift.id });
    }
  }
  return out.sort((a, b) => a.minutes - b.minutes);
}

export type AvailabilityInput = {
  day: string;
  partySize: number;
  now: Date;
  shifts: readonly Shift[];
  specialDays: readonly SpecialDay[];
  booking: BookingSettings;
  tables: readonly DiningTable[];
  combinations: readonly TableCombination[];
  reservations: readonly Reservation[];
  onlineOnly: boolean;
  timezone?: string;
};

/**
 * Slots a guest can book online: notice period, covers pacing and a free table (or combination).
 * With cover-based seating there are no tables: total seats and new guests per pacing window decide.
 */
export function availableSlots(input: AvailabilityInput): Slot[] {
  const { booking } = input;
  const seating = seatingOf(booking);
  if (input.partySize < 1 || (input.onlineOnly && input.partySize > booking.maxPartyOnline)) return [];
  const turn = turnTimeFor(input.partySize, booking.turnTimes, booking.defaultTurnMinutes);
  const earliest = input.now.getTime() + booking.minNoticeMinutes * 60_000;
  const latest = input.now.getTime() + booking.bookingWindowDays * 86400000;
  const at = (minutes: number) => input.timezone ? restaurantAt(input.day, minutes, input.timezone) : atMinutes(input.day, minutes);
  const buffer = booking.shortVisitsEnabled ? (booking.clearingMinutes ?? 15) : 0;
  const existing = effectiveVisits(input.reservations).map(r=>({...r, start:new Date(Date.parse(r.start)-buffer*60000).toISOString(),end:new Date(Date.parse(r.end)+buffer*60000).toISOString()}));
  const output: Slot[] = [];
  for (const slot of shiftSlots(input.day, input.shifts, input.specialDays)) {
    const start = at(slot.minutes);
    if (start.getTime() < earliest || start.getTime() > latest) continue;
    const shift = input.shifts.find(s=>s.id===slot.shiftId);
    if (shift?.maxCoversPerSlot && existing.filter(r=>BLOCKING_STATUSES.includes(r.status) && Date.parse(r.start)+buffer*60000===start.getTime()).reduce((n,r)=>n+r.partySize,0)+input.partySize>shift.maxCoversPerSlot) continue;
    const fits = (duration: number) => {
      const end=addMinutes(start,duration);
      // Closure dates are restaurant-local, even when the browser is elsewhere.
      const localStart=atMinutes(input.day,slot.minutes), localEnd=addMinutes(localStart,duration);
      if(closureOverlaps(input.specialDays,localStart,localEnd) || (shift && slot.minutes+duration>hmToMinutes(shift.end))) return false;
      return !usesTables(seating) ? coversFit({partySize:input.partySize,start,end,seating,reservations:existing,ignorePacing:!input.onlineOnly}).ok : assignTables({partySize:input.partySize,start,end,tables:input.tables,combinations:input.combinations,reservations:existing,onlineOnly:input.onlineOnly})!==null;
    };
    let duration=turn;
    if(!fits(turn)) {
      if(!booking.shortVisitsEnabled) continue;
      duration=0;
      for(let minutes=turn-5; minutes >= (booking.minimumVisitMinutes??60);minutes-=5) if(fits(minutes)) {duration=minutes;break;}
      if(!duration) continue;
    }
    output.push({...slot,durationMinutes:duration,short:duration<turn,departure:addMinutes(start,duration).toISOString()});
  }
  return output;
}

/** Covers seated or expected during a time range (for the briefing). */
export function coversBetween(reservations: readonly Reservation[], from: Date, to: Date): number {
  return reservations
    .filter((r) => r.status !== "cancelled" && r.status !== "no_show")
    .filter((r) => overlaps(from.getTime(), to.getTime(), Date.parse(r.start), Date.parse(r.start) + 1))
    .reduce((s, r) => s + r.partySize, 0);
}
