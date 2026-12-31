import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { BellRing, Clock, MapPin, Pencil, Plus, Send, UserRoundX, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { ChannelIcon } from "@/components/app/Badges";
import { SeatWaitlistDialog, WaitlistEntryDialog } from "@/components/waitlist/WaitlistDialogs";
import { repo } from "@/lib/data";
import { floorQuery, liveQuery, reservationsQuery, settingsQuery, useWrite, waitlistQuery } from "@/lib/data/queries";
import { formatPhone } from "@/lib/domain/phone";
import { addDays, dateKey } from "@/lib/domain/time";
import { turnTimeFor } from "@/lib/domain/turn-time";
import { usesTables, seatingOf } from "@/lib/domain/seating";
import { freeTablesFor, tableFreeFor, waitedMinutes } from "@/lib/domain/waitlist";
import type { WaitlistEntry } from "@/lib/domain/types";
import { fmtTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { CHANNEL_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_portal/waitlist")({
  head: () => ({
    meta: [
      { title: "Waitlist — Tabla" },
      { name: "description", content: "Waiting guests by phone, preferred zone and table, table-ready messages and seating." },
      { property: "og:title", content: "Waitlist — Tabla" },
      { property: "og:description", content: "Manage waiting guests and seat them when tables free up." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => {
    const today = dateKey(new Date());
    return Promise.all([
      context.queryClient.ensureQueryData(waitlistQuery()),
      context.queryClient.ensureQueryData(floorQuery()),
      context.queryClient.ensureQueryData(liveQuery()),
      context.queryClient.ensureQueryData(settingsQuery()),
      context.queryClient.ensureQueryData(reservationsQuery(addDays(today, -1), addDays(today, 1))),
    ]);
  },
  component: WaitlistPage,
});

function WaitlistPage() {
  const { tr, pick } = useI18n();
  const today = dateKey(new Date());
  const { data: list } = useSuspenseQuery(waitlistQuery());
  const { data: floor } = useSuspenseQuery(floorQuery());
  const { data: live } = useSuspenseQuery(liveQuery());
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const { data: reservations } = useSuspenseQuery(reservationsQuery(addDays(today, -1), addDays(today, 1)));
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<WaitlistEntry | null>(null);
  const [seating, setSeating] = useState<WaitlistEntry | null>(null);
  const now = new Date();
  const showTables = usesTables(seatingOf(settings.booking));
  const hold = (party: number) => turnTimeFor(party, settings.booking.turnTimes, settings.booking.defaultTurnMinutes);
  const guestsWaiting = list.reduce((sum, w) => sum + w.partySize, 0);
  const longest = list.reduce((m, w) => Math.max(m, waitedMinutes(w, now)), 0);
  const freeNow = floor.tables.filter((t) => tableFreeFor(t, reservations, live, now, 60));

  return (
    <div>
      <PageHeader
        eyebrow={tr("Live", "Ուղիղ", "Сейчас")}
        title={tr("Waitlist", "Սպասման ցուցակ", "Лист ожидания")}
        description={tr(
          "Add waiting guests by phone, assign a zone or table, and seat them when a table frees up.",
          "Ավելացրեք սպասող հյուրերին հեռախոսով, նշեք գոտի կամ սեղան և նստեցրեք, երբ սեղան ազատվի։",
          "Добавляйте ожидающих гостей по телефону, назначайте зону или стол и сажайте, когда стол освободится.",
        )}
        actions={<Button variant="solid" onClick={() => setAdding(true)}><Plus />{tr("Add to waitlist", "Ավելացնել ցուցակին", "Добавить в лист")}</Button>}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={tr("Parties waiting", "Սպասող խմբեր", "Ждут компаний")} value={String(list.length)} />
        <Stat label={tr("Guests waiting", "Սպասող հյուրեր", "Ждут гостей")} value={String(guestsWaiting)} />
        <Stat label={tr("Longest wait", "Ամենաերկար սպասում", "Дольше всех ждут")} value={`${longest} ${tr("min", "ր", "мин")}`} />
        <Stat label={tr("Tables free now", "Ազատ սեղաններ", "Свободно столов")} value={String(freeNow.length)} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-label={tr("Waiting guests", "Սպասող հյուրեր", "Ожидающие гости")} className="min-w-0">
          {list.length === 0 ? (
            <div className="surface p-6">
              <EmptyState
                title={tr("Nobody is waiting", "Ոչ ոք չի սպասում", "Никто не ждёт")}
                action={<Button variant="solid" onClick={() => setAdding(true)}><Plus />{tr("Add to waitlist", "Ավելացնել ցուցակին", "Добавить в лист")}</Button>}
              >
                {tr("When the restaurant is full, add walk-ins and callers here.", "Երբ ռեստորանը լիքն է, ավելացրեք հյուրերին այստեղ։", "Когда мест нет, добавляйте гостей сюда.")}
              </EmptyState>
            </div>
          ) : (
            <ol className="space-y-3">
              {list.map((w, i) => (
                <EntryCard
                  key={w.id}
                  entry={w}
                  position={i + 1}
                  now={now}
                  zoneName={pick(floor.zones.find((z) => z.id === w.zoneId)?.name)}
                  tableLabel={floor.tables.find((t) => t.id === w.tableId)?.label ?? null}
                  freeLabels={showTables ? freeTablesFor(w, floor.tables, reservations, live, now, hold(w.partySize)).map((t) => t.label) : []}
                  showTables={showTables}
                  onSeat={() => setSeating(w)}
                  onEdit={() => setEditing(w)}
                />
              ))}
            </ol>
          )}
        </section>

        <aside className="space-y-5">
          {showTables && (
            <section className="surface p-4">
              <h2 className="mb-2 text-lg">{tr("Free tables", "Ազատ սեղաններ", "Свободные столы")}</h2>
              {freeNow.length === 0 ? (
                <p className="text-sm text-muted-foreground">{tr("No table is free right now.", "Այս պահին ազատ սեղան չկա։", "Сейчас свободных столов нет.")}</p>
              ) : (
                <ul className="space-y-2">
                  {floor.zones.map((z) => {
                    const inZone = freeNow.filter((t) => t.zoneId === z.id);
                    if (inZone.length === 0) return null;
                    return (
                      <li key={z.id}>
                        <p className="text-xs font-semibold text-muted-foreground">{pick(z.name)}</p>
                        <p className="mt-1 flex flex-wrap gap-1.5">
                          {inZone.map((t) => <span key={t.id} className="rounded-full bg-mint px-2.5 py-0.5 text-xs font-semibold text-accent-foreground">{t.label} · {t.maxSeats}</span>)}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
              <Button variant="link" asChild className="mt-1 px-0"><Link to="/floor">{tr("Open the floor", "Բացել սրահը", "Открыть зал")}</Link></Button>
            </section>
          )}
          <section className="rounded-3xl border bg-accent/50 p-4 text-sm">
            <h2 className="mb-1 flex items-center gap-2 text-base"><BellRing className="size-4 text-primary" />{tr("Automatic messages", "Ավտոմատ հաղորդագրություններ", "Автоматические сообщения")}</h2>
            <p className="text-muted-foreground">
              {tr(
                "When a host marks a table available on the floor, Tabla messages the longest-waiting guest who fits it and asked to be told. Change the text in Settings → Messages.",
                "Երբ հոստեսը սրահում սեղանը նշում է ազատ, Tabla-ն հաղորդագրություն է ուղարկում ամենաերկար սպասող հարմար հյուրին, ով ցանկացել է տեղեկանալ։ Տեքստը փոխեք Կարգավորումներ → Հաղորդագրություններ բաժնում։",
                "Когда хостес отмечает стол свободным, Tabla пишет гостю, который ждёт дольше всех, подходит к столу и просил сообщить. Текст меняется в Настройки → Сообщения.",
              )}
            </p>
          </section>
        </aside>
      </div>

      <WaitlistEntryDialog open={adding || editing !== null} onOpenChange={(o) => { if (!o) { setAdding(false); setEditing(null); } }} entry={editing} />
      <SeatWaitlistDialog entry={seating} onOpenChange={(o) => { if (!o) setSeating(null); }} />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="surface p-4">
      <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-3xl">{value}</p>
    </div>
  );
}

function EntryCard({ entry: w, position, now, zoneName, tableLabel, freeLabels, showTables, onSeat, onEdit }: {
  entry: WaitlistEntry;
  position: number;
  now: Date;
  zoneName: string;
  tableLabel: string | null;
  freeLabels: string[];
  showTables: boolean;
  onSeat: () => void;
  onEdit: () => void;
}) {
  const { tr, tl } = useI18n();
  const waited = waitedMinutes(w, now);
  const overdue = waited > w.quotedMinutes;
  const notify = useWrite(repo().notifyWaitlist, tr("Table-ready message sent", "Հաղորդագրությունն ուղարկված է", "Сообщение отправлено"));
  const leave = useWrite((id: string) => repo().updateWaitlist(id, "left"), tr("Removed from the waitlist", "Հեռացվեց ցուցակից", "Удалено из листа"));
  const place = tableLabel
    ? `${zoneName ? `${zoneName} · ` : ""}${tr("Table", "Սեղան", "Стол")} ${tableLabel}`
    : zoneName || tr("Any zone", "Ցանկացած գոտի", "Любая зона");

  return (
    <li className="surface p-4" aria-label={w.name}>
      <div className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-3 sm:grid-cols-[2.25rem_minmax(0,1fr)_auto]">
        <span className="grid size-9 place-items-center rounded-full bg-secondary font-display text-lg text-primary">{position}</span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {w.guestId ? (
              <Link to="/guests/$guestId" params={{ guestId: w.guestId }} className="truncate font-semibold text-foreground hover:text-primary hover:underline">{w.name}</Link>
            ) : (
              <span className="truncate font-semibold">{w.name}</span>
            )}
            <span className="inline-flex items-center gap-1 text-sm text-muted-foreground"><Users className="size-3.5" />{w.partySize}</span>
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {w.phone ? formatPhone(w.phone) : tr("No phone", "Առանց հեռախոսի", "Без телефона")} · {tr("added", "ավելացվել է", "добавлен")} {fmtTime(w.addedAt)}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {showTables && <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-secondary-foreground"><MapPin className="size-3.5" />{place}</span>}
            {w.notifiedAt ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-mint px-2.5 py-0.5 text-xs font-semibold text-accent-foreground"><ChannelIcon channel={w.notifyChannel} className="size-3.5" />{tr(`Notified at ${fmtTime(w.notifiedAt)}`, `Տեղեկացվել է ${fmtTime(w.notifiedAt)}`, `Уведомлён в ${fmtTime(w.notifiedAt)}`)}</span>
            ) : w.autoNotify ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-info-soft px-2.5 py-0.5 text-xs font-semibold text-info"><BellRing className="size-3.5" />{tr(`Auto message · ${tl(CHANNEL_LABEL[w.notifyChannel])}`, `Ավտոմատ հաղորդագրություն · ${tl(CHANNEL_LABEL[w.notifyChannel])}`, `Автосообщение · ${tl(CHANNEL_LABEL[w.notifyChannel])}`)}</span>
            ) : null}
          </div>
          {w.notes && <p className="mt-2 text-xs italic text-muted-foreground">“{w.notes}”</p>}
          {showTables && (
            <p className={cn("mt-2 text-xs font-semibold", freeLabels.length ? "text-primary" : "text-muted-foreground")}>
              {freeLabels.length
                ? tr(`Free now: ${freeLabels.join(", ")}`, `Հիմա ազատ է՝ ${freeLabels.join(", ")}`, `Свободно сейчас: ${freeLabels.join(", ")}`)
                : tr("No fitting table free yet", "Հարմար ազատ սեղան դեռ չկա", "Подходящих свободных столов пока нет")}
            </p>
          )}
        </div>
        <p className={cn("col-start-2 inline-flex items-center gap-1 text-sm sm:col-start-3 sm:row-start-1 sm:justify-self-end", overdue ? "font-semibold text-destructive" : "text-muted-foreground")}>
          <Clock className="size-4" />{waited} / {w.quotedMinutes} {tr("min", "ր", "мин")}
        </p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
        <Button size="sm" variant="seating" onClick={onSeat}>{tr("Seat", "Նստեցնել", "Посадить")}</Button>
        <Button size="sm" variant="outline" disabled={!w.phone || notify.isPending} onClick={() => notify.mutate(w.id)}>
          <Send />{w.notifiedAt ? tr("Send again", "Ուղարկել կրկին", "Отправить снова") : tr("Table ready message", "«Սեղանը պատրաստ է»", "«Стол готов»")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onEdit}><Pencil />{tr("Edit", "Խմբագրել", "Изменить")}</Button>
        <Button size="sm" variant="ghost" onClick={() => leave.mutate(w.id)} className="text-muted-foreground"><UserRoundX />{tr("Left", "Գնաց", "Ушли")}</Button>
      </div>
    </li>
  );
}
