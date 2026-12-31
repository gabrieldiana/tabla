import { expect, it } from "vitest";
import { timelineMinute, timelineRange } from "@/lib/domain/timeline-range";
import { atMinutes } from "@/lib/domain/time";

const day = "2026-12-27";
const shifts = [{ start: "12:00", end: "23:30" }];
const booking = (start: number, end: number) => ({
  start: atMinutes(day, start).toISOString(), end: atMinutes(day, end).toISOString(), status: "seated" as const,
});

it("includes a seated guest before opening instead of clipping them from the calendar", () => {
  expect(timelineRange(day, shifts, [booking(38, 128)])).toEqual({ from: 0, to: 1440 });
});

it("includes the entire seated booking after closing and across midnight", () => {
  expect(timelineRange(day, shifts, [booking(1430, 1520)])).toEqual({ from: 720, to: 1560 });
  expect(timelineMinute(day, atMinutes(day, 1520).toISOString())).toBe(1520);
});

it("keeps normal opening hours when existing bookings fit inside them", () => {
  expect(timelineRange(day, shifts, [booking(780, 870)])).toEqual({ from: 720, to: 1440 });
});