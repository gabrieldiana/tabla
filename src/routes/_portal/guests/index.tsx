import {GroupGuestLabels} from '@/components/groups/GroupGuestLabels';
import { guestInSegment } from "@/lib/domain/segments";
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { ChevronRight, Download, Search, Sparkles, Upload, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { GuestBadgeChip, TagChip, useAutoLabelRules, useGuestBadges } from "@/components/app/Badges";
import { enabledBadges, type GuestBadge } from "@/lib/domain/auto-labels";
import { BADGE_LABEL } from "@/lib/labels";
import { GuestFormDialog } from "@/components/app/GuestFormDialog";
import { LabelGuide } from "@/components/app/LabelGuide";
import { ImportGuestsDialog } from "@/components/app/ImportGuestsDialog";
import { guestsQuery, tagsQuery } from "@/lib/data/queries";
import { guestName, searchGuests } from "@/lib/domain/guests";
import { formatPhone } from "@/lib/domain/phone";
import { monthDay } from "@/lib/domain/time";
import type { GuestWithStats } from "@/lib/domain/types";
import { fmtAmd, fmtDate, initials } from "@/lib/format";
import { downloadCsv } from "@/lib/download";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const PAGE = 25;

export const Route = createFileRoute("/_portal/guests/")({
  validateSearch: z.object({
    q: z.string().optional(),
    segment: z.string().optional(),
    tag: z.string().optional(),
    page: z.number().default(1).catch(1),
  }),
  head: () => ({
    meta: [
      { title: "Guests — Tabla" },
      { name: "description", content: "Guest CRM: every guest by phone number with visits, tags and notes." },
      { property: "og:title", content: "Guests — Tabla" },
      { property: "og:description", content: "Guest CRM for restaurants." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(guestsQuery()), context.queryClient.ensureQueryData(tagsQuery())]),
  component: Guests,
});

type Segment = "all" | GuestBadge | "birthdays" | "anniversaries" | "risk";
/** Older links used these names before the automatic labels were renamed. */
const SEGMENT_ALIASES: Record<string, Segment> = { regulars: "loyal", no_shows: "frequent_no_show" };

function Guests() {
  const { tr, tl, lang } = useI18n();
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: guests } = useSuspenseQuery(guestsQuery());
  const { data: tags } = useSuspenseQuery(tagsQuery());
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const rules = useAutoLabelRules();
  const badgesFor = useGuestBadges();
  const requested = s.segment ? SEGMENT_ALIASES[s.segment] ?? s.segment : "all";
  const set = (patch: Partial<{ q: string | undefined; segment: string | undefined; tag: string | undefined; page: number }>) =>
    navigate({ to: ".", search: (prev) => ({ ...prev, page: 1, ...patch }) });

  const month = monthDay(new Date()).slice(0, 2);
  const segments: { id: Segment; label: string; auto?: boolean; test: (g: GuestWithStats) => boolean }[] = [
    { id: "all", label: tr("All", "Բոլորը", "Все"), test: () => true },
    ...enabledBadges(rules).map((b) => ({ id: b, label: tl(BADGE_LABEL[b]), auto: true, test: (g: GuestWithStats) => badgesFor(g.stats).includes(b) })),
    {id:"risk",label:tr("No-show / late-cancel risk","Չներկայանալու / ուշ չեղարկման ռիսկ","Риск неявки / поздней отмены"),test:g=>guestInSegment(g,"risk",rules)},
    {id:"anniversaries",label:tr("Anniversaries this month","Այս ամսվա տարեդարձեր","Годовщины в этом месяце"),test:g=>guestInSegment(g,"anniversaries",rules)},
    { id: "birthdays", label: tr("Birthdays this month", "Այս ամսվա ծննդյան օրեր", "ДР в этом месяце"), test: (g) => g.birthday?.slice(0, 2) === month },
  ];
  const segment: Segment = segments.find((x) => x.id === requested)?.id ?? "all";
  const seg = segments.find((x) => x.id === segment) ?? segments[0];
  let list = searchGuests(guests, s.q ?? "").filter((g) => seg?.test(g) ?? true);
  if (s.tag) list = list.filter((g) => g.tagIds.includes(s.tag as string));
  list = [...list].sort((a, b) => (b.stats.lastVisit ?? b.createdAt).localeCompare(a.stats.lastVisit ?? a.createdAt));
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const page = Math.min(Math.max(1, s.page), pages);
  const shown = list.slice((page - 1) * PAGE, page * PAGE);

  const exportCsv = () =>
    downloadCsv("Tabla-guests.csv", [
      [tr("First name", "Անուն", "Имя"), tr("Last name", "Ազգանուն", "Фамилия"), tr("Phone", "Հեռախոս", "Телефон"), "Email", tr("Birthday", "Ծննդյան օր", "ДР"), tr("Visits", "Այցեր", "Визиты"), tr("No-shows", "Չներկայանալ", "Неявки"), tr("Last visit", "Վերջին այց", "Последний визит"), tr("Tags", "Պիտակներ", "Теги"), tr("Automatic labels", "Ավտոմատ պիտակներ", "Автоматические метки")],
      ...list.map((g) => [g.firstName, g.lastName, g.phone, g.email ?? "", g.birthday ?? "", g.stats.visits, g.stats.noShows, g.stats.lastVisit?.slice(0, 10) ?? "", tags.filter((t) => g.tagIds.includes(t.id)).map((t) => t.name.en).join("|"), badgesFor(g.stats).map((b) => tl(BADGE_LABEL[b])).join("|")]),
    ]);

  return (
    <div>
      <PageHeader
        eyebrow="CRM"
        title={tr("Guests", "Հյուրեր", "Гости")}
        description={tr(`${guests.length} guests — one profile per phone number, whether they booked online, called or walked in.`, `${guests.length} հյուր — մեկ էջ յուրաքանչյուր հեռախոսահամարի համար՝ անկախ նրանից՝ ամրագրել են առցանց, զանգել, թե եկել առանց ամրագրման։`, `${guests.length} гостей — один профиль на номер телефона, бронировали ли онлайн, звонили или пришли без брони.`)}
        actions={
          <>
            <Button variant="outline" asChild><Link to="/settings" search={{tab:"group"}}>{tr("Group guests","Խմբի հյուրեր","Гости группы")}</Link></Button>
            <Button variant="outline" asChild><Link to="/settings" search={{ tab: "statuses" }}>{tr("Manage labels", "Կառավարել պիտակները", "Управлять метками")}</Link></Button>
            <Button variant="solid" onClick={() => setAdding(true)}><UserPlus />{tr("Add guest", "Ավելացնել հյուր", "Добавить гостя")}</Button>
          </>
        }
      />

      <div className="surface p-3 sm:p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1"><h2 className="text-base">{tr("Guest labels", "Հյուրերի պիտակներ", "Метки гостей")}</h2><LabelGuide /></div>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="outline" size="icon" onClick={() => setImporting(true)} aria-label={tr("Import", "Ներմուծել", "Импорт")} title={tr("Import", "Ներմուծել", "Импорт")}><Upload aria-hidden="true" /></Button>
            <Button variant="outline" size="icon" onClick={exportCsv} aria-label={tr("Export", "Արտահանել", "Экспорт")} title={tr("Export", "Արտահանել", "Экспорт")}><Download aria-hidden="true" /></Button>
          </div>
        </div>
        <div className="mb-3 space-y-2">
          <div className="relative sm:max-w-md">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input className="pl-9" placeholder={tr("Search by name and/or phone", "Որոնել անունով և/կամ հեռախոսով", "Поиск по имени и/или телефону")} value={s.q ?? ""} onChange={(e) => set({ q: e.target.value || undefined })} aria-label={tr("Search guests", "Որոնել հյուրեր", "Поиск гостей")} />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr("Filter guests", "Զտել հյուրերին", "Фильтр гостей")}>
            {segments.map((x) => (
              <button key={x.id} type="button" aria-pressed={segment === x.id} onClick={() => set({ segment: x.id === "all" ? undefined : x.id })} className={cn("inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold", segment === x.id ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-secondary")}>
                {x.auto && <Sparkles aria-hidden="true" className="size-3" />}{x.label}<span className="opacity-70">{guests.filter(x.test).length}</span>
              </button>
            ))}
          </div>
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
            {tags.filter((t) => !t.guestId).map((t) => (
              <button key={t.id} onClick={() => set({ tag: s.tag === t.id ? undefined : t.id })} className={cn("shrink-0 rounded-full ring-2 ring-offset-1 ring-offset-card", s.tag === t.id ? "ring-primary" : "ring-transparent")}>
                <TagChip tag={t} />
              </button>
            ))}
          </div>
        </div>

        {shown.length === 0 ? (
          <EmptyState title={tr("No guests found", "Հյուրեր չեն գտնվել", "Гости не найдены")} action={<Button variant="solid" onClick={() => setAdding(true)}><UserPlus />{tr("Add guest", "Ավելացնել հյուր", "Добавить гостя")}</Button>}>
            {tr("Try another name or number, or add the guest who called.", "Փորձեք այլ անուն կամ համար, կամ ավելացրեք զանգահարած հյուրին։", "Попробуйте другое имя или номер или добавьте позвонившего гостя.")}
          </EmptyState>
        ) : (
          <ul className="divide-y">
            {shown.map((g) => {
              const gt = tags.filter((t) => g.tagIds.includes(t.id));
              return (
                <li key={g.id}>
                  <Link to="/guests/$guestId" params={{ guestId: g.id }} className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2 py-3 hover:bg-accent/60 md:grid-cols-[2.5rem_minmax(0,1.3fr)_minmax(0,1.4fr)_5rem_7rem_1rem]">
                    <span className="flex size-10 items-center justify-center rounded-full bg-mint text-sm font-bold text-accent-foreground">{initials(g.firstName, g.lastName)}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{guestName(g)}</span>
                      <span className="block truncate text-xs text-muted-foreground">{g.phone ? formatPhone(g.phone) : "—"}</span>
                    </span>
                    <span className="hidden min-w-0 flex-wrap gap-1 md:flex">
                      {badgesFor(g.stats).filter((b) => b !== "new").map((b) => <GuestBadgeChip key={b} badge={b} stats={g.stats} />)}
                      <GroupGuestLabels phone={g.phone}/>
                      {gt.slice(0, 3).map((t) => <TagChip key={t.id} tag={t} />)}
                      {gt.length > 3 && <span className="text-xs text-muted-foreground">+{gt.length - 3}</span>}
                    </span>
                    <span className="text-right text-xs text-muted-foreground md:text-left"><b className="text-base text-foreground">{g.stats.visits}</b> {tr("visits", "այց", "виз.")}</span>
                    <span className="hidden text-xs text-muted-foreground md:block">
                      {g.stats.lastVisit ? fmtDate(g.stats.lastVisit, lang, { day: "numeric", month: "short", year: "2-digit" }) : "—"}
                      {g.stats.totalSpendAmd > 0 && <span className="block">{fmtAmd(g.stats.totalSpendAmd, lang)}</span>}
                    </span>
                    <ChevronRight className="hidden size-4 text-muted-foreground md:block" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {pages > 1 && (
          <div className="mt-3 flex items-center justify-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => navigate({ to: ".", search: (prev) => ({ ...prev, page: page - 1 }) })}>{tr("Previous", "Նախորդ", "Назад")}</Button>
            <span className="text-sm text-muted-foreground">{page} / {pages}</span>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => navigate({ to: ".", search: (prev) => ({ ...prev, page: page + 1 }) })}>{tr("Next", "Հաջորդ", "Далее")}</Button>
          </div>
        )}
      </div>
      <GuestFormDialog open={adding} onOpenChange={setAdding} />
      <ImportGuestsDialog open={importing} onOpenChange={setImporting} />
    </div>
  );
}
