import { addDays, atMinutes, dateKey } from "./time";

const validDay = (day?: string): day is string => !!day && /^\d{4}-\d{2}-\d{2}$/.test(day) && dateKey(atMinutes(day, 0)) === day;

/** User-facing dates are inclusive; reservation queries use an exclusive end. */
export function analyticsRange(search: { period?: number | undefined; from?: string | undefined; to?: string | undefined }, today = dateKey(new Date())) {
  const period = [7, 30, 90].includes(search.period ?? 30) ? search.period ?? 30 : 30;
  if (validDay(search.from) && validDay(search.to) && search.from <= search.to) {
    return { from: search.from, to: addDays(search.to, 1), custom: true, period };
  }
  return { from: addDays(today, -period + 1), to: addDays(today, 1), custom: false, period };
}
