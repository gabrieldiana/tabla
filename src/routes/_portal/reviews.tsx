import { GoogleReviews } from "@/components/reviews/GoogleReviews";
import { ReviewActions } from "@/components/reviews/ReviewActions";
import { ReviewAnalytics } from "@/components/reviews/ReviewAnalytics";
import {
  floorQuery,
  restaurantQuery,
  reviewActionsQuery,
  campaignsQuery,
} from "@/lib/data/queries";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { DateRangeField } from "@/components/app/DateRangeField";
import { ReviewCard, Stars } from "@/components/app/Reviews";
import {
  guestsQuery,
  messagesQuery,
  reservationsQuery,
  reviewsQuery,
  settingsQuery,
} from "@/lib/data/queries";
import { guestName } from "@/lib/domain/guests";
import {
  inReviewDateRange,
  isLowRating,
  reviewDateRange,
  reviewSummary,
} from "@/lib/domain/reviews";
import { addDays, dateKey } from "@/lib/domain/time";
import { REVIEW_ASPECTS } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import { REVIEW_ASPECT_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { fmtDay } from "@/lib/format";

export const Route = createFileRoute("/_portal/reviews")({
  validateSearch: z.object({
    tab: z.string().optional(),
    show: z.string().optional(),
    from: z.string().optional(),
    to: z.string().optional(),
  }),
  head: () => ({
    meta: [
      { title: "Reviews — Tabla" },
      {
        name: "description",
        content:
          "Private guest reviews after each visit: ratings for food, service and atmosphere.",
      },
      { property: "og:title", content: "Reviews — Tabla" },
      { property: "og:description", content: "Private guest feedback for your restaurant." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(reviewsQuery()),
      context.queryClient.ensureQueryData(guestsQuery()),
      context.queryClient.ensureQueryData(settingsQuery()),
    ]),
  errorComponent: () => <ReviewError />,
  notFoundComponent: () => <ReviewError />,
  component: Reviews,
});

function ReviewError() {
  const { tr } = useI18n();
  return (
    <p>
      {tr(
        "Reviews could not load. Please refresh.",
        "Կարծիքները չբեռնվեցին։ Թարմացրեք։",
        "Не удалось загрузить отзывы. Обновите страницу.",
      )}
    </p>
  );
}

type Filter = "all" | "low" | "comments";

function Reviews() {
  const { tr, tl, lang } = useI18n();
  const search = Route.useSearch();
  const tab = search.tab === "actions" || search.tab === "analytics" || search.tab === "google" ? search.tab : "reviews";
  const { data: floor } = useQuery(floorQuery());
  const { data: restaurant } = useQuery(restaurantQuery());
  const { data: campaigns = [] } = useQuery(campaignsQuery());
  const { data: actions = [] } = useQuery(reviewActionsQuery());
  const navigate = Route.useNavigate();
  const range = reviewDateRange(search.from, search.to);
  const show: Filter = search.show === "low" || search.show === "comments" ? search.show : "all";
  const { data: allReviews } = useSuspenseQuery(reviewsQuery());
  const reviews = allReviews.filter((r) => inReviewDateRange(r.createdAt, range));
  const { data: guests } = useSuspenseQuery(guestsQuery());
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const { data: messages = [] } = useQuery(messagesQuery());
  const today = dateKey(new Date());
  const { data: visits = [] } = useQuery(reservationsQuery("2000-01-01", addDays(today, 1)));
  const byGuest = new Map(guests.map((g) => [g.id, g]));
  const visitStart = new Map(visits.map((r) => [r.id, r.start]));
  const sum = reviewSummary(reviews);
  const asked = new Set(
    messages
      .filter(
        (m) =>
          m.kind === "review" &&
          (m.status === "sent" || m.status === "delivered") &&
          m.reservationId &&
          inReviewDateRange(m.sendAt, range),
      )
      .map((m) => m.reservationId),
  );
  const requests = asked.size;
  const responseRate = requests
    ? Math.round((reviews.filter((r) => asked.has(r.reservationId)).length / requests) * 100)
    : null;
  const auto =
    campaigns.find((c) => c.kind === "thankyou") ??
    settings.automations.find((a) => a.kind === "post_visit");
  const list = reviews
    .filter((r) => (show === "low" ? isLowRating(r) : show === "comments" ? !!r.comment : true))
    .slice(0, 200);
  const nf = new Intl.NumberFormat(lang === "am" ? "hy-AM" : lang === "ru" ? "ru-RU" : "en-GB", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  return (
    <div>
      <PageHeader
        eyebrow="CRM"
        title={tr("Reviews", "Կարծիքներ", "Отзывы")}
        description={tr(
          "After each visit, guests get a private review link by the same channel they booked with — WhatsApp, SMS or email. No account needed. Only your team sees reviews.",
          "Յուրաքանչյուր այցից հետո հյուրերը ստանում են կարծիքի անձնական հղում նույն ալիքով, որով ամրագրել են՝ WhatsApp, SMS կամ էլ. փոստ։ Հաշիվ պետք չէ։ Կարծիքները տեսնում է միայն ձեր թիմը։",
          "После визита гость получает личную ссылку для отзыва по тому же каналу, через который бронировал, — WhatsApp, SMS или почта. Аккаунт не нужен. Отзывы видит только ваша команда.",
        )}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <DateRangeField
              from={range?.from ?? addDays(today, -30)}
              to={range?.to ?? today}
              active={!!range}
              allowSingle
              onApply={(from, to) =>
                navigate({ to: ".", search: (prev) => ({ ...prev, from, to }) })
              }
            />
            {range && (
              <Button
                variant="ghost"
                onClick={() =>
                  navigate({
                    to: ".",
                    search: (prev) => ({ ...prev, from: undefined, to: undefined }),
                  })
                }
              >
                {tr("All dates", "Բոլոր ամսաթվերը", "Все даты")}
              </Button>
            )}
          </div>
        }
      />
      <p className="mb-4 text-sm text-muted-foreground">
        {range
          ? `${tr("Review date", "Կարծիքի ամսաթիվ", "Дата отзыва")}: ${fmtDay(range.from, lang)}${range.to !== range.from ? ` — ${fmtDay(range.to, lang)}` : ""}`
          : tr(
              "Showing reviews from all dates. Filter by the date the guest submitted their review.",
              "Ցուցադրվում են բոլոր ամսաթվերի կարծիքները։ Զտեք ըստ հյուրի կողմից կարծիքը ուղարկելու ամսաթվի։",
              "Показаны отзывы за все даты. Фильтр использует дату отправки отзыва гостем.",
            )}
      </p>
      {auto && !auto.enabled && (
        <p className="mb-4 rounded-2xl bg-warning-soft px-4 py-3 text-sm text-warning-foreground">
          {tr(
            "Review requests are switched off in Automations.",
            "Կարծիքի հարցումներն անջատված են Ավտոմատացումներում։",
            "Просьбы об отзыве выключены в «Автоматизациях».",
          )}
        </p>
      )}

      {tab !== "google" && (
      <div className="mb-5 grid gap-3 md:grid-cols-4">
        <div className="surface p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {tr("Average rating", "Միջին գնահատական", "Средняя оценка")}
          </p>
          <p className="mt-1 flex items-baseline gap-2 font-display text-3xl">
            {sum.average !== null ? nf.format(sum.average) : "—"}
            {sum.average !== null && <Stars value={sum.average} className="text-base" />}
          </p>
          <p className="text-xs text-muted-foreground">
            {tr(`${sum.count} reviews`, `${sum.count} կարծիք`, `отзывов: ${sum.count}`)}
          </p>
        </div>
        <div className="surface p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {tr("Ratings", "Գնահատականներ", "Оценки")}
          </p>
          <ul
            className="mt-2 space-y-1"
            aria-label={tr("Ratings breakdown", "Գնահատականների բաշխում", "Распределение оценок")}
          >
            {[5, 4, 3, 2, 1].map((n) => {
              const c = sum.distribution[n - 1] ?? 0;
              return (
                <li
                  key={n}
                  className="grid grid-cols-[1.25rem_minmax(0,1fr)_2rem] items-center gap-2 text-xs"
                >
                  <span className="font-semibold">{n}★</span>
                  <span className="h-2 overflow-hidden rounded-full bg-secondary">
                    <span
                      className={cn(
                        "block h-full rounded-full",
                        n <= 3 ? "bg-warning" : "bg-primary",
                      )}
                      style={{ width: `${sum.count ? (c / sum.count) * 100 : 0}%` }}
                    />
                  </span>
                  <span className="text-right tabular-nums text-muted-foreground">{c}</span>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="surface p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {tr("Details", "Մանրամասներ", "Детали")}
          </p>
          <ul className="mt-2 space-y-1.5 text-sm">
            {REVIEW_ASPECTS.map((a) => (
              <li key={a} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <span>{tl(REVIEW_ASPECT_LABEL[a])}</span>
                <span className="font-semibold tabular-nums">
                  {sum.aspects[a] !== null ? `${nf.format(sum.aspects[a] ?? 0)} / 5` : "—"}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="surface p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {tr("Guests who replied", "Պատասխանած հյուրեր", "Ответили гости")}
          </p>
          <p className="mt-1 font-display text-3xl">
            {responseRate !== null ? `${responseRate}%` : "—"}
          </p>
          <p className="text-xs text-muted-foreground">
            {tr(
              `of ${requests} review requests sent`,
              `${requests} ուղարկված հարցումից`,
              `из ${requests} отправленных просьб`,
            )}
          </p>
        </div>
      </div>
      )}

      <div
        className="mb-4 flex flex-wrap gap-2"
        role="group"
        aria-label={tr("Review sections", "Կարծիքների բաժիններ", "Разделы отзывов")}
      >
        {(
          [
            ["reviews", tr("Reviews", "Կարծիքներ", "Отзывы")],
            [
              "actions",
              tr(
                `Actions (${actions.filter((a) => a.status !== "resolved" && reviews.some((r) => r.id === a.reviewId)).length})`,
                `Գործողություններ (${actions.filter((a) => a.status !== "resolved" && reviews.some((r) => r.id === a.reviewId)).length})`,
                `Задачи (${actions.filter((a) => a.status !== "resolved" && reviews.some((r) => r.id === a.reviewId)).length})`,
              ),
            ],
            ["analytics", tr("Analytics", "Վերլուծություն", "Аналитика")],
            ["google", tr("Google reviews", "Google կարծիքներ", "Отзывы Google")],
          ] as const
        ).map(([key, label]) => (
          <Link
            key={key}
            to="/reviews"
            search={(prev) => ({ ...prev, tab: key })}
            className={
              tab === key
                ? "rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
                : "rounded-full border px-4 py-2 text-sm font-semibold"
            }
          >
            {label}
          </Link>
        ))}
      </div>
      {tab === "google" ? (
        <GoogleReviews range={range} link={restaurant?.publicReviewLinks?.google ?? ""} />
      ) : tab === "actions" ? (
        <ReviewActions reviews={reviews} guests={guests} visits={visits} />
      ) : tab === "analytics" ? (
        floor && (
          <ReviewAnalytics
            reviews={reviews}
            visits={visits}
            floor={floor}
            timezone={restaurant?.timezone ?? "Asia/Yerevan"}
          />
        )
      ) : (
        <div className="surface p-3 sm:p-4">
          <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto">
            {(
              [
                ["all", tr("All reviews", "Բոլոր կարծիքները", "Все отзывы")],
                [
                  "low",
                  tr(
                    `Needs attention (${sum.lowCount})`,
                    `Ուշադրության կարիք ունի (${sum.lowCount})`,
                    `Требуют внимания (${sum.lowCount})`,
                  ),
                ],
                ["comments", tr("With comments", "Մեկնաբանությամբ", "С комментарием")],
              ] as const
            ).map(([key, label]) => (
              <Link
                key={key}
                to="/reviews"
                search={(prev) => ({ ...prev, show: key === "all" ? undefined : key })}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold",
                  show === key
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-card text-muted-foreground hover:bg-secondary",
                )}
              >
                {label}
              </Link>
            ))}
            <span className="ml-auto hidden shrink-0 items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
              <Lock className="size-3.5" />
              {tr("Private to your team", "Միայն ձեր թիմի համար", "Только для вашей команды")}
            </span>
          </div>
          {list.length === 0 ? (
            <EmptyState
              title={
                reviews.length === 0
                  ? tr("No reviews yet", "Կարծիքներ դեռ չկան", "Отзывов пока нет")
                  : tr("Nothing here", "Այստեղ ոչինչ չկա", "Здесь пусто")
              }
            />
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {list.map((r) => {
                const g = byGuest.get(r.guestId);
                const start = visitStart.get(r.reservationId);
                return (
                  <ReviewCard
                    key={r.id}
                    review={r}
                    guestName={g ? guestName(g) : "—"}
                    {...(start ? { visitStart: start } : {})}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
