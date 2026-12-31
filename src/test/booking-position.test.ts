import { expect, it } from "vitest";
import { currentBookingIndex } from "@/lib/domain/booking-position";

const booking = (start: number, end: number) => ({ start: new Date(2026, 11, 27, start).toISOString(), end: new Date(2026, 11, 27, end).toISOString() });
it("positions at the first ongoing or upcoming booking without removing earlier bookings", () => {
  const bookings = [booking(12, 13), booking(18, 20), booking(21, 22)];
  expect(currentBookingIndex(bookings, new Date(2026, 11, 27, 19))).toBe(1);
  expect(currentBookingIndex(bookings, new Date(2026, 11, 27, 20))).toBe(2);
  expect(bookings).toHaveLength(3);
});
it("keeps the start before opening and the final booking after closing", () => {
  const bookings = [booking(12, 13), booking(18, 20)];
  expect(currentBookingIndex(bookings, new Date(2026, 11, 27, 9))).toBe(0);
  expect(currentBookingIndex(bookings, new Date(2026, 11, 27, 23))).toBe(1);
  expect(currentBookingIndex([], new Date())).toBe(0);
});