import type { GuestTag } from "./types";

export type NoteLabel = { name: string; scope: "guest" | "restaurant"; tagId?: string };
export const labelKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
export const labelAvailable = (tag: GuestTag, guestId?: string) => !tag.guestId || tag.guestId === guestId;

/** Only explicit colon-delimited phrases become labels; clocks and unfinished text do not. */
export function noteLabelNames(body: string): string[] {
  const result = new Map<string, string>();
  for (const match of body.matchAll(/(?:^|[\s(]):([^:\n]{1,60}):(?=$|[\s.,!?)])/gu)) {
    const name = (match[1] ?? "").trim().replace(/\s+/g, " ");
    if (name && /\p{L}/u.test(name)) result.set(labelKey(name), name);
  }
  return [...result.values()];
}

export function matchingLabel(tags: GuestTag[], label: NoteLabel, guestId: string) {
  return tags.find((tag) => labelAvailable(tag, guestId) &&
    (label.tagId ? tag.id === label.tagId :
      (tag.category === "incident" || (label.scope === "guest" ? tag.guestId === guestId : !tag.guestId)) &&
      Object.values(tag.name).some((name) => labelKey(name) === labelKey(label.name))));
}