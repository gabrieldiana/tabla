// Small date helpers kept DOM-free so a phone app can reuse them.

export const MINUTE = 60_000;

/** "HH:mm" → minutes after midnight */
export function hmToMinutes(hm: string): number {
  const [h = "0", m = "0"] = hm.split(":");
  return Number(h) * 60 + Number(m);
}

export function minutesToHm(total: number): string {
  const t = ((total % 1440) + 1440) % 1440;
  const h = Math.floor(t / 60);
  const m = t % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Local "YYYY-MM-DD" for a date. */
export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Local Date at the given "YYYY-MM-DD" and minutes after midnight. */
export function atMinutes(day: string, minutes: number): Date {
  const [y = "1970", mo = "1", d = "1"] = day.split("-");
  return new Date(Number(y), Number(mo) - 1, Number(d), 0, minutes, 0, 0);
}

export function addMinutes(d: Date, minutes: number): Date {
  return new Date(d.getTime() + minutes * MINUTE);
}

export function addDays(day: string, n: number): string {
  const d = atMinutes(day, 0);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

export function minutesOfDay(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

/** Half-open interval overlap: [aStart, aEnd) vs [bStart, bEnd) */
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** "MM-DD" from a Date */
export function monthDay(d: Date): string {
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
