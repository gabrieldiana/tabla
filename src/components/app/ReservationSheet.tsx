import {GroupGuestLabels} from '@/components/groups/GroupGuestLabels';
import {BookingDeposit} from "@/components/events/BookingDeposit";
import {GroupRecognition} from "@/components/groups/GroupRecognition";
import {RiskBadge} from "@/components/analytics/RiskBadge";
import { LiveVisitControls } from "./LiveVisitControls";
import { IncidentDialog } from "@/components/incidents/IncidentDialog";
import { GuestNoteForm } from "./GuestNoteForm";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Ban, CalendarClock, Check, ChevronRight, Clock, NotebookPen, Pin, UserX, UserRound, Utensils } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ChannelIcon, GuestBadgeChip, SourceBadge, StatusBadge, TagChip, useGuestBadges } from "./Badges";
import { repo } from "@/lib/data";
import { floorQuery, guestQuery, messagesQuery, reservationsQuery, tagsQuery, useWrite } from "@/lib/data/queries";
import { addDays, dateKey } from "@/lib/domain/time";
import { guestName } from "@/lib/domain/guests";
import { formatPhone } from "@/lib/domain/phone";
import type { Reservation } from "@/lib/domain/types";
import { fmtDate, fmtTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { ANONYMOUS_GUEST_LABEL, CHANNEL_LABEL, OCCASIONS } from "@/lib/labels";
import { confirmDialog } from "./ConfirmHost";
import { GuestBookingStatus } from "./GuestBookingIdentity";
import { ReviewCard } from "./Reviews";
import { BookingTableEditor } from "./BookingTableEditor";

export function ReservationSheet({ reservation, onOpenChange }: { reservation: Reservation | null; onOpenChange: (o: boolean) => void }) {
  const { tr, tl, lang, pick } = useI18n();
  const badgesFor = useGuestBadges();
  const open = reservation !== null;
  const anonymous = reservation !== null && reservation.guestId === null;
  const { data: profile } = useQuery({ ...guestQuery(reservation?.guestId ?? ""), enabled: open && !anonymous });
  // Anonymous walk-ins have no guest profile, so their latest booking state comes from that day's bookings.
  const visitDay = reservation ? dateKey(new Date(reservation.start)) : "";
  const { data: dayBookings = [] } = useQuery({ ...reservationsQuery(visitDay, addDays(visitDay, 1)), enabled: anonymous });
  const { data: tags = [] } = useQuery(tagsQuery());
  const { data: floor } = useQuery(floorQuery());
  const { data: messages = [] } = useQuery({ ...messagesQuery(), enabled: open && reservation?.status === "completed" });
  const [incident,setIncident]=useState(false);
  const [requests, setRequests] = useState("");
  useEffect(() => setRequests(reservation?.requests ?? ""), [reservation]);

  const update = useWrite(({ id, patch }: { id: string; patch: Parameters<ReturnType<typeof repo>["updateReservation"]>[1] }) => repo().updateReservation(id, patch));

  if (!reservation) return <Sheet open={false} onOpenChange={onOpenChange} />;
  const r = profile?.reservations.find((x) => x.id === reservation.id) ?? dayBookings.find((x) => x.id === reservation.id) ?? reservation;
  const g = profile?.guest;
  if(reservation.eventId)return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent><SheetHeader><SheetTitle>{reservation.eventName}</SheetTitle><SheetDescription>{tr("Restaurant event","Ռեստորանի միջոցառում","Мероприятие ресторана")}</SheetDescription></SheetHeader><p className="my-4">{fmtTime(reservation.start)}–{fmtTime(reservation.end)}</p><Button asChild variant="solid"><Link to="/events">{tr("Manage event","Կառավարել միջոցառումը","Управлять мероприятием")}</Link></Button></SheetContent></Sheet>;
  const set = (patch: Parameters<ReturnType<typeof repo>["updateReservation"]>[1], close = false) =>
    update.mutate({ id: r.id, patch }, { onSuccess: () => close && onOpenChange(false) });
  const tableLabels = r.tableIds.map((id) => floor?.tables.find((t) => t.id === id)?.label ?? "?").join(" + ");
  const zoneName = (() => {
    const t = floor?.tables.find((x) => x.id === r.tableIds[0]);
    const z = floor?.zones.find((x) => x.id === t?.zoneId);
    return z ? pick(z.name) : "";
  })();
  const upcoming = r.status === "confirmed";
  const pinned = profile?.notes.filter((n) => n.pinned) ?? [];
  const review = profile?.reviews.find((x) => x.reservationId === r.id);
  const reviewRequest = messages.find((m) => m.reservationId === r.id && m.kind === "review");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full rounded-l-3xl sm:max-w-md">
        <SheetHeader className="text-left">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={r.status} />
            <SourceBadge source={r.source} /><RiskBadge reservation={r}/>

          </div>
          <SheetTitle className="flex items-center gap-2 font-display text-2xl font-medium">{g ? <Link to="/guests/$guestId" params={{ guestId: g.id }} onClick={() => onOpenChange(false)} className="min-w-0 truncate underline decoration-primary/30 underline-offset-4 hover:decoration-primary">{guestName(g)}</Link> : anonymous ? <span className="min-w-0 truncate">{tl(ANONYMOUS_GUEST_LABEL)}</span> : <Skeleton className="h-7 w-40" />}<span className="inline-flex shrink-0 items-center gap-1 font-sans text-sm font-semibold tabular-nums" aria-label={tr(`${r.partySize} guests`, `${r.partySize} անձ`, `${r.partySize} гостей`)}><UserRound className="size-4" aria-hidden="true" />{r.partySize}</span></SheetTitle>
          {g && profile && <div className="flex flex-wrap gap-1.5"><GuestBookingStatus guest={{ ...g, stats: profile.stats }} tags={tags} /></div>}
          <SheetDescription>{g?.phone ? formatPhone(g.phone) : g ? tr("No phone number", "Հեռախոս չկա", "Нет телефона") : anonymous ? tr("Walk-in without guest details. Nothing is saved about this guest.", "Առանց ամրագրման հյուր՝ առանց տվյալների։ Այս հյուրի մասին ոչինչ չի պահպանվում։", "Гость без брони и без данных. О нём ничего не сохраняется.") : ""}</SheetDescription>
        </SheetHeader>

        <div className="mt-4 space-y-5 text-sm">
          <div className="grid grid-cols-2 gap-2">
            <Info icon={<CalendarClock />} label={tr("When", "Երբ", "Когда")} value={`${fmtDate(r.start, lang, { weekday: "short", day: "numeric", month: "short" })}, ${fmtTime(r.start)}–${fmtTime(r.end)}`} />
            <Info icon={<Utensils />} label={tr("Table", "Սեղան", "Стол")} value={tableLabels ? `${tableLabels}${zoneName ? ` · ${zoneName}` : ""}` : tr("No table assigned", "Սեղան նշանակված չէ", "Стол не назначен")} />
            <Info icon={<ChannelIcon channel={r.notifyChannel} />} label={tr("Reminders", "Հիշեցումներ", "Напоминания")} value={anonymous ? tr("No messages", "Հաղորդագրություններ չկան", "Без сообщений") : tl(CHANNEL_LABEL[r.notifyChannel])} />
          </div>

          {g?.phone&&<GroupRecognition phone={g.phone}/>}
          <BookingDeposit reservation={r}/>
          <LiveVisitControls key={`${r.id}:${r.expectedEnd??r.end}`} reservation={r}/>
          {r.acceptedDurationMinutes&&<p className="rounded-xl bg-accent p-3">{tr(`Guest accepted a shorter visit: ${r.acceptedDurationMinutes} minutes, until ${fmtTime(r.end)}.`,`Հյուրը համաձայնել է կարճ այցին՝ ${r.acceptedDurationMinutes} րոպե, մինչև ${fmtTime(r.end)}։`,`Гость принял короткий визит: ${r.acceptedDurationMinutes} минут, до ${fmtTime(r.end)}.`)}</p>}
          {floor && <BookingTableEditor key={`tables:${r.id}`} reservation={r} tables={floor.tables} zones={floor.zones} />}

          <section aria-labelledby="rs-booking-title" className="space-y-3 rounded-2xl border-2 border-dashed border-info/40 bg-info-soft/40 p-3">
            <h3 id="rs-booking-title" className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-info"><NotebookPen className="size-3.5" aria-hidden="true" />{tr("This booking only", "Միայն այս ամրագրման համար", "Только для этой брони")}</h3>
            <div>
              <Label htmlFor="rs-occasion" className="mb-1.5 block">{tr("Occasion", "Առիթ", "Повод")}</Label>
              <Select value={r.occasion ?? "none"} onValueChange={(v) => set({ occasion: v === "none" ? null : v })} disabled={update.isPending}>
                <SelectTrigger id="rs-occasion" className={r.occasion ? "border-info bg-info-soft font-semibold text-info" : "bg-card"}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{tr("No occasion", "Առանց առիթի", "Без повода")}</SelectItem>
                  {Object.entries(OCCASIONS).map(([k, v]) => <SelectItem key={k} value={k}>🎉 {tl(v)}</SelectItem>)}
                  {r.occasion && !OCCASIONS[r.occasion] && <SelectItem value={r.occasion}>🎉 {r.occasion}</SelectItem>}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="rs-req" className="mb-1.5 block">{tr("Notes for this booking", "Այս ամրագրման նշումները", "Заметки к этой брони")}</Label>
              <Textarea id="rs-req" aria-describedby="rs-req-help" className="bg-card" value={requests} onChange={(e) => setRequests(e.target.value)} />
              <p id="rs-req-help" className="mt-1.5 text-xs text-muted-foreground">{tr("Not carried over to future visits.", "Չի փոխանցվում հաջորդ այցերին։", "Не переносится на будущие визиты.")}</p>
              {requests !== (r.requests ?? "") && (
                <Button size="sm" variant="solid" className="mt-2" onClick={() => set({ requests: requests.trim() || null })}>{tr("Save note", "Պահպանել", "Сохранить")}</Button>
              )}
            </div>
          </section>

          {g && profile && (
            <div className="rounded-2xl border p-3">
              <div className="flex flex-wrap gap-1">
                {badgesFor(profile.stats).map((b) => <GuestBadgeChip key={b} badge={b} stats={profile.stats} />)}
                <GroupGuestLabels phone={g.phone}/>
                      {tags.filter((t) => g.tagIds.includes(t.id)).map((t) => <TagChip key={t.id} tag={t} />)}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {tr(`${profile.stats.visits} visits · ${profile.stats.noShows} no-shows · ${profile.stats.cancellations} cancellations`, `${profile.stats.visits} այց · ${profile.stats.noShows} չներկայանալ · ${profile.stats.cancellations} չեղարկում`, `визитов: ${profile.stats.visits} · неявок: ${profile.stats.noShows} · отмен: ${profile.stats.cancellations}`)}
              </p>
              {pinned.map((n) => (
                <p key={n.id} className="mt-2 flex gap-2 rounded-xl bg-warning-soft px-3 py-2 text-xs text-warning-foreground"><Pin className="mt-0.5 size-3.5 shrink-0" />{n.body}</p>
              ))}
              <Link to="/guests/$guestId" params={{ guestId: g.id }} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline" onClick={() => onOpenChange(false)}>
                {tr("Open guest profile", "Բացել հյուրի էջը", "Открыть профиль гостя")} <ChevronRight className="size-3.5" />
              </Link>
            </div>
          )}

          {r.status === "completed" && (
            <div className="space-y-2">
              <p className="text-sm font-semibold">{tr("Guest review", "Հյուրի կարծիքը", "Отзыв гостя")}</p>
              {review ? <ReviewCard review={review} /> : (
                <p className="flex items-center gap-2 rounded-2xl bg-secondary/70 px-3 py-2.5 text-xs text-muted-foreground">
                  <ChannelIcon channel={r.notifyChannel} className="shrink-0 text-primary" />
                  {!reviewRequest
                    ? tr("No review request for this visit.", "Այս այցի համար կարծիքի հարցում չկա։", "Для этого визита нет просьбы об отзыве.")
                    : reviewRequest.status === "scheduled"
                      ? tr(`Review request goes out ${fmtDate(reviewRequest.sendAt, lang, { day: "numeric", month: "short" })} at ${fmtTime(reviewRequest.sendAt)} by ${tl(CHANNEL_LABEL[r.notifyChannel])}.`, `Կարծիքի հարցումը կուղարկվի ${fmtDate(reviewRequest.sendAt, lang, { day: "numeric", month: "short" })}, ժամը ${fmtTime(reviewRequest.sendAt)}, ${tl(CHANNEL_LABEL[r.notifyChannel])}-ով։`, `Просьба об отзыве уйдёт ${fmtDate(reviewRequest.sendAt, lang, { day: "numeric", month: "short" })} в ${fmtTime(reviewRequest.sendAt)} в ${tl(CHANNEL_LABEL[r.notifyChannel])}.`)
                      : tr(`Review request sent by ${tl(CHANNEL_LABEL[r.notifyChannel])} — no review yet.`, `Կարծիքի հարցումն ուղարկվել է ${tl(CHANNEL_LABEL[r.notifyChannel])}-ով, կարծիք դեռ չկա։`, `Просьба об отзыве отправлена в ${tl(CHANNEL_LABEL[r.notifyChannel])} — отзыва пока нет.`)}
                </p>
              )}
            </div>
          )}

          <Button variant="outline" onClick={()=>setIncident(true)}>{tr("Log incident","Գրանցել միջադեպ","Записать инцидент")}</Button>
          {incident&&<IncidentDialog open={incident} onOpenChange={setIncident} guestId={r.guestId} reservationId={r.id} tableIds={r.tableIds}/>}
          {g && <GuestNoteForm key={`note:${r.id}`} guest={g} reservation={r} tags={tags} />}

          <div className="space-y-2">
            {upcoming && (
              <>
                <Button variant="seating" className="w-full" onClick={() => set({ status: "seated" }, true)}><Check />{tr("Seat guests", "Նստեցնել", "Посадить гостей")}</Button>

                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={async () => (await confirmDialog({ title: tr("Mark as no-show?", "Նշե՞լ որպես չներկայացած", "Отметить неявку?"), danger: true })) && set({ status: "no_show" }, true)}><UserX />{tr("No-show", "Չի ներկայացել", "Не пришли")}</Button>
                  <Button variant="outline" className="text-destructive" onClick={async () => (await confirmDialog({ title: tr("Cancel this booking?", "Չեղարկե՞լ ամրագրումը", "Отменить бронь?"), description: tr("The guest gets a cancellation message.", "Հյուրը կստանա չեղարկման հաղորդագրություն։", "Гость получит сообщение об отмене."), danger: true })) && set({ status: "cancelled" }, true)}><Ban />{tr("Cancel", "Չեղարկել", "Отменить")}</Button>
                </div>
              </>
            )}
            {r.status === "seated" && (
              <Button variant="solid" className="w-full" onClick={() => set({ status: "completed" }, true)}><Clock />{tr("Guests left — free the table", "Հյուրերը գնացին — ազատել սեղանը", "Гости ушли — освободить стол")}</Button>
            )}
            {(r.status === "cancelled" || r.status === "no_show") && Date.parse(r.start) > Date.now() - 3 * 3600_000 && (
              <Button variant="outline" className="w-full" onClick={() => set({ status: "confirmed" })}>{tr("Restore booking", "Վերականգնել ամրագրումը", "Восстановить бронь")}</Button>
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            {tr("Created", "Ստեղծվել է", "Создано")} {fmtDate(r.createdAt, lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {r.createdBy === "guest" ? tr("by the guest online", "հյուրի կողմից առցանց", "гостем онлайн") : r.createdBy}
          </p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-secondary/70 px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground [&_svg]:size-3.5">{icon}{label}</p>
      <p className="mt-0.5 font-semibold text-foreground">{value}</p>
    </div>
  );
}
