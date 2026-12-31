import { expect, it } from "vitest";
import { inReviewDateRange, reviewDateRange } from "@/lib/domain/reviews";
import { atMinutes } from "@/lib/domain/time";

it("filters a specific review date including the whole day", () => {
  const range = reviewDateRange("2026-12-10");
  expect(range).toEqual({ from: "2026-12-10", to: "2026-12-10" });
  expect(inReviewDateRange(atMinutes("2026-12-10", 0).toISOString(), range)).toBe(true);
  expect(inReviewDateRange(atMinutes("2026-12-10", 1439).toISOString(), range)).toBe(true);
  expect(inReviewDateRange(atMinutes("2026-12-11", 0).toISOString(), range)).toBe(false);
});

it("includes both boundaries of a range and rejects malformed dates", () => {
  const range = reviewDateRange("2026-12-10", "2026-12-20");
  for (const day of ["2026-12-10", "2026-12-15", "2026-12-20"]) expect(inReviewDateRange(atMinutes(day, 720).toISOString(), range)).toBe(true);
  expect(inReviewDateRange(atMinutes("2026-12-09", 720).toISOString(), range)).toBe(false);
  expect(reviewDateRange("2026-02-30", "2026-03-01")).toBeNull();
  expect(reviewDateRange("2026-12-20", "2026-12-10")).toBeNull();
  expect(inReviewDateRange("2026-12-10T10:00:00Z", null)).toBe(true);
});