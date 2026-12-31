import { beforeEach, describe, it, expect } from "vitest";
import { demoRepository as repo } from "@/lib/data/demo-adapter";
import type { GuestInput } from "@/lib/data/repository";
describe("CRM adapter integration", () => {
  beforeEach(async () => {
    await repo.resetDemo?.();
    await repo.signIn("lilit@arenihouse.am", "demo");
  });
  it("incident labels assigned by profile or colon note are captured once", async () => {
    const guests = await repo.listGuests(),
      a = guests.find((g) => g.firstName !== "Armen")!;
    const tag = (await repo.listTags()).find(
      (t) => t.category === "incident" && t.name.en === "Bad food",
    )!;
    await repo.saveGuest({ ...a, id: a.id, tagIds: [...a.tagIds, tag.id] });
    await repo.addNoteWithLabels(a.id, ":Bad food:", [{ name: "Bad food", scope: "guest" }]);
    expect(
      (await repo.listIncidents()).filter((i) => i.guestId === a.id && i.tagId === tag.id),
    ).toHaveLength(1);
    const incident = (await repo.listIncidents()).find((i) => i.guestId === a.id)!;
    await repo.resolveIncident(incident.id, "Manager followed up");
    expect((await repo.listIncidents()).find((i) => i.id === incident.id)?.resolution).toBe(
      "Manager followed up",
    );
  });
  it("merging moves reservations, reviews, notes, labels and incidents while keeping the target phone", async () => {
    const source = (await repo.listGuests()).find((g) => g.stats.visits > 2)!;
    const target = await repo.saveGuest({
      ...source,
      id: undefined,
      phone: "+37499111222",
      firstName: "Merge target",
      tagIds: [],
    } as GuestInput);
    await repo.addNote(source.id, "Merge history", false);
    await repo.saveIncident({
      guestId: source.id,
      reservationId: null,
      tableIds: [],
      tagId: null,
      type: "Bad food",
      description: "Test incident",
      severity: "medium",
      status: "open",
      resolution: "",
    });
    const before = await repo.getGuest(source.id);
    await repo.mergeGuests(target.id, source.id);
    const after = await repo.getGuest(target.id);
    expect(after.guest.phone).toBe("+37499111222");
    expect(after.reservations).toHaveLength(before.reservations.length);
    expect(after.reviews).toHaveLength(before.reviews.length);
    expect(after.notes.some((n) => n.body === "Merge history")).toBe(true);
    expect(after.guest.tagIds).toEqual(expect.arrayContaining(source.tagIds));
    expect((await repo.listIncidents()).some((i) => i.guestId === target.id)).toBe(true);
    expect((await repo.listGuests()).some((g) => g.id === source.id)).toBe(false);
  });
  it("review tasks save status and note without changing the review", async () => {
    const action = (await repo.listReviewActions())[0]!;
    const review = (await repo.listReviews()).find((r) => r.id === action.reviewId)!;
    await repo.updateReviewAction(action.id, {
      status: "contacted",
      note: "Called guest",
      read: true,
    });
    expect((await repo.listReviewActions()).find((a) => a.id === action.id)).toMatchObject({
      status: "contacted",
      note: "Called guest",
      read: true,
    });
    expect((await repo.listReviews()).find((r) => r.id === review.id)).toEqual(review);
  });
});
