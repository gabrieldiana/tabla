import type { DiningTable, Reservation, TableLiveStatus, TableStatus } from "./types";

export type TableState = {
  status: TableStatus;
  /** Party at the table now. */
  current: Reservation | null;
  /** Next confirmed booking today. */
  next: Reservation | null;
  /** Minutes until the current party's turn time ends (negative = overdue). */
  minutesLeft: number | null;
};

/** Live state of a table for the floor view: who sits there, what's next and how long they have. */
export function tableState(
  table: Pick<DiningTable, "id">,
  reservations: readonly Reservation[],
  live: readonly TableLiveStatus[],
  now: Date,
): TableState {
  const at = reservations.filter((r) => r.tableIds.includes(table.id));
  const current = at.find((r) => r.status === "seated") ?? null;
  const t = now.getTime();
  const next =
    at
      .filter((r) => r.status === "confirmed" && Date.parse(r.end) > t)
      .sort((a, b) => a.start.localeCompare(b.start))[0] ?? null;
  const ls = live.find((l) => l.tableId === table.id);
  let status: TableStatus = "available";
  if (current) status = ls && (ls.status === "mains" || ls.status === "bill") ? ls.status : "seated";
  else if (ls?.status === "clearing") status = "clearing";
  const minutesLeft = current ? Math.round((Date.parse(current.expectedEnd??current.end) - t) / 60_000) : null;
  return { status, current, next, minutesLeft };
}
