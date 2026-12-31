import { describe, expect, it } from "vitest";
import { refreshDemoWaitlist, DEMO_RESTAURANT_ID } from "@/lib/data/demo-seed";
import { waitedMinutes } from "@/lib/domain/waitlist";
import { demoRepository } from "@/lib/data/demo-adapter";
import { freeTablesFor, nextToNotify, tableFreeFor, tableSuits, waitlistProblem } from "@/lib/domain/waitlist";
import type { DiningTable, Reservation, WaitlistEntry } from "@/lib/domain/types";

const NOW = new Date("2026-12-26T19:00:00Z");
const table = (id: string, zoneId: string, maxSeats: number): DiningTable => ({
  id, restaurantId: "r", zoneId, label: id, shape: "square4", minSeats: 1, maxSeats, x: 0, y: 0, w: 100, h: 100, rotation: 0, attributes: [], onlineBookable: true,
});
const entry = (id: string, minutesAgo: number, patch: Partial<WaitlistEntry> = {}): WaitlistEntry => ({
  id, name: id, phone: "+37491111111", guestId: "g", partySize: 2, quotedMinutes: 20, addedAt: new Date(NOW.getTime() - minutesAgo * 60_000).toISOString(),
  status: "waiting", zoneId: null, tableId: null, notes: null, autoNotify: true, notifyChannel: "whatsapp", notifiedAt: null, reservationId: null, ...patch,
});
const booking = (tableId: string, startInMinutes: number): Reservation => ({
  id: `b-${tableId}`, restaurantId: "r", guestId: "x", partySize: 2, start: new Date(NOW.getTime() + startInMinutes * 60_000).toISOString(),
  end: new Date(NOW.getTime() + (startInMinutes + 90) * 60_000).toISOString(), status: "confirmed", source: "phone", notifyChannel: "sms", tableIds: [tableId],
  occasion: null, requests: null, manageToken: "t", guestConfirmed: false, spendAmd: null, createdAt: NOW.toISOString(), createdBy: "host",
});
const hold = () => 90;

describe("waitlist table matching", () => {
  it("messages the longest-waiting guest who fits the freed table", () => {
    const list = [entry("late", 5), entry("first", 30), entry("big", 40, { partySize: 6 })];
    expect(nextToNotify(table("T4", "hall", 4), list, [], [], NOW, hold)?.id).toBe("first");
  });

  it("keeps an assigned zone or table for that guest", () => {
    const terrace = entry("terrace", 30, { zoneId: "terrace" });
    const onlyT9 = entry("t9", 40, { tableId: "T9" });
    expect(nextToNotify(table("T4", "hall", 4), [terrace, onlyT9], [], [], NOW, hold)).toBeNull();
    expect(nextToNotify(table("T5", "terrace", 4), [terrace, onlyT9], [], [], NOW, hold)?.id).toBe("terrace");
    expect(nextToNotify(table("T9", "hall", 2), [terrace, onlyT9], [], [], NOW, hold)?.id).toBe("t9");
    expect(tableSuits({ partySize: 2, zoneId: null, tableId: null }, table("T1", "hall", 1))).toBe(false);
  });

  it("skips guests without a phone, without the message option or already told", () => {
    const list = [entry("nophone", 50, { phone: null }), entry("off", 40, { autoNotify: false }), entry("told", 30, { notifiedAt: NOW.toISOString() }), entry("ok", 10)];
    expect(nextToNotify(table("T4", "hall", 4), list, [], [], NOW, hold)?.id).toBe("ok");
  });

  it("does not offer a table that a booking needs before the guest would finish", () => {
    expect(nextToNotify(table("T4", "hall", 4), [entry("a", 20)], [booking("T4", 45)], [], NOW, hold)).toBeNull();
    expect(nextToNotify(table("T4", "hall", 4), [entry("a", 20)], [booking("T4", 120)], [], NOW, hold)?.id).toBe("a");
    expect(freeTablesFor(entry("a", 1), [table("T6", "hall", 6), table("T2", "hall", 2), table("T4", "hall", 4)], [booking("T4", 30)], [], NOW, 90).map((t) => t.id)).toEqual(["T2", "T6"]);
  });

  it("needs a phone number for messages and a name for everyone", () => {
    expect(waitlistProblem({ name: "Ani", phone: "", partySize: 2, autoNotify: true })).toBe("phone_required");
    expect(waitlistProblem({ name: "Ani", phone: "", partySize: 2, autoNotify: false })).toBeNull();
    expect(waitlistProblem({ name: " ", phone: "091111111", partySize: 2, autoNotify: false })).toBe("invalid_name");
  });
});

describe("waitlist in the restaurant", () => {
  it("saves the guest by phone, messages them when a fitting table frees up and seats them at the chosen table", async () => {
    await demoRepository.resetDemo?.();
    await demoRepository.signIn("lilit@arenihouse.am", "demo");
    const floor = await demoRepository.getFloor();
    const now = new Date();
    const res = await demoRepository.listReservations({ from: new Date(now.getTime() - 86_400_000).toISOString(), to: new Date(now.getTime() + 86_400_000).toISOString() });
    const live = await demoRepository.getLiveStatuses();
    const target = floor.tables.find((t) => t.maxSeats >= 2 && tableFreeFor(t, res, live, now, 240));
    if (!target) throw new Error("Demo must include a table free for the evening");
    for (const w of await demoRepository.listWaitlist()) await demoRepository.updateWaitlist(w.id, "left");

    const added = await demoRepository.addToWaitlist({ name: "Mariam Test", phone: "033 00 01 11", partySize: 2, quotedMinutes: 15, zoneId: target.zoneId, tableId: target.id, notes: null, autoNotify: true, notifyChannel: "sms" });
    const guest = (await demoRepository.listGuests()).find((g) => g.id === added.guestId);
    expect(guest?.phone).toBe("+37433000111");
    const again = await demoRepository.addToWaitlist({ name: "Mariam", phone: "+37433000111", partySize: 2, quotedMinutes: 15, zoneId: null, tableId: null, notes: null, autoNotify: false, notifyChannel: "whatsapp" });
    expect(again.guestId).toBe(added.guestId);
    await demoRepository.updateWaitlist(again.id, "left");

    await demoRepository.setTableStatus(target.id, "clearing");
    await demoRepository.setTableStatus(target.id, "available");
    const messages = (await demoRepository.listMessages()).filter((m) => m.kind === "waitlist_ready" && m.guestId === added.guestId);
    const told = (await demoRepository.listWaitlist()).find((w) => w.id === added.id);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.channel).toBe("sms");
    expect(messages[0]?.body).toContain("Mariam");
    expect(told?.notifiedAt).not.toBeNull();

    const r = await demoRepository.seatWaitlist(added.id, [target.id]);
    expect(r).toMatchObject({ status: "seated", source: "walk_in", tableIds: [target.id], guestId: added.guestId });
    expect((await demoRepository.listWaitlist()).some((w) => w.id === added.id)).toBe(false);
  });

  it("refuses an automatic message without a phone number", async () => {
    await demoRepository.resetDemo?.();
    await demoRepository.signIn("lilit@arenihouse.am", "demo");
    await expect(demoRepository.addToWaitlist({ name: "No Phone", phone: "", partySize: 2, quotedMinutes: 10, zoneId: null, tableId: null, notes: null, autoNotify: true, notifyChannel: "whatsapp" })).rejects.toMatchObject({ code: "phone_required" });
  });
});


describe("demo waiting times", () => {
  it("refreshes stale sample waits to 12 and 5 minutes without changing quoted times", () => {
    const state = { waitlist: [
      { ...entry("w1", 300, { name: "Karen M.", guestId: null }), restaurantId: DEMO_RESTAURANT_ID },
      { ...entry("w2", 300, { name: "Elena Rossi", guestId: null, quotedMinutes: 35 }), restaurantId: DEMO_RESTAURANT_ID },
    ] };
    refreshDemoWaitlist(state, NOW);
    expect(state.waitlist.map((w) => waitedMinutes(w, NOW))).toEqual([12, 5]);
    expect(state.waitlist.map((w) => w.quotedMinutes)).toEqual([20, 35]);
  });
  it("preserves current waits, staff-added entries and other restaurants", () => {
    const state = { waitlist: [
      { ...entry("w1", 28, { name: "Karen M.", guestId: null }), restaurantId: DEMO_RESTAURANT_ID },
      { ...entry("staff-added", 300), restaurantId: DEMO_RESTAURANT_ID },
      { ...entry("w2", 300, { name: "Elena Rossi" }), restaurantId: "other" },
    ] };
    const before = structuredClone(state);
    refreshDemoWaitlist(state, NOW);
    expect(state).toEqual(before);
  });
});
