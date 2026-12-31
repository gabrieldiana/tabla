import { GrowthInsights,GroupTotals } from "@/components/analytics/GrowthInsights";
import { AdvancedInsights } from "@/components/analytics/AdvancedInsights";
import { ReviewInsights } from "@/components/analytics/ReviewInsights";
import { CustomerInsights } from "@/components/analytics/CustomerInsights";
import { reviewsQuery, floorQuery, restaurantQuery } from "@/lib/data/queries";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { Download } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { analyticsRange } from "@/lib/domain/analytics-range";
import { DateRangeField } from "@/components/app/DateRangeField";
import { PageHeader } from "@/components/app/PageHeader";
import { guestsQuery, reservationsQuery, settingsQuery, tagsQuery } from "@/lib/data/queries";
import { LabelInsights } from "@/components/analytics/LabelInsights";
import { bySource, dailyBookingMetrics, coversByHour, kpis } from "@/lib/domain/analytics";
import { addDays } from "@/lib/domain/time";
import { RESERVATION_SOURCES } from "@/lib/domain/types";
import { downloadCsv } from "@/lib/download";
import { fmtDate, fmtDay } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { SOURCE_LABEL } from "@/lib/labels";

export const Route = createFileRoute("/_portal/analytics")({
  validateSearch: z.object({ period: z.number().default(30).catch(30), from: z.string().optional(), to: z.string().optional(), labels: z.string().optional(), tab:z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Analytics — Tabla" },
      { name: "description", content: "Covers, no-shows, channels, repeat guests and guest labels." },
      { property: "og:title", content: "Analytics — Tabla" },
      { property: "og:description", content: "Restaurant booking analytics." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loaderDeps: ({ search }) => ({ period: search.period, from: search.from, to: search.to }),
  loader: ({ context, deps }) => {
    const { from, to } = analyticsRange(deps);
    return Promise.all([
      context.queryClient.ensureQueryData(reservationsQuery(from, to)),
      context.queryClient.ensureQueryData(guestsQuery()),
      context.queryClient.ensureQueryData(tagsQuery()),
      context.queryClient.ensureQueryData(settingsQuery()),
      context.queryClient.ensureQueryData(reviewsQuery()),context.queryClient.ensureQueryData(floorQuery()),context.queryClient.ensureQueryData(restaurantQuery()),
    ]);
  },
  errorComponent:AnalyticsError,notFoundComponent:AnalyticsError,
  component: Analytics,
});

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

function Analytics() {
  const { tr, tl, lang } = useI18n();
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const { from, to, custom, period } = analyticsRange(s);
  const { data: raw } = useSuspenseQuery(reservationsQuery(from, to));
  const all=raw.filter(r=>!r.eventId);
  const tab=["booking","reviews","customers","advanced"].includes(s.tab??"")?(s.tab??"booking"):"booking";
  const now = new Date();
  const k = kpis(all, now);
  const days = dailyBookingMetrics(all);
  const sources = bySource(all);
  const hours = coversByHour(all);
  const sourceData = RESERVATION_SOURCES.map((src) => ({ name: tl(SOURCE_LABEL[src]), value: sources[src] }));
  const shortDay = (d: string) => fmtDate(d, lang, { day: "numeric", month: "short" });

  return (
    <div>
      <PageHeader
        eyebrow={`${fmtDay(from, lang)} — ${fmtDay(addDays(to, -1), lang)}`}
        title={tr("Analytics", "Վերլուծություն", "Аналитика")}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
          <Tabs value={custom ? "" : String(period)} onValueChange={(v) => navigate({ to: ".", resetScroll: false, search: { ...s, period: Number(v), from:undefined,to:undefined } })}>
            <TabsList>
              {[7, 30, 90].map((p) => <TabsTrigger key={p} value={String(p)}>{tr(`${p} days`, `${p} օր`, `${p} дн.`)}</TabsTrigger>)}
            </TabsList>
          </Tabs>
          <DateRangeField from={from} to={addDays(to, -1)} active={custom} onApply={(from, to) => navigate({ to: ".", resetScroll: false, search: { ...s, period, from, to } })} />
          </div>
        }
      />
      <Tabs value={tab} onValueChange={tab=>navigate({to:".",resetScroll:false,search:prev=>({...prev,tab})})} className="mb-5"><TabsList className="h-auto flex-wrap"><TabsTrigger value="booking">{tr("Booking analytics","Ամրագրումների վերլուծություն","Аналитика бронирований")}</TabsTrigger><TabsTrigger value="reviews">{tr("Reviews","Կարծիքներ","Отзывы")}</TabsTrigger><TabsTrigger value="customers">{tr("Customer analysis","Հյուրերի վերլուծություն","Анализ гостей")}</TabsTrigger><TabsTrigger value="advanced">{tr("Advanced analytics","Ընդլայնված վերլուծություն","Расширенная аналитика")}</TabsTrigger></TabsList></Tabs>
      <GroupTotals from={from} to={to}/>
      {tab==="advanced" && <AdvancedInsights/>}
      {tab==="reviews" && <ReviewInsights from={from} to={to} visits={all}/>}
      {tab==="customers" && <CustomerInsights visits={all}/>}
      {tab==="booking" && <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label={tr("Covers", "Հյուրեր", "Гостей")} value={String(k.covers)} />
        <Kpi label={tr("Active bookings", "Ակտիվ ամրագրումներ", "Активные брони")} value={String(k.bookings)} />
        <Kpi label={tr("No-shows / due bookings", "Չներկայանալ / սպասված այցեր", "Неявки / ожидавшиеся брони")} value={`${k.noShowRate}%`} warn={k.noShowRate > 8} />
        <Kpi label={tr("Cancellations", "Չեղարկումներ", "Отмены")} value={`${k.cancellationRate}%`} />
        <Kpi label={tr("Repeat guests", "Կրկնվող հյուրեր", "Повторные гости")} value={`${k.repeatRate}%`} />
        <Kpi label={tr("Spend (est.)", "Ծախս (մոտ.)", "Выручка (оценка)")} value={`${new Intl.NumberFormat(lang === "am" ? "hy-AM" : lang, { notation: "compact", maximumFractionDigits: 1 }).format(k.spendAmd)} ֏`} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card
          className="xl:col-span-3"
          title={tr("Bookings per day", "Ամրագրումներ ըստ օրերի", "Бронирования по дням")}
          onExport={() => downloadCsv("Tabla-bookings.csv", [[tr("Day", "Օր", "День"), tr("Total bookings", "Ընդհանուր ամրագրումներ", "Всего бронирований")], ...days.map((d) => [d.day, d.total])])}
        >
          <p className="mb-3 text-xs text-muted-foreground">{tr("All bookings, including cancellations and no-shows.", "Բոլոր ամրագրումները՝ ներառյալ չեղարկումները և չներկայանալը։", "Все бронирования, включая отмены и неявки.")}</p>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={days}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="day" tickFormatter={shortDay} tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={16} />
              <YAxis tick={{ fontSize: 11 }} width={32} allowDecimals={false} />
              <Tooltip labelFormatter={(d) => shortDay(String(d))} contentStyle={{ borderRadius: 16, border: "1px solid var(--border)" }} />
              <Bar dataKey="total" name={tr("Total bookings", "Ընդհանուր ամրագրումներ", "Всего бронирований")} fill="var(--chart-1)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card className="xl:col-span-3" title={tr("Cancellations & no-shows (%)", "Չեղարկումներ և չներկայանալ (%)", "Отмены и неявки (%)")}
          onExport={() => downloadCsv("Tabla-booking-rates.csv", [[tr("Day", "Օր", "День"), tr("Total bookings", "Ընդհանուր ամրագրումներ", "Всего бронирований"), tr("Cancellations (%)", "Չեղարկումներ (%)", "Отмены (%)"), tr("No-shows (%)", "Չներկայանալ (%)", "Неявки (%)")], ...days.map((d) => [d.day, d.total, d.cancellationPercent, d.noShowPercent])])}>
          <p className="mb-3 text-xs text-muted-foreground">{tr("Each percentage is a share of all bookings on that day.", "Յուրաքանչյուր տոկոս հաշվվում է տվյալ օրվա բոլոր ամրագրումների նկատմամբ։", "Каждый процент — доля от всех бронирований за этот день.")}</p>
          <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-3" />{tr("Cancellations", "Չեղարկումներ", "Отмены")}</li>
            <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-destructive" />{tr("No-shows", "Չներկայանալ", "Неявки")}</li>
          </ul>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={days}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="day" tickFormatter={shortDay} tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={16} />
              <YAxis domain={[0, "auto"]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11 }} width={44} />
              <Tooltip formatter={(value) => `${value}%`} labelFormatter={(d) => shortDay(String(d))} contentStyle={{ borderRadius: 16, border: "1px solid var(--border)" }} />
              <Line type="linear" dataKey="cancellationPercent" name={tr("Cancellations", "Չեղարկումներ", "Отмены")} stroke="var(--chart-3)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
              <Line type="linear" dataKey="noShowPercent" name={tr("No-shows", "Չներկայանալ", "Неявки")} stroke="var(--destructive)" strokeWidth={2} strokeDasharray="5 3" dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </Card>

        <Card className="xl:col-span-3" title={tr("Where bookings come from", "Որտեղից են ամրագրումները", "Откуда брони")} onExport={() => downloadCsv("Tabla-sources.csv", [[tr("Source", "Աղբյուր", "Источник"), tr("Bookings", "Ամրագրումներ", "Брони")], ...sourceData.map((d) => [d.name, d.value])])}>
          <p className="mb-2 text-xs text-muted-foreground">{tr("Excludes cancellations; includes no-shows.","Բացառում է չեղարկումները, ներառում է չներկայանալը։","Без отмен; включая неявки.")}</p>
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie data={sourceData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3} isAnimationActive={false}>
                {sourceData.map((d, i) => <Cell key={d.name} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip contentStyle={{ borderRadius: 16, border: "1px solid var(--border)" }} />
            </PieChart>
          </ResponsiveContainer>
          <ul className="mt-2 space-y-1 text-sm">
            {sourceData.map((d, i) => (
              <li key={d.name} className="flex items-center gap-2"><span className="size-3 rounded" style={{ background: COLORS[i % COLORS.length] }} />{d.name}<span className="ml-auto font-semibold">{d.value}</span></li>
            ))}
          </ul>
        </Card>

        <Card className="xl:col-span-3" title={tr("Busiest arrival times", "Ամենածանրաբեռնված ժամերը", "Самое загруженное время")} onExport={() => downloadCsv("Tabla-hours.csv", [[tr("Hour", "Ժամ", "Час"), tr("Covers", "Հյուրեր", "Гостей")], ...hours.map((h) => [`${h.hour}:00`, h.covers])])}>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={hours}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="hour" tickFormatter={(h) => `${h}:00`} tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} width={32} />
              <Tooltip labelFormatter={(h) => `${h}:00`} contentStyle={{ borderRadius: 16, border: "1px solid var(--border)" }} />
              <Bar dataKey="covers" name={tr("Covers", "Հյուրեր", "Гостей")} fill="var(--chart-2)" radius={[6, 6, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </Card>


      </div>
      <GrowthInsights visits={all} from={from} to={to}/>
      </>}
    </div>
  );
}

function Kpi({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="surface p-4">
      <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={warn ? "mt-1 font-display text-2xl text-destructive" : "mt-1 font-display text-2xl"}>{value}</p>
    </div>
  );
}

function Card({ title, children, onExport, className }: { title: string; children: React.ReactNode; onExport: () => void; className?: string }) {
  const { tr } = useI18n();
  return (
    <section className={`surface p-4 sm:p-5 ${className ?? ""}`}>
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h2 className="truncate text-lg">{title}</h2>
        <Button variant="ghost" size="icon-sm" onClick={onExport} aria-label={tr("Download CSV", "Ներբեռնել CSV", "Скачать CSV")}><Download /></Button>
      </div>
      {children}
    </section>
  );
}

function AnalyticsError(){const {tr}=useI18n();return <p>{tr("Unable to load analytics. Please reload.","Չհաջողվեց բեռնել վերլուծությունը։ Թարմացրեք էջը։","Не удалось загрузить аналитику. Обновите страницу.")}</p>;}
