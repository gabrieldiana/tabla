import { describe, expect, it } from "vitest";
import { labelInsights } from "@/lib/domain/label-insights";
import type { GuestStats, GuestTag, GuestWithStats, Reservation } from "@/lib/domain/types";

const now = new Date("2026-12-26T12:00:00Z");
const stats: GuestStats = { visits: 1, noShows: 0, cancellations: 0, upcoming: 0, lastVisit: "2026-12-20T19:00:00Z", totalSpendAmd: 0, loyalVisits: 1, largeGroupVisits: 0, spendTopShare: null };
const tag = (id: string, name: string, extra: Partial<GuestTag> = {}): GuestTag => ({ id, restaurantId: "r", name: { en: name, am: name, ru: name }, category: "preference", color: "green", ...extra });
const guest = (id: string, tagIds: string[], s: Partial<GuestStats> = {}) => ({ id, tagIds, stats: { ...stats, ...s } }) as unknown as GuestWithStats;
const visit = (guestId: string, status: Reservation["status"] = "completed") => ({ id: `res-${guestId}`, guestId, status, start: "2026-12-20T19:00:00Z", partySize: 2 }) as Reservation;

describe("label analytics", () => {
  it("counts the same note label typed for different guests as one, e.g. 60% ask for oat milk", () => {
    const tags = [tag("t1", "Oat milk", { guestId: "g1", custom: true }), tag("t2", "oat  MILK", { guestId: "g2", custom: true }), tag("t3", "Oat milk", { guestId: "g3", custom: true })];
    const guests = [guest("g1", ["t1"]), guest("g2", ["t2"]), guest("g3", ["t3"]), guest("g4", []), guest("g5", [])];
    const { visitors, rows } = labelInsights({ guests, tags, reservations: guests.map((g) => visit(g.id)), rules: null, now });
    expect(visitors).toBe(5);
    expect(rows).toEqual([expect.objectContaining({ kind: "custom", guests: 3, share: 60 })]);
  });

  it("only counts guests who visited in the period", () => {
    const tags = [tag("t1", "Oat milk", { guestId: "g1", custom: true }), tag("t2", "Oat milk", { guestId: "g2", custom: true })];
    const guests = [guest("g1", ["t1"]), guest("g2", ["t2"])];
    const { visitors, rows } = labelInsights({ guests, tags, reservations: [visit("g1"), visit("g2", "no_show")], rules: null, now });
    expect(visitors).toBe(1);
    expect(rows[0]).toMatchObject({ guests: 1, share: 100 });
  });

  it("keeps Settings labels apart from custom note labels", () => {
    const tags = [tag("vip", "VIP", { category: "status" }), tag("t1", "VIP", { guestId: "g1", custom: true })];
    const guests = [guest("g1", ["vip", "t1"]), guest("g2", ["vip"])];
    const { rows } = labelInsights({ guests, tags, reservations: guests.map((g) => visit(g.id)), rules: null, now });
    expect(rows.map((r) => [r.kind, r.guests])).toEqual([["restaurant", 2], ["custom", 1]]);
  });

  it("includes automatic labels by tabla when they are on", async () => {
    const { DEFAULT_AUTO_LABEL_RULES } = await import("@/lib/domain/auto-labels");
    const guests = [guest("g1", [], { visits: 5, loyalVisits: 5 }), guest("g2", [])];
    const { rows } = labelInsights({ guests, tags: [], reservations: guests.map((g) => visit(g.id)), rules: DEFAULT_AUTO_LABEL_RULES, now });
    expect(rows).toContainEqual(expect.objectContaining({ kind: "automatic", badge: "loyal", guests: 1, share: 50 }));
    expect(labelInsights({ guests, tags: [], reservations: guests.map((g) => visit(g.id)), rules: null, now }).rows).toEqual([]);
  });
});
