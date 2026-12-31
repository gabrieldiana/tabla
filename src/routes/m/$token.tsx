import {z} from "zod";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, CheckCircle2, MapPin, Phone, Users, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Wordmark } from "@/components/app/Brand";
import { LanguageSwitch } from "@/components/app/LanguageSwitch";
import { repo } from "@/lib/data";
import { tokenQuery } from "@/lib/data/queries";
import { bookingErrorText } from "@/lib/errors";
import { fmtDate, fmtTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/m/$token")({
  ssr: false,
  validateSearch:z.object({reconfirm:z.string().optional()}),
  head: () => ({
    meta: [
      { title: "Your booking — Tabla" },
      { name: "description", content: "View or cancel your table booking." },
      { property: "og:title", content: "Your booking" },
      { property: "og:description", content: "View or cancel your table booking." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Manage,
});

function Manage() {
  const { tr, lang, pick } = useI18n();
  const { token } = Route.useParams();
  const {reconfirm}=Route.useSearch();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery(tokenQuery(token));
  const respond = useMutation({
    mutationFn: (action: "cancel"|"confirm") => repo().respondByToken(token, action),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["token", token] }),
  });

  return (
    <div className="min-h-dvh bg-secondary/50">
      <div className="mx-auto flex max-w-md items-center justify-between p-4"><Wordmark /><LanguageSwitch /></div>
      <div className="mx-auto max-w-md px-3 pb-10">
        <div className="surface p-6">
          {isLoading ? (
            <div className="space-y-3"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-24 w-full" /></div>
          ) : !data ? (
            <div className="text-center">
              <p className="font-display text-2xl">{tr("Booking not found", "Ամրագրումը չի գտնվել", "Бронь не найдена")}</p>
              <p className="mt-2 text-sm text-muted-foreground">{tr("The link may be incomplete. Please contact the restaurant.", "Հղումը կարող է թերի լինել։ Կապվեք ռեստորանի հետ։", "Ссылка может быть неполной. Свяжитесь с рестораном.")}</p>
            </div>
          ) : (
            <>
              <p className="eyebrow">{pick(data.restaurant.name)}</p>
              <h1 className="mt-1 text-3xl">{tr(`Hi ${data.guestFirstName}!`, `Բարև, ${data.guestFirstName}։`, `Здравствуйте, ${data.guestFirstName}!`)}</h1>
              <div className="mt-4 space-y-2 rounded-2xl bg-mint/60 p-4">
                <p className="flex items-center gap-2 font-semibold capitalize"><CalendarClock className="size-5 text-primary" />{fmtDate(data.reservation.start, lang, { weekday: "long", day: "numeric", month: "long" })} · {fmtTime(data.reservation.start)}</p>
                <p className="flex items-center gap-2"><Users className="size-5 text-primary" />{tr(`${data.reservation.partySize} guests`, `${data.reservation.partySize} հյուր`, `Гостей: ${data.reservation.partySize}`)}</p>
                <p className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin className="size-5 text-primary" />{pick(data.restaurant.address)}</p>
              </div>
              {data.reservation.acceptedDurationMinutes&&<p className="mt-3 rounded-xl bg-accent p-3 text-sm">{tr(`Accepted shorter visit: ${data.reservation.acceptedDurationMinutes} minutes. Please leave by ${fmtTime(data.reservation.end)}.`,`Համաձայնեցված կարճ այց՝ ${data.reservation.acceptedDurationMinutes} րոպե։ Ավարտը՝ ${fmtTime(data.reservation.end)}։`,`Принят короткий визит: ${data.reservation.acceptedDurationMinutes} минут. Освободите стол до ${fmtTime(data.reservation.end)}.`)}</p>}
              {data.reservation.status === "cancelled" ? (
                <p className="mt-5 flex items-center gap-2 rounded-2xl bg-destructive-soft px-4 py-3 font-semibold text-destructive"><XCircle className="size-5" />{tr("This booking is cancelled.", "Ամրագրումը չեղարկված է։", "Бронь отменена.")}</p>
              ) : data.reservation.status !== "confirmed" ? (
                <p className="mt-5 text-sm text-muted-foreground">{tr("Thank you for visiting!", "Շնորհակալություն այցի համար։", "Спасибо, что были у нас!")}</p>
              ) : (
                <div className="mt-5 space-y-2">
                  {data.reservation.riskReconfirmRequested===true&&!data.reservation.guestConfirmed&&<Button variant="solid" disabled={respond.isPending} onClick={()=>respond.mutate("confirm")}>{tr("Reconfirm my visit","Վերահաստատել իմ այցը","Подтвердить мой визит ещё раз")}</Button>}
                  <p className="flex items-center gap-2 rounded-2xl bg-mint px-4 py-3 font-semibold text-primary"><CheckCircle2 className="size-5" />{data.reservation.riskReconfirmRequested===true?tr("Your booking remains confirmed.","Ձեր ամրագրումը մնում է հաստատված։","Ваша бронь остаётся подтверждённой."):tr("Your booking is confirmed. No attendance confirmation is needed.", "Ձեր ամրագրումը հաստատված է։ Այցը հաստատելու կարիք չկա։", "Ваша бронь подтверждена. Подтверждать посещение не нужно.")}</p>
                  <Button variant="outline" size="lg" className="w-full text-destructive" disabled={respond.isPending} onClick={() => respond.mutate("cancel")}><XCircle />{tr("Cancel my booking", "Չեղարկել ամրագրումը", "Отменить бронь")}</Button>
                  {respond.error && <p className="text-sm text-destructive">{bookingErrorText(respond.error, tr)}</p>}
                </div>
              )}
              <div className="mt-5 flex flex-wrap justify-between gap-2 text-sm">
                {data.restaurant.phone && <a href={`tel:${data.restaurant.phone}`} className="inline-flex items-center gap-1 font-semibold text-primary"><Phone className="size-4" />{data.restaurant.phone}</a>}
                <Link to="/b/$slug" params={{ slug: data.restaurant.slug }} className="font-semibold text-primary hover:underline">{tr("Book again", "Կրկին ամրագրել", "Забронировать снова")}</Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
