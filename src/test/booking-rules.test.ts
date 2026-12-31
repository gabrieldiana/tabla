import { describe, expect, it } from "vitest";
import { assignTables } from "@/lib/domain/table-assign";
import { turnTimeFor } from "@/lib/domain/turn-time";
import { availableSlots, shiftSlots } from "@/lib/domain/slots";
import { planReservationMessages } from "@/lib/domain/reminders";
import type { BookingSettings, DiningTable, NotificationSettings, Reservation, Shift, TableCombination } from "@/lib/domain/types";

const table = (id: string, min: number, max: number, extra: Partial<DiningTable> = {}): DiningTable => ({
  id, restaurantId: "r", zoneId: "z", label: id, shape: "square4", minSeats: min, maxSeats: max,
  x: 0, y: 0, w: 1, h: 1, rotation: 0, attributes: [], onlineBookable: true, ...extra,
});
const booking = (tableIds: string[], start: string, end: string, status: Reservation["status"] = "confirmed"): Reservation => ({
  id: Math.abs(hash(tableIds.join() + start)).toString(), restaurantId: "r", guestId: "g", partySize: 2, start, end, status,
  source: "phone", notifyChannel: "whatsapp", tableIds, occasion: null, requests: null, manageToken: "t",
  guestConfirmed: false, spendAmd: null, createdAt: start, createdBy: "host",
});
function hash(s: string) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return h; }

const tables = [table("T5", 2, 4), table("T6", 2, 4), table("T2", 1, 2), table("T10", 4, 6)];
const combos: TableCombination[] = [{ id: "c", restaurantId: "r", name: "5+6", tableIds: ["T5", "T6"], minSeats: 6, maxSeats: 8 }];
const at = (h: number, m = 0) => new Date(2027, 0, 15, h, m);

describe("table assignment", () => {
  it("picks the smallest single table that fits", () => {
    expect(assignTables({ partySize: 2, start: at(19), end: at(21), tables, combinations: combos, reservations: [] })).toEqual(["T2"]);
  });
  it("merges combinable tables for a party of 7 when no single table fits", () => {
    expect(assignTables({ partySize: 7, start: at(19), end: at(21), tables, combinations: combos, reservations: [] })).toEqual(["T5", "T6"]);
  });
  it("does not merge when one of the tables is taken", () => {
    const res = [booking(["T6"], at(20).toISOString(), at(22).toISOString())];
    expect(assignTables({ partySize: 7, start: at(19), end: at(21), tables, combinations: combos, reservations: res })).toBeNull();
  });
  it("frees tables of cancelled and no-show bookings, and allows back-to-back bookings", () => {
    const res = [
      booking(["T2"], at(19).toISOString(), at(21).toISOString(), "cancelled"),
      booking(["T5"], at(17).toISOString(), at(19).toISOString()),
    ];
    expect(assignTables({ partySize: 2, start: at(19), end: at(21), tables, combinations: combos, reservations: res })).toEqual(["T2"]);
    expect(assignTables({ partySize: 4, start: at(19), end: at(21), tables, combinations: combos, reservations: res })).toEqual(["T5"]);
  });
  it("online bookings skip tables not bookable online", () => {
    const t = [table("VIP", 2, 4, { onlineBookable: false })];
    expect(assignTables({ partySize: 2, start: at(19), end: at(21), tables: t, combinations: [], reservations: [], onlineOnly: true })).toBeNull();
    expect(assignTables({ partySize: 2, start: at(19), end: at(21), tables: t, combinations: [], reservations: [] })).toEqual(["VIP"]);
  });
});

describe("turn times", () => {
  const rules = [{ minParty: 1, maxParty: 2, minutes: 90 }, { minParty: 3, maxParty: 4, minutes: 120 }, { minParty: 5, maxParty: 20, minutes: 150 }];
  it("blocks a table for 2 for 1.5 hours and for 6 for 2.5 hours", () => {
    expect(turnTimeFor(2, rules)).toBe(90);
    expect(turnTimeFor(6, rules)).toBe(150);
  });
  it("falls back to the restaurant default", () => {
    expect(turnTimeFor(30, rules, 180)).toBe(180);
  });
});

describe("time slots", () => {
  const dinner: Shift = { id: "d", restaurantId: "r", name: { am: "", en: "Dinner", ru: "" }, weekdays: [0, 1, 2, 3, 4, 5, 6], start: "18:00", end: "23:00", lastSeating: "19:00", intervalMinutes: 30, maxCoversPerSlot: null };
  const settings: BookingSettings = { maxPartyOnline: 8, bookingWindowDays: 60, minNoticeMinutes: 60, defaultTurnMinutes: 120, turnTimes: [], depositEnabled: false, depositFromParty: 8, depositPerGuestAmd: 5000, depositProvider: "idram" };
  it("offers every interval from shift start to last seating", () => {
    expect(shiftSlots("2027-01-15", [dinner], []).map((s) => s.time)).toEqual(["18:00", "18:30", "19:00"]);
  });
  it("offers nothing on a closed day", () => {
    expect(shiftSlots("2027-01-15", [dinner], [{ id: "x", date: "2027-01-15", closed: true, note: "" }])).toEqual([]);
  });
  it("hides slots inside the notice period and slots with no free table", () => {
    const now = new Date(2027, 0, 15, 17, 15);
    const res = [booking(["T2"], at(19).toISOString(), at(21).toISOString())];
    const slots = availableSlots({ day: "2027-01-15", partySize: 2, now, shifts: [dinner], specialDays: [], booking: settings, tables: [table("T2", 1, 2)], combinations: [], reservations: res, onlineOnly: true });
    expect(slots.map((s) => s.time)).toEqual([]);
    const later = availableSlots({ day: "2027-01-15", partySize: 2, now: new Date(2027, 0, 15, 12), shifts: [dinner], specialDays: [], booking: settings, tables: [table("T2", 1, 2)], combinations: [], reservations: [], onlineOnly: true });
    expect(later.map((s) => s.time)).toEqual(["18:00", "18:30", "19:00"]);
  });
  it("refuses online parties larger than the online maximum", () => {
    expect(availableSlots({ day: "2027-01-15", partySize: 9, now: new Date(2027, 0, 1), shifts: [dinner], specialDays: [], booking: settings, tables: [table("Big", 1, 12)], combinations: [], reservations: [], onlineOnly: true })).toEqual([]);
  });
});

describe("reminders use the restaurant's own lead time", () => {
  const settings: NotificationSettings = { reminderLeadMinutes: 180, secondReminderLeadMinutes: null, channels: { whatsapp: true, sms: true, email: true }, sendConfirmation: true, askToConfirm: true };
  const res = { start: new Date(2027, 0, 15, 20).toISOString(), notifyChannel: "whatsapp" as const, status: "confirmed" as const, source: "online" as const };
  it("schedules the reminder lead-time minutes before the visit", () => {
    const plan = planReservationMessages(res, settings, new Date(2027, 0, 10, 12));
    expect(plan.map((p) => p.kind)).toEqual(["confirmation", "reminder"]);
    expect(plan[1]?.sendAt.getHours()).toBe(17);
  });
  it("adds a second reminder when set, and skips reminders already in the past", () => {
    const two = { ...settings, reminderLeadMinutes: 1440, secondReminderLeadMinutes: 120 };
    expect(planReservationMessages(res, two, new Date(2027, 0, 10)).filter((p) => p.kind === "reminder")).toHaveLength(2);
    expect(planReservationMessages(res, two, new Date(2027, 0, 15, 12)).filter((p) => p.kind === "reminder")).toHaveLength(1);
  });
  it("sends nothing on a channel the restaurant switched off", () => {
    expect(planReservationMessages(res, { ...settings, channels: { whatsapp: false, sms: true, email: true } }, new Date(2027, 0, 10))).toEqual([]);
  });
});
