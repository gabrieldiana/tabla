import type { GuestNotification, GuestNotificationInput, GuestWithStats, NotificationTrigger, Reservation, Channel } from "./types";
import { addDays, hmToMinutes } from "./time";

export const NOTIFICATION_TRIGGERS: readonly NotificationTrigger[] = ["before_booking", "after_visit", "birthday", "anniversary", "winback"];
export const occasionNotification = (trigger: NotificationTrigger) => trigger === "birthday" || trigger === "anniversary" || trigger === "winback";

export function normalizeGuestNotification(input: GuestNotificationInput): GuestNotificationInput {
  const fallback = input.body.am.trim() || input.body.en.trim() || input.body.ru.trim();
  if (!input.name.trim() || input.name.trim().length > 80 || !fallback || Object.values(input.body).some((v) => v.trim().length > 1000)) throw new Error("Invalid notification name or message");
  if (!NOTIFICATION_TRIGGERS.includes(input.trigger) || !Number.isInteger(input.offset) || input.offset < 0 || input.offset > (occasionNotification(input.trigger) ? 365 : 365 * 1440) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.sendTime) || !["preferred", "whatsapp", "sms", "email"].includes(input.channel)) throw new Error("Invalid notification timing or channel");
  return { ...input, name: input.name.trim(), body: { am: input.body.am.trim() || fallback, en: input.body.en.trim() || fallback, ru: input.body.ru.trim() || fallback }, requireConsent: occasionNotification(input.trigger) || input.requireConsent };
}

/** Calendar day in the restaurant's timezone (never the host browser's timezone). */
export function notificationDay(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export type NotificationCandidate = { guest: GuestWithStats; reservation: Reservation | null; channel: Channel; eventKey: string; time: string };

/** Preview of today's eligible messages. Delivery is deliberately not run in the browser. */
export function guestNotificationAudience(rule: GuestNotification, guests: readonly GuestWithStats[], reservations: readonly Reservation[], now: Date, timezone: string, channels: Record<Channel, boolean>): NotificationCandidate[] {
  if (!rule.enabled) return [];
  const day = notificationDay(now, timezone);
  const out: NotificationCandidate[] = [];
  for (const guest of guests) {
    if (guest.restaurantId !== rule.restaurantId || ((occasionNotification(rule.trigger) || rule.requireConsent) && !guest.marketingConsent)) continue;
    const channel = rule.channel === "preferred" ? guest.preferredChannel : rule.channel;
    if (!channels[channel] || (channel === "email" ? !guest.email : !guest.phone)) continue;
    if (rule.trigger === "before_booking" || rule.trigger === "after_visit") {
      for (const r of reservations.filter((r) => r.restaurantId === rule.restaurantId && r.guestId === guest.id)) {
        if (rule.trigger === "before_booking" ? r.status !== "confirmed" : r.status !== "completed") continue;
        const due = new Date(Date.parse(rule.trigger === "before_booking" ? r.start : r.end) + (rule.trigger === "before_booking" ? -1 : 1) * rule.offset * 60_000);
        if (notificationDay(due, timezone) !== day || Date.parse(r.createdAt) > due.getTime()) continue;
        const time = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(due);
        out.push({ guest, reservation: r, channel, eventKey: r.id, time });
      }
    } else {
      const target = addDays(day, rule.offset).slice(5);
      if (rule.trigger === "birthday" && guest.birthday !== target) continue;
      if (rule.trigger === "anniversary" && guest.anniversary !== target) continue;
      if (rule.trigger === "winback" && (guest.stats.visits < 2 || guest.stats.upcoming > 0 || !guest.stats.lastVisit || addDays(notificationDay(new Date(guest.stats.lastVisit), timezone), rule.offset) !== day)) continue;
      out.push({ guest, reservation: null, channel, eventKey: rule.trigger === "winback" ? guest.stats.lastVisit ?? day : day, time: rule.sendTime });
    }
  }
  return out.sort((a, b) => hmToMinutes(a.time) - hmToMinutes(b.time));
}