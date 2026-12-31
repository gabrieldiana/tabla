import { describe, expect, it } from "vitest";
import { DEFAULT_AUTO_LABEL_RULES, activeAutoLabelRules, guestBadges, normalizeAutoLabelRules, withSpendRanks } from "@/lib/domain/auto-labels";
import { guestStats } from "@/lib/domain/guests";
import type { GuestStats, Reservation } from "@/lib/domain/types";

const now = new Date("2026-12-26T12:00:00Z");
const base: GuestStats = { visits: 0, noShows: 0, cancellations: 0, upcoming: 0, lastVisit: null, totalSpendAmd: 0, loyalVisits: 0, largeGroupVisits: 0, spendTopShare: null };
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const badges = (s: Partial<GuestStats>) => guestBadges({ ...base, ...s }, DEFAULT_AUTO_LABEL_RULES, now);

describe("automatic labels by tabla", () => {
  it("marks guests without visits as new", () => {
    expect(badges({})).toEqual(["new"]);
    expect(badges({ visits: 1, lastVisit: daysAgo(3), loyalVisits: 1 })).not.toContain("new");
  });

  it("calls a guest loyal from 3 visits in the last 60 days, not after one", () => {
    expect(badges({ visits: 4, loyalVisits: 4, lastVisit: daysAgo(10) })).toContain("loyal");
    expect(badges({ visits: 2, loyalVisits: 2, lastVisit: daysAgo(10) })).not.toContain("loyal");
    expect(badges({ visits: 12, loyalVisits: 1, lastVisit: daysAgo(10) })).not.toContain("loyal");
  });

  it("counts loyal visits only inside the window", () => {
    const res = [5, 40, 100, 170, 200].map((d, i) => ({ id: `r${i}`, guestId: "g", partySize: 2, start: daysAgo(d), status: "completed" }) as Reservation);
    expect(guestStats("g", res, now).loyalVisits).toBe(2);
    expect(guestStats("g", res, now, normalizeAutoLabelRules({ loyal: { withinDays: 60 } })).loyalVisits).toBe(2);
  });

  it("flags frequent cancellers from 2 late cancellations that are at least 30% of bookings", () => {
    expect(badges({ visits: 2, cancellations: 3, lateCancellations: 3, lastVisit: daysAgo(10) })).toContain("frequent_canceller");
    expect(badges({ visits: 2, cancellations: 1, lateCancellations: 1, lastVisit: daysAgo(10) })).not.toContain("frequent_canceller");
    expect(badges({ visits: 10, cancellations: 3, lateCancellations: 3, lastVisit: daysAgo(10) })).not.toContain("frequent_canceller");
  });

  it("flags frequent no-shows from 2 no-shows that are at least 30% of bookings", () => {
    expect(badges({ visits: 3, noShows: 2, lastVisit: daysAgo(10) })).toContain("frequent_no_show");
    expect(badges({ visits: 1, noShows: 1, lastVisit: daysAgo(10) })).not.toContain("frequent_no_show");
    expect(badges({ visits: 10, noShows: 2, lastVisit: daysAgo(10) })).not.toContain("frequent_no_show");
  });

  it("marks the top 10% of spenders with at least 3 visits", () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({ id: `g${i}`, stats: { ...base, visits: 3, lastVisit: daysAgo(5), totalSpendAmd: (i + 1) * 10_000 } }));
    const ranked = withSpendRanks(rows);
    const top = ranked.filter((r) => guestBadges(r.stats, DEFAULT_AUTO_LABEL_RULES, now).includes("top_spender")).map((r) => r.id);
    expect(top).toEqual(["g18", "g19"]);
    expect(guestBadges({ ...(ranked[19]?.stats ?? base), visits: 2 }, DEFAULT_AUTO_LABEL_RULES, now)).not.toContain("top_spender");
  });

  it("marks guests who came twice with 8 or more people as large groups", () => {
    expect(badges({ visits: 2, largeGroupVisits: 2, lastVisit: daysAgo(5) })).toContain("large_groups");
    expect(badges({ visits: 5, largeGroupVisits: 1, lastVisit: daysAgo(5) })).not.toContain("large_groups");
  });

  it("shows guests with 3+ visits and none in 90 days as not returned instead of loyal", () => {
    expect(badges({ visits: 5, loyalVisits: 4, lastVisit: daysAgo(100) })).toEqual(["lapsed"]);
    expect(badges({ visits: 5, loyalVisits: 4, lastVisit: daysAgo(100), upcoming: 1 })).toContain("loyal");
    expect(badges({ visits: 2, lastVisit: daysAgo(200) })).not.toContain("lapsed");
  });

  it("never lets a repeat rule go below 2 times and respects switched-off rules", () => {
    const rules = normalizeAutoLabelRules({ frequentCanceller: { minTimes: 1 }, frequentNoShow: { minTimes: 0 }, loyal: { minVisits: 1 }, largeGroups: { minTimes: 1 } });
    expect(rules.frequentCanceller.minTimes).toBe(2);
    expect(rules.frequentNoShow.minTimes).toBe(2);
    expect(rules.loyal.minVisits).toBe(2);
    expect(guestBadges({ ...base, cancellations: 1 }, rules, now)).not.toContain("frequent_canceller");
    const off = normalizeAutoLabelRules({ newGuest: { enabled: false } });
    expect(guestBadges(base, off, now)).toEqual([]);
    expect(activeAutoLabelRules({ automaticGuestLabels: false })).toBeNull();
  });
});
