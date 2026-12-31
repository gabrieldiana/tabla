import { expect, it } from "vitest";
import { demoRepository as repo } from "@/lib/data/demo-adapter";

async function setup() {
  await repo.resetDemo?.();
  await repo.signIn("lilit@arenihouse.am", "demo");
  const floor = await repo.getFloor();
  const range = { from: new Date(Date.now() - 86400000).toISOString(), to: new Date(Date.now() + 86400000).toISOString() };
  // Free the tables so the walk-in can be seated anywhere.
  for (const r of await repo.listReservations(range)) if (r.status === "confirmed" || r.status === "seated") await repo.updateReservation(r.id, { status: "cancelled" });
  return floor;
}
const walkIn = (tableId: string) => ({
  guest: { phone: "", firstName: "", lastName: "", anonymous: true },
  partySize: 2,
  start: new Date().toISOString(),
  durationMinutes: 90,
  tableIds: [tableId],
  source: "walk_in" as const,
  notifyChannel: "whatsapp" as const,
  status: "seated" as const,
});

it("seats an anonymous walk-in without creating a guest profile or queuing messages", async () => {
  const floor = await setup();
  const table = floor.tables[0];
  if (!table) throw new Error("Need a table");
  const guestsBefore = (await repo.listGuests()).length;
  const r = await repo.createReservation(walkIn(table.id));
  expect(r.guestId).toBeNull();
  expect((await repo.listGuests()).length).toBe(guestsBefore);
  await repo.updateReservation(r.id, { status: "completed" });
  expect((await repo.listMessages()).filter((m) => m.reservationId === r.id)).toEqual([]);
});

it("rejects anonymous phone bookings", async () => {
  const floor = await setup();
  const table = floor.tables[0];
  if (!table) throw new Error("Need a table");
  await expect(repo.createReservation({ ...walkIn(table.id), source: "phone", status: "confirmed" })).rejects.toMatchObject({ code: "invalid_phone" });
});

it("rejects all staff-created online bookings, even with contact details", async () => {
  const floor = await setup();
  const table = floor.tables[0];
  if (!table) throw new Error("Need a table");
  await expect(repo.createReservation({ ...walkIn(table.id), source: "online" })).rejects.toMatchObject({ code: "forbidden" });
  await expect(repo.createReservation({ ...walkIn(table.id), source: "online", guest: { phone: "+37491000111", firstName: "Hasmik", lastName: "" } })).rejects.toMatchObject({ code: "forbidden" });
});

it.each([
  { phone: "+37491000111", firstName: "", lastName: "", code: "invalid_name" },
  { phone: "", firstName: "Hasmik", lastName: "", code: "invalid_phone" },
])("requires both name and phone for Phone bookings: %j", async ({ code, ...guest }) => {
  const floor = await setup();
  const table = floor.tables[0];
  if (!table) throw new Error("Need a table");
  await expect(repo.createReservation({ ...walkIn(table.id), source: "phone", guest })).rejects.toMatchObject({ code });
});

it("saves a Phone booking with required details and reuses a matching profile", async () => {
  const floor = await setup();
  const table = floor.tables[0];
  if (!table) throw new Error("Need a table");
  const guest = { phone: "+37491000111", firstName: "Hasmik", lastName: "" };
  const booking = await repo.createReservation({ ...walkIn(table.id), source: "phone", status: "confirmed", guest });
  expect((await repo.listGuests()).find((g) => g.id === booking.guestId)).toMatchObject(guest);
  await repo.updateReservation(booking.id, { status: "cancelled" });
  const before = (await repo.listGuests()).length;
  const again = await repo.createReservation({ ...walkIn(table.id), source: "phone", status: "confirmed", guest: { ...guest, guestId: booking.guestId ?? "" } });
  expect(again.guestId).toBe(booking.guestId);
  expect((await repo.listGuests()).length).toBe(before);
});

it.each([
  { phone: "+37491000111", firstName: "", lastName: "" },
  { phone: "", firstName: "Hasmik", lastName: "" },
  { phone: "", firstName: "", lastName: "", email: "guest@example.com" },
])("saves only the supplied partial walk-in details: %j", async (guest) => {
  const floor = await setup();
  const table = floor.tables[0];
  if (!table) throw new Error("Need a table");
  const r = await repo.createReservation({ ...walkIn(table.id), guest, source: "walk_in", status: "confirmed" });
  expect((await repo.listGuests()).find((g) => g.id === r.guestId)).toMatchObject(guest);
});

it("still rejects a malformed number when one is supplied", async () => {
  const floor = await setup();
  const table = floor.tables[0];
  if (!table) throw new Error("Need a table");
  await expect(repo.createReservation({ ...walkIn(table.id), guest: { phone: "123", firstName: "Hasmik", lastName: "" }, source: "phone" })).rejects.toMatchObject({ code: "invalid_phone" });
});

it("logs incidents for anonymous guests, with or without their visit", async () => {
  const floor = await setup();
  const table = floor.tables[0];
  if (!table) throw new Error("Need a table");
  const r = await repo.createReservation(walkIn(table.id));
  const base = { tagId: null, type: "Long wait", description: "Waited 40 minutes", severity: "low" as const, status: "open" as const, resolution: "" };
  const withVisit = await repo.saveIncident({ ...base, guestId: null, reservationId: r.id, tableIds: r.tableIds });
  const withoutVisit = await repo.saveIncident({ ...base, guestId: null, reservationId: null, tableIds: [] });
  const saved = await repo.listIncidents();
  expect(saved.find((i) => i.id === withVisit.id)).toMatchObject({ guestId: null, reservationId: r.id });
  expect(saved.find((i) => i.id === withoutVisit.id)).toMatchObject({ guestId: null, reservationId: null });
});
