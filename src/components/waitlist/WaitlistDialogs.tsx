import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ChannelIcon } from "@/components/app/Badges";
import { GuestPicker, type PickedGuest } from "@/components/app/GuestPicker";
import { repo } from "@/lib/data";
import type { WaitlistInput } from "@/lib/data/repository";
import { floorQuery, guestsQuery, liveQuery, reservationsQuery, restaurantQuery, settingsQuery, useWrite } from "@/lib/data/queries";
import { DEFAULT_TEMPLATES } from "@/lib/data/defaults";
import { tableState } from "@/lib/domain/floor";
import { guestName } from "@/lib/domain/guests";
import { normalizePhone } from "@/lib/domain/phone";
import { usesTables, seatingOf } from "@/lib/domain/seating";
import { renderTemplate, templateBody } from "@/lib/domain/templates";
import { addDays, dateKey } from "@/lib/domain/time";
import { turnTimeFor } from "@/lib/domain/turn-time";
import { freeTablesFor, splitName, tableFreeFor, waitlistProblem } from "@/lib/domain/waitlist";
import { WAITLIST_CHANNELS, type WaitlistChannel, type WaitlistEntry } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import { CHANNEL_LABEL, TABLE_STATUS_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

const ANY = "any";
const QUOTES = [5, 10, 15, 20, 25, 30, 40, 45, 60, 75, 90];

/** Add a guest to the waitlist, or change their details, zone and table. */
export function WaitlistEntryDialog({ open, onOpenChange, entry }: { open: boolean; onOpenChange: (o: boolean) => void; entry?: WaitlistEntry | null }) {
  const { tr, tl, pick, lang } = useI18n();
  const { data: guests = [] } = useQuery({ ...guestsQuery(), enabled: open });
  const { data: floor } = useQuery({ ...floorQuery(), enabled: open });
  const { data: settings } = useQuery({ ...settingsQuery(), enabled: open });
  const { data: restaurant } = useQuery({ ...restaurantQuery(), enabled: open });
  const [guest, setGuest] = useState<PickedGuest | null>(null);
  const [party, setParty] = useState(2);
  const [quoted, setQuoted] = useState(20);
  const [zoneId, setZoneId] = useState<string>(ANY);
  const [tableId, setTableId] = useState<string>(ANY);
  const [notes, setNotes] = useState("");
  const [autoNotify, setAutoNotify] = useState(true);
  const [channel, setChannel] = useState<WaitlistChannel>("whatsapp");

  useEffect(() => {
    if (!open) return;
    const known = entry?.guestId ? guests.find((g) => g.id === entry.guestId) : undefined;
    setGuest(entry ? (known ? { kind: "existing", guest: known } : { kind: "new", phone: entry.phone ?? "", ...splitName(entry.name), email: "" }) : null);
    setParty(entry?.partySize ?? 2);
    setQuoted(entry?.quotedMinutes ?? 20);
    setZoneId(entry?.zoneId ?? ANY);
    setTableId(entry?.tableId ?? ANY);
    setNotes(entry?.notes ?? "");
    setAutoNotify(entry?.autoNotify ?? true);
    setChannel(entry?.notifyChannel ?? "whatsapp");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entry]);

  useEffect(() => {
    if (guest?.kind === "existing" && !entry) setChannel(guest.guest.preferredChannel === "sms" ? "sms" : "whatsapp");
  }, [guest, entry]);

  const zones = floor?.zones ?? [];
  const tables = floor?.tables ?? [];
  const showTables = settings ? usesTables(seatingOf(settings.booking)) : true;
  const zoneTables = tables
    .filter((t) => zoneId === ANY || t.zoneId === zoneId)
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));

  const name = guest?.kind === "existing" ? guestName(guest.guest) : guest?.kind === "new" ? `${guest.firstName} ${guest.lastName}`.trim() : "";
  const phone = guest?.kind === "existing" ? guest.guest.phone : guest?.kind === "new" ? guest.phone : "";
  const problem = guest ? waitlistProblem({ name, phone, partySize: party, autoNotify }) : "invalid_name";
  const hasPhone = phone.trim() !== "" && normalizePhone(phone) !== null;

  const firstName = guest?.kind === "existing" ? guest.guest.firstName : guest?.kind === "new" ? guest.firstName : "";
  const previewLang = guest?.kind === "existing" ? guest.guest.language : lang;
  const preview = renderTemplate(
    (settings && templateBody(settings.templates, "waitlist_ready", previewLang)) || templateBody(DEFAULT_TEMPLATES, "waitlist_ready", previewLang),
    { name: firstName || tr("Guest", "Հյուր", "Гость"), restaurant: restaurant ? restaurant.name[previewLang] || pick(restaurant.name) : "", party, date: "", time: "", link: "" },
  );

  const add = useWrite(repo().addToWaitlist, tr("Added to the waitlist", "Ավելացվեց սպասման ցուցակին", "Добавлено в лист ожидания"));
  const update = useWrite(({ id, input }: { id: string; input: WaitlistInput }) => repo().updateWaitlistEntry(id, input), tr("Waitlist updated", "Ցուցակը թարմացվեց", "Лист обновлён"));
  const pending = add.isPending || update.isPending;

  const submit = () => {
    if (!guest || problem) return;
    const input: WaitlistInput = {
      ...(guest.kind === "existing" ? { guestId: guest.guest.id } : {}),
      name,
      phone,
      partySize: party,
      quotedMinutes: quoted,
      zoneId: zoneId === ANY ? null : zoneId,
      tableId: tableId === ANY ? null : tableId,
      notes: notes.trim() || null,
      autoNotify: autoNotify && hasPhone,
      notifyChannel: channel,
    };
    const done = { onSuccess: () => onOpenChange(false) };
    if (entry) update.mutate({ id: entry.id, input }, done);
    else add.mutate(input, done);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-medium">
            {entry ? tr("Edit waitlist guest", "Խմբագրել սպասող հյուրին", "Изменить гостя в листе") : tr("Add to waitlist", "Ավելացնել սպասման ցուցակին", "Добавить в лист ожидания")}
          </DialogTitle>
          <DialogDescription>
            {tr("Type a phone number or name, then choose a matching guest or enter new guest details.", "Մուտքագրեք հեռախոսահամար կամ անուն, ապա ընտրեք հյուրին կամ լրացրեք նոր հյուրի տվյալները։", "Введите телефон или имя, затем выберите гостя или заполните данные нового гостя.")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <section>
            <Label className="mb-2 block">{tr("Guest", "Հյուր", "Гость")}</Label>
            <GuestPicker value={guest} onChange={setGuest} phoneOptional />
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label className="mb-2 block">{tr("Guests", "Հյուրեր", "Гостей")}</Label>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="icon-sm" onClick={() => setParty((p) => Math.max(1, p - 1))} aria-label={tr("Fewer guests", "Քիչ", "Меньше")}><Minus /></Button>
                <span className="w-8 text-center text-lg font-bold tabular-nums" aria-live="polite">{party}</span>
                <Button type="button" variant="outline" size="icon-sm" onClick={() => setParty((p) => Math.min(50, p + 1))} aria-label={tr("More guests", "Շատ", "Больше")}><Plus /></Button>
              </div>
            </div>
            <div>
              <Label className="mb-2 block" htmlFor="wl-quote">{tr("Quoted wait", "Նախատեսված սպասում", "Ожидание")}</Label>
              <Select value={String(quoted)} onValueChange={(v) => setQuoted(Number(v))}>
                <SelectTrigger id="wl-quote"><SelectValue /></SelectTrigger>
                <SelectContent className="rounded-2xl">
                  {QUOTES.map((m) => <SelectItem key={m} value={String(m)}>{m} {tr("min", "րոպե", "мин")}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </section>

          {showTables && (
            <section className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label className="mb-2 block" htmlFor="wl-zone">{tr("Zone", "Գոտի", "Зона")}</Label>
                <Select value={zoneId} onValueChange={(v) => { setZoneId(v); if (v !== ANY && tables.find((t) => t.id === tableId)?.zoneId !== v) setTableId(ANY); }}>
                  <SelectTrigger id="wl-zone"><SelectValue /></SelectTrigger>
                  <SelectContent className="rounded-2xl">
                    <SelectItem value={ANY}>{tr("Any zone", "Ցանկացած գոտի", "Любая зона")}</SelectItem>
                    {zones.map((z) => <SelectItem key={z.id} value={z.id}>{pick(z.name)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="mb-2 block" htmlFor="wl-table">{tr("Table", "Սեղան", "Стол")}</Label>
                <Select value={tableId} onValueChange={(v) => { setTableId(v); const z = tables.find((t) => t.id === v)?.zoneId; if (z) setZoneId(z); }}>
                  <SelectTrigger id="wl-table"><SelectValue /></SelectTrigger>
                  <SelectContent className="max-h-72 rounded-2xl">
                    <SelectItem value={ANY}>{tr("Any table that fits", "Ցանկացած հարմար սեղան", "Любой подходящий стол")}</SelectItem>
                    {zoneTables.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {zoneId === ANY ? `${pick(zones.find((z) => z.id === t.zoneId)?.name ?? { am: "", en: "", ru: "" })} · ` : ""}
                        {tr("Table", "Սեղան", "Стол")} {t.label} · {t.minSeats}–{t.maxSeats}
                        {t.maxSeats < party ? ` · ${tr("too small", "փոքր է", "мал")}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </section>
          )}

          <section>
            <Label className="mb-2 block" htmlFor="wl-notes">{tr("Note for the team", "Նշում թիմի համար", "Заметка для команды")}</Label>
            <Textarea id="wl-notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={tr("Highchair, prefers the window…", "Մանկական աթոռ, նախընտրում է պատուհանի մոտ…", "Детский стул, хочет у окна…")} />
          </section>

          <section className="rounded-2xl border bg-accent/50 p-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <div className="min-w-0">
                <Label htmlFor="wl-auto" className="font-semibold">{tr("Message the guest when a table frees up", "Հաղորդագրություն ուղարկել, երբ սեղան ազատվի", "Написать гостю, когда освободится стол")}</Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {tr("Sent automatically when a fitting table is marked available. You can also send it yourself.", "Ուղարկվում է ավտոմատ, երբ հարմար սեղանը նշվում է ազատ։ Կարող եք ուղարկել նաև ձեռքով։", "Отправляется автоматически, когда подходящий стол отмечен свободным. Можно отправить и вручную.")}
                </p>
              </div>
              <Switch id="wl-auto" checked={autoNotify && hasPhone} disabled={!hasPhone} onCheckedChange={setAutoNotify} />
            </div>
            {!hasPhone && <p className="mt-2 text-xs font-semibold text-muted-foreground">{tr("Add a phone number to turn this on.", "Միացնելու համար ավելացրեք հեռախոսահամար։", "Добавьте номер телефона, чтобы включить.")}</p>}
            {hasPhone && (
              <div className="mt-3 space-y-3">
                <ToggleGroup type="single" value={channel} onValueChange={(v) => v && setChannel(v as WaitlistChannel)} className="justify-start" aria-label={tr("Send by", "Ուղարկել", "Отправить через")}>
                  {WAITLIST_CHANNELS.map((c) => (
                    <ToggleGroupItem key={c} value={c} className="gap-1.5 rounded-full px-3 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
                      <ChannelIcon channel={c} />{tl(CHANNEL_LABEL[c])}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <p className="rounded-2xl bg-card px-3 py-2 text-sm text-foreground shadow-soft">{preview}</p>
              </div>
            )}
          </section>
        </div>

        <DialogFooter className="mt-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{tr("Cancel", "Չեղարկել", "Отмена")}</Button>
          <Button variant="solid" onClick={submit} disabled={!guest || problem !== null || pending}>
            {entry ? tr("Save changes", "Պահպանել", "Сохранить") : tr("Add to waitlist", "Ավելացնել ցուցակին", "Добавить в лист")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Seat a waiting guest now: choose the zone and table (or let tabla pick the best free one). */
export function SeatWaitlistDialog({ entry, onOpenChange }: { entry: WaitlistEntry | null; onOpenChange: (o: boolean) => void }) {
  const { tr, tl, pick } = useI18n();
  const open = entry !== null;
  const today = dateKey(new Date());
  const { data: floor } = useQuery({ ...floorQuery(), enabled: open });
  const { data: live = [] } = useQuery({ ...liveQuery(), enabled: open });
  const { data: settings } = useQuery({ ...settingsQuery(), enabled: open });
  const { data: reservations = [] } = useQuery({ ...reservationsQuery(addDays(today, -1), addDays(today, 1)), enabled: open });
  const [zoneId, setZoneId] = useState<string>(ANY);
  const [tableIds, setTableIds] = useState<string[]>([]);

  const tables = useMemo(() => floor?.tables ?? [], [floor]);
  const zones = floor?.zones ?? [];
  const hold = settings && entry ? turnTimeFor(entry.partySize, settings.booking.turnTimes, settings.booking.defaultTurnMinutes) : 90;
  const showTables = settings ? usesTables(seatingOf(settings.booking)) : true;
  const now = new Date();
  const free = (id: string) => tableFreeFor({ id }, reservations, live, now, hold);

  useEffect(() => {
    if (!entry || !floor) return;
    const assigned = entry.tableId ? tables.find((t) => t.id === entry.tableId) : undefined;
    const best = freeTablesFor(entry, tables, reservations, live, new Date(), hold)[0];
    setZoneId(assigned?.zoneId ?? entry.zoneId ?? best?.zoneId ?? zones[0]?.id ?? ANY);
    setTableIds(assigned && free(assigned.id) ? [assigned.id] : best ? [best.id] : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.id, floor]);

  const seat = useWrite(({ id, ids }: { id: string; ids: string[] }) => repo().seatWaitlist(id, ids), tr("Guest seated", "Հյուրը նստեցված է", "Гость посажен"));
  const zoneTables = tables
    .filter((t) => zoneId === ANY || t.zoneId === zoneId)
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  const seats = tableIds.reduce((sum, id) => sum + (tables.find((t) => t.id === id)?.maxSeats ?? 0), 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-medium">{tr("Seat from waitlist", "Նստեցնել ցուցակից", "Посадить из листа")}</DialogTitle>
          <DialogDescription>
            {entry ? `${entry.name} · ${entry.partySize} ${tr("guests", "հյուր", "гостей")}` : ""}
          </DialogDescription>
        </DialogHeader>

        {showTables ? (
          <div className="space-y-4">
            <div>
              <Label className="mb-2 block" htmlFor="seat-zone">{tr("Zone", "Գոտի", "Зона")}</Label>
              <Select value={zoneId} onValueChange={setZoneId}>
                <SelectTrigger id="seat-zone"><SelectValue /></SelectTrigger>
                <SelectContent className="rounded-2xl">
                  <SelectItem value={ANY}>{tr("All zones", "Բոլոր գոտիները", "Все зоны")}</SelectItem>
                  {zones.map((z) => <SelectItem key={z.id} value={z.id}>{pick(z.name)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <Label>{tr("Table", "Սեղան", "Стол")}</Label>
                <button type="button" onClick={() => setTableIds([])} className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold", tableIds.length === 0 ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground")}>
                  <Sparkles className="size-3.5" />{tr("Best free table", "Լավագույն ազատ սեղան", "Лучший свободный стол")}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr("Tables", "Սեղաններ", "Столы")}>
                {zoneTables.map((t) => {
                  const isFree = free(t.id);
                  const selected = tableIds.includes(t.id);
                  const state = tableState(t, reservations, live, now);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={selected}
                      disabled={!isFree && !selected}
                      onClick={() => setTableIds((ids) => (ids.includes(t.id) ? ids.filter((x) => x !== t.id) : [...ids, t.id]))}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                        selected ? "border-primary bg-primary text-primary-foreground" : entry && t.maxSeats >= entry.partySize ? "border-primary/40 bg-card text-primary hover:bg-accent" : "border-border bg-card text-muted-foreground hover:bg-secondary",
                      )}
                    >
                      {t.label} · {t.minSeats}–{t.maxSeats}
                      {!isFree && ` · ${state.status === "available" ? tr("booked soon", "շուտով ամրագրված", "скоро бронь") : tl(TABLE_STATUS_LABEL[state.status])}`}
                    </button>
                  );
                })}
              </div>
              {entry && tableIds.length > 0 && seats < entry.partySize && (
                <p className="mt-2 rounded-xl bg-warning-soft px-3 py-2 text-xs font-semibold text-warning-foreground">
                  {tr(`These tables seat ${seats} — add another table or choose a bigger one.`, `Այս սեղաններին տեղավորվում է ${seats} անձ — ավելացրեք սեղան կամ ընտրեք ավելի մեծը։`, `За этими столами ${seats} мест — добавьте стол или выберите больше.`)}
                </p>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{tr("The guest is seated now as a walk-in.", "Հյուրը հիմա նստեցվում է առանց ամրագրման։", "Гость сейчас садится без брони.")}</p>
        )}

        <DialogFooter className="mt-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{tr("Cancel", "Չեղարկել", "Отмена")}</Button>
          <Button variant="seating" disabled={!entry || seat.isPending} onClick={() => entry && seat.mutate({ id: entry.id, ids: showTables ? tableIds : [] }, { onSuccess: () => onOpenChange(false) })}>
            {tr("Seat now", "Նստեցնել հիմա", "Посадить сейчас")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
