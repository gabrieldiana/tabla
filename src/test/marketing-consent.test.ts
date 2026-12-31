import { beforeEach, describe, expect, it } from "vitest";
import { demoRepository as repo } from "@/lib/data/demo-adapter";
import { addDays, atMinutes, dateKey } from "@/lib/domain/time";

async function book(slug: string, phone: string, consent: boolean) {
  const day = addDays(dateKey(new Date()), 1);
  const slot = (await repo.getPublicSlots(slug, day, 2))[0];
  if (!slot) throw new Error("Expected a free demo slot");
  await repo.createPublicReservation(slug, {
    partySize: 2, start: atMinutes(day, slot.minutes).toISOString(),
    firstName: "Consent", lastName: "Guest", phone, email: null,
    notifyChannel: "whatsapp", occasion: null, requests: null,
    marketingConsent: consent, language: "am",
  });
}

describe("Restaurant marketing consent", () => {
  beforeEach(async () => {
    await repo.resetDemo?.();
    await repo.signIn("lilit@arenihouse.am", "demo");
  });
  it("saves an opt-in on the guest profile and persists it", async () => {
    await book("areni-house", "+37499111441", true);
    const guest = (await repo.listGuests()).find(g => g.phone === "+37499111441")!;
    expect(guest.marketingConsent).toBe(true);
    expect((await repo.getGuest(guest.id)).guest.marketingConsent).toBe(true);
    const saved = JSON.parse(localStorage.getItem("tabla-demo-state")!);
    expect(saved.guests.find((g: { id: string }) => g.id === guest.id).marketingConsent).toBe(true);
  });
  it("does not opt in a new guest when the box is unchecked", async () => {
    await book("areni-house", "+37499111442", false);
    expect((await repo.listGuests()).find(g => g.phone === "+37499111442")?.marketingConsent).toBe(false);
  });
  it("does not share consent with another restaurant for the same phone", async () => {
    await book("areni-house", "+37499111443", true);
    await repo.registerRestaurant({ restaurantName: "Consent Kitchen", ownerName: "Owner", email: "consent@kitchen.test", phone: "+37499111555", password: "longpass1", lang: "am" });
    await repo.saveGuest({ phone: "+37499111443", firstName: "Consent", lastName: "Guest", email: null, language: "am", birthday: null, anniversary: null, marketingConsent: false, preferredChannel: "whatsapp", tagIds: [] });
    const saved = JSON.parse(localStorage.getItem("tabla-demo-state")!);
    const guests = saved.guests.filter((g: { phone: string }) => g.phone === "+37499111443");
    expect(guests).toHaveLength(2);
    expect(new Set(guests.map((g: { restaurantId: string }) => g.restaurantId)).size).toBe(2);
    expect(guests.map((g: { marketingConsent: boolean }) => g.marketingConsent).sort()).toEqual([false, true]);
  });
});
