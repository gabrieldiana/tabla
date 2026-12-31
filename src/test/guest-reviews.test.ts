import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { demoRepository as repo } from "@/lib/data/demo-adapter";
import { BookingError } from "@/lib/data/repository";
import { normalizeReview, reviewRequestAt, reviewState, reviewSummary, shouldRequestReview } from "@/lib/domain/reviews";
import { addDays, atMinutes, dateKey } from "@/lib/domain/time";
import type { Review } from "@/lib/domain/types";

// Review fixtures need an actual visit in progress, independent of the clock running CI.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 26, 20, 0));
});
afterEach(() => vi.useRealTimers());

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof BookingError ? e.code : String(e);
  }
};

async function completeSeatedVisit() {
  await repo.resetDemo?.();
  await repo.signIn("lilit@arenihouse.am", "demo");
  const today = dateKey(new Date());
  const day = await repo.listReservations({ from: atMinutes(addDays(today, -1), 0).toISOString(), to: atMinutes(addDays(today, 1), 0).toISOString() });
  const seated = day.find((r) => r.status === "seated");
  if (!seated) throw new Error("Demo must have seated guests");
  await repo.updateReservation(seated.id, { status: "completed" });
  const msg = (await repo.listMessages()).find((m) => m.reservationId === seated.id && m.kind === "review");
  const token = msg ? /\/r\/([a-z0-9]+)/.exec(msg.body)?.[1] : undefined;
  return { seated, msg, token };
}

describe("review request timing", () => {
  it("0 days sends 2 hours after the visit ends", () => {
    expect(reviewRequestAt("2026-12-20T19:30:00.000Z", 0).toISOString()).toBe("2026-12-20T21:30:00.000Z");
  });
  it("1 day sends at 10:00 the next morning", () => {
    const at = reviewRequestAt(atMinutes("2026-12-20", 21 * 60).toISOString(), 1);
    expect(dateKey(at)).toBe("2026-12-21");
    expect(at.getHours()).toBe(10);
    expect(at.getMinutes()).toBe(0);
  });
});

describe("who can review", () => {
  const end = "2026-12-20T20:00:00.000Z";
  it("only completed visits, from the end of the visit for 30 days, once", () => {
    expect(reviewState({ status: "completed", end }, false, new Date("2026-12-21T10:00:00Z"))).toBe("open");
    expect(reviewState({ status: "completed", end }, false, new Date("2026-12-20T19:00:00Z"))).toBe("not_yet");
    expect(reviewState({ status: "completed", end }, false, new Date("2027-01-20T20:00:01Z"))).toBe("expired");
    expect(reviewState({ status: "completed", end }, true, new Date("2026-12-21T10:00:00Z"))).toBe("reviewed");
    expect(reviewState({ status: "no_show", end }, false, new Date("2026-12-21T10:00:00Z"))).toBe("none");
    expect(reviewState({ status: "cancelled", end }, false, new Date("2026-12-21T10:00:00Z"))).toBe("none");
  });
  it("needs 1–5 overall stars; details and comment are optional", () => {
    expect(normalizeReview({ rating: 0, food: null, service: null, ambience: null, comment: null })).toBeNull();
    expect(normalizeReview({ rating: 5, food: 6, service: null, ambience: null, comment: null })).toBeNull();
    expect(normalizeReview({ rating: 4, food: null, service: null, ambience: null, comment: "   " })).toEqual({ rating: 4, food: null, service: null, ambience: null, comment: null });
  });
});

describe("review requests go by the channel the guest booked with", () => {
  it("asks only when review requests are on, the channel is on and the guest has that contact", () => {
    const channels = { whatsapp: true, sms: false, email: true };
    expect(shouldRequestReview({ status: "completed", notifyChannel: "whatsapp" }, { phone: "+37491000000", email: null }, true, channels)).toBe(true);
    expect(shouldRequestReview({ status: "completed", notifyChannel: "sms" }, { phone: "+37491000000", email: null }, true, channels)).toBe(false);
    expect(shouldRequestReview({ status: "completed", notifyChannel: "email" }, { phone: "+37491000000", email: null }, true, channels)).toBe(false);
    expect(shouldRequestReview({ status: "completed", notifyChannel: "whatsapp" }, { phone: "+37491000000", email: null }, false, channels)).toBe(false);
    expect(shouldRequestReview({ status: "no_show", notifyChannel: "whatsapp" }, { phone: "+37491000000", email: null }, true, channels)).toBe(false);
  });

  it("queues one review link after a visit is completed, on the booking's channel", async () => {
    const { seated, msg, token } = await completeSeatedVisit();
    expect(msg?.channel).toBe(seated.notifyChannel);
    expect(token).toBeTruthy();
    await repo.updateReservation(seated.id, { requests: "changed" });
    expect((await repo.listMessages()).filter((m) => m.reservationId === seated.id && m.kind === "review")).toHaveLength(1);
  });
});

describe("guests review without an account", () => {
  it("submits once from the link, and the restaurant sees it on the guest profile", async () => {
    const { seated, token } = await completeSeatedVisit();
    if (!token) throw new Error("no review link");
    await repo.signOutGuest();
    expect((await repo.getReviewByToken(token))?.state).toBe("open");
    expect(await code(repo.submitReviewByToken(token, { rating: 9, food: null, service: null, ambience: null, comment: null }))).toBe("invalid_review");
    expect(await code(repo.submitReviewByToken(token, { rating: 2, food: 3, service: 1, ambience: null, comment: "Slow mains" }))).toBe("ok");
    expect(await code(repo.submitReviewByToken(token, { rating: 5, food: null, service: null, ambience: null, comment: null }))).toBe("review_closed");
    expect((await repo.getReviewByToken(token))?.state).toBe("reviewed");
    const profile = await repo.getGuest(seated.guestId ?? "");
    expect(profile.reviews.find((r) => r.reservationId === seated.id)).toMatchObject({ rating: 2, service: 1, comment: "Slow mains", via: "link" });
    expect((await repo.listReviews()).some((r) => r.reservationId === seated.id)).toBe(true);
    expect(await repo.getReviewByToken("not-a-real-token")).toBeNull();
  });
});

describe("optional guest account", () => {
  it("signs in only with the right code and shows just that phone's bookings", async () => {
    const { seated } = await completeSeatedVisit();
    const guest = (await repo.getGuest(seated.guestId ?? "")).guest;
    await repo.signOutGuest();
    expect(await repo.getGuestAccount()).toBeNull();
    const { demoCode } = await repo.requestGuestCode(guest.phone, "whatsapp");
    expect(await code(repo.verifyGuestCode(guest.phone, demoCode === "000000" ? "111111" : "000000"))).toBe("invalid_code");
    const account = await repo.verifyGuestCode(guest.phone, demoCode ?? "");
    expect(account.phone).toBe(guest.phone);
    expect(account.firstName).toBe(guest.firstName);
    const mine = await repo.listMyBookings();
    expect(mine.some((b) => b.id === seated.id)).toBe(true);
    const allIds = new Set((await repo.getGuest(seated.guestId ?? "")).reservations.map((r) => r.id));
    expect(mine.every((b) => allIds.has(b.id))).toBe(true);
    expect(mine.find((b) => b.id === seated.id)?.reviewState).toBe("open");
    await repo.submitMyReview(seated.id, { rating: 5, food: 5, service: null, ambience: null, comment: null });
    expect((await repo.listMyBookings()).find((b) => b.id === seated.id)?.reviewState).toBe("reviewed");
    await repo.deleteGuestAccount();
    expect(await repo.getGuestAccount()).toBeNull();
    // The restaurant keeps the review and the visit history.
    expect((await repo.getGuest(seated.guestId ?? "")).reviews.some((r) => r.reservationId === seated.id && r.via === "account")).toBe(true);
  });

  it("cannot review someone else's visit", async () => {
    const { seated } = await completeSeatedVisit();
    const guest = (await repo.getGuest(seated.guestId ?? "")).guest;
    const other = "+37499111222";
    expect(other).not.toBe(guest.phone);
    const { demoCode } = await repo.requestGuestCode(other, "sms");
    await repo.verifyGuestCode(other, demoCode ?? "");
    expect(await code(repo.submitMyReview(seated.id, { rating: 1, food: null, service: null, ambience: null, comment: null }))).toBe("not_found");
    await repo.signOutGuest();
  });
});

describe("review summary", () => {
  it("averages ratings and counts low ones", () => {
    const base = { id: "x", restaurantId: "r", reservationId: "v", guestId: "g", language: "en", via: "link", createdAt: "", comment: null } as const;
    const list: Review[] = [
      { ...base, rating: 5, food: 5, service: null, ambience: null },
      { ...base, rating: 4, food: 3, service: 4, ambience: null },
      { ...base, rating: 2, food: null, service: 2, ambience: null },
    ];
    const s = reviewSummary(list);
    expect(s.average).toBe(3.7);
    expect(s.distribution).toEqual([0, 1, 0, 1, 1]);
    expect(s.aspects).toEqual({ food: 4, service: 3, ambience: null });
    expect(s.lowCount).toBe(1);
  });
});

it('the retention thank-you workflow sets one request 3 hours after the visit',async()=>{
 const {seated,msg}=await completeSeatedVisit();
 const visit=(await repo.getGuest(seated.guestId ?? "")).reservations.find(r=>r.id===seated.id)!;
 // 3 hours after the guests actually left, not the planned end.
 expect(visit.leftAt).toBe(new Date().toISOString());
 expect(msg?.sendAt).toBe(new Date(Date.parse(visit.leftAt!)+3*3600000).toISOString());
});
