import { describe, expect, it } from "vitest";
import { defaultSettings } from "@/lib/data/defaults";
import { applyWeeklySchedule, closureOverlaps, hoursForSave, validWeeklyHours, weeklyOpeningHours } from "@/lib/domain/opening-hours";
import { availableSlots, shiftSlots } from "@/lib/domain/slots";
import { atMinutes } from "@/lib/domain/time";
import { demoRepository } from "@/lib/data/demo-adapter";
import type { Shift } from "@/lib/domain/types";

const lunch: Shift = { id: "lunch", restaurantId: "r", name: { en: "Lunch", am: "", ru: "" }, weekdays: [1], start: "12:00", end: "16:00", lastSeating: "14:30", intervalMinutes: 15, maxCoversPerSlot: null };
const dinner: Shift = { ...lunch, id: "dinner", start: "18:00", end: "23:30", lastSeating: "22:00", maxCoversPerSlot: 24 };
let n = 0;
const build = (shifts: Shift[]) => weeklyOpeningHours(shifts, "r", () => `new-${n++}`);
describe("unified opening hours", () => {
  const shared = { open: true, start: "10:00", lastSeating: "20:00", end: "21:00", intervalMinutes: 30, maxCoversPerSlot: 20 };
  it("saves typed hours directly for selected days without requiring Apply", async () => {
    await demoRepository.resetDemo?.();
    await demoRepository.signIn("lilit@arenihouse.am", "demo");
    const settings = await demoRepository.getSettings();
    const week = build(settings.shifts);
    await demoRepository.updateSettings({ shifts: hoursForSave(week, { weekdays: [1], draft: shared }) });
    const saved = await demoRepository.getSettings();
    expect(saved.shifts.find((s) => s.weekdays.includes(1))).toMatchObject({ start: "10:00", end: "21:00" });
    expect(saved.shifts.find((s) => s.weekdays.includes(2))?.start).toBe("12:00");
  });
  it("keeps applied weekday changes when saving a pending customization and removes closed days", () => {
    const staged = applyWeeklySchedule(build(defaultSettings("r").shifts), [1,2,3,4,5], shared);
    const saved = hoursForSave(staged, { weekdays: [5], draft: { ...shared, end: "23:00" } });
    expect(saved.find((s) => s.weekdays.includes(1))?.end).toBe("21:00");
    expect(saved.find((s) => s.weekdays.includes(5))?.end).toBe("23:00");
    expect(hoursForSave(staged, { weekdays: [0,1,2,3,4,5,6], draft: { ...shared, open: false } })).toEqual([]);
  });
  it("rejects invalid hours and pacing before saving", () => {
    expect(validWeeklyHours(shared)).toBe(true);
    expect(validWeeklyHours({ ...shared, end: "09:00" })).toBe(false);
    expect(validWeeklyHours({ ...shared, lastSeating: "22:00" })).toBe(false);
    expect(validWeeklyHours({ ...shared, intervalMinutes: 121 })).toBe(false);
    expect(validWeeklyHours({ ...shared, maxCoversPerSlot: 0 })).toBe(false);
  });
  it("applies shared hours to selected days without changing the others", () => {
    const week = build(defaultSettings("r").shifts);
    const updated = applyWeeklySchedule(week, [1, 2, 3, 4, 5], shared);
    for (const weekday of [1, 2, 3, 4, 5]) expect(updated[weekday]).toMatchObject({ start: "10:00", end: "21:00", lastSeating: "20:00", intervalMinutes: 30, maxCoversPerSlot: 20, weekdays: [weekday] });
    expect(updated[0]).toEqual(week[0]);
    expect(updated[6]).toEqual(week[6]);
  });
  it("customizes a single day while retaining previously applied shared hours", () => {
    const week = applyWeeklySchedule(build(defaultSettings("r").shifts), [1, 2, 3, 4, 5], shared);
    const updated = applyWeeklySchedule(week, [5], { ...shared, end: "23:00", lastSeating: "22:00" });
    expect(updated[5]).toMatchObject({ end: "23:00", lastSeating: "22:00" });
    expect(updated[1]).toEqual(week[1]);
    expect(updated[6]).toEqual(week[6]);
  });
  it("closes selected days and can reopen them without losing other days", () => {
    const week = build(defaultSettings("r").shifts);
    const closed = applyWeeklySchedule(week, [0, 6], { ...shared, open: false });
    expect(closed[0]?.weekdays).toEqual([]);
    expect(closed[6]?.weekdays).toEqual([]);
    expect(closed[1]).toEqual(week[1]);
    expect(applyWeeklySchedule(closed, [6], shared)[6]).toMatchObject({ weekdays: [6], start: "10:00" });
  });
  it("starts every restaurant with one continuous schedule and afternoon booking times", () => {
    const settings = defaultSettings("r");
    expect(settings.shifts).toHaveLength(1);
    expect(settings.shifts[0]).toMatchObject({
      name: { en: "Opening hours", am: "Աշխատանքային ժամեր", ru: "Часы работы" },
      weekdays: [0, 1, 2, 3, 4, 5, 6], start: "12:00", end: "23:30", lastSeating: "22:00",
    });
    expect(shiftSlots("2026-12-28", settings.shifts, []).map((s) => s.time)).toContain("17:00");
  });
  it("combines lunch and dinner into one continuous daily window", () => {
    const week = build([lunch, dinner]);
    expect(week[1]).toMatchObject({ weekdays: [1], start: "12:00", end: "23:30", lastSeating: "22:00", maxCoversPerSlot: null });
    expect(shiftSlots("2026-12-28", week, []).map((s) => s.time)).toContain("17:00");
    expect(new Set(week.map((s) => s.id)).size).toBe(7);
  });
  it("keeps closed weekdays closed and respects last seating", () => {
    const week = build([lunch, dinner]);
    expect(shiftSlots("2026-12-27", week, [])).toEqual([]);
    expect(shiftSlots("2026-12-28", week, []).at(-1)?.time).toBe("22:00");
    expect(shiftSlots("2026-12-28", week, [{ id: "holiday", date: "2026-12-28", closed: true, note: "" }])).toEqual([]);
  });
  it("keeps a saved single-day schedule unchanged and preserves different weekday hours", () => {
    const monday = { ...lunch, name: { en: "Opening hours", am: "Աշխատանքային ժամեր", ru: "Часы работы" } };
    const tuesday = { ...monday, id: "tuesday", weekdays: [2], start: "15:00" };
    const week = build([monday, tuesday]);
    expect(week[1]).toEqual(monday);
    expect(week[2]).toEqual(tuesday);
  });
});


describe("specific-date closures", () => {
  const day = "2030-01-01";
  const closures = [{ id: "timed", date: day, closed: false, note: "Event", closedPeriods: [{ start: "16:00", end: "18:00" }, { start: "20:00", end: "21:00" }] }];
  it("blocks closed hours and visits that would run into them, but allows exact reopening", () => {
    expect(closureOverlaps(closures, atMinutes(day, 15 * 60), atMinutes(day, 17 * 60))).toBe(true);
    expect(closureOverlaps(closures, atMinutes(day, 14 * 60), atMinutes(day, 16 * 60))).toBe(false);
    expect(closureOverlaps(closures, atMinutes(day, 18 * 60), atMinutes(day, 20 * 60))).toBe(false);
    expect(closureOverlaps(closures, atMinutes(day, 20 * 60), atMinutes(day, 21 * 60))).toBe(true);
  });
  it("keeps other dates open and removes closed times from offered booking slots", () => {
    const settings = defaultSettings("r");
    expect(shiftSlots(day, settings.shifts, closures).map((x) => x.time)).not.toContain("16:00");
    expect(shiftSlots("2030-01-02", settings.shifts, closures).map((x) => x.time)).toContain("16:00");
    const slots = availableSlots({ day, partySize: 2, now: atMinutes(day, 0), shifts: settings.shifts, specialDays: closures, booking: { ...settings.booking, seating: { mode: "covers", totalSeats: 100, maxNewCovers: 100, pacingMinutes: 30 } }, tables: [], combinations: [], reservations: [], onlineOnly: true });
    expect(slots.map((x) => x.time)).not.toContain("15:00");
    expect(slots.map((x) => x.time)).toContain("18:00");
  });
  it("preserves existing bookings and refuses new staff bookings during a dated closure", async () => {
    await demoRepository.resetDemo?.();
    await demoRepository.signIn("lilit@arenihouse.am", "demo");
    const before = await demoRepository.listReservations({ from: "2000-01-01", to: "2100-01-01" });
    await demoRepository.updateSettings({ specialDays: closures });
    expect((await demoRepository.listReservations({ from: "2000-01-01", to: "2100-01-01" })).map((x) => x.id)).toEqual(before.map((x) => x.id));
    await expect(demoRepository.createReservation({ start: atMinutes(day, 16 * 60).toISOString(), partySize: 2, source: "phone", notifyChannel: "sms", guest: { phone: "033000999", firstName: "Diana", lastName: "Test" } })).rejects.toMatchObject({ code: "closed" });
    const reopened = await demoRepository.createReservation({ start: atMinutes(day, 18 * 60).toISOString(), durationMinutes: 120, partySize: 2, source: "phone", notifyChannel: "sms", guest: { phone: "033000999", firstName: "Diana", lastName: "Test" } });
    await expect(demoRepository.updateReservation(reopened.id, { start: atMinutes(day, 16 * 60).toISOString() })).rejects.toMatchObject({ code: "closed" });
    await demoRepository.updateSettings({ specialDays: [{ id: "full", date: day, closed: true, note: "Holiday" }] });
    expect(await demoRepository.getPublicSlots("areni-house", day, 2)).toEqual([]);
  });
});
