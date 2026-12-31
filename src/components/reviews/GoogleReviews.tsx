import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from "recharts";
import { ExternalLink, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/app/EmptyState";
import { Stars } from "@/components/app/Reviews";
import { googleReviewsQuery } from "@/lib/data/queries";
import { safeReviewUrl } from "@/lib/domain/review-actions";
import { reviewWords, reviewWeekly } from "@/lib/domain/review-analytics";
import { inReviewDateRange, reviewSummary } from "@/lib/domain/reviews";
import { fmtDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Filter = "all" | "low" | "unanswered";

export function GoogleReviews({ range, link }: { range: { from: string; to: string } | null; link: string }) {
  const { tr, lang } = useI18n();
  const [filter, setFilter] = useState<Filter>("all");
  const { data, isLoading, isError } = useQuery(googleReviewsQuery());
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (isError) return <p className="surface p-5 text-sm">{tr("Google reviews could not load. Please refresh.", "Google-ի կարծիքները չբեռնվեցին։ Թարմացրեք։", "Отзывы Google не загрузились. Обновите страницу.")}</p>;

  const all = data ?? [];
  const reviews = all.filter((r) => inReviewDateRange(r.createdAt, range));
  const sum = reviewSummary(reviews);
  const replied = reviews.filter((r) => r.reply).length;
  const words = reviewWords(reviews);
  const weekly = reviewWeekly(reviews);
  const list = reviews.filter((r) => (filter === "low" ? r.rating <= 3 : filter === "unanswered" ? !r.reply : true));
  const url = safeReviewUrl(link);
  const nf = new Intl.NumberFormat(lang === "am" ? "hy-AM" : lang === "ru" ? "ru-RU" : "en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const card = "text-xs font-bold uppercase tracking-wider text-muted-foreground";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-secondary px-4 py-3 text-sm">
        <Info className="size-4 shrink-0 text-primary" />
        <p className="min-w-0 flex-1">
          {all.some((r) => r.sample)
            ? tr(
                "Sample data. Your real Google reviews appear here once your Google Business Profile is connected (Google must approve access first).",
                "Օրինակի տվյալներ։ Ձեր իրական Google կարծիքները կհայտնվեն այստեղ Google Business Profile-ը միացնելուց հետո (նախ Google-ը պետք է հաստատի մուտքը)։",
                "Примерные данные. Настоящие отзывы Google появятся после подключения профиля компании в Google (сначала Google должен одобрить доступ).",
              )
            : all.length
              ? tr("Reviews from your Google Business Profile.", "Կարծիքներ Ձեր Google Business Profile-ից։", "Отзывы из вашего профиля компании в Google.")
              : tr(
                  "Connecting your Google Business Profile is coming soon.",
                  "Google Business Profile-ի միացումը շուտով հասանելի կլինի։",
                  "Подключение профиля компании в Google скоро появится.",
                )}
        </p>
        {url && (
          <Button asChild variant="outline" size="sm">
            <a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink />{tr("Open on Google", "Բացել Google-ում", "Открыть в Google")}</a>
          </Button>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="surface p-4">
          <p className={card}>{tr("Google rating", "Google գնահատական", "Оценка в Google")}</p>
          <p className="mt-1 flex items-baseline gap-2 font-display text-3xl">
            {sum.average !== null ? nf.format(sum.average) : "—"}
            {sum.average !== null && <Stars value={sum.average} className="text-base" />}
          </p>
          <p className="text-xs text-muted-foreground">{tr(`${sum.count} reviews`, `${sum.count} կարծիք`, `отзывов: ${sum.count}`)}</p>
        </div>
        <div className="surface p-4">
          <p className={card}>{tr("Ratings", "Գնահատականներ", "Оценки")}</p>
          <ul className="mt-2 space-y-1">
            {[5, 4, 3, 2, 1].map((n) => {
              const c = sum.distribution[n - 1] ?? 0;
              return (
                <li key={n} className="grid grid-cols-[1.25rem_minmax(0,1fr)_2rem] items-center gap-2 text-xs">
                  <span className="font-semibold">{n}★</span>
                  <span className="h-2 overflow-hidden rounded-full bg-secondary">
                    <span className={cn("block h-full rounded-full", n <= 3 ? "bg-warning" : "bg-primary")} style={{ width: `${sum.count ? (c / sum.count) * 100 : 0}%` }} />
                  </span>
                  <span className="text-right tabular-nums text-muted-foreground">{c}</span>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="surface p-4">
          <p className={card}>{tr("Replied", "Պատասխանված", "С ответом")}</p>
          <p className="mt-1 font-display text-3xl">{sum.count ? `${Math.round((replied / sum.count) * 100)}%` : "—"}</p>
          <p className="text-xs text-muted-foreground">{tr(`${sum.count - replied} waiting for a reply`, `${sum.count - replied} կարծիք սպասում է պատասխանի`, `ждут ответа: ${sum.count - replied}`)}</p>
        </div>
      </div>

      {reviews.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="surface min-w-0 p-5">
            <h2 className="mb-3 text-xl">{tr("Weekly rating", "Շաբաթական գնահատական", "Оценка по неделям")}</h2>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weekly}>
                  <XAxis dataKey="day" />
                  <YAxis domain={[0, 5]} />
                  <Tooltip />
                  <Bar dataKey="average" name={tr("Rating", "Գնահատական", "Оценка")} fill="var(--primary)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
          <section className="surface p-5">
            <h2 className="mb-3 text-xl">{tr("Most common words", "Հաճախ հանդիպող բառեր", "Частые слова")}</h2>
            <div className="flex flex-wrap gap-2">
              {words.length ? words.map((w) => (
                <span key={w.word} className="rounded-full bg-secondary px-3 py-2 text-sm">{w.word} <strong>{w.count}</strong></span>
              )) : <p className="text-sm text-muted-foreground">{tr("No recurring words yet", "Կրկնվող բառեր դեռ չկան", "Пока нет повторяющихся слов")}</p>}
            </div>
          </section>
        </div>
      )}

      <div className="surface p-3 sm:p-4">
        <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto">
          {([
            ["all", tr("All", "Բոլորը", "Все")],
            ["low", tr(`Needs attention (${sum.lowCount})`, `Ուշադրության կարիք ունի (${sum.lowCount})`, `Требуют внимания (${sum.lowCount})`)],
            ["unanswered", tr("No reply yet", "Դեռ անպատասխան", "Без ответа")],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
              className={cn("shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold", filter === key ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-secondary")}>
              {label}
            </button>
          ))}
        </div>
        {list.length === 0 ? (
          <EmptyState title={tr("No reviews here", "Այստեղ կարծիքներ չկան", "Здесь нет отзывов")} />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {list.map((r) => (
              <article key={r.id} className="rounded-2xl border p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Stars value={r.rating} className="text-lg" />
                    <p className="mt-1 truncate text-sm font-semibold">{r.authorName}</p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">{fmtDate(r.createdAt, lang, { day: "numeric", month: "short", year: "numeric" })}</span>
                </div>
                {r.comment ? <p className="mt-2 whitespace-pre-wrap text-sm">{r.comment}</p> : <p className="mt-2 text-sm italic text-muted-foreground">{tr("No comment", "Մեկնաբանություն չկա", "Без комментария")}</p>}
                {r.reply && <p className="mt-2 rounded-xl bg-secondary px-3 py-2 text-xs"><strong>{tr("Your reply", "Ձեր պատասխանը", "Ваш ответ")}:</strong> {r.reply}</p>}
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
