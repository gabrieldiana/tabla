import { publicReviewEligible,safeReviewUrl } from "@/lib/domain/review-actions";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, CheckCircle2, Clock, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Wordmark } from "@/components/app/Brand";
import { LanguageSwitch } from "@/components/app/LanguageSwitch";
import { ReviewForm, ReviewSummaryLine } from "@/components/app/Reviews";
import { repo } from "@/lib/data";
import { guestAccountQuery, reviewTokenQuery } from "@/lib/data/queries";
import { fmtDate, fmtTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { ReviewInput } from "@/lib/domain/types";

export const Route = createFileRoute("/r/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Rate your visit — Tabla" },
      { name: "description", content: "Tell the restaurant how your visit went. No account needed." },
      { property: "og:title", content: "Rate your visit" },
      { property: "og:description", content: "Private feedback for the restaurant." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ReviewVisit,
});

function ReviewVisit() {
  const { tr, lang, pick } = useI18n();
  const { token } = Route.useParams();
  const qc = useQueryClient();
  const { data, isLoading, isError } = useQuery(reviewTokenQuery(token));
  const { data: account } = useQuery(guestAccountQuery());
  const submit = useMutation({
    mutationFn: (input: ReviewInput) => repo().submitReviewByToken(token, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["review-token", token] }),
  });
  const justSent = submit.isSuccess;

  return (
    <div className="min-h-dvh bg-secondary/50">
      <div className="mx-auto flex max-w-md items-center justify-between p-4"><Wordmark /><LanguageSwitch /></div>
      <main className="mx-auto max-w-md px-3 pb-10">
        <div className="surface p-6">
          {isLoading ? (
            <div className="space-y-3"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-40 w-full" /></div>
          ) : isError ? (
            <p className="text-center">{tr("This page didn't load. Please try again.", "Էջը չբեռնվեց։ Փորձեք կրկին։", "Страница не загрузилась. Попробуйте ещё раз.")}</p>
          ) : !data ? (
            <div className="text-center">
              <h1 className="text-2xl">{tr("Review link not found", "Կարծիքի հղումը չի գտնվել", "Ссылка для отзыва не найдена")}</h1>
              <p className="mt-2 text-sm text-muted-foreground">{tr("The link may be incomplete. Open it again from your message.", "Հղումը կարող է թերի լինել։ Կրկին բացեք այն հաղորդագրությունից։", "Ссылка может быть неполной. Откройте её снова из сообщения.")}</p>
            </div>
          ) : (
            <>
              <p className="eyebrow">{pick(data.restaurant.name)}</p>
              <h1 className="mt-1 text-3xl">{data.guestFirstName ? tr(`Thank you, ${data.guestFirstName}!`, `Շնորհակալություն, ${data.guestFirstName}։`, `Спасибо, ${data.guestFirstName}!`) : tr("Thank you for visiting!", "Շնորհակալություն այցի համար։", "Спасибо за визит!")}</h1>
              <p className="mt-3 flex items-center gap-2 rounded-2xl bg-secondary/70 px-4 py-3 text-sm font-semibold capitalize">
                <CalendarClock className="size-5 shrink-0 text-primary" />
                {fmtDate(data.visit.start, lang, { weekday: "long", day: "numeric", month: "long" })} · {fmtTime(data.visit.start)} · {tr(`${data.visit.partySize} guests`, `${data.visit.partySize} հյուր`, `гостей: ${data.visit.partySize}`)}
              </p>

              <div className="mt-5">
                {data.state === "open" && <ReviewForm onSubmit={(input) => submit.mutate(input)} pending={submit.isPending} error={submit.error} />}
                {data.state === "reviewed" && (
                  <div className="space-y-4">
                    {data.review && publicReviewEligible(data.review.rating) && data.restaurant.publicReviewLinks && <div className="flex flex-wrap gap-2">{Object.entries(data.restaurant.publicReviewLinks).filter(([,url])=>!!safeReviewUrl(url)).map(([site,url])=><Button key={site} asChild variant="outline"><a href={safeReviewUrl(url)} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{site==='google'?tr('Review on Google Maps','Կարծիք Google Maps-ում','Отзыв в Google Maps'):tr('Review on TripAdvisor','Կարծիք TripAdvisor-ում','Отзыв в TripAdvisor')}</a></Button>)}</div>}

                    <p className="flex items-center gap-2 rounded-2xl bg-success-soft px-4 py-3 font-semibold text-success" role="status">
                      <CheckCircle2 className="size-5 shrink-0" />
                      {justSent ? tr("Thank you — your review was sent to the restaurant.", "Շնորհակալություն․ Ձեր կարծիքն ուղարկվեց ռեստորանին։", "Спасибо — ваш отзыв отправлен ресторану.") : tr("You've already reviewed this visit. Thank you!", "Դուք արդեն գնահատել եք այս այցը։ Շնորհակալություն։", "Вы уже оценили этот визит. Спасибо!")}
                    </p>
                    {data.review && <ReviewSummaryLine review={data.review} />}
                  </div>
                )}
                {data.state === "expired" && (
                  <p className="flex items-center gap-2 rounded-2xl bg-secondary px-4 py-3 text-sm"><Clock className="size-5 shrink-0 text-muted-foreground" />{tr("This review link has expired.", "Կարծիքի այս հղման ժամկետն անցել է։", "Срок действия этой ссылки истёк.")}</p>
                )}
                {data.state === "not_yet" && (
                  <p className="flex items-center gap-2 rounded-2xl bg-secondary px-4 py-3 text-sm"><Clock className="size-5 shrink-0 text-muted-foreground" />{tr("You can rate this visit once it's over.", "Այցը կարող եք գնահատել դրա ավարտից հետո։", "Оценить визит можно после его окончания.")}</p>
                )}
              </div>

              {data.state === "reviewed" && !account && (
                <div className="mt-5 rounded-2xl border border-dashed p-4">
                  <p className="flex items-center gap-2 font-semibold"><UserRound className="size-5 text-primary" />{tr("Want all your bookings in one place?", "Ցանկանո՞ւմ եք բոլոր ամրագրումները մեկ տեղում", "Хотите видеть все брони в одном месте?")}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{tr("Create a free account with your phone number — optional. You can always book and review without one.", "Ստեղծեք անվճար հաշիվ Ձեր հեռախոսահամարով՝ ըստ ցանկության։ Ամրագրել և կարծիք թողնել կարող եք նաև առանց հաշվի։", "Создайте бесплатный аккаунт по номеру телефона — по желанию. Бронировать и оставлять отзывы можно и без него.")}</p>
                  <Button variant="outline" size="sm" className="mt-3" asChild><Link to="/account">{tr("Create an account", "Ստեղծել հաշիվ", "Создать аккаунт")}</Link></Button>
                </div>
              )}

              <div className="mt-5 text-center text-sm">
                <Link to="/b/$slug" params={{ slug: data.restaurant.slug }} className="font-semibold text-primary hover:underline">{tr("Book again", "Կրկին ամրագրել", "Забронировать снова")}</Link>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
