import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Cake,
  Crown,
  Footprints,
  Heart,
  LayoutGrid,
  Star,
  UserX,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { StatusBadge } from "@/components/app/Badges";
import { useNewBooking } from "@/components/app/NewBookingProvider";
import {
  floorQuery,
  guestsQuery,
  reservationsQuery,
  restaurantQuery,
  settingsQuery,
  tagsQuery,
  waitlistQuery,
  incidentsQuery,
  reviewsQuery,
} from "@/lib/data/queries";
import { addDays, dateKey, hmToMinutes, monthDay } from "@/lib/domain/time";
import { guestBadges, guestName } from "@/lib/domain/guests";
import { activeAutoLabelRules } from "@/lib/domain/auto-labels";
import type { GuestWithStats, Reservation } from "@/lib/domain/types";
import { fmtDay, fmtTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { waitedMinutes } from "@/lib/domain/waitlist";
import { seatingOf } from "@/lib/domain/seating";

export const Route = createFileRoute("/_portal/today")({
  head: () => ({
    meta: [
      { title: "Today — Tabla" },
      {
        name: "description",
        content:
          "Today's bookings, tables booked, total guests and a briefing for the restaurant team.",
      },
      { property: "og:title", content: "Today — Tabla" },
      { property: "og:description", content: "Pre-shift briefing for the restaurant team." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => {
    const today = dateKey(new Date());
    return Promise.all([
      context.queryClient.ensureQueryData(reservationsQuery(today, addDays(today, 1))),
      context.queryClient.ensureQueryData(guestsQuery()),
      context.queryClient.ensureQueryData(tagsQuery()),
      context.queryClient.ensureQueryData(settingsQuery()),
    ]);
  },
  component: Today,
});

type Alert = {
  key: string;
  icon: typeof Star;
  text: string;
  tone: "green" | "amber" | "red" | "blue";
};

function ordinal(n: number, lang: "am" | "en" | "ru") {
  if (lang === "am") return n === 1 ? "1-ին" : `${n}-րդ`;
  if (lang === "ru") return `${n}-й`;
  const s =
    n % 10 === 1 && n % 100 !== 11
      ? "st"
      : n % 10 === 2 && n % 100 !== 12
        ? "nd"
        : n % 10 === 3 && n % 100 !== 13
          ? "rd"
          : "th";
  return `${n}${s}`;
}

function Today() {
  const { tr, lang, pick } = useI18n();
  const today = dateKey(new Date());
  const now = new Date();
  const { data: reservations } = useSuspenseQuery(reservationsQuery(today, addDays(today, 1)));
  const { data: guests } = useSuspenseQuery(guestsQuery());
  const { data: tags } = useSuspenseQuery(tagsQuery());
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const { data: waitlist = [] } = useQuery(waitlistQuery());
  const { data: floor } = useQuery(floorQuery());
  const { data: restaurant } = useQuery(restaurantQuery());
  const { data: incidents = [] } = useQuery(incidentsQuery());
  const { data: reviews = [] } = useQuery(reviewsQuery());
  const booking = useNewBooking();

  const byId = new Map(guests.map((g) => [g.id, g]));
  const active = reservations.filter((r) => r.status !== "cancelled");
  const shiftCovers = settings.shifts
    .filter((s) => s.weekdays.includes(now.getDay()))
    .map((s) => {
      const from = hmToMinutes(s.start);
      const to = hmToMinutes(s.end);
      const list = active.filter((r) => {
        const d = new Date(r.start);
        const m = d.getHours() * 60 + d.getMinutes();
        return m >= from && m < to && r.status !== "no_show";
      });
      return { shift: s, covers: list.reduce((a, r) => a + r.partySize, 0), bookings: list.length };
    });
  const seatedNow = reservations.filter((r) => r.status === "seated");
  const upcoming = reservations.filter(
    (r) => r.status === "confirmed" && Date.parse(r.end) > now.getTime(),
  );

  const alertsFor = (r: Reservation, g: GuestWithStats | undefined): Alert[] => {
    if (!g) return [];
    const out: Alert[] = [];
    const pastIncidents = incidents.filter((i) => i.guestId === g.id);
    if (pastIncidents.length)
      out.push({
        key: "incidents",
        icon: AlertTriangle,
        text: tr(
          `${pastIncidents.length} past incidents (${pastIncidents.filter((i) => i.status === "open").length} open)`,
          `${pastIncidents.length} միջադեպ (${pastIncidents.filter((i) => i.status === "open").length} բաց)`,
          `${pastIncidents.length} инцидентов (${pastIncidents.filter((i) => i.status === "open").length} открытых)`,
        ),
        tone: "red",
      });
    if (reviews.some((v) => v.guestId === g.id && v.rating <= 3))
      out.push({
        key: "review",
        icon: Star,
        text: tr("Past low review", "Նախկին ցածր գնահատական", "Низкая оценка в прошлом"),
        tone: "amber",
      });
    const gTags = tags.filter((t) => g.tagIds.includes(t.id));
    const visitNo = g.stats.visits + (r.status === "confirmed" ? 1 : 0);
    if (gTags.some((t) => t.id === "tag-vip" || t.name.en === "VIP"))
      out.push({ key: "vip", icon: Crown, text: "VIP", tone: "green" });
    if (g.birthday === monthDay(now) || r.occasion === "birthday")
      out.push({
        key: "bday",
        icon: Cake,
        text:
          g.birthday === monthDay(now)
            ? tr("Birthday today", "Այսօր ծննդյան օրն է", "Сегодня день рождения")
            : tr("Birthday celebration", "Ծննդյան տոն", "Празднует день рождения"),
        tone: "blue",
      });
    if (r.occasion === "anniversary")
      out.push({
        key: "anniv",
        icon: Heart,
        text: tr("Anniversary", "Տարեդարձ", "Годовщина"),
        tone: "blue",
      });
    for (const t of gTags.filter((x) => x.category === "dietary"))
      out.push({
        key: t.id,
        icon: AlertTriangle,
        text: pick(t.name),
        tone: t.color === "red" ? "red" : "amber",
      });
    if (guestBadges(g.stats, activeAutoLabelRules(settings)).includes("frequent_no_show"))
      out.push({
        key: "ns",
        icon: UserX,
        text: tr(
          `${g.stats.noShows} no-shows before`,
          `Նախկինում ${g.stats.noShows} անգամ չի ներկայացել`,
          `Не пришёл ${g.stats.noShows} раз`,
        ),
        tone: "red",
      });
    if (r.partySize >= 6)
      out.push({
        key: "big",
        icon: Users,
        text: tr(
          `Large party of ${r.partySize}`,
          `Մեծ խումբ՝ ${r.partySize} անձ`,
          `Большая компания: ${r.partySize}`,
        ),
        tone: "amber",
      });
    if (settings.automaticGuestLabels !== false && visitNo <= 1)
      out.push({
        key: "first",
        icon: Footprints,
        text: tr("First visit", "Առաջին այց", "Первый визит"),
        tone: "blue",
      });
    else if (settings.automaticGuestLabels !== false && visitNo >= 5)
      out.push({
        key: "visit",
        icon: Star,
        text: tr(
          `${ordinal(visitNo, "en")} visit`,
          `${ordinal(visitNo, "am")} այց`,
          `${ordinal(visitNo, "ru")} визит`,
        ),
        tone: "green",
      });
    return out;
  };

  const briefing = [...seatedNow, ...upcoming]
    .map((r) => { const g = r.guestId ? byId.get(r.guestId) : undefined; return { r, g, alerts: alertsFor(r, g) }; })
    .filter((x) => x.alerts.length > 0)
    .sort((a, b) => a.r.start.localeCompare(b.r.start));

  const tableLabel = (r: Reservation) =>
    r.tableIds.map((id) => floor?.tables.find((t) => t.id === id)?.label ?? "").join("+");
  const hour = now.getHours();
  const greeting =
    hour < 12
      ? tr("Good morning", "Բարի լույս", "Доброе утро")
      : hour < 18
        ? tr("Good afternoon", "Բարի օր", "Добрый день")
        : tr("Good evening", "Բարի երեկո", "Добрый вечер");

  return (
    <div>
      <PageHeader
        eyebrow={fmtDay(today, lang)}
        title={`${greeting}${restaurant ? ` · ${pick(restaurant.name)}` : ""}`}
        description={tr(
          "Your pre-shift briefing: who is coming and who needs special care.",
          "Նախահերթափոխային ամփոփում՝ ով է գալիս և ում է պետք հատուկ ուշադրություն։",
          "Брифинг перед сменой: кто придёт и кому нужно особое внимание.",
        )}
        actions={
          <>
            <Button variant="solid" asChild>
              <Link to="/floor">
                <LayoutGrid />
                {tr("Open floor", "Բացել սրահը", "Открыть зал")}
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3">
        {shiftCovers.map(({ shift, covers, bookings }) => (
          <Stat
            key={shift.id}
            label={tr("Today's Bookings", "Այսօրվա ամրագրումները", "Сегодняшние бронирования")}
            value={bookings}
            sub={tr(
              `tables booked · ${covers} total guests`,
              `ամրագրված սեղան · ընդհանուր ${covers} հյուր`,
              `забронированных столов · всего гостей: ${covers}`,
            )}
          />
        ))}
        <Stat
          label={tr("Seated now", "Հիմա նստած", "Сейчас в зале")}
          value={seatedNow.reduce((a, r) => a + r.partySize, 0)}
          sub={
            seatingOf(settings.booking).mode === "covers"
              ? tr(
                  `guests in ${seatedNow.length} parties`,
                  `հյուր՝ ${seatedNow.length} խմբում`,
                  `гостей в ${seatedNow.length} компаниях`,
                )
              : tr(
                  `guests at ${seatedNow.length} tables`,
                  `հյուր ${seatedNow.length} սեղանի շուրջ`,
                  `гостей за ${seatedNow.length} столами`,
                )
          }
          accent
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="surface print-briefing min-w-0 p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl">
              {tr("About today's guests", "Այսօրվա հյուրերի մասին", "О сегодняшних гостях")}
            </h2>
            <Link
              to="/reservations"
              search={{ day: today }}
              className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
            >
              {tr("All bookings", "Բոլոր ամրագրումները", "Все брони")}
              <ArrowRight className="size-4" />
            </Link>
          </div>
          {briefing.length === 0 ? (
            <EmptyState
              title={tr(
                "Nothing special today",
                "Այսօր առանձնահատուկ բան չկա",
                "Сегодня ничего особенного",
              )}
            >
              {tr(
                "No VIPs, allergies or celebrations among today's bookings.",
                "Այսօրվա ամրագրումներում VIP, ալերգիաներ կամ տոներ չկան։",
                "Среди сегодняшних броней нет VIP, аллергий или праздников.",
              )}
            </EmptyState>
          ) : (
            <ul className="divide-y">
              {briefing.map(({ r, g, alerts }) => (
                <li key={r.id}>
                  <button
                    onClick={() => booking.show(r)}
                    className="grid w-full grid-cols-[3.5rem_minmax(0,1fr)] gap-3 rounded-xl px-2 py-3 text-left hover:bg-accent/60"
                  >
                    <span className="pt-0.5 text-center">
                      <span className="block text-lg font-bold tabular-nums text-primary">
                        {fmtTime(r.start)}
                      </span>
                      <span className="block text-[11px] font-semibold text-muted-foreground">
                        {tr("T", "Ս", "С")} {tableLabel(r)}
                      </span>
                    </span>
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-semibold">{g ? guestName(g) : "—"}</span>
                        <span className="text-sm text-muted-foreground">
                          · {r.partySize} {tr("guests", "հյուր", "гостей")}
                        </span>
                        {r.status === "seated" && <StatusBadge status="seated" />}
                      </span>
                      <span className="mt-1.5 flex flex-wrap gap-1.5">
                        {alerts.map((a) => (
                          <AlertChip key={a.key} alert={a} />
                        ))}
                      </span>
                      {r.requests && (
                        <span className="mt-1.5 block text-xs italic text-muted-foreground">
                          “{r.requests}”
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-5">
          <section className="surface p-4 sm:p-5">
            <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <h2 className="text-xl">{tr("Waitlist", "Սպասման ցուցակ", "Лист ожидания")}</h2>
              <Link
                to="/waitlist"
                className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
              >
                {tr("See Waitlist", "Դիտել սպասման ցուցակը", "Посмотреть лист ожидания")}
                <ArrowRight className="size-4" />
              </Link>
            </div>
            {waitlist.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {tr("Nobody is waiting.", "Ոչ ոք չի սպասում։", "Никто не ждёт.")}
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {waitlist.map((w) => (
                  <li
                    key={w.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-xl bg-secondary/70 px-3 py-2"
                  >
                    <span className="truncate font-semibold">
                      {w.name} · {w.partySize}
                    </span>
                    <span
                      className={cn(
                        "text-xs",
                        waitedMinutes(w, new Date()) > w.quotedMinutes
                          ? "font-semibold text-destructive"
                          : "text-muted-foreground",
                      )}
                    >
                      {waitedMinutes(w, new Date())}/{w.quotedMinutes} {tr("min", "ր", "мин")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  accent,
  warn,
}: {
  label: string;
  value: number;
  sub: string;
  accent?: boolean;
  warn?: boolean;
}) {
  return (
    <div
      className={cn(
        "surface p-4",
        accent && "border-primary/30 bg-primary text-primary-foreground",
        warn && "border-warning/40",
      )}
    >
      <p
        className={cn(
          "text-xs font-bold uppercase tracking-wider",
          accent ? "text-primary-foreground/80" : "text-muted-foreground",
        )}
      >
        {label}
      </p>
      <p className={cn("mt-1 font-display text-4xl", warn && "text-warning-foreground")}>{value}</p>
      <p className={cn("text-xs", accent ? "text-primary-foreground/80" : "text-muted-foreground")}>
        {sub}
      </p>
    </div>
  );
}

const TONE: Record<Alert["tone"], string> = {
  green: "bg-mint text-accent-foreground",
  amber: "bg-warning-soft text-warning-foreground",
  red: "bg-destructive-soft text-destructive",
  blue: "bg-info-soft text-info",
};
function AlertChip({ alert }: { alert: Alert }) {
  const Icon = alert.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold",
        TONE[alert.tone],
      )}
    >
      <Icon className="size-3.5" />
      {alert.text}
    </span>
  );
}
