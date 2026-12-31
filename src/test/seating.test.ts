import { describe, expect, it } from "vitest";
import { coversFit, seatingOf } from "@/lib/domain/seating";
import { availableSlots } from "@/lib/domain/slots";
import { cleanSuggestion, imageFrame, layoutFromSuggestion, seatRange } from "@/lib/domain/ai-seating";
import { nextFreeSpot } from "@/lib/domain/floor-elements";
import type { BookingSettings, Reservation, SeatingSettings, Shift } from "@/lib/domain/types";

const at = (h: number, m = 0) => new Date(2027, 0, 15, h, m);
let n = 0;
const res = (party: number, start: Date, minutes = 120, status: Reservation["status"] = "confirmed"): Reservation => ({
  id: `r${++n}`, restaurantId: "r", guestId: "g", partySize: party, start: start.toISOString(),
  end: new Date(start.getTime() + minutes * 60_000).toISOString(), status, source: "online", notifyChannel: "whatsapp",
  tableIds: [], occasion: null, requests: null, manageToken: "", guestConfirmed: false, spendAmd: null, createdAt: "", createdBy: "",
});
// "We have 60 total seats, and we can handle up to 16 new guests every 30 minutes."
const covers: SeatingSettings = { mode: "covers", totalSeats: 60, maxNewCovers: 16, pacingMinutes: 30 };
const fit = (party: number, start: Date, reservations: Reservation[], extra: { ignorePacing?: boolean } = {}) =>
  coversFit({ partySize: party, start, end: new Date(start.getTime() + 120 * 60_000), seating: covers, reservations, ...extra });

describe("level 1: cover-based seating", () => {
  it("accepts up to 16 new guests in one 30-minute window", () => {
    const booked = [res(10, at(19)), res(4, at(19, 15))];
    expect(fit(2, at(19, 20), booked)).toEqual({ ok: true });
    expect(fit(3, at(19, 20), booked)).toEqual({ ok: false, reason: "pacing" });
  });
  it("starts a new pacing window every 30 minutes", () => {
    const booked = [res(16, at(19))];
    expect(fit(6, at(19, 30), booked)).toEqual({ ok: true });
  });
  it("never seats more than the 60 seats at the same time", () => {
    const booked = [res(16, at(18)), res(16, at(18, 30)), res(16, at(19)), res(10, at(19, 30))];
    expect(fit(2, at(19, 45), booked)).toEqual({ ok: true });
    expect(fit(3, at(19, 45), booked)).toEqual({ ok: false, reason: "seats" });
  });
  it("frees seats once earlier guests have left", () => {
    const booked = [res(16, at(17)), res(16, at(17, 30)), res(16, at(18)), res(12, at(18, 30))];
    expect(fit(10, at(19, 30), booked)).toEqual({ ok: true }); // the 17:00 and 17:30 parties are gone by then
  });
  it("lets hosts go past pacing but not past total seats", () => {
    const booked = [res(16, at(19))];
    expect(fit(10, at(19, 10), booked, { ignorePacing: true })).toEqual({ ok: true });
    expect(fit(45, at(19, 10), booked, { ignorePacing: true })).toEqual({ ok: false, reason: "seats" });
  });
  it("ignores cancelled and no-show bookings", () => {
    const booked = [res(16, at(19), 120, "cancelled"), res(16, at(19), 120, "no_show")];
    expect(fit(16, at(19), booked)).toEqual({ ok: true });
  });
  it("offers online times without any tables", () => {
    const shift: Shift = { id: "s", restaurantId: "r", name: { en: "", am: "", ru: "" }, weekdays: [0, 1, 2, 3, 4, 5, 6], start: "18:00", end: "23:00", lastSeating: "19:00", intervalMinutes: 30, maxCoversPerSlot: null };
    const booking: BookingSettings = { maxPartyOnline: 20, bookingWindowDays: 60, minNoticeMinutes: 0, defaultTurnMinutes: 120, turnTimes: [], depositEnabled: false, depositFromParty: 10, depositPerGuestAmd: 0, depositProvider: "idram", seating: covers };
    const day = "2027-01-15";
    const slots = availableSlots({ day, partySize: 4, now: at(8), shifts: [shift], specialDays: [], booking, tables: [], combinations: [], reservations: [res(14, at(18, 30))], onlineOnly: true });
    expect(slots.map((s) => s.time)).toEqual(["18:00", "19:00"]);
  });
  it("restaurants saved before seating levels keep the full floor map", () => {
    expect(seatingOf({}).mode).toBe("floor");
  });
});

describe("AI seating from a room image", () => {
  it("drops tables with unknown shapes and clamps positions", () => {
    const s = cleanSuggestion({ tables: [{ label: "1", shape: "triangle", seats: 4, cx: 10, cy: 10, w: 5, h: 5 }, { label: "2", shape: "round2", seats: 2, cx: 140, cy: -5, w: 5, h: 5 }], elements: [{ kind: "bar", cx: 50, cy: 90, w: 40, h: 8 }] });
    expect(s.tables).toHaveLength(1);
    expect(s.tables[0]).toMatchObject({ shape: "round2", cx: 100, cy: 0 });
    expect(s.elements[0]?.kind).toBe("bar");
  });
  it("gives a 4-seat table 2–4 guests and a 2-seat table 1–2", () => {
    expect(seatRange(4)).toEqual({ minSeats: 2, maxSeats: 4 });
    expect(seatRange(2)).toEqual({ minSeats: 1, maxSeats: 2 });
  });
  it("lines tables up with a tall room image shown in the middle of the map", () => {
    const frame = imageFrame(0.5); // portrait photo: 310 wide, centred
    expect(frame).toEqual({ x: 345, y: 0, w: 310, h: 620 });
    let i = 0;
    const out = layoutFromSuggestion({
      suggestion: { tables: [{ label: "5", shape: "round2", seats: 2, cx: 50, cy: 50, w: 20, h: 10 }], elements: [], notes: "" },
      imageAspect: 0.5, zoneId: "z", restaurantId: "r", usedLabels: ["5"], newId: () => `id${i++}`,
    });
    const t = out.tables[0];
    expect(t?.label).toBe("1"); // "5" already exists elsewhere
    expect(t && t.x + t.w / 2).toBeCloseTo(500, 0);
    expect(t && t.y + t.h / 2).toBeCloseTo(310, 0);
  });
});

describe("level 2: table list", () => {
  it("places new list tables in free spots instead of on top of each other", () => {
    const first = nextFreeSpot("square4", []);
    const second = nextFreeSpot("square4", [{ ...first, w: 145, h: 145 }]);
    expect(second).not.toEqual(first);
    expect(second.x >= first.x + 145 || second.y >= first.y + 145).toBe(true);
  });
});
