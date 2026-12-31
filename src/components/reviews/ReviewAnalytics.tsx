import {
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  BarChart,
  Bar,
} from "recharts";
import type { Review, Reservation, Floor } from "@/lib/domain/types";
import {
  reviewWords,
  reviewWeekly,
  reviewRankings,
  lowReviewGroups,
} from "@/lib/domain/review-analytics";
import { useI18n } from "@/lib/i18n";
export function ReviewAnalytics({
  reviews,
  visits,
  floor,
  timezone,
}: {
  reviews: Review[];
  visits: Reservation[];
  floor: Floor;
  timezone: string;
}) {
  const { tr, lang } = useI18n(),
    weekly = reviewWeekly(reviews).map((r) => ({
      day: r.day,
      average: r.average,
      food: r.aspects.food,
      service: r.aspects.service,
      ambience: r.aspects.ambience,
    })),
    words = reviewWords(reviews);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <p className="text-xs text-muted-foreground lg:col-span-2">
        {tr(
          "Visit breakdowns use available booking history. Reviews without a matching visit are included in ratings and words, but not table or time breakdowns.",
          "Այցերի բաշխումներն օգտագործում են հասանելի պատմությունը։ Առանց համապատասխան այցի կարծիքները ներառվում են գնահատականներում և բառերում, բայց ոչ սեղանների կամ ժամերի բաշխումներում։",
          "Разбивки используют доступную историю бронирований. Отзывы без визита входят в оценки и слова, но не в разбивки по столам и времени.",
        )}
      </p>
      <section className="surface min-w-0 p-5 lg:col-span-2">
        <h2 className="mb-3 text-xl">
          {tr("Weekly rating trend", "Շաբաթական գնահատականներ", "Динамика оценок по неделям")}
        </h2>
        <div className="h-64 min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={weekly}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="day" />
              <YAxis domain={[0, 5]} />
              <Tooltip />
              <Legend />
              <Line
                dataKey="average"
                name={tr("Overall", "Ընդհանուր", "Общая")}
                stroke="var(--primary)"
              />
              <Line dataKey="food" name={tr("Food", "Սնունդ", "Еда")} stroke="var(--chart-2)" />
              <Line
                dataKey="service"
                name={tr("Service", "Սպասարկում", "Обслуживание")}
                stroke="var(--chart-3)"
              />
              <Line
                dataKey="ambience"
                name={tr("Atmosphere", "Մթնոլորտ", "Атмосфера")}
                stroke="var(--chart-4)"
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
      {(["zone", "table"] as const).flatMap((kind) =>
        [false, true].map((low) => {
          if (kind === "table") return null;
          const ranked = reviewRankings(reviews, visits, floor, kind, lang),
            rows = (low ? [...ranked].reverse().filter((r) => r.average < 3) : ranked).slice(0, 5);
          return (
            <section key={`${kind}-${low}`} className="surface p-5">
              <h2 className="mb-3 text-xl">
                {kind === "zone"
                  ? low
                    ? tr("Lowest-rated zones", "Ցածր գնահատված գոտիներ", "Зоны с низшими оценками")
                    : tr(
                        "Highest-rated zones",
                        "Բարձր գնահատված գոտիներ",
                        "Зоны с высшими оценками",
                      )
                  : low
                    ? tr(
                        "Lowest-rated tables",
                        "Ցածր գնահատված սեղաններ",
                        "Столы с низшими оценками",
                      )
                    : tr(
                        "Highest-rated tables",
                        "Բարձր գնահատված սեղաններ",
                        "Столы с высшими оценками",
                      )}
              </h2>
              {low && (
                <p className="mb-3 text-xs text-muted-foreground">
                  {tr("Average below 3 / 5", "Միջինը 3 / 5-ից ցածր", "Средняя оценка ниже 3 / 5")}
                </p>
              )}
              {rows.length ? (
                rows.map((r) => (
                  <div key={r.id} className="mb-3">
                    <div className="flex justify-between gap-2 text-sm">
                      <span>{r.name}</span>
                      <strong>
                        {r.average} / 5 · {r.count}
                      </strong>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-secondary">
                      <div
                        className={
                          low ? "h-2 rounded-full bg-destructive" : "h-2 rounded-full bg-primary"
                        }
                        style={{ width: `${(r.average / 5) * 100}%` }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">
                  {tr(
                    "No matching rated visits yet",
                    "Համապատասխան գնահատված այցեր չկան",
                    "Нет подходящих оценённых визитов",
                  )}
                </p>
              )}
            </section>
          );
        }),
      )}
      {(["weekday", "hour"] as const).map((mode) => (
        <section key={mode} className="surface min-w-0 p-5">
          <h2 className="mb-3 text-xl">
            {mode === "weekday"
              ? tr(
                  "Low reviews by weekday (%)",
                  "Ցածր գնահատականներն ըստ շաբաթվա օրվա (%)",
                  "Низкие оценки по дням недели (%)",
                )
              : tr(
                  "Low reviews by visit hour (%)",
                  "Ցածր գնահատականներն ըստ այցի ժամի (%)",
                  "Низкие оценки по часу визита (%)",
                )}
          </h2>
          <p className="mb-2 text-xs text-muted-foreground">
            {tr(
              "Share of rated visits with 1–3 stars, in restaurant time.",
              "Գնահատված այցերի 1–3 աստղի բաժինը՝ ռեստորանի ժամով։",
              "Доля оценённых визитов с 1–3 звёздами по времени ресторана.",
            )}
          </p>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={lowReviewGroups(reviews, visits, timezone, mode, lang)}>
                <XAxis dataKey="name" />
                <YAxis domain={[0, "auto"]} tickFormatter={(v) => `${v}%`} />
                <Tooltip />
                <Bar
                  dataKey="percent"
                  name={tr("Low reviews (%)", "Ցածր գնահատականներ (%)", "Низкие оценки (%)")}
                  fill="var(--destructive)"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      ))}
      <section className="surface p-5 lg:col-span-2">
        <h2 className="mb-2 text-xl">
          {tr(
            "Most common review words",
            "Կարծիքների հաճախ հանդիպող բառերը",
            "Частые слова в отзывах",
          )}
        </h2>
        <p className="mb-4 text-xs text-muted-foreground">
          {tr(
            "Repeated words (2+ occurrences), all languages, common filler words excluded.",
            "Կրկնվող բառեր (2+ հանդիպում), բոլոր լեզուներով՝ առանց օժանդակ բառերի։",
            "Повторяющиеся слова (2+ раза), все языки, без служебных слов.",
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          {words.length ? (
            words.map((w) => (
              <span key={w.word} className="rounded-full bg-secondary px-3 py-2 text-sm">
                {w.word} <strong>{w.count}</strong>
              </span>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">
              {tr(
                "No recurring words yet",
                "Կրկնվող բառեր դեռ չկան",
                "Пока нет повторяющихся слов",
              )}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
