import type { Channel, NotificationSettings, Reservation, TemplateKind } from "./types";

export type PlannedMessage = { kind: TemplateKind; channel: Channel; sendAt: Date };

/**
 * Messages to schedule for a new booking, using the restaurant's own reminder lead time.
 * A reminder whose send time has already passed (booking made later than the lead time) is skipped.
 * Mirrors the enqueue_reservation_messages() trigger in the database.
 */
export function planReservationMessages(
  reservation: Pick<Reservation, "start" | "notifyChannel" | "status" | "source">,
  settings: NotificationSettings,
  now: Date,
): PlannedMessage[] {
  if (reservation.status !== "confirmed") return [];
  const channel = reservation.notifyChannel;
  if (!settings.channels[channel]) return [];
  const start = Date.parse(reservation.start);
  const out: PlannedMessage[] = [];
  if (settings.sendConfirmation && reservation.source !== "walk_in") {
    out.push({ kind: "confirmation", channel, sendAt: now });
  }
  const leads = [settings.reminderLeadMinutes, settings.secondReminderLeadMinutes].filter(
    (m): m is number => typeof m === "number" && m > 0,
  );
  for (const lead of [...new Set(leads)].sort((a, b) => b - a)) {
    const sendAt = new Date(start - lead * 60_000);
    if (sendAt.getTime() > now.getTime()) out.push({ kind: "reminder", channel, sendAt });
  }
  return out;
}

/** Human label for a lead time in minutes: 120 → { value: 2, unit: "h" } */
export function splitLead(minutes: number): { value: number; unit: "min" | "h" | "d" } {
  if (minutes % 1440 === 0) return { value: minutes / 1440, unit: "d" };
  if (minutes % 60 === 0) return { value: minutes / 60, unit: "h" };
  return { value: minutes, unit: "min" };
}
