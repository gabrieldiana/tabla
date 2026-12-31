import type { Shift, SpecialDay } from "./types";
import { atMinutes, hmToMinutes, overlaps } from "./time";

export type WeeklyHoursDraft = Pick<Shift, "start" | "end" | "lastSeating" | "intervalMinutes" | "maxCoversPerSlot"> & { open: boolean };

export type PendingWeeklyHours = { weekdays: number[]; draft: WeeklyHoursDraft };

export function validWeeklyHours(draft: WeeklyHoursDraft): boolean {
  if (!draft.open) return true;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  return [draft.start, draft.end, draft.lastSeating].every((value) => time.test(value))
    && draft.start <= draft.lastSeating && draft.lastSeating <= draft.end && draft.start < draft.end
    && Number.isInteger(draft.intervalMinutes) && draft.intervalMinutes >= 5 && draft.intervalMinutes <= 120
    && (draft.maxCoversPerSlot === null || (Number.isInteger(draft.maxCoversPerSlot) && draft.maxCoversPerSlot > 0));
}

/** Save includes hours still being typed, not just those staged with Apply. */
export function hoursForSave(week: Shift[], pending: PendingWeeklyHours | null): Shift[] {
  return (pending ? applyWeeklySchedule(week, pending.weekdays, pending.draft) : week).filter((s) => s.weekdays.length);
}

/** Apply shared hours only to selected weekdays in the normalized seven-day editor. */
export function applyWeeklySchedule(week: readonly Shift[], weekdays: readonly number[], draft: WeeklyHoursDraft): Shift[] {
  const { open, ...hours } = draft;
  return week.map((shift, weekday) => weekdays.includes(weekday) ? { ...shift, ...hours, weekdays: open ? [weekday] : [] } : shift);
}

/** One continuous opening window per weekday, preserving the outer bounds of existing periods. */
export function weeklyOpeningHours(shifts: readonly Shift[], restaurantId: string, newId: () => string): Shift[] {
  const used = new Set<string>();
  return Array.from({ length: 7 }, (_, weekday) => {
    const periods = shifts.filter((s) => s.weekdays.includes(weekday));
    const first = periods[0];
    const existing = periods.find((s) => !used.has(s.id));
    const id = existing?.id ?? newId();
    used.add(id);
    return {
      id, restaurantId,
      name: { en: "Opening hours", am: "Աշխատանքային ժամեր", ru: "Часы работы" },
      weekdays: first ? [weekday] : [],
      start: periods.map((s) => s.start).sort()[0] ?? "12:00",
      end: periods.map((s) => s.end).sort().at(-1) ?? "23:30",
      lastSeating: periods.map((s) => s.lastSeating).sort().at(-1) ?? "22:00",
      intervalMinutes: first?.intervalMinutes ?? 15,
      maxCoversPerSlot: periods.length ? (periods.some((s) => s.maxCoversPerSlot === null) ? null : Math.max(...periods.map((s) => s.maxCoversPerSlot ?? 0))) : null,
    };
  });
}

/** Closures are half-open: a visit may end at closure start or start at closure end. */
export function closureOverlaps(days: readonly SpecialDay[], start: Date, end: Date): boolean {
  return days.some((day) => {
    const periods = day.closed ? [{ start: 0, end: 1440 }] : (day.closedPeriods ?? []).map((p) => ({ start: hmToMinutes(p.start), end: hmToMinutes(p.end) }));
    return periods.some((p) => overlaps(start.getTime(), end.getTime(), atMinutes(day.date, p.start).getTime(), atMinutes(day.date, p.end).getTime()));
  });
}
