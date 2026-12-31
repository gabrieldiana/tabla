import { expect, it } from "vitest";
import { demoRepository as repo } from "@/lib/data/demo-adapter";
import { reassignmentSuggestions } from "@/lib/domain/table-reassignment";

const range = () => ({ from: new Date(Date.now() - 86400000).toISOString(), to: new Date(Date.now() + 86400000).toISOString() });
async function setup() {
  await repo.resetDemo?.();
  await repo.signIn("lilit@arenihouse.am", "demo");
  const bookings = await repo.listReservations(range());
  const booking = bookings.find((r) => r.status === "seated");
  if (!booking) throw new Error("Need seated sample");
  for (const other of bookings.filter((r) => r.id !== booking.id && (r.status === "confirmed" || r.status === "seated"))) await repo.updateReservation(other.id, { status: "cancelled" });
  return { booking, bookings, floor: await repo.getFloor() };
}

it("suggests fitting, similarly sized tables first but retains all sizes and zones", async () => {
  const { floor } = await setup();
  const tables = reassignmentSuggestions(floor.tables, { tableIds: ["t3"], partySize: 4 });
  expect(tables[0]?.maxSeats).toBe(4);
  expect(tables.map((t) => t.id).sort()).toEqual(floor.tables.map((t) => t.id).sort());
  expect(tables.some((t) => t.maxSeats < 4)).toBe(true);
});

it("allows smaller tables and multiple tables, persists the assignment and updates seated live states", async () => {
  const { booking, floor } = await setup();
  const target = floor.tables.find((t) => t.maxSeats===2&&!booking.tableIds.includes(t.id));
  if (!target) throw new Error("Need smaller sample table");
  const moved = await repo.updateReservation(booking.id, { tableIds: [target.id] });
  expect(moved.tableIds).toEqual([target.id]);
  expect(moved.status).toBe("seated");
  expect((await repo.getLiveStatuses()).find((l) => l.tableId === target.id)?.status).toBe("seated");
  for (const id of booking.tableIds.filter((id) => id !== target.id)) expect((await repo.getLiveStatuses()).find((l) => l.tableId === id)).toBeUndefined();
  expect((await repo.listReservations(range())).find((r) => r.id === booking.id)?.tableIds).toEqual([target.id]);
  const combined = await repo.updateReservation(booking.id, { tableIds: ["t1", "t2"] });
  expect(combined.tableIds).toEqual(["t1", "t2"]);
});

it("rejects overlapping bookings and foreign or missing tables without changing the assignment", async () => {
  const { booking,floor } = await setup();
  const free=floor.tables.find(t=>!booking.tableIds.includes(t.id));if(!free)throw new Error("Need a separate table for conflict test");
  const blocker = await repo.createReservation({ guest: { phone: "+37499111223", firstName: "Test", lastName: "Guest" }, partySize: 2, start: booking.start, durationMinutes: (Date.parse(booking.end) - Date.parse(booking.start)) / 60000, tableIds: [free.id], source: "phone", notifyChannel: "sms" });
  await expect(repo.updateReservation(booking.id, { tableIds: blocker.tableIds })).rejects.toMatchObject({ code: "conflict" });
  await expect(repo.updateReservation(booking.id, { tableIds: ["other-restaurant-table"] })).rejects.toMatchObject({ code: "not_found" });
  expect((await repo.listReservations(range())).find((r) => r.id === booking.id)?.tableIds).toEqual(booking.tableIds);
});
