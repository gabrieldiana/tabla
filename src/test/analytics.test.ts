import { describe, expect, it } from "vitest";
import { analyticsRange } from "@/lib/domain/analytics-range";
import { bookingsByDay, dailyBookingMetrics, kpis } from "@/lib/domain/analytics";
import type { Reservation } from "@/lib/domain/types";

const r = (guestId: string, status: Reservation["status"], party = 2, day = 1): Reservation => ({
  id: `${guestId}-${status}-${day}-${party}`, restaurantId: "r", guestId, partySize: party,
  start: new Date(2027, 0, day, 19).toISOString(), end: new Date(2027, 0, day, 21).toISOString(), status, source: "online",
  notifyChannel: "sms", tableIds: [], occasion: null, requests: null, manageToken: "", guestConfirmed: false, spendAmd: status === "completed" ? 10000 : null, createdAt: "", createdBy: "",
});

describe("analytics", () => {
  it("counts all daily bookings and divides each outcome by that day's total, not guest counts", () => {
    const days = dailyBookingMetrics([r("a", "completed", 8), r("b", "confirmed", 2), r("c", "cancelled", 12), r("d", "no_show", 1)]);
    expect(days[0]).toMatchObject({ total: 4, cancellationPercent: 25, noShowPercent: 25 });
  });
  it("handles days with only cancellations or no-shows and rounds percentages to one decimal", () => {
    expect(dailyBookingMetrics([r("a", "cancelled")])[0]).toMatchObject({ total: 1, cancellationPercent: 100, noShowPercent: 0 });
    expect(dailyBookingMetrics([r("a", "no_show")])[0]).toMatchObject({ total: 1, cancellationPercent: 0, noShowPercent: 100 });
    expect(dailyBookingMetrics([r("a", "confirmed"), r("b", "completed"), r("c", "cancelled")])[0]?.cancellationPercent).toBe(33.3);
    expect(dailyBookingMetrics([])).toEqual([]);
  });
  it("splits daily booking counts into other bookings, cancellations and no-shows without double counting guests", () => {
    const list = [r("a", "completed", 8), r("b", "seated", 4), r("c", "confirmed", 6), r("d", "cancelled", 10), r("e", "no_show", 3), r("f", "cancelled", 2, 2)];
    expect(bookingsByDay(list)).toEqual([
      { day: "2027-01-01", bookings: 3, cancellations: 1, noShows: 1 },
      { day: "2027-01-02", bookings: 0, cancellations: 1, noShows: 0 },
    ]);
    expect(bookingsByDay([])).toEqual([]);
  });
  it("counts no-shows against bookings that were due, and repeat guests by 2+ visits", () => {
    const list = [r("a", "completed", 2, 1), r("a", "completed", 2, 2), r("b", "completed", 4, 3), r("c", "no_show", 2, 4), r("d", "cancelled", 2, 5)];
    const k = kpis(list, new Date(2027, 1, 1));
    expect(k.bookings).toBe(3);
    expect(k.covers).toBe(8);
    expect(k.noShowRate).toBe(25); // 1 of 4 due (cancelled excluded)
    expect(k.cancellationRate).toBe(20);
    expect(k.repeatRate).toBe(50); // a came twice, b once
    expect(k.spendAmd).toBe(30000);
  });
});

 describe("analytics date ranges", () => {
  it("includes both selected dates", () => {
    expect(analyticsRange({ from: "2026-12-10", to: "2026-12-20" }, "2026-12-25")).toMatchObject({ from: "2026-12-10", to: "2026-12-21", custom: true });
  });
  it("supports a single day and month boundaries", () => {
    expect(analyticsRange({ from: "2026-12-31", to: "2026-12-31" })).toMatchObject({ from: "2026-12-31", to: "2027-01-01", custom: true });
  });
  it("keeps shortcuts and falls back safely for invalid or reversed dates", () => {
    for (const dates of [{}, { from: "2026-02-30", to: "2026-03-01" }, { from: "2026-12-20", to: "2026-12-10" }, { from: "not-a-date" }]) {
      expect(analyticsRange({ period: 7, ...dates }, "2026-12-25")).toMatchObject({ from: "2026-12-19", to: "2026-12-26", custom: false });
    }
  });
});
