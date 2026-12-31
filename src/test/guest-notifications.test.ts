import { describe, expect, it } from "vitest";
import { guestNotificationAudience, normalizeGuestNotification } from "@/lib/domain/guest-notifications";
import type { GuestNotification, GuestWithStats, Reservation } from "@/lib/domain/types";
import { demoRepository } from "@/lib/data/demo-adapter";

const now = new Date("2026-12-25T12:00:00Z"); // 16:00 Yerevan
const channels = { whatsapp: true, sms: true, email: true };
const guest: GuestWithStats = { id: "g", restaurantId: "rest", phone: "+37491123456", firstName: "Armen", lastName: "", email: "guest@example.com", language: "am", birthday: "12-26", anniversary: "12-25", marketingConsent: true, preferredChannel: "whatsapp", source: "online", tagIds: [], createdAt: "2026-01-01T00:00:00Z", stats: { visits: 5, noShows: 0, cancellations: 0, upcoming: 0, lastVisit: "2026-10-26T12:00:00Z", totalSpendAmd: 0, loyalVisits: 0, largeGroupVisits: 0, spendTopShare: null } };
const rule: GuestNotification = { id: "n", restaurantId: "rest", name: "Dinner reminder", trigger: "before_booking", offset: 60, channel: "preferred", sendTime: "10:00", body: { en: "Hi {name}", am: "Hi {name}", ru: "Hi {name}" }, enabled: true, requireConsent: false };
const reservation: Reservation = { id: "r", restaurantId: "rest", guestId: "g", partySize: 2, start: "2026-12-25T14:00:00Z", end: "2026-12-25T16:00:00Z", status: "confirmed", source: "online", notifyChannel: "sms", tableIds: [], occasion: null, requests: null, manageToken: "token", guestConfirmed: false, spendAmd: null, createdAt: "2026-12-24T10:00:00Z", createdBy: "" };
const audience = (r: GuestNotification, g: GuestWithStats = guest, reservations: Reservation[] = [reservation]) => guestNotificationAudience(r, [g], reservations, now, "Asia/Yerevan", channels);

describe("custom guest notifications", () => {
  it("schedules before confirmed bookings using restaurant-local time and skips cancellations, no-shows and too-late bookings", () => {
    expect(audience(rule).map((c) => c.time)).toEqual(["17:00"]);
    for (const status of ["cancelled", "no_show", "completed"] as const) expect(audience(rule, guest, [{ ...reservation, status }])).toEqual([]);
    expect(audience(rule, guest, [{ ...reservation, createdAt: "2026-12-25T13:30:00Z" }])).toEqual([]);
    expect(audience(rule, guest, [{ ...reservation, start: "2026-12-25T00:30:00Z" }])[0]?.time).toBe("03:30");
  });
  it("schedules after the end of a completed visit, not a cancelled or merely confirmed booking", () => {
    const after = { ...rule, trigger: "after_visit" as const, offset: 1440 };
    const completed = { ...reservation, status: "completed" as const, start: "2026-12-24T14:00:00Z", end: "2026-12-24T16:00:00Z", createdAt: "2026-12-23T10:00:00Z" };
    expect(audience(after, guest, [completed])[0]?.time).toBe("20:00");
    expect(audience(after, guest, [reservation])).toEqual([]);
  });
  it("selects birthday greetings by days before the guest's birthday", () => {
    const birthday = { ...rule, trigger: "birthday" as const, offset: 1 };
    expect(audience(birthday)[0]?.time).toBe("10:00");
    expect(audience({ ...birthday, offset: 0 })).toEqual([]);
    expect(audience(birthday, { ...guest, marketingConsent: false })).toEqual([]);
  });
  it("selects anniversary greetings on the chosen day only with consent", () => {
    const anniversary = { ...rule, trigger: "anniversary" as const, offset: 0 };
    expect(audience(anniversary)).toHaveLength(1);
    expect(audience({ ...anniversary, offset: 1 })).toEqual([]);
    expect(audience(anniversary, { ...guest, marketingConsent: false })).toEqual([]);
  });
  it("selects return-visit messages once at the threshold, requiring 2+ visits, no upcoming booking and consent", () => {
    const winback = { ...rule, trigger: "winback" as const, offset: 60 };
    expect(audience(winback)).toHaveLength(1);
    for (const g of [{ ...guest, stats: { ...guest.stats, visits: 1 } }, { ...guest, stats: { ...guest.stats, upcoming: 1 } }, { ...guest, marketingConsent: false }, { ...guest, stats: { ...guest.stats, lastVisit: "2026-10-25T12:00:00Z" } }]) expect(audience(winback, g)).toEqual([]);
  });
  it("excludes paused rules, other restaurants and unavailable delivery channels or contacts", () => {
    expect(audience({ ...rule, enabled: false })).toEqual([]);
    expect(audience(rule, { ...guest, restaurantId: "other" })).toEqual([]);
    expect(audience({ ...rule, channel: "email" }, { ...guest, email: null })).toEqual([]);
    expect(guestNotificationAudience(rule, [guest], [reservation], now, "Asia/Yerevan", { ...channels, whatsapp: false })).toEqual([]);
    expect(audience({ ...rule, requireConsent: true }, { ...guest, marketingConsent: false })).toEqual([]);
  });
  it("fills missing translations, enforces consent for promotional triggers, and rejects invalid rules", () => {
    const normalized = normalizeGuestNotification({ ...rule, trigger: "birthday", offset: 0, body: { am: "", en: "Hello", ru: "" } });
    expect(normalized.body).toEqual({ am: "Hello", en: "Hello", ru: "Hello" });
    expect(normalized.requireConsent).toBe(true);
    for (const input of [{ ...rule, name: "" }, { ...rule, offset: -1 }, { ...rule, offset: 0.5 }, { ...rule, sendTime: "25:00" }, { ...rule, body: { en: "", am: "", ru: "" } }]) expect(() => normalizeGuestNotification(input)).toThrow();
  });
  it("saves multiple rules, edits and deletes only the requested rule without sending messages", async () => {
    await demoRepository.resetDemo?.();
    await demoRepository.signIn("lilit@arenihouse.am", "demo");
    const before = await demoRepository.listMessages();
    const first = await demoRepository.saveGuestNotification(rule);
    const second = await demoRepository.saveGuestNotification({ ...rule, name: "Anniversary", trigger: "anniversary", offset: 0 });
    await demoRepository.saveGuestNotification({ ...first, name: "Dinner follow-up", enabled: false }, first.id);
    expect((await demoRepository.listGuestNotifications()).map((n) => n.name)).toEqual(["Dinner follow-up", "Anniversary"]);
    await demoRepository.deleteGuestNotification(first.id);
    expect((await demoRepository.listGuestNotifications()).map((n) => n.id)).toEqual([second.id]);
    expect(await demoRepository.listMessages()).toEqual(before);
    await expect(demoRepository.deleteGuestNotification("other-restaurant-rule")).rejects.toMatchObject({ code: "not_found" });
  });
});
