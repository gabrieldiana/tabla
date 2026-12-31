import { guestBadges, type GuestBadge } from "./auto-labels";
import { labelKey } from "./guest-labels";
import type { AutoLabelRules, GuestTag, GuestWithStats, Reservation } from "./types";

/** custom = typed in a guest note as :label:; restaurant = generic label from Settings; automatic = given by tabla. */
export type LabelKind = "custom" | "restaurant" | "automatic";
export type LabelInsight = { key: string; kind: LabelKind; tag?: GuestTag; badge?: GuestBadge; guests: number; share: number };

/** Labels from notes are custom; older guest-specific labels came from notes too. */
export const isCustomLabel = (tag: GuestTag) => Boolean(tag.custom || tag.guestId);

/** The same wording typed for different guests counts as one label. */
export const tagWordingKey = (tag: GuestTag) => labelKey(tag.name.en.trim() || tag.name.am.trim() || tag.name.ru);

/**
 * How common each label is among guests who visited (seated or completed) in the given reservations.
 * Shares are 0–100 with one decimal; most common first.
 */
export function labelInsights(input: {
  guests: readonly GuestWithStats[];
  tags: readonly GuestTag[];
  reservations: readonly Reservation[];
  rules: AutoLabelRules | null;
  now?: Date;
}): { visitors: number; rows: LabelInsight[] } {
  const visited = new Set(input.reservations.filter((r) => r.status === "completed" || r.status === "seated").map((r) => r.guestId));
  const visitors = input.guests.filter((g) => visited.has(g.id));
  const tagsById = new Map(input.tags.map((t) => [t.id, t]));
  const groups = new Map<string, { row: Omit<LabelInsight, "guests" | "share">; guestIds: Set<string> }>();
  const add = (key: string, row: Omit<LabelInsight, "guests" | "share">, guestId: string) => {
    const group = groups.get(key) ?? { row, guestIds: new Set<string>() };
    group.guestIds.add(guestId);
    groups.set(key, group);
  };
  for (const guest of visitors) {
    for (const id of guest.tagIds) {
      const tag = tagsById.get(id);
      if (!tag) continue;
      const kind: LabelKind = isCustomLabel(tag) ? "custom" : "restaurant";
      const key = kind === "custom" ? `custom:${tagWordingKey(tag)}` : `restaurant:${tag.id}`;
      add(key, { key, kind, tag }, guest.id);
    }
    for (const badge of guestBadges(guest.stats, input.rules, input.now)) add(`automatic:${badge}`, { key: `automatic:${badge}`, kind: "automatic", badge }, guest.id);
  }
  const rows = [...groups.values()].map(({ row, guestIds }) => ({
    ...row, guests: guestIds.size, share: Math.round((guestIds.size / visitors.length) * 1000) / 10,
  }));
  rows.sort((a, b) => b.guests - a.guests || a.key.localeCompare(b.key));
  return { visitors: visitors.length, rows };
}
