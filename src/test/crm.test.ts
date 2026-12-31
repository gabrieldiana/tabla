import { describe, it, expect } from "vitest";
import {
  defaultCampaigns,
  campaignAudience,
  validateCampaign,
  type Campaign,
} from "@/lib/domain/campaigns";
import { guestBadges, DEFAULT_AUTO_LABEL_RULES, withSpendRanks } from "@/lib/domain/auto-labels";
import { guestStats } from "@/lib/domain/guests";
import { guestInSegment } from "@/lib/domain/segments";
import { incidentFromLabel, validateIncident } from "@/lib/domain/incidents";
import {
  needsReviewAction,
  publicReviewEligible,
  safeReviewUrl,
} from "@/lib/domain/review-actions";
import { possibleDuplicates, mergeGuestIdentity } from "@/lib/domain/guest-merge";
import { reviewWords, reviewWeekly } from "@/lib/domain/review-analytics";
import type { GuestWithStats, Reservation, Review } from "@/lib/domain/types";
const now = new Date("2026-12-27T12:00:00Z"),
  daysAgo = (n: number) => new Date(now.getTime() - n * 86400000).toISOString();
const guest: GuestWithStats = {
  id: "g",
  restaurantId: "r",
  firstName: "Ann",
  lastName: "Smith",
  phone: "+37491234567",
  email: "ann@example.com",
  language: "en",
  birthday: "01-10",
  anniversary: "01-10",
  marketingConsent: true,
  preferredChannel: "email",
  source: "phone",
  tagIds: ["wine"],
  createdAt: daysAgo(100),
  stats: {
    visits: 3,
    noShows: 0,
    cancellations: 0,
    upcoming: 0,
    lastVisit: daysAgo(60),
    totalSpendAmd: 30000,
    loyalVisits: 0,
    largeGroupVisits: 0,
    spendTopShare: null,
  },
};
const campaign = (kind: Campaign["kind"]) => ({
  ...defaultCampaigns("r").find((c) => c.kind === kind)!,
});
const audience = (c: Campaign, g = guest) =>
  campaignAudience(
    c,
    [g],
    [],
    now,
    "UTC",
    { email: true, sms: true, whatsapp: true },
    DEFAULT_AUTO_LABEL_RULES,
  );
describe("approved CRM rules", () => {
  it("marks 3 visits as regular, 2 is not enough", () => {
    expect(guestBadges({ ...guest.stats, loyalVisits: 3, lastVisit: daysAgo(10) })).toContain(
      "loyal",
    );
    expect(guestBadges({ ...guest.stats, loyalVisits: 2, lastVisit: daysAgo(10) })).not.toContain(
      "loyal",
    );
  });
  it("at risk starts at 60 days and lapsed at 90 days with no upcoming bookings", () => {
    expect(guestBadges(guest.stats, DEFAULT_AUTO_LABEL_RULES, now)).toContain("at_risk");
    expect(
      guestBadges({ ...guest.stats, lastVisit: daysAgo(90) }, DEFAULT_AUTO_LABEL_RULES, now),
    ).toContain("lapsed");
    expect(
      guestBadges({ ...guest.stats, upcoming: 1 }, DEFAULT_AUTO_LABEL_RULES, now),
    ).not.toContain("at_risk");
  });
  it("ranks by average check instead of lifetime spend", () => {
    const ranked = withSpendRanks([
      { stats: { ...guest.stats, visits: 10, totalSpendAmd: 100000, averageCheck: 10000 } },
      { stats: { ...guest.stats, totalSpendAmd: 60000, averageCheck: 20000 } },
    ]);
    expect(ranked[1]?.stats.spendTopShare).toBe(0);
    expect(ranked[0]?.stats.spendTopShare).toBe(0.5);
  });
  it("late cancellation counts at 24 hours and not earlier", () => {
    const visit = {
      guestId: "g",
      status: "cancelled",
      start: now.toISOString(),
      cancelledAt: new Date(now.getTime() - 24 * 3600000).toISOString(),
    } as Reservation;
    expect(guestStats("g", [visit], now).lateCancellations).toBe(1);
    expect(
      guestStats(
        "g",
        [{ ...visit, cancelledAt: new Date(now.getTime() - 25 * 3600000).toISOString() }],
        now,
      ).lateCancellations,
    ).toBe(0);
  });
  it("combined no-show / late-cancel risk uses the same badge rule", () => {
    expect(guestInSegment({ ...guest, stats: { ...guest.stats, noShows: 2 } }, "risk")).toBe(true);
  });
  it("birthday and anniversary offers accept only 7–14 days", () => {
    for (const kind of ["birthday", "anniversary"] as const) {
      const c = campaign(kind);
      expect(audience(c)).toHaveLength(1);
      expect(() => validateCampaign({ ...c, offset: 6 })).toThrow();
      expect(() => validateCampaign({ ...c, offset: 15 })).toThrow();
    }
  });
  it("win-back steps match 60 and 90 days only with 3 visits and no booking", () => {
    expect(audience(campaign("winback60"))).toHaveLength(1);
    expect(audience(campaign("winback90"))).toHaveLength(0);
    expect(
      audience(campaign("winback90"), {
        ...guest,
        stats: { ...guest.stats, lastVisit: daysAgo(90) },
      }),
    ).toHaveLength(1);
    expect(
      audience(campaign("winback60"), { ...guest, stats: { ...guest.stats, upcoming: 1 } }),
    ).toHaveLength(0);
  });
  it("service feedback checks the booking channel, not a different preferred channel", () => {
    const c = campaign("thankyou"),
      r = {
        id: "v",
        restaurantId: "r",
        guestId: "g",
        status: "completed",
        end: new Date(now.getTime() - 3 * 3600000).toISOString(),
        notifyChannel: "sms",
      } as Reservation;
    expect(
      campaignAudience(
        c,
        [guest],
        [r],
        now,
        "UTC",
        { email: false, sms: true, whatsapp: false },
        DEFAULT_AUTO_LABEL_RULES,
      ),
    ).toHaveLength(1);
    expect(
      campaignAudience(
        c,
        [guest],
        [r],
        now,
        "UTC",
        { email: true, sms: false, whatsapp: false },
        DEFAULT_AUTO_LABEL_RULES,
      ),
    ).toHaveLength(0);
  });
  it("marketing requires consent while service feedback does not", () => {
    expect(audience(campaign("birthday"), { ...guest, marketingConsent: false })).toHaveLength(0);
    const c = campaign("thankyou"),
      r = {
        id: "v",
        restaurantId: "r",
        guestId: "g",
        status: "completed",
        end: new Date(now.getTime() - 3 * 3600000).toISOString(),
        notifyChannel: "sms",
      } as Reservation;
    expect(
      campaignAudience(
        c,
        [{ ...guest, marketingConsent: false }],
        [r],
        now,
        "UTC",
        { email: true, sms: true, whatsapp: true },
        DEFAULT_AUTO_LABEL_RULES,
      )[0]?.channel,
    ).toBe("sms");
  });
  it("events match selected interests and segments and the send day", () => {
    const c = {
      ...campaign("birthday"),
      kind: "event",
      sendDate: "2026-12-27",
      eventDate: "2026-12-30",
      tagIds: ["wine"],
      segments: ["at_risk"],
    } as Campaign;
    expect(audience(c)).toHaveLength(1);
    expect(audience({ ...c, tagIds: ["music"] })).toHaveLength(0);
    expect(audience({ ...c, sendDate: "2026-12-26" })).toHaveLength(0);
  });
  it("only 1–3 star reviews create the default follow-up and threshold is adjustable", () => {
    expect(needsReviewAction({ rating: 3 })).toBe(true);
    expect(needsReviewAction({ rating: 4 })).toBe(false);
    expect(needsReviewAction({ rating: 2 }, 1)).toBe(false);
  });
  it("public routing is 5-star only and rejects unsafe links", () => {
    expect(publicReviewEligible(5)).toBe(true);
    expect(publicReviewEligible(4)).toBe(true);
    expect(publicReviewEligible(3)).toBe(false);
    expect(safeReviewUrl("javascript:alert(1)")).toBe("");
  });
  it("an incident label does not duplicate an open incident", () => {
    expect(
      incidentFromLabel("t", "g", [{ tagId: "t", guestId: "g", status: "open" }] as never),
    ).toBe(false);
    expect(() =>
      validateIncident({
        guestId: "g",
        type: "",
        description: "x",
        severity: "high",
        status: "open",
        tableIds: [],
        tagId: null,
        reservationId: null,
        resolution: "",
      }),
    ).toThrow();
  });
  it("duplicates are suggestions by full name or email, never auto merges", () => {
    expect(
      possibleDuplicates(guest, [guest, { ...guest, id: "other", phone: "+37499123456" }]),
    ).toHaveLength(1);
    expect(
      possibleDuplicates({ ...guest, email: null }, [
        { ...guest, id: "other", lastName: "Other", email: null },
      ]),
    ).toHaveLength(0);
  });
  it("merge keeps target phone, all labels and conservative consent", () => {
    const merged = mergeGuestIdentity(guest, {
      ...guest,
      id: "s",
      phone: "+37499123456",
      tagIds: ["vip"],
      marketingConsent: false,
    });
    expect(merged.phone).toBe(guest.phone);
    expect(merged.tagIds).toEqual(["wine", "vip"]);
    expect(merged.marketingConsent).toBe(false);
  });
  it("review words exclude filler words and weekly analytics include all ratings", () => {
    const reviews = [
      {
        rating: 5,
        comment: "the food food",
        createdAt: now.toISOString(),
        food: 5,
        service: null,
        ambience: null,
      },
      {
        rating: 1,
        comment: "the food",
        createdAt: now.toISOString(),
        food: 1,
        service: null,
        ambience: null,
      },
    ] as Review[];
    expect(reviewWords(reviews)).toEqual([{ word: "food", count: 3 }]);
    expect(reviewWeekly(reviews)[0]?.average).toBe(3);
  });
});
