import { expect, it } from "vitest";
import { demoRepository } from "@/lib/data/demo-adapter";
import { tableState } from "@/lib/domain/floor";
import { peakSeatsUsed } from "@/lib/domain/seating";
import { tablesFree } from "@/lib/domain/table-assign";

it("marking guests left preserves the visit and releases every assigned table and capacity", async () => {
  await demoRepository.resetDemo?.();
  await demoRepository.signIn("lilit@arenihouse.am", "demo");
  const now = new Date();
  const range = { from: new Date(now.getTime() - 86400000).toISOString(), to: new Date(now.getTime() + 86400000).toISOString() };
  const bookings = await demoRepository.listReservations(range);
  const seated = bookings.find((r) => r.status === "seated" && r.tableIds.length > 0);
  if (!seated) throw new Error("Demo needs a seated booking");
  const before = peakSeatsUsed([seated], new Date(seated.start), new Date(seated.end));
  const departed = await demoRepository.updateReservation(seated.id, { status: "completed" });
  expect(departed).toMatchObject({ status: "completed", guestId: seated.guestId, tableIds: seated.tableIds });
  expect(before).toBe(seated.partySize);
  expect(peakSeatsUsed([departed], now, new Date(now.getTime() + 60000))).toBe(0);
  expect(tablesFree(departed.tableIds, [departed], now, new Date(now.getTime() + 60000))).toBe(true);
  const live = await demoRepository.getLiveStatuses();
  for (const id of departed.tableIds) {
    // The demo represents available tables by removing their occupied live row.
    expect(live.find((t) => t.tableId === id)).toBeUndefined();
    expect(tableState({ id }, [departed], live, now)).toMatchObject({ status: "available", current: null });
  }
  expect((await demoRepository.listReservations(range)).find((r) => r.id === departed.id)?.status).toBe("completed");
});