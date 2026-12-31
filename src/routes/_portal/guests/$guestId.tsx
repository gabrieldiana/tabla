import {GroupGuestLabels} from '@/components/groups/GroupGuestLabels';
import {GroupRecognition} from "@/components/groups/GroupRecognition";
import { GuestCrm } from "@/components/incidents/GuestCrm";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, CalendarPlus, Cake, Heart, Mail, Pencil, Phone, Pin, PinOff, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ChannelIcon, GuestBadgeChip, SourceBadge, StatusBadge, TagChip, useGuestBadges } from "@/components/app/Badges";
import { GuestFormDialog } from "@/components/app/GuestFormDialog";
import { EmptyState } from "@/components/app/EmptyState";
import { ReviewCard } from "@/components/app/Reviews";
import { useNewBooking } from "@/components/app/NewBookingProvider";
import { confirmDialog } from "@/components/app/ConfirmHost";
import { repo } from "@/lib/data";
import { floorQuery, guestQuery, tagsQuery, useWrite } from "@/lib/data/queries";
import { guestName } from "@/lib/domain/guests";
import { formatPhone } from "@/lib/domain/phone";
import { fmtAmd, fmtDate, fmtMonthDay, fmtTime, initials } from "@/lib/format";
import { LANG_LABEL, useI18n } from "@/lib/i18n";
import { CHANNEL_LABEL } from "@/lib/labels";
import { BookingError } from "@/lib/data/repository";

export const Route = createFileRoute("/_portal/guests/$guestId")({
  head: () => ({
    meta: [
      { title: "Guest profile — Tabla" },
      { name: "description", content: "Visits, no-shows, tags, notes and booking history for one guest." },
      { property: "og:title", content: "Guest profile — Tabla" },
      { property: "og:description", content: "Guest profile in the Tabla CRM." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: async ({ context, params }) => {
    await Promise.all([context.queryClient.ensureQueryData(tagsQuery()), context.queryClient.ensureQueryData(floorQuery())]);
    return context.queryClient.ensureQueryData(guestQuery(params.guestId));
  },
  errorComponent: ({ error }) => <GuestNotFound missing={error instanceof BookingError && error.code === "not_found"} />,
  notFoundComponent: () => <GuestNotFound missing />,
  component: GuestProfile,
});

function GuestNotFound({ missing }: { missing: boolean }) {
  const { tr } = useI18n();
  return (
    <EmptyState title={missing ? tr("Guest not found", "Հյուրը չի գտնվել", "Гость не найден") : tr("This page didn't load", "Էջը չբեռնվեց", "Страница не загрузилась")} action={<Button variant="solid" asChild><Link to="/guests" search={{ page: 1 }}>{tr("All guests", "Բոլոր հյուրերը", "Все гости")}</Link></Button>} />
  );
}

function GuestProfile() {
  const { tr, tl, lang, pick } = useI18n();
  const badgesFor = useGuestBadges();
  const { guestId } = Route.useParams();
  const { data } = useSuspenseQuery(guestQuery(guestId));
  const { data: tags } = useSuspenseQuery(tagsQuery());
  const { data: floor } = useQuery(floorQuery());
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const [pinNote, setPinNote] = useState(false);
  const booking = useNewBooking();
  const addNote = useWrite(({ body, pinned }: { body: string; pinned: boolean }) => repo().addNote(guestId, body, pinned));
  const pin = useWrite(({ id, pinned }: { id: string; pinned: boolean }) => repo().setNotePinned(id, pinned));
  const del = useWrite((id: string) => repo().deleteNote(id));

  const { guest: g, stats, notes, reservations, reviews } = data;
  const gTags = tags.filter((t) => g.tagIds.includes(t.id));
  const upcoming = reservations.filter((r) => r.status === "confirmed" && Date.parse(r.start) > Date.now()).reverse();
  const past = reservations.filter((r) => !(r.status === "confirmed" && Date.parse(r.start) > Date.now()));
  const avg = Math.round(stats.averageCheck ?? (stats.visits ? stats.totalSpendAmd / stats.visits : 0));
  const tableLabel = (ids: string[]) => ids.map((id) => floor?.tables.find((t) => t.id === id)?.label ?? "?").join("+");
  const withStats = { ...g, stats };

  return (
    <div>
      <Link to="/guests" search={{ page: 1 }} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"><ArrowLeft className="size-4" />{tr("All guests", "Բոլոր հյուրերը", "Все гости")}</Link>

      {g.phone&&<div className="mb-5"><GroupRecognition phone={g.phone}/></div>}
      <div className="surface mb-5 p-5">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
          <div className="flex min-w-0 items-start gap-4">
            <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-primary font-display text-2xl text-primary-foreground">{initials(g.firstName, g.lastName)}</span>
            <div className="min-w-0">
              <h1 className="truncate text-3xl">{guestName(g)}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                {g.phone && <a href={`tel:${g.phone}`} className="inline-flex items-center gap-1.5 hover:text-primary"><Phone className="size-4" />{formatPhone(g.phone)}</a>}
                {g.email && <a href={`mailto:${g.email}`} className="inline-flex items-center gap-1.5 hover:text-primary"><Mail className="size-4" />{g.email}</a>}
                <span className="inline-flex items-center gap-1.5"><ChannelIcon channel={g.preferredChannel} />{tl(CHANNEL_LABEL[g.preferredChannel])} · {LANG_LABEL[g.language]}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {badgesFor(stats).map((b) => <GuestBadgeChip key={b} badge={b} stats={stats} />)}
                <GroupGuestLabels phone={g.phone}/>
                      {gTags.map((t) => <TagChip key={t.id} tag={t} />)}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setEditing(true)}><Pencil />{tr("Edit", "Խմբագրել", "Изменить")}</Button>
            <Button variant="solid" onClick={() => booking.open({ guest: { kind: "existing", guest: withStats } })}><CalendarPlus />{tr("New booking", "Նոր ամրագրում", "Новая бронь")}</Button>
          </div>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label={tr("Typical party size", "Սովորական խմբի չափ", "Обычный размер компании")} value={String(stats.typicalPartySize ?? 0)} />
        <Stat label={tr("Cancellation rate", "Չեղարկումների տոկոս", "Доля отмен")} value={`${Math.round(stats.cancellations / Math.max(1,stats.visits+stats.cancellations+stats.noShows)*100)}%`} />
        <Stat label={tr("No-show rate", "Չներկայանալու տոկոս", "Доля неявок")} value={`${Math.round(stats.noShows / Math.max(1,stats.visits+stats.cancellations+stats.noShows)*100)}%`} />
        <Stat label={tr("Visits", "Այցեր", "Визиты")} value={String(stats.visits)} />
        <Stat label={tr("No-shows", "Չի ներկայացել", "Неявки")} value={String(stats.noShows)} warn={stats.noShows >= 2} />
        <Stat label={tr("Cancellations", "Չեղարկումներ", "Отмены")} value={String(stats.cancellations)} />
        <Stat label={tr("Last visit", "Վերջին այց", "Последний визит")} value={stats.lastVisit ? fmtDate(stats.lastVisit, lang, { day: "numeric", month: "short" }) : "—"} />
        <Stat label={tr("Total spend", "Ընդհանուր ծախս", "Всего потрачено")} value={stats.totalSpendAmd ? fmtAmd(stats.totalSpendAmd, lang) : "—"} hint={tr("from POS later", "POS-ից՝ հետագայում", "позже из POS")} />
        <Stat label={tr("Average per visit", "Միջինը մեկ այցի", "Средний чек")} value={avg ? fmtAmd(avg, lang) : "—"} />
      </div>

      <GuestCrm guest={g} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="surface p-4 sm:p-5">
          <h2 className="mb-3 text-xl">{tr("Bookings", "Ամրագրումներ", "Брони")}</h2>
          {reservations.length === 0 ? (
            <p className="text-sm text-muted-foreground">{tr("No bookings yet.", "Ամրագրումներ դեռ չկան։", "Броней пока нет.")}</p>
          ) : (
            <ul className="divide-y">
              {[...upcoming, ...past].map((r) => (
                <li key={r.id}>
                  <button onClick={() => booking.show(r)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2 py-3 text-left hover:bg-accent/60 sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
                    <span className="font-semibold capitalize">{fmtDate(r.start, lang, { weekday: "short", day: "numeric", month: "short", year: "2-digit" })} · {fmtTime(r.start)}</span>
                    <span className="hidden min-w-0 items-center gap-2 text-sm text-muted-foreground sm:flex">{r.partySize} {tr("guests", "հյուր", "гостей")} · {tr("table", "սեղան", "стол")} {tableLabel(r.tableIds)} <SourceBadge source={r.source} />{r.spendAmd ? ` · ${fmtAmd(r.spendAmd, lang)}` : ""}</span>
                    <StatusBadge status={r.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-5">
          {reviews.length > 0 && (
            <section className="surface p-4 sm:p-5">
              <h2 className="mb-3 text-xl">{tr("Reviews", "Կարծիքներ", "Отзывы")}</h2>
              <div className="space-y-2">
                {reviews.map((rv) => {
                  const start = reservations.find((x) => x.id === rv.reservationId)?.start;
                  return <ReviewCard key={rv.id} review={rv} {...(start ? { visitStart: start } : {})} />;
                })}
              </div>
            </section>
          )}
          <section className="surface p-4 sm:p-5">
            <h2 className="mb-3 text-xl">{tr("Notes", "Նշումներ", "Заметки")}</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!note.trim()) return;
                addNote.mutate({ body: note.trim(), pinned: pinNote }, { onSuccess: () => { setNote(""); setPinNote(false); } });
              }}
              className="space-y-2"
            >
              <Textarea aria-label={tr("New note", "Նոր նշում", "Новая заметка")} placeholder={tr("“Always orders dry Areni”, “Prefers terrace”…", "«Միշտ պատվիրում է չոր Արենի», «Նախընտրում է տեռասը»…", "«Всегда заказывает сухое Арени», «Любит террасу»…")} value={note} onChange={(e) => setNote(e.target.value)} />
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-sm"><Switch checked={pinNote} onCheckedChange={setPinNote} />{tr("Pin — show on every booking", "Ամրացնել — ցույց տալ ամեն ամրագրման ժամանակ", "Закрепить — показывать в каждой брони")}</label>
                <Button type="submit" size="sm" variant="solid" disabled={!note.trim()}>{tr("Add", "Ավելացնել", "Добавить")}</Button>
              </div>
            </form>
            <ul className="mt-4 space-y-2">
              {notes.map((n) => (
                <li key={n.id} className={n.pinned ? "rounded-2xl bg-warning-soft p-3" : "rounded-2xl bg-secondary/70 p-3"}>
                  <p className="text-sm">{n.body}</p>
                  <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <span className="truncate text-xs text-muted-foreground">{n.author} · {fmtDate(n.createdAt, lang, { day: "numeric", month: "short", year: "numeric" })}</span>
                    <span className="flex">
                      <Button size="icon-xs" variant="ghost" aria-label={n.pinned ? tr("Unpin", "Ապաամրացնել", "Открепить") : tr("Pin", "Ամրացնել", "Закрепить")} onClick={() => pin.mutate({ id: n.id, pinned: !n.pinned })}>{n.pinned ? <PinOff /> : <Pin />}</Button>
                      <Button size="icon-xs" variant="ghost" aria-label={tr("Delete note", "Ջնջել նշումը", "Удалить заметку")} onClick={async () => (await confirmDialog({ title: tr("Delete this note?", "Ջնջե՞լ նշումը", "Удалить заметку?"), danger: true })) && del.mutate(n.id)}><Trash2 /></Button>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="surface space-y-2 p-4 text-sm sm:p-5">
            <h2 className="mb-1 text-xl">{tr("Details", "Մանրամասներ", "Детали")}</h2>
            <Row icon={<Cake className="size-4" />} label={tr("Birthday", "Ծննդյան օր", "День рождения")} value={fmtMonthDay(g.birthday, lang) || "—"} />
            <Row icon={<Heart className="size-4" />} label={tr("Anniversary", "Տարեդարձ", "Годовщина")} value={fmtMonthDay(g.anniversary, lang) || "—"} />
            <Row label={tr("Marketing from this restaurant", "Այս ռեստորանի մարքեթինգային հաղորդագրությունները", "Маркетинговые сообщения от этого ресторана")} value={g.marketingConsent ? tr("Agreed", "Համաձայն է", "Согласен") : tr("Not agreed", "Համաձայն չէ", "Не согласен")} />
            <Row label={tr("Guest since", "Հյուր է՝ սկսած", "Гость с")} value={fmtDate(g.createdAt, lang, { day: "numeric", month: "long", year: "numeric" })} />
            {gTags.length > 0 && (
              <div className="pt-2">
                {(["dietary", "preference", "occasion", "status"] as const).map((c) => {
                  const list = gTags.filter((t) => t.category === c);
                  return list.length ? <p key={c} className="text-xs text-muted-foreground">{list.map((t) => pick(t.name)).join(" · ")}</p> : null;
                })}
              </div>
            )}
          </section>
        </div>
      </div>
      <GuestFormDialog open={editing} onOpenChange={setEditing} guest={g} />
    </div>
  );
}

function Stat({ label, value, warn, hint }: { label: string; value: string; warn?: boolean; hint?: string }) {
  return (
    <div className="surface p-4">
      <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={warn ? "mt-1 font-display text-2xl text-destructive" : "mt-1 font-display text-2xl"}>{value}</p>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Row({ icon, label, value }: { icon?: React.ReactNode; label: string; value: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b py-1.5 last:border-0">
      <span className="flex items-center gap-2 text-muted-foreground">{icon}{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}
