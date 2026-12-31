import { beforeEach, describe, expect, it } from "vitest";
import { demoRepository as repo } from "@/lib/data/demo-adapter";
import { guestBadges } from "@/lib/domain/guests";
import { activeAutoLabelRules } from "@/lib/domain/auto-labels";

describe("restaurant guest statuses", () => {
  beforeEach(async () => { await repo.resetDemo?.(); await repo.signIn("lilit@arenihouse.am", "demo"); });
  it.each(["dietary", "preference", "occasion"] as const)("adds, edits and removes %s labels without losing guest history", async (category) => {
    const tag = await repo.createTag({ name: { en: "Custom label", am: "Պիտակ", ru: "Метка" }, category, color: "amber" });
    const guest = (await repo.listGuests())[0];
    if (!guest) throw new Error("Guest missing");
    await repo.saveGuest({ ...guest, tagIds: [...guest.tagIds, tag.id] });
    const before = await repo.getGuest(guest.id);
    await repo.updateTag(tag.id, { name: { en: "Updated label", am: "Նոր պիտակ", ru: "Новая метка" }, category, color: "blue" });
    expect((await repo.listTags()).find((t) => t.id === tag.id)).toMatchObject({ name: { en: "Updated label" }, category, color: "blue" });
    expect((await repo.getGuest(guest.id)).guest.tagIds).toContain(tag.id);
    await repo.deleteTag(tag.id);
    expect((await repo.listTags()).some((t) => t.id === tag.id)).toBe(false);
    const after = await repo.getGuest(guest.id);
    expect(after.guest.tagIds).not.toContain(tag.id);
    expect(after.reservations).toEqual(before.reservations);
    expect(after.notes).toEqual(before.notes);
  });
  it("adds and renames a restaurant-owned status without losing guest assignment", async () => {
    const tag = await repo.createTag({ name: { en: "Loyal", am: "Loyal", ru: "Loyal" }, category: "status", color: "green" });
    const guest = (await repo.listGuests())[0];
    if (!guest) throw new Error("Guest missing");
    await repo.saveGuest({ ...guest, tagIds: [...guest.tagIds, tag.id] });
    await repo.updateTag(tag.id, { name: { en: "Preferred", am: "Preferred", ru: "Preferred" }, category: "status", color: "blue" });
    expect((await repo.listTags()).find((t) => t.id === tag.id)?.name.en).toBe("Preferred");
    expect((await repo.getGuest(guest.id)).guest.tagIds).toContain(tag.id);
    expect(tag.restaurantId).toBe((await repo.getRestaurant()).id);
  });
  it("allows no manual statuses and removes assignments without changing visits or notes", async () => {
    const guest = (await repo.listGuests())[0];
    if (!guest) throw new Error("Guest missing");
    const before = await repo.getGuest(guest.id);
    for (const tag of (await repo.listTags()).filter((t) => t.category === "status")) await repo.deleteTag(tag.id);
    const tags = await repo.listTags();
    const after = await repo.getGuest(guest.id);
    expect(tags.filter((t) => t.category === "status")).toHaveLength(0);
    expect(after.guest.tagIds.every((id) => tags.some((t) => t.id === id))).toBe(true);
    expect(after.reservations).toEqual(before.reservations);
    expect(after.notes).toEqual(before.notes);
    expect(tags.some((t) => t.category === "dietary")).toBe(true);
  });
  it("rejects changes to a status outside the restaurant list", async () => {
    await expect(repo.deleteTag("other-restaurant-status")).rejects.toMatchObject({ code: "not_found" });
  });
  it("can disable all automatic labels while preserving visit statistics", async () => {
    await repo.updateSettings({ automaticGuestLabels: false });
    const settings = await repo.getSettings();
    const guest = (await repo.listGuests()).find((g) => g.stats.loyalVisits >= 4 && g.stats.upcoming > 0);
    if (!guest) throw new Error("Loyal guest missing");
    expect(guestBadges(guest.stats, activeAutoLabelRules(settings))).toEqual([]);
    expect(guest.stats.visits).toBeGreaterThanOrEqual(4);
    await repo.updateSettings({ automaticGuestLabels: true });
    expect(guestBadges(guest.stats, activeAutoLabelRules(await repo.getSettings()))).toContain("loyal");
  });
});
