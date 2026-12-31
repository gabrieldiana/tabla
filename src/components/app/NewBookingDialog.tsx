import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DateField } from "./DateField";
import { GuestPicker, type PickedGuest } from "./GuestPicker";
import { repo } from "@/lib/data";
import { floorQuery, reservationsQuery, settingsQuery, useWrite } from "@/lib/data/queries";
import { addDays, addMinutes, atMinutes, dateKey, minutesToHm, hmToMinutes } from "@/lib/domain/time";
import { assignTables, tablesFree } from "@/lib/domain/table-assign";
import { turnTimeFor } from "@/lib/domain/turn-time";
import { coversFit, peakSeatsUsed, seatingOf, usesTables } from "@/lib/domain/seating";
import { normalizePhone } from "@/lib/domain/phone";
import type { Channel } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import { CHANNEL_LABEL, OCCASIONS, SOURCE_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

export type NewBookingPrefill = { day?: string; time?: string; tableId?: string; walkIn?: boolean; partySize?: number; guest?: PickedGuest };

const TIMES = Array.from({ length: (24 * 60 - 9 * 60) / 15 }, (_, i) => minutesToHm(9 * 60 + i * 15));

function nextQuarter(): string {
  const d = new Date();
  return minutesToHm(Math.ceil((d.getHours() * 60 + d.getMinutes()) / 15) * 15);
}

export function NewBookingDialog({ open, onOpenChange, prefill }: { open: boolean; onOpenChange: (o: boolean) => void; prefill: NewBookingPrefill }) {
  const { tr, tl, pick } = useI18n();
  const [guest, setGuest] = useState<PickedGuest | null>(null);
  const [day, setDay] = useState(dateKey(new Date()));
  const [time, setTime] = useState("19:00");
  const [party, setParty] = useState(2);
  const [duration, setDuration] = useState<number | null>(null);
  const [tableIds, setTableIds] = useState<string[]>([]);
  const [source, setSource] = useState<"phone" | "walk_in">("phone");
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [occasion, setOccasion] = useState<string>("none");
  const [requests, setRequests] = useState("");

  useEffect(() => {
    if (!open) return;
    setGuest(prefill.guest ?? (prefill.walkIn ? { kind: "anonymous" } : null));
    setDay(prefill.day ?? dateKey(new Date()));
    setTime(prefill.walkIn ? nextQuarter() : prefill.time ?? "19:00");
    setParty(prefill.partySize ?? 2);
    setDuration(null);
    setTableIds(prefill.tableId ? [prefill.tableId] : []);
    setSource(prefill.walkIn ? "walk_in" : "phone");
    setOccasion("none");
    setRequests("");
  }, [open, prefill]);

  useEffect(() => {
    if (guest?.kind === "existing") setChannel(guest.guest.preferredChannel);
  }, [guest]);

  const { data: floor } = useQuery({ ...floorQuery(), enabled: open });
  const { data: settings } = useQuery({ ...settingsQuery(), enabled: open });
  const { data: dayRes = [] } = useQuery({ ...reservationsQuery(addDays(day, -1), addDays(day, 1)), enabled: open });

  const turn = settings ? turnTimeFor(party, settings.booking.turnTimes, settings.booking.defaultTurnMinutes) : 120;
  const minutes = duration ?? turn;
  const start = atMinutes(day, hmToMinutes(time));
  const end = addMinutes(start, minutes);
  const tables = floor?.tables ?? [];
  const auto = useMemo(
    () => (floor ? assignTables({ partySize: party, start, end, tables: floor.tables, combinations: floor.combinations, reservations: dayRes }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [floor, party, start.getTime(), end.getTime(), dayRes],
  );
  const busy = (id: string) => !tablesFree([id], dayRes, start, end);
  // Cover-based seating (no tables): hosts may go past the pacing limit, never past the total seats.
  const seating = settings ? seatingOf(settings.booking) : null;
  const coversMode = seating !== null && !usesTables(seating);
  const coverOk = coversMode && seating ? coversFit({ partySize: party, start, end, seating, reservations: dayRes, ignorePacing: true }).ok : false;
  const seatsTaken = coversMode ? peakSeatsUsed(dayRes, start, end) : 0;

  const create = useWrite(repo().createReservation, tr("Booking saved", "Ամրագրումը պահպանված է", "Бронь сохранена"));

  const anonymous = !guest || guest.kind === "anonymous" || (guest.kind === "new" && ![guest.phone, guest.firstName, guest.lastName, guest.email].some((v) => v.trim()));
  const contact = guest?.kind === "existing" ? guest.guest : guest?.kind === "new" ? guest : null;
  const guestValid = source === "phone"
    ? Boolean(contact?.firstName.trim() && normalizePhone(contact.phone))
    : guest?.kind !== "new" || !guest.phone.trim() || normalizePhone(guest.phone) !== null;
  const hasContact = guest?.kind === "existing" ? Boolean(guest.guest.phone || guest.guest.email) : guest?.kind === "new" && Boolean(guest.phone.trim() || guest.email.trim());
  const canSave = guestValid && (coversMode ? coverOk : tableIds.length > 0 || auto !== null);

  const submit = () => {
    if (!canSave) return;
    const g = guest?.kind === "existing"
      ? { guestId: guest.guest.id, phone: guest.guest.phone, firstName: guest.guest.firstName, lastName: guest.guest.lastName }
      : guest?.kind === "new" && !anonymous
        ? { phone: guest.phone, firstName: guest.firstName, lastName: guest.lastName, email: guest.email || null }
        : { phone: "", firstName: "", lastName: "", anonymous: true };
    create.mutate(
      {
        guest: g,
        partySize: party,
        start: start.toISOString(),
        durationMinutes: minutes,
        tableIds: coversMode ? [] : tableIds,
        source,
        notifyChannel: channel,
        occasion: occasion === "none" ? null : occasion,
        requests: requests.trim() || null,
        status: source === "walk_in" && start.getTime() <= Date.now() + 15 * 60_000 ? "seated" : "confirmed",
      },
      { onSuccess: () => onOpenChange(false) },
    );
  };

  const zones = floor?.zones ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-medium">
            {source === "walk_in" ? tr("Seat a walk-in", "Նստեցնել առանց ամրագրման", "Посадить гостя без брони") : tr("New booking", "Նոր ամրագրում", "Новая бронь")}
          </DialogTitle>
          <DialogDescription>
            {tr("Phone bookings require a name and phone number. Walk-ins can continue without guest details.", "Հեռախոսային ամրագրման համար անունը և հեռախոսահամարը պարտադիր են։ Առանց ամրագրման հյուրերը կարող են շարունակել առանց տվյալների։", "Для брони по телефону нужны имя и номер телефона. Гостей без брони можно посадить без данных.")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <section aria-labelledby="nb-type-label" className="rounded-2xl border-2 border-primary/30 bg-accent p-4">
            <Label id="nb-type-label" className="mb-3 block text-base font-bold text-primary">{tr("Booking type", "Ամրագրման տեսակ", "Тип брони")}</Label>
            <ToggleGroup type="single" aria-labelledby="nb-type-label" value={source} onValueChange={(v) => { if (v !== "phone" && v !== "walk_in") return; setSource(v); if (v === "walk_in") setGuest({ kind: "anonymous" }); else if (guest?.kind === "anonymous") setGuest(null); }} className="grid grid-cols-2 gap-2">
              {(["phone", "walk_in"] as const).map((s) => (
                <ToggleGroupItem key={s} value={s} className="rounded-xl border border-primary/20 bg-card px-3 font-semibold data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">{tl(SOURCE_LABEL[s])}</ToggleGroupItem>
              ))}
            </ToggleGroup>
          </section>
          <section>
            <Label className="mb-2 block">{tr("Guest", "Հյուր", "Гость")}</Label>
            <GuestPicker value={guest} onChange={setGuest} phoneOptional={source === "walk_in"} nameOptional={source === "walk_in"} allowAnonymous={source === "walk_in"} />
          </section>

          <section className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label className="mb-2 block">{tr("Guests", "Հյուրեր", "Гостей")}</Label>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="icon-sm" onClick={() => setParty((p) => Math.max(1, p - 1))} aria-label={tr("Fewer guests", "Քիչ", "Меньше")}><Minus /></Button>
                <span className="w-8 text-center text-lg font-bold tabular-nums" aria-live="polite">{party}</span>
                <Button type="button" variant="outline" size="icon-sm" onClick={() => setParty((p) => Math.min(60, p + 1))} aria-label={tr("More guests", "Շատ", "Больше")}><Plus /></Button>
              </div>
            </div>
            <div>
              <Label className="mb-2 block">{tr("Date", "Ամսաթիվ", "Дата")}</Label>
              <DateField value={day} onChange={setDay} />
            </div>
            <div>
              <Label className="mb-2 block" htmlFor="nb-time">{tr("Time", "Ժամ", "Время")}</Label>
              <Select value={time} onValueChange={setTime}>
                <SelectTrigger id="nb-time"><SelectValue /></SelectTrigger>
                <SelectContent className="max-h-72 rounded-2xl">
                  {TIMES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label className="mb-2 block" htmlFor="nb-duration">{tr("Table held for", "Սեղանը պահվում է", "Стол занят на")}</Label>
              <Select value={String(minutes)} onValueChange={(v) => setDuration(Number(v))}>
                <SelectTrigger id="nb-duration"><SelectValue /></SelectTrigger>
                <SelectContent className="rounded-2xl">
                  {[60, 75, 90, 105, 120, 150, 180, 210, 240, 300].map((m) => (
                    <SelectItem key={m} value={String(m)}>
                      {Math.floor(m / 60)}:{String(m % 60).padStart(2, "0")} {tr("h", "ժ", "ч")}{m === turn ? ` · ${tr("default", "ըստ կանոնի", "по правилу")}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </section>

          {coversMode && seating ? (
            <section className={cn("rounded-2xl px-4 py-3 text-sm", coverOk ? "bg-accent text-accent-foreground" : "bg-warning-soft text-warning-foreground")}>
              <p className="font-semibold">
                {tr(`${seatsTaken} of ${seating.totalSeats} seats taken at that time`, `Այդ ժամին զբաղված է ${seatsTaken}/${seating.totalSeats} տեղ`, `В это время занято ${seatsTaken} из ${seating.totalSeats} мест`)}
              </p>
              <p className="mt-0.5 text-xs">
                {coverOk
                  ? tr("Seats only — no table is assigned.", "Միայն տեղեր — սեղան չի նշանակվում։", "Только места — стол не назначается.")
                  : tr("Not enough seats for this party — change the time or party size.", "Այս խմբի համար տեղերը բավարար չեն — փոխեք ժամը կամ հյուրերի թիվը։", "Мест не хватает — измените время или число гостей.")}
              </p>
            </section>
          ) : (
          <section>
            <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <Label>{tr("Table", "Սեղան", "Стол")}</Label>
              <button type="button" onClick={() => setTableIds([])} className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold", tableIds.length === 0 ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground")}>
                <Sparkles className="size-3.5" />
                {tr("Best fit", "Լավագույն տարբերակ", "Лучший вариант")}
                {tableIds.length === 0 && auto && `: ${auto.map((id) => tables.find((t) => t.id === id)?.label ?? "").join(" + ")}`}
              </button>
            </div>
            {tableIds.length === 0 && !auto && (
              <p className="mb-2 rounded-xl bg-warning-soft px-3 py-2 text-xs font-semibold text-warning-foreground">
                {tr("No free table fits automatically — pick one by hand or change the time.", "Ավտոմատ ազատ սեղան չկա — ընտրեք ձեռքով կամ փոխեք ժամը։", "Свободного стола нет — выберите вручную или измените время.")}
              </p>
            )}
            <div className="space-y-2">
              {zones.map((z) => (
                <div key={z.id}>
                  <p className="mb-1 text-xs font-semibold text-muted-foreground">{pick(z.name)}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {tables.filter((t) => t.zoneId === z.id).map((t) => {
                      const isBusy = busy(t.id);
                      const fits = party >= t.minSeats && party <= t.maxSeats;
                      const selected = tableIds.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          disabled={isBusy && !selected}
                          onClick={() => setTableIds((ids) => (ids.includes(t.id) ? ids.filter((x) => x !== t.id) : [...ids, t.id]))}
                          className={cn(
                            "rounded-full border px-3 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                            selected ? "border-primary bg-primary text-primary-foreground" : fits ? "border-primary/40 bg-card text-primary hover:bg-accent" : "border-border bg-card text-muted-foreground hover:bg-secondary",
                          )}
                          title={`${t.minSeats}–${t.maxSeats}`}
                        >
                          {t.label} · {t.minSeats}–{t.maxSeats}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
          )}

          <section className="grid gap-4 sm:grid-cols-2">
            {hasContact && <div>
              <Label className="mb-2 block" htmlFor="nb-channel">{tr("Confirmations & reminders by", "Հաստատում և հիշեցում", "Подтверждения и напоминания")}</Label>
              <Select value={channel} onValueChange={(v) => setChannel(v as Channel)}>
                <SelectTrigger id="nb-channel"><SelectValue /></SelectTrigger>
                <SelectContent className="rounded-2xl">
                  {(["whatsapp", "sms", "email"] as const).filter((c) => settings?.notifications.channels[c] !== false).map((c) => (
                    <SelectItem key={c} value={c}>{tl(CHANNEL_LABEL[c])}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>}
            <div>
              <Label className="mb-2 block" htmlFor="nb-occasion">{tr("Occasion", "Առիթ", "Повод")}</Label>
              <Select value={occasion} onValueChange={setOccasion}>
                <SelectTrigger id="nb-occasion"><SelectValue /></SelectTrigger>
                <SelectContent className="rounded-2xl">
                  <SelectItem value="none">—</SelectItem>
                  {Object.entries(OCCASIONS).map(([k, v]) => <SelectItem key={k} value={k}>{tl(v)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Label className="mb-2 block" htmlFor="nb-requests">{tr("Requests & notes", "Ցանկություններ և նշումներ", "Пожелания и заметки")}</Label>
              <Textarea id="nb-requests" value={requests} onChange={(e) => setRequests(e.target.value)} placeholder={tr("Allergies, high chair, cake…", "Ալերգիա, մանկական աթոռ, տորթ…", "Аллергия, детский стул, торт…")} />
            </div>
          </section>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{tr("Cancel", "Չեղարկել", "Отмена")}</Button>
          <Button variant={source === "walk_in" ? "seating" : "solid"} disabled={!canSave || create.isPending} onClick={submit}>
            {source === "walk_in" ? tr("Seat now", "Նստեցնել", "Посадить") : tr("Save booking", "Պահպանել ամրագրումը", "Сохранить бронь")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
