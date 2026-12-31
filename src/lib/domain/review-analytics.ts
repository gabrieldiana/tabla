import type { Review, ReviewAspect, Reservation, Floor, Lang } from "./types";
import { dateKey, addDays } from "./time";
import { reviewSummary } from "./reviews";
const STOP = new Set(
  "a an the and or but is are was were be been to of in on at for with from it this that i my we you very thank thanks и в на с к у о от до по за из для не но что это как я мне мы вы он она они был была спасибо և ու է էր են եմ ես որ այս այն իմ ինձ մենք դուք նա շատ համար հետ մեջ շնորհակալություն".split(
    /\s+/,
  ),
);
export function reviewWords(reviews: readonly Pick<Review, "comment">[]) {
  const counts = new Map<string, number>();
  for (const r of reviews)
    for (const word of r.comment
      ?.normalize("NFKC")
      .toLowerCase()
      .match(/\p{L}+/gu) ?? [])
      if (word.length >= 3 && !STOP.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts]
    .map(([word, count]) => ({ word, count }))
    .filter((r) => r.count >= 2)
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, 20);
}
export function reviewWeekly<T extends Pick<Review, "rating" | "createdAt"> & Partial<Pick<Review, ReviewAspect>>>(reviews: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const r of reviews) {
    const d = new Date(r.createdAt),
      day = addDays(dateKey(d), -((d.getDay() + 6) % 7));
    groups.set(day, [...(groups.get(day) ?? []), r]);
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, rs]) => ({ day, ...reviewSummary(rs) }));
}
export function reviewRankings(
  reviews: readonly Review[],
  visits: readonly Reservation[],
  floor: Floor,
  kind: "table" | "zone",
  lang: Lang,
) {
  const groups = new Map<string, { name: string; ratings: number[] }>();
  for (const r of reviews) {
    const visit = visits.find((v) => v.id === r.reservationId);
    const ids = new Set(
      (visit?.tableIds ?? [])
        .map((t) => (kind === "table" ? t : floor.tables.find((x) => x.id === t)?.zoneId))
        .filter((v): v is string => !!v),
    );
    for (const id of ids) {
      const name =
        kind === "table"
          ? floor.tables.find((t) => t.id === id)?.label
          : floor.zones.find((z) => z.id === id)?.name[lang];
      if (!name) continue;
      const g = groups.get(id) ?? { name, ratings: [] };
      g.ratings.push(r.rating);
      groups.set(id, g);
    }
  }
  return [...groups]
    .map(([id, g]) => ({
      id,
      name: g.name,
      count: g.ratings.length,
      average: Math.round((g.ratings.reduce((a, b) => a + b, 0) / g.ratings.length) * 10) / 10,
    }))
    .sort((a, b) => b.average - a.average || b.count - a.count);
}
export function lowReviewGroups(
  reviews: readonly Review[],
  visits: readonly Reservation[],
  timezone: string,
  mode: "weekday" | "hour",
  lang: Lang = "en",
) {
  const groups = new Map<string, { count: number; low: number }>();
  for (const r of reviews) {
    const v = visits.find((v) => v.id === r.reservationId);
    if (!v) continue;
    const key = new Intl.DateTimeFormat(
      lang === "am" ? "hy-AM" : lang === "ru" ? "ru-RU" : "en-GB",
      {
        timeZone: timezone,
        ...(mode === "weekday"
          ? { weekday: "long" as const }
          : { hour: "2-digit" as const, hourCycle: "h23" as const }),
      },
    ).format(new Date(v.start));
    const g = groups.get(key) ?? { count: 0, low: 0 };
    g.count++;
    if (r.rating <= 3) g.low++;
    groups.set(key, g);
  }
  return [...groups].map(([name, g]) => ({
    name,
    ...g,
    percent: Math.round((g.low / g.count) * 1000) / 10,
  }));
}
