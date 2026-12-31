import { beforeEach, describe, expect, it } from "vitest";
import { demoRepository as repo } from "@/lib/data/demo-adapter";
import { noteLabelNames } from "@/lib/domain/guest-labels";

describe("inline guest labels", () => {
  beforeEach(async () => { await repo.resetDemo?.(); await repo.signIn("lilit@arenihouse.am", "demo"); });
  it("extracts explicit phrases, ignores clocks and unfinished syntax, and deduplicates", () => {
    expect(noteLabelNames("At 19:30 :loves lavender tea cappuccino: :VIP: :vip: :unfinished")).toEqual(["loves lavender tea cappuccino", "vip"]);
    expect(noteLabelNames(":սիրում է սուրճ: :любит вино: :: :123:")).toEqual(["սիրում է սուրճ", "любит вино"]);
  });
  it("saves the note, creates a personal label and assigns it to the guest", async () => {
    const guest = (await repo.listGuests())[0]!;
    await repo.addNoteWithLabels(guest.id, "Likes :lavender tea:", [{ name: "lavender tea", scope: "guest" }]);
    const tag = (await repo.listTags()).find((t) => t.name.en === "lavender tea")!;
    expect(tag.guestId).toBe(guest.id);
    expect(tag.custom).toBe(true);
    const profile = await repo.getGuest(guest.id);
    expect(profile.guest.tagIds).toContain(tag.id);
    expect(profile.notes.some((n) => n.body === "Likes :lavender tea:")).toBe(true);
  });
  it("reuses matching labels within scope and keeps personal labels separate for different guests", async () => {
    const [a, b] = await repo.listGuests();
    if (!a || !b) throw new Error("Missing guests");
    await repo.addNoteWithLabels(a.id, "A", [{ name: "lavender tea", scope: "guest" }]);
    await repo.addNoteWithLabels(a.id, "Again", [{ name: "LAVENDER TEA", scope: "guest" }]);
    await repo.addNoteWithLabels(b.id, "B", [{ name: "lavender tea", scope: "guest" }]);
    expect((await repo.listTags()).filter((t) => t.guestId === a.id && t.name.en === "lavender tea")).toHaveLength(1);
    expect((await repo.listTags()).filter((t) => t.name.en === "lavender tea")).toHaveLength(2);
  });
  it("allows restaurant-wide creation and reuse across guests", async () => {
    const [a, b] = await repo.listGuests();
    if (!a || !b) throw new Error("Missing guests");
    for (const guest of [a, b]) await repo.addNoteWithLabels(guest.id, "Social creator", [{ name: "Social creator", scope: "restaurant" }]);
    const tags = (await repo.listTags()).filter((t) => t.name.en === "Social creator");
    expect(tags).toHaveLength(1);
    expect(tags[0]?.guestId).toBeNull();
    expect((await repo.getGuest(b.id)).guest.tagIds).toContain(tags[0]?.id);
  });
  it("rejects another guest's personal label without saving a note", async () => {
    const [a, b] = await repo.listGuests();
    if (!a || !b) throw new Error("Missing guests");
    const tag = await repo.createTag({ name: { am: "Wine", en: "Wine", ru: "Wine" }, category: "preference", color: "blue", guestId: a.id });
    expect((await repo.getGuest(a.id)).guest.tagIds).toContain(tag.id);
    const before = (await repo.getGuest(b.id)).notes.length;
    await expect(repo.addNoteWithLabels(b.id, "Should not save", [{ name: "Wine", scope: "guest", tagId: tag.id }])).rejects.toMatchObject({ code: "not_found" });
    expect((await repo.getGuest(b.id)).notes).toHaveLength(before);
    await expect(repo.saveGuest({ ...b, tagIds: [...b.tagIds, tag.id] })).rejects.toMatchObject({ code: "not_found" });
  });
  it("saves ordinary notes without creating labels", async () => {
    const guest = (await repo.listGuests())[0]!;
    const before = (await repo.listTags()).length;
    await repo.addNoteWithLabels(guest.id, "Ordinary note", []);
    expect(await repo.listTags()).toHaveLength(before);
    expect((await repo.getGuest(guest.id)).notes.some((n) => n.body === "Ordinary note")).toBe(true);
  });
});