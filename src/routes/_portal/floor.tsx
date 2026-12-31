import { LiveVisitControls } from "@/components/app/LiveVisitControls";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { Clock, Footprints, PencilRuler, Plus, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/app/PageHeader";
import { FloorCanvas } from "@/components/app/FloorCanvas";
import { FloorElementView } from "@/components/app/FloorElementView";
import { TableIcon } from "@/components/app/TableIcon";
import { useNewBooking } from "@/components/app/NewBookingProvider";
import { repo } from "@/lib/data";
import { floorQuery, guestsQuery, liveQuery, reservationsQuery, settingsQuery, useWrite, waitlistQuery } from "@/lib/data/queries";
import { peakSeatsUsed, seatingOf } from "@/lib/domain/seating";
import { addDays, dateKey } from "@/lib/domain/time";
import { tableState, type TableState } from "@/lib/domain/floor";
import { guestName } from "@/lib/domain/guests";
import { TABLE_STATUSES, type DiningTable, type TableStatus, type WaitlistEntry } from "@/lib/domain/types";
import { waitedMinutes } from "@/lib/domain/waitlist";
import { SeatWaitlistDialog, WaitlistEntryDialog } from "@/components/waitlist/WaitlistDialogs";
import { fmtTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { ANONYMOUS_GUEST_LABEL, TABLE_STATUS_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_portal/floor")({
  validateSearch: z.object({ zone: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Floor — Tabla" },
      { name: "description", content: "Live floor view: table status, time left and walk-ins." },
      { property: "og:title", content: "Floor — Tabla" },
      { property: "og:description", content: "Live floor view for hosts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => {
    const today = dateKey(new Date());
    return Promise.all([
      context.queryClient.ensureQueryData(floorQuery()),
      context.queryClient.ensureQueryData(liveQuery()),
      context.queryClient.ensureQueryData(reservationsQuery(addDays(today, -1), addDays(today, 1))),
      context.queryClient.ensureQueryData(guestsQuery()),
      context.queryClient.ensureQueryData(settingsQuery()),
    ]);
  },
  component: FloorView,
});

const STATUS_RING: Record<TableStatus, string> = {
  available: "bg-status-available text-accent-foreground",
  seated: "bg-status-seated text-status-seated-foreground",
  mains: "bg-status-mains text-primary-foreground",
  bill: "bg-status-bill text-warning-foreground",
  clearing: "bg-status-clearing text-foreground",
};

function FloorView() {
  const { tr, tl, pick } = useI18n();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const today = dateKey(new Date());
  const { data: floor } = useSuspenseQuery(floorQuery());
  const { data: live } = useSuspenseQuery(liveQuery());
  const { data: reservations } = useSuspenseQuery(reservationsQuery(addDays(today, -1), addDays(today, 1)));
  const { data: guests } = useSuspenseQuery(guestsQuery());
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const seating = seatingOf(settings.booking);
  const zone = floor.zones.find((z) => z.id === search.zone) ?? floor.zones[0];
  const now = new Date();
  const byGuest = new Map(guests.map((g) => [g.id, g]));
  const todays = reservations.filter((r) => r.status === "seated" || dateKey(new Date(r.start)) === today);
  const states = new Map(floor.tables.map((t) => [t.id, tableState(t, todays, live, now)]));
  const counts = TABLE_STATUSES.map((st) => ({ st, n: floor.tables.filter((t) => states.get(t.id)?.status === st).length }));
  const freeSeats = floor.tables.filter((t) => states.get(t.id)?.status === "available").reduce((sum, t) => sum + t.maxSeats, 0);
  const arriving = todays
    .filter((r) => r.status === "confirmed" && Date.parse(r.start) >= now.getTime() - 15 * 60_000 && Date.parse(r.start) <= now.getTime() + 90 * 60_000)
    .sort((a, b) => a.start.localeCompare(b.start));
  const booking = useNewBooking();

  return (
    <div>
      <PageHeader
        eyebrow={tr("Live", "Ուղիղ", "Сейчас")}
        title={tr("Floor", "Սրահ", "Зал")}
        description={tr("Tap a table to change its status, see time left or seat a walk-in.", "Սեղմեք սեղանին՝ կարգավիճակը փոխելու, մնացած ժամանակը տեսնելու կամ հյուր նստեցնելու համար։", "Нажмите на стол, чтобы сменить статус, увидеть оставшееся время или посадить гостя.")}
        actions={
          <>
            <Button variant="outline" asChild><Link to="/floor-plan"><PencilRuler />{tr("Seating setup", "Նստատեղեր", "Рассадка")}</Link></Button>
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        {seating.mode === "covers" ? (
          <CoversLive totalSeats={seating.totalSeats} seatedNow={peakSeatsUsed(todays.filter((r) => r.status === "seated" || Date.parse(r.start) <= now.getTime()), now, new Date(now.getTime() + 60_000))} nextHour={todays.filter((r) => r.status === "confirmed" && Date.parse(r.start) > now.getTime() && Date.parse(r.start) <= now.getTime() + 60 * 60_000).reduce((a, r) => a + r.partySize, 0)} />
        ) : (
        <div className="min-w-0 space-y-3">
          <div className="grid gap-2 sm:flex sm:items-center sm:justify-between">
            <Tabs value={zone?.id ?? ""} onValueChange={(v) => navigate({ to: ".", search: { zone: v } })}>
              <TabsList className="no-scrollbar max-w-full justify-start overflow-x-auto">
                {floor.zones.map((z) => <TabsTrigger key={z.id} value={z.id}>{pick(z.name)}</TabsTrigger>)}
              </TabsList>
            </Tabs>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="font-semibold text-primary">{tr(`${freeSeats} seats available now`, `Հիմա ${freeSeats} ազատ տեղ`, `Сейчас свободно мест: ${freeSeats}`)}</span>
              {counts.filter(({ st }) => st === "available" || st === "seated").map(({ st, n }) => (
                <span key={st} className="inline-flex items-center gap-1.5"><span className={cn("size-2.5 rounded-full", STATUS_RING[st])} />{tl(TABLE_STATUS_LABEL[st])} · {n}</span>
              ))}
            </div>
          </div>
          {zone && seating.mode === "floor" && (
            <FloorCanvas background={zone.backgroundUrl} canvasWidth={zone.canvasWidth ?? 1000} canvasHeight={zone.canvasHeight ?? 620} zoomable>
              {(scale) => (
                <>
                  {floor.elements.filter((e) => e.zoneId === zone.id).map((e) => <FloorElementView key={e.id} element={e} scale={scale} className="pointer-events-none" />)}
                  {floor.tables.filter((t) => t.zoneId === zone.id).map((t) => (
                    <FloorTable key={t.id} table={t} state={states.get(t.id) ?? { status: "available", current: null, next: null, minutesLeft: null }} scale={scale} guestLabel={(id) => { const g = id ? byGuest.get(id) : undefined; return g ? guestName(g) : id ? "—" : tl(ANONYMOUS_GUEST_LABEL); }} />
                  ))}
                </>
              )}
            </FloorCanvas>
          )}
          {zone && seating.mode === "tables" && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
              {floor.tables.filter((t) => t.zoneId === zone.id).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true })).map((t) => (
                <FloorTable key={t.id} card table={t} state={states.get(t.id) ?? { status: "available", current: null, next: null, minutesLeft: null }} scale={1} guestLabel={(id) => { const g = id ? byGuest.get(id) : undefined; return g ? guestName(g) : id ? "—" : tl(ANONYMOUS_GUEST_LABEL); }} />
              ))}
            </div>
          )}
        </div>
        )}

        <div className="space-y-5">
          <section className="surface p-4">
            <h2 className="mb-2 text-lg">{tr("Arriving soon", "Շուտով կժամանեն", "Скоро придут")}</h2>
            {arriving.length === 0 ? (
              <p className="text-sm text-muted-foreground">{tr("No arrivals in the next 90 minutes.", "Առաջիկա 90 րոպեում ժամանողներ չկան։", "В ближайшие 90 минут никого.")}</p>
            ) : (
              <ul className="space-y-1">
                {arriving.map((r) => {
                  const g = r.guestId ? byGuest.get(r.guestId) : undefined;
                  return (
                    <li key={r.id}>
                      <button onClick={() => booking.show(r)} className="grid w-full grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-2 rounded-xl px-2 py-2 text-left text-sm hover:bg-accent/60">
                        <span className="font-bold tabular-nums text-primary">{fmtTime(r.start)}</span>
                        <span className="truncate">{g ? guestName(g) : "—"}</span>
                        <span className="text-xs text-muted-foreground">{r.partySize} · {r.tableIds.map((id) => floor.tables.find((x) => x.id === id)?.label).join("+")}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <Waitlist />
        </div>
      </div>
    </div>
  );
}

/** Cover-based seating: no tables, just how full the restaurant is. */
function CoversLive({ totalSeats, seatedNow, nextHour }: { totalSeats: number; seatedNow: number; nextHour: number }) {
  const { tr } = useI18n();
  const pct = Math.min(100, Math.round((seatedNow / Math.max(1, totalSeats)) * 100));
  return (
    <section className="surface min-w-0 space-y-4 p-5">
      <div>
        <p className="eyebrow">{tr("Seats only", "Միայն տեղեր", "Только места")}</p>
        <p className="mt-1 font-display text-4xl">{seatedNow} <span className="text-xl text-muted-foreground">/ {totalSeats}</span></p>
        <p className="text-sm text-muted-foreground">{tr("guests seated now", "հյուր նստած է հիմա", "гостей сейчас")}</p>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-secondary" role="meter" aria-valuemin={0} aria-valuemax={totalSeats} aria-valuenow={seatedNow} aria-label={tr("Seats taken", "Զբաղված տեղեր", "Занято мест")}>
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      <p className="rounded-2xl bg-accent px-4 py-3 text-sm font-semibold text-accent-foreground">{tr(`${nextHour} more guests expected in the next hour`, `Առաջիկա ժամում սպասվում է ևս ${nextHour} հյուր`, `В ближайший час ожидается ещё ${nextHour} гостей`)}</p>
      <p className="text-xs text-muted-foreground">{tr("Switch to a table list or floor map in Seating setup to assign tables.", "Սեղաններ նշանակելու համար «Նստատեղեր» բաժնում ընտրեք սեղանների ցուցակ կամ քարտեզ։", "Чтобы назначать столы, выберите список столов или карту в «Рассадке».")}</p>
    </section>
  );
}

function FloorTable({ table, state, scale, guestLabel, card }: { table: DiningTable; state: TableState; scale: number; guestLabel: (guestId: string | null) => string; card?: boolean }) {
  const { tr, tl } = useI18n();
  const booking = useNewBooking();
  const [open, setOpen] = useState(false);
  const setStatus = useWrite(({ id, status }: { id: string; status: TableStatus }) => repo().setTableStatus(id, status));
  const overdue = state.minutesLeft !== null && state.minutesLeft < 0;
  const nextSoon = state.next && !state.current && Date.parse(state.next.start) - Date.now() < 45 * 60_000;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className={cn("group flex flex-col items-center", card ? "relative gap-2 rounded-3xl border bg-card p-3 pt-4 hover:border-primary" : "absolute")}
          style={card ? undefined : { left: table.x * scale, top: table.y * scale, width: table.w * scale, height: table.h * scale }}
          aria-label={`${tr("Table", "Սեղան", "Стол")} ${table.label} · ${tl(TABLE_STATUS_LABEL[state.status])}`}
        >
          <span className={cn("relative block rounded-[28%] transition-transform group-hover:scale-105", card ? "size-20" : "size-full", state.status !== "available" && "drop-shadow-md")}>
            <TableIcon shape={table.shape} {...(!card ? { footprint: table } : {})} className={cn("size-full", state.status === "clearing" && "opacity-60 grayscale")} />
            <span className={cn("absolute -top-1 left-1/2 -translate-x-1/2 rounded-full px-2 py-0.5 text-[11px] font-bold shadow-sm ring-2 ring-card", STATUS_RING[state.status])} style={{ fontSize: Math.max(10, 12 * scale) }}>
              {table.label}
            </span>
            {nextSoon && state.next && (
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-status-reserved px-2 py-0.5 text-[10px] font-bold text-primary-foreground ring-2 ring-card">
                {fmtTime(state.next.start)}
              </span>
            )}
            {state.current && (
              <span className={cn("absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold ring-2 ring-card", overdue ? "bg-destructive text-destructive-foreground" : "bg-card text-foreground")}>
                {overdue ? `+${Math.abs(state.minutesLeft ?? 0)}′` : `${state.minutesLeft}′`}
              </span>
            )}
          </span>
          {card && <span className="text-xs font-semibold text-muted-foreground">{table.minSeats}–{table.maxSeats} {tr("seats", "տեղ", "мест")}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72" align="center">
        <p className="font-display text-lg">{tr("Table", "Սեղան", "Стол")} {table.label} <span className="text-sm font-sans text-muted-foreground">· {table.minSeats}–{table.maxSeats} {tr("seats", "տեղ", "мест")}</span></p>
        {state.current ? (
          <button onClick={() => { setOpen(false); state.current && booking.show(state.current); }} className="mt-2 w-full rounded-2xl bg-secondary p-3 text-left text-sm hover:bg-accent">
            <span className="flex items-center gap-1.5 font-semibold"><UserRound className="size-4" />{state.current.eventName??guestLabel(state.current.guestId)} · {state.current.partySize}</span>
            <span className={cn("mt-1 flex items-center gap-1.5 text-xs", overdue ? "font-semibold text-destructive" : "text-muted-foreground")}>
              <Clock className="size-3.5" />
              {overdue
                ? tr(`${Math.abs(state.minutesLeft ?? 0)} min over turn time`, `Ժամկետից ${Math.abs(state.minutesLeft ?? 0)} ր ավել`, `Дольше на ${Math.abs(state.minutesLeft ?? 0)} мин`)
                : tr(`${state.minutesLeft} min left · until ${fmtTime(state.current.end)}`, `Մնացել է ${state.minutesLeft} ր · մինչև ${fmtTime(state.current.end)}`, `Осталось ${state.minutesLeft} мин · до ${fmtTime(state.current.end)}`)}
            </span>
          </button>
        ) : state.next ? (
          <button onClick={() => { setOpen(false); state.next && booking.show(state.next); }} className="mt-2 w-full rounded-2xl bg-secondary p-3 text-left text-sm hover:bg-accent">
            <span className="font-semibold">{tr("Next", "Հաջորդը", "Далее")}: {fmtTime(state.next.start)} · {state.next.eventName??guestLabel(state.next.guestId)} · {state.next.partySize}</span>
          </button>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{tr("No more bookings today.", "Այսօր այլ ամրագրումներ չկան։", "Больше броней сегодня нет.")}</p>
        )}
        {state.current&&<LiveVisitControls reservation={state.current}/>}
        <div className="mt-3 grid grid-cols-2 gap-1.5">
          {TABLE_STATUSES.map((st) => (
            <button
              key={st}
              onClick={() => setStatus.mutate({ id: table.id, status: st }, { onSuccess: () => setOpen(false) })}
              className={cn("flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-semibold", state.status === st ? "border-primary bg-accent text-primary" : "hover:bg-secondary")}
            >
              <span className={cn("size-2.5 rounded-full", STATUS_RING[st])} />
              {tl(TABLE_STATUS_LABEL[st])}
            </button>
          ))}
        </div>
        {!state.current && (
          <Button variant="seating" size="sm" className="mt-3 w-full" onClick={() => { setOpen(false); booking.open({ walkIn: true, tableId: table.id }); }}>
            <Footprints />{tr("Seat walk-in here", "Նստեցնել այստեղ", "Посадить сюда")}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

function Waitlist() {
  const { tr } = useI18n();
  const { data: list = [] } = useQuery(waitlistQuery());
  const [adding, setAdding] = useState(false);
  const [seating, setSeating] = useState<WaitlistEntry | null>(null);
  const now = new Date();
  return (
    <section className="surface p-4" aria-label={tr("Waitlist", "Սպասման ցուցակ", "Лист ожидания")}>
      <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h2 className="text-lg">{tr("Waitlist", "Սպասման ցուցակ", "Лист ожидания")}</h2>
        <Button size="xs" variant="outline" onClick={() => setAdding(true)}><Plus />{tr("Add", "Ավելացնել", "Добавить")}</Button>
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr("Nobody is waiting.", "Ոչ ոք չի սպասում։", "Никто не ждёт.")}</p>
      ) : (
        <ul className="space-y-2">
          {list.map((w) => {
            const waited = waitedMinutes(w, now);
            return (
              <li key={w.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-2xl bg-secondary/70 p-3 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{w.name} · {w.partySize}</span>
                  <span className={cn("text-xs", waited > w.quotedMinutes ? "font-semibold text-destructive" : "text-muted-foreground")}>{waited}/{w.quotedMinutes} {tr("min", "ր", "мин")}</span>
                </span>
                <Button size="xs" variant="seating" onClick={() => setSeating(w)}>{tr("Seat", "Նստեցնել", "Посадить")}</Button>
              </li>
            );
          })}
        </ul>
      )}
      <Button variant="link" asChild className="mt-1 px-0"><Link to="/waitlist">{tr("Open waitlist", "Բացել սպասման ցուցակը", "Открыть лист ожидания")}</Link></Button>
      <WaitlistEntryDialog open={adding} onOpenChange={setAdding} />
      <SeatWaitlistDialog entry={seating} onOpenChange={(o) => { if (!o) setSeating(null); }} />
    </section>
  );
}
