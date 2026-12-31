import { describe, expect, it } from "vitest";
import { demoRepository } from "@/lib/data/demo-adapter";

describe("post-visit guest notes", () => {
  it("keeps a note on the visited guest profile, not another guest or the booking requests", async () => {
    await demoRepository.resetDemo?.();
    await demoRepository.signIn("lilit@arenihouse.am", "demo");
    const guests = await demoRepository.listGuests();
    const guest = guests.find((g) => g.stats.visits > 0);
    const other = guests.find((g) => g.id !== guest?.id);
    if (!guest || !other) throw new Error("Demo must include visited guests");
    const before = await demoRepository.getGuest(guest.id);
    const visit = before.reservations.find((r) => r.status === "completed");
    if (!visit) throw new Error("Demo must include a completed visit");
    const body = "Post-visit — prefers a quiet table and enjoyed dinner";
    await demoRepository.addNote(guest.id, body, false);
    const after = await demoRepository.getGuest(guest.id);
    expect(after.notes.some((note) => note.body === body)).toBe(true);
    expect(after.reservations.find((r) => r.id === visit.id)?.requests).toBe(visit.requests);
    expect((await demoRepository.getGuest(other.id)).notes.some((note) => note.body === body)).toBe(false);
  });
});