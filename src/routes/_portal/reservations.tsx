import {RiskBadge} from "@/components/analytics/RiskBadge";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { currentBookingIndex } from "@/lib/domain/booking-position";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { GanttChart, List, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/app/PageHeader";
import { DateField } from "@/components/app/DateField";
import { Timeline } from "@/components/app/Timeline";
import { GuestLeftButton } from "@/components/app/GuestLeftButton";
import { seatingOf } from "@/lib/domain/seating";
import { GuestBookingName, GuestBookingStatus } from "@/components/app/GuestBookingIdentity";
import { EmptyState } from "@/components/app/EmptyState";
import { ChannelIcon, SourceBadge, StatusBadge } from "@/components/app/Badges";
import { useNewBooking } from "@/components/app/NewBookingProvider";
import { repo } from "@/lib/data";
import { floorQuery, guestsQuery, reservationsQuery, settingsQuery, tagsQuery, useWrite } from "@/lib/data/queries";
import { addDays, dateKey } from "@/lib/domain/time";
import { guestName, searchGuests } from "@/lib/domain/guests";
import { RESERVATION_STATUSES, type Reservation, type ReservationStatus } from "@/lib/domain/types";
import { fmtTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { ANONYMOUS_GUEST_LABEL, RESERVATION_STATUS_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

const search = z.object({
  day: z.string().optional(),
  view: z.string().optional(),
  status: z.string().optional(),
  q: z.string().optional(),
});

export const Route = createFileRoute("/_portal/reservations")({
  validateSearch: search,
  head: () => ({
    meta: [
      { title: "Reservations — Tabla" },
      { name: "description", content: "Timeline and list of the day's bookings with drag-and-drop table swaps." },
      { property: "og:title", content: "Reservations — Tabla" },
      { property: "og:description", content: "Timeline and list of the day's bookings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loaderDeps: ({ search }) => ({ day: search.day }),
  loader: ({ context, deps }) => {
    const day = deps.day && /^\d{4}-\d{2}-\d{2}$/.test(deps.day) ? deps.day : dateKey(new Date());
    return Promise.all([
      context.queryClient.ensureQueryData(reservationsQuery(day, addDays(day, 1))),
      context.queryClient.ensureQueryData(floorQuery()),
      context.queryClient.ensureQueryData(guestsQuery()),
      context.queryClient.ensureQueryData(settingsQuery()),
      context.queryClient.ensureQueryData(tagsQuery()),
    ]);
  },
  component: Reservations,
});

function Reservations() {
  const { tr, tl } = useI18n();
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const day = s.day && /^\d{4}-\d{2}-\d{2}$/.test(s.day) ? s.day : dateKey(new Date());
  const [position, setPosition] = useState<{ mode: "now" | "day"; revision: number }>({ mode: "now", revision: 0 });
  const listViewport = useRef<HTMLUListElement>(null);
  useEffect(() => setPosition((prev) => ({ mode: "now", revision: prev.revision + 1 })), [day]);
  const { data: settingsForView } = useSuspenseQuery(settingsQuery());
  // Cover-based seating has no tables, so the per-table timeline is replaced by the list.
  const coversOnly = seatingOf(settingsForView.booking).mode === "covers";
  const view = s.view === "list" || coversOnly ? "list" : "timeline";
  const { data: reservations } = useSuspenseQuery(reservationsQuery(day, addDays(day, 1)));
  const { data: floor } = useSuspenseQuery(floorQuery());
  const { data: guests } = useSuspenseQuery(guestsQuery());
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const { data: tags } = useSuspenseQuery(tagsQuery());
  const booking = useNewBooking();
  const move = useWrite(({ id, start, tableIds }: { id: string; start: string; tableIds: string[] }) => repo().updateReservation(id, { start, tableIds }), tr("Booking moved", "Ամրագրումը տեղափոխված է", "Бронь перенесена"));

  const set = (patch: Partial<z.infer<typeof search>>) => navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }) });
  const active = reservations.filter((r) => r.status !== "cancelled" && r.status !== "no_show");
  const covers = active.reduce((a, r) => a + r.partySize, 0);
  const byGuest = new Map(guests.map((g) => [g.id, g]));
  const tableLabel = (r: Reservation) => r.tableIds.map((id) => floor.tables.find((t) => t.id === id)?.label ?? "?").join(" + ") || "—";

  let list = [...reservations].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  if (s.status && RESERVATION_STATUSES.includes(s.status as ReservationStatus)) list = list.filter((r) => r.status === s.status);
  if (s.q?.trim()) {
    const ids = new Set(searchGuests(guests, s.q).map((g) => g.id));
    list = list.filter((r) => r.guestId !== null && ids.has(r.guestId));
  }
  const listKey = list.map((r) => r.id).join(",");
  useEffect(() => {
    const viewport = listViewport.current;
    if (!viewport || view !== "list") return;
    const frame = requestAnimationFrame(() => {
      const index = position.mode === "day" ? 0 : currentBookingIndex(list, new Date());
      const target = viewport.children.item(index) as HTMLElement | null;
      viewport.scrollTo({ top: target ? target.offsetTop - viewport.offsetTop : 0 });
    });
    return () => cancelAnimationFrame(frame);
    // Reposition only when the view, date, filters, or explicit control changes.
    // Booking updates and clock ticks must not interrupt the host's scrolling.
  }, [day, view, listKey, position]);

  return (
    <div>
      <PageHeader
        eyebrow={tr("Diary", "Օրագիր", "Журнал")}
        title={tr("Reservations", "Ամրագրումներ", "Бронирования")}
        description={tr(`${active.length} bookings · ${covers} guests`, `${active.length} ամրագրում · ${covers} հյուր`, `броней: ${active.length} · гостей: ${covers}`)}
        actions={
          <>
            <DateField value={day} onChange={(d) => set({ day: d })} withArrows />
            <Button size="sm" variant="outline" onClick={() => setPosition((prev) => ({ mode: "now", revision: prev.revision + 1 }))}>{tr("Now", "Հիմա", "Сейчас")}</Button>
            <Button size="sm" variant="outline" onClick={() => setPosition((prev) => ({ mode: "day", revision: prev.revision + 1 }))}>{tr("Full day", "Ամբողջ օրը", "Весь день")}</Button>
            {!coversOnly && <Tabs value={view} onValueChange={(v) => set({ view: v === "list" ? "list" : undefined })}>
              <TabsList>
                <TabsTrigger value="timeline"><GanttChart className="mr-1.5 size-4" />{tr("Timeline", "Ժամանակացույց", "Таймлайн")}</TabsTrigger>
                <TabsTrigger value="list"><List className="mr-1.5 size-4" />{tr("List", "Ցուցակ", "Список")}</TabsTrigger>
              </TabsList>
            </Tabs>}
          </>
        }
      />

      {view === "timeline" ? (
        <>
          {active.some((r) => r.tableIds.length === 0) && (
            <section className="surface mb-3 p-3">
              <p className="mb-2 text-xs font-semibold text-muted-foreground">{tr("Bookings without a table — made with seats-only seating", "Ամրագրումներ առանց սեղանի — կատարված միայն տեղերով", "Брони без стола — сделаны в режиме «Только места»")}</p>
              <div className="flex flex-wrap gap-2">
                {active.filter((r) => r.tableIds.length === 0).map((r) => (
                  <Button key={r.id} size="sm" variant="outline" onClick={() => booking.show(r)}>{fmtTime(r.start)} · {r.guestId ? guestName(byGuest.get(r.guestId) ?? { firstName: "", lastName: "" }) : tl(ANONYMOUS_GUEST_LABEL)} · {r.partySize}</Button>
                ))}
              </div>
            </section>
          )}
          <Timeline
            day={day}
            floor={floor}
            shifts={settings.shifts}
            reservations={reservations}
            guests={guests}
            tags={tags}
            position={position}
            onOpen={booking.show}
            onCreate={(tableId, time) => booking.open({ day, time, tableId })}
            onMove={(r, start, tableIds) => move.mutate({ id: r.id, start, tableIds })}
          />
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <Legend className="bg-mint" label={tr("Confirmed", "Հաստատված", "Подтверждена")} />
            <Legend className="bg-status-seated" label={tr("Seated now", "Հիմա նստած", "Сейчас за столом")} />
            <Legend className="bg-muted" label={tr("Cancelled", "Չեղարկված", "Отменена")} />
            <Legend className="bg-destructive-soft" label={tr("No-show", "Չներկայանալ", "Неявка")} />
            <span>{tr("Drag a booking to change time or table · tap an empty spot to book", "Քաշեք ամրագրումը՝ ժամը կամ սեղանը փոխելու համար · սեղմեք դատարկ տեղում՝ ամրագրելու համար", "Перетащите бронь, чтобы сменить время или стол · нажмите на пустое место, чтобы забронировать")}</span>
          </div>
        </>
      ) : (
        <div className="surface p-3 sm:p-4">
          <div className="mb-3 grid gap-2 sm:flex sm:items-center">
            <div className="relative sm:w-72">
              <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
              <Input className="pl-9" placeholder={tr("Guest name or phone", "Հյուրի անուն կամ հեռախոս", "Имя или телефон гостя")} value={s.q ?? ""} onChange={(e) => set({ q: e.target.value || undefined })} />
            </div>
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
              <FilterChip active={!s.status} onClick={() => set({ status: undefined })}>{tr("All", "Բոլորը", "Все")}</FilterChip>
              {RESERVATION_STATUSES.map((st) => (
                <FilterChip key={st} active={s.status === st} onClick={() => set({ status: st })}>{tl(RESERVATION_STATUS_LABEL[st])}</FilterChip>
              ))}
            </div>
          </div>
          {list.length === 0 ? (
            <EmptyState title={tr("No bookings", "Ամրագրումներ չկան", "Броней нет")} action={<Button variant="solid" onClick={() => booking.open({ day })}><Plus />{tr("New booking", "Նոր ամրագրում", "Новая бронь")}</Button>} />
          ) : (
            <ul ref={listViewport} data-testid="booking-list" className="relative max-h-[65vh] overflow-y-auto divide-y">
              {list.map((r) => {
                const g = r.guestId ? byGuest.get(r.guestId) : undefined;
                return (
                  <li key={r.id}>
                    <div onClick={() => booking.show(r)} className="grid w-full cursor-pointer grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2 py-3 text-left hover:bg-accent/60 sm:grid-cols-[4rem_minmax(0,1.4fr)_5rem_6rem_7rem_7rem]">
                      <button onClick={(e) => { e.stopPropagation(); booking.show(r); }} aria-label={tr(`Open booking at ${fmtTime(r.start)}`, `Բացել ${fmtTime(r.start)} ամրագրումը`, `Открыть бронь на ${fmtTime(r.start)}`)} className="text-left font-bold tabular-nums text-primary">{fmtTime(r.start)}</button>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5">{g ? <><GuestBookingName guest={g} onOpen={() => booking.show(r)} /><GuestBookingStatus guest={g} tags={tags} /></> : r.guestId ? "—" : <span className="font-semibold">{r.eventName??tl(ANONYMOUS_GUEST_LABEL)}</span>}</span>
                        <span className="block truncate text-xs text-muted-foreground sm:hidden">{r.partySize} · {tableLabel(r)}</span>
                        {r.requests && <span className="hidden truncate text-xs italic text-muted-foreground sm:block">{r.requests}</span>}
                      </span>
                      <span className="hidden text-sm sm:block">{r.partySize} {tr("guests", "հյուր", "гостей")}</span>
                      <span className="hidden text-sm font-semibold sm:block">{tableLabel(r)}</span>
                      <span className="hidden items-center gap-2 sm:flex"><SourceBadge source={r.source} /><ChannelIcon channel={r.notifyChannel} className="text-muted-foreground" /></span>
                      <span className="flex flex-wrap items-center justify-end gap-1.5 justify-self-end"><RiskBadge reservation={r}/><StatusBadge status={r.status} /><GuestLeftButton reservation={r} /></span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return <span className="inline-flex items-center gap-1.5"><span className={cn("size-3 rounded", className)} />{label}</span>;
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold", active ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-secondary")}>
      {children}
    </button>
  );
}
