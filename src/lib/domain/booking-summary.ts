import type { Guest, GuestTag } from "./types";
import type { GuestBadge } from "./guests";
import { isCustomLabel } from "./label-insights";

export function shortGuestName(guest: Pick<Guest, "firstName" | "lastName"> & Partial<Pick<Guest, "phone" | "email">>) {
  const initial = Array.from(guest.lastName.trim())[0];
  return [guest.firstName.trim(), initial ? `${initial}.` : ""].filter(Boolean).join(" ") || guest.phone || guest.email || "";
}

export function bookingLabelSummary(tagIds: string[], tags: GuestTag[], badges: GuestBadge[]) {
  const assigned = tags.filter((tag) => tagIds.includes(tag.id));
  const ordered = [...assigned.filter(isCustomLabel), ...assigned.filter((tag) => !isCustomLabel(tag))];
  return { tag: ordered[0], badge: ordered.length ? undefined : badges[0], more: Math.max(0, ordered.length + badges.length - 1) };
}