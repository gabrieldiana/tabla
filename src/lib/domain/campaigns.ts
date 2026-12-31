import type { GuestWithStats, L10n, Channel, Reservation, AutoLabelRules } from "./types";
import { guestInSegment } from "./segments";
import { notificationDay } from "./guest-notifications";
import { addDays } from "./time";
export type Campaign = {
  id: string;
  restaurantId: string;
  name: string;
  kind: "thankyou" | "birthday" | "anniversary" | "winback60" | "winback90" | "event";
  enabled: boolean;
  offset: number;
  channel: Channel | "preferred";
  body: L10n;
  perk: L10n;
  tagIds: string[];
  segments: string[];
  eventDate: string;
  sendDate: string;
  sendTime: string;
};
export type CampaignCandidate = {
  guest: GuestWithStats;
  reservation: Reservation | null;
  channel: Channel;
  eventKey: string;
};
export function campaignAudience(
  c: Campaign,
  guests: readonly GuestWithStats[],
  visits: readonly Reservation[],
  now: Date,
  timezone: string,
  channels: Record<Channel, boolean>,
  rules: AutoLabelRules | null,
): CampaignCandidate[] {
  if (!c.enabled) return [];
  const day = notificationDay(now, timezone),
    out: CampaignCandidate[] = [];
  for (const guest of guests) {
    if (guest.restaurantId !== c.restaurantId || (c.kind !== "thankyou" && !guest.marketingConsent))
      continue;
    const channel = c.channel === "preferred" ? guest.preferredChannel : c.channel;
    if (
      c.kind !== "thankyou" &&
      (!channels[channel] || (channel === "email" ? !guest.email : !guest.phone))
    )
      continue;
    if (c.kind === "thankyou") {
      for (const r of visits.filter((r) => r.guestId === guest.id && r.status === "completed"))
        if (
          channels[r.notifyChannel] &&
          (r.notifyChannel === "email" ? !!guest.email : !!guest.phone) &&
          notificationDay(new Date(Date.parse(r.end) + c.offset * 3_600_000), timezone) === day
        )
          out.push({ guest, reservation: r, channel: r.notifyChannel, eventKey: r.id });
      continue;
    }
    if (c.kind === "birthday" || c.kind === "anniversary") {
      if (guest[c.kind] !== addDays(day, c.offset).slice(5)) continue;
    }
    if (c.kind === "winback60" || c.kind === "winback90") {
      if (
        guest.stats.visits < 3 ||
        guest.stats.upcoming ||
        !guest.stats.lastVisit ||
        addDays(notificationDay(new Date(guest.stats.lastVisit), timezone), c.offset) !== day
      )
        continue;
    }
    if (c.kind === "event") {
      if (c.sendDate && c.sendDate !== day) continue;
      if (c.tagIds.length && !c.tagIds.some((t) => guest.tagIds.includes(t))) continue;
      if (c.segments.length && !c.segments.some((s) => guestInSegment(guest, s, rules, now)))
        continue;
    }
    out.push({
      guest,
      reservation: null,
      channel,
      eventKey: c.kind.startsWith("winback") ? (guest.stats.lastVisit ?? day) : day,
    });
  }
  return out;
}
export function validateCampaign(c: Campaign) {
  if (
    !c.name.trim() ||
    c.name.length > 80 ||
    !Object.values(c.body).some((v) => v.trim()) ||
    Object.values(c.body).some((v) => v.length > 2000) ||
    !Number.isInteger(c.offset) ||
    c.offset < 0 ||
    c.offset > 365 ||
    !["preferred", "email", "sms", "whatsapp"].includes(c.channel) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.sendTime)
  )
    throw new Error("Invalid campaign");
  if ((c.kind === "birthday" || c.kind === "anniversary") && (c.offset < 7 || c.offset > 14))
    throw new Error("Offer timing must be 7–14 days");
  if (
    c.kind === "event" &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(c.eventDate) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(c.sendDate) ||
      c.sendDate > c.eventDate)
  )
    throw new Error("Invalid event schedule");
  if ((c.kind === "winback60" && c.offset !== 60) || (c.kind === "winback90" && c.offset !== 90))
    throw new Error("Invalid win-back timing");
  return c;
}
export function defaultCampaigns(restaurantId: string): Campaign[] {
  const names = [
    "Thank you & feedback",
    "Birthday offer",
    "Anniversary offer",
    "Win-back · 60 days",
    "Win-back · 90 days",
  ];
  const kinds = ["thankyou", "birthday", "anniversary", "winback60", "winback90"] as const;
  return kinds.map((kind, i) => ({
    id: `workflow-${kind}-${restaurantId}`,
    restaurantId,
    name: names[i] ?? kind,
    kind,
    enabled: true,
    offset: kind === "thankyou" ? 3 : kind === "winback60" ? 60 : kind === "winback90" ? 90 : 14,
    channel: "preferred",
    body: {
      en:
        kind === "thankyou"
          ? "Thank you, {name}, for visiting {restaurant}. Tell us how it went: {link}"
          : "Hello {name}, we would love to welcome you to {restaurant}. {perk} Book here: {link}",
      am:
        kind === "thankyou"
          ? "Շնորհակալություն, {name}, {restaurant} այցելելու համար։ Կիսվեք կարծիքով՝ {link}"
          : "Բարև, {name}։ Սիրով սպասում ենք Ձեզ {restaurant}-ում։ {perk} Ամրագրել՝ {link}",
      ru:
        kind === "thankyou"
          ? "Спасибо, {name}, за визит в {restaurant}. Поделитесь впечатлениями: {link}"
          : "Здравствуйте, {name}! Ждём вас в {restaurant}. {perk} Забронировать: {link}",
    },
    perk: { en: "", am: "", ru: "" },
    tagIds: [],
    segments: [],
    eventDate: "",
    sendDate: "",
    sendTime: "10:00",
  }));
}
