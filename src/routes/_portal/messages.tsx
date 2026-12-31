import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { CheckCheck, ChevronLeft, ChevronRight, Settings2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { ChannelIcon } from "@/components/app/Badges";
import { DateRangeField } from "@/components/app/DateRangeField";
import { messageDate, messagePage } from "@/lib/domain/message-list";
import { dateKey } from "@/lib/domain/time";
import { repo } from "@/lib/data";
import { guestsQuery, messagesQuery, settingsQuery } from "@/lib/data/queries";
import { guestName } from "@/lib/domain/guests";
import { CHANNELS, TEMPLATE_KINDS, type OutboxStatus } from "@/lib/domain/types";
import { fmtDate, fmtTime } from "@/lib/format";
import { leadLabel } from "@/lib/lead-time";
import { useI18n } from "@/lib/i18n";
import { CHANNEL_LABEL, OUTBOX_STATUS_LABEL, TEMPLATE_KIND_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_portal/messages")({
  validateSearch: z.object({ channel: z.string().optional(), kind: z.string().optional(), from: z.string().optional(), to: z.string().optional(), page: z.number().optional() }),
  head: () => ({
    meta: [
      { title: "Messages — Tabla" },
      { name: "description", content: "Confirmations and reminders sent by WhatsApp, SMS and email." },
      { property: "og:title", content: "Messages — Tabla" },
      { property: "og:description", content: "Guest confirmations and reminders." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(messagesQuery()), context.queryClient.ensureQueryData(guestsQuery()), context.queryClient.ensureQueryData(settingsQuery())]),
  component: Messages,
});

const STATUS_VARIANT: Record<OutboxStatus, "mint" | "muted" | "danger" | "info" | "default"> = {
  scheduled: "info",
  sent: "mint",
  delivered: "default",
  failed: "danger",
  skipped: "muted",
};

function Messages() {
  const { tr, tl, lang } = useI18n();
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: messages } = useSuspenseQuery(messagesQuery());
  const { data: guests } = useSuspenseQuery(guestsQuery());
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const [openId, setOpenId] = useState<string | null>(null);
  const byGuest = new Map(guests.map((g) => [g.id, g]));
  const n = settings.notifications;
  const { list, total, pages, page, start } = messagePage(messages, s);
  const from = messageDate(s.from);
  const to = messageDate(s.to);
  const today = dateKey(new Date());
  const replies = messages.filter((m) => m.reply);
  const confirmedRate = replies.length ? Math.round((replies.filter((m) => m.reply === "confirmed").length / replies.length) * 100) : 0;

  return (
    <div>
      <PageHeader
        eyebrow={tr("Confirmations & reminders", "Հաստատումներ և հիշեցումներ", "Подтверждения и напоминания")}
        title={tr("Messages", "Հաղորդագրություններ", "Сообщения")}
        description={tr("Guests book through your link or by phone. These channels only send confirmations and reminders — guests reply Confirm or Cancel.", "Հյուրերն ամրագրում են ձեր հղումով կամ զանգով։ Այս ալիքներով ուղարկվում են միայն հաստատումներ և հիշեցումներ, հյուրերը պատասխանում են՝ Հաստատել կամ Չեղարկել։", "Гости бронируют по вашей ссылке или по телефону. По этим каналам уходят только подтверждения и напоминания — гости отвечают «Подтвердить» или «Отменить».")}
        actions={<Button variant="outline" asChild><Link to="/settings" search={{ tab: "messages" }}><Settings2 />{tr("Message settings", "Կարգավորումներ", "Настройки сообщений")}</Link></Button>}
      />

      <div className="mb-5 grid gap-3 md:grid-cols-4">
        <div className="surface p-4 md:col-span-2">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{tr("Reminder timing", "Հիշեցման ժամանակը", "Когда напоминать")}</p>
          <p className="mt-1 font-display text-2xl">
            {leadLabel(n.reminderLeadMinutes, tr)}{n.secondReminderLeadMinutes ? ` + ${leadLabel(n.secondReminderLeadMinutes, tr)}` : ""} {tr("before", "առաջ", "до визита")}
          </p>
          <p className="text-xs text-muted-foreground">{tr("Chosen by your restaurant in Settings.", "Ընտրված է ձեր ռեստորանի կողմից Կարգավորումներում։", "Выбрано вашим рестораном в настройках.")}</p>
        </div>
        <div className="surface p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{tr("Confirmed by reply", "Հաստատել են պատասխանով", "Подтвердили ответом")}</p>
          <p className="mt-1 font-display text-2xl">{confirmedRate}%</p>
          <p className="text-xs text-muted-foreground">{tr(`of ${replies.length} replies`, `${replies.length} պատասխանից`, `из ${replies.length} ответов`)}</p>
        </div>
        <div className="surface p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{tr("Providers", "Մատակարարներ", "Провайдеры")}</p>
          <div className="mt-2 space-y-1">
            {CHANNELS.map((c) => (
              <p key={c} className="flex items-center gap-2 text-sm"><ChannelIcon channel={c} className="text-primary" />{tl(CHANNEL_LABEL[c])}
                <span className="ml-auto text-[11px] font-semibold text-warning-foreground">{repo().mode === "demo" ? tr("not connected", "միացված չէ", "не подключён") : n.channels[c] ? tr("on", "միացված", "вкл.") : tr("off", "անջատված", "выкл.")}</span>
              </p>
            ))}
          </div>
        </div>
      </div>

      <div className="surface p-3 sm:p-4">
        <div className="mb-3 grid gap-3 sm:flex sm:flex-wrap">
          <Select value={s.channel || "all"} onValueChange={(value) => navigate({ to: ".", search: (p) => ({ ...p, channel: value === "all" ? undefined : value, page: undefined }), resetScroll: false })}>
            <SelectTrigger className="sm:w-48" aria-label={tr("Channel", "Ալիք", "Канал")}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tr("All channels", "Բոլոր ալիքները", "Все каналы")}</SelectItem>
              {CHANNELS.map((c) => <SelectItem key={c} value={c}>{tl(CHANNEL_LABEL[c])}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={s.kind || "all"} onValueChange={(value) => navigate({ to: ".", search: (p) => ({ ...p, kind: value === "all" ? undefined : value, page: undefined }), resetScroll: false })}>
            <SelectTrigger className="sm:w-64" aria-label={tr("Message type", "Հաղորդագրության տեսակ", "Тип сообщения")}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tr("All types", "Բոլոր տեսակները", "Все типы")}</SelectItem>
              {TEMPLATE_KINDS.map((k) => <SelectItem key={k} value={k}>{tl(TEMPLATE_KIND_LABEL[k])}</SelectItem>)}
            </SelectContent>
          </Select>
          <DateRangeField label={tr("Date", "Ամսաթիվ", "Дата")} from={from ?? today} to={to ?? from ?? today} active={!!(from || to)} allowSingle onApply={(from, to) => navigate({ to: ".", search: (p) => ({ ...p, from, to, page: undefined }), resetScroll: false })} />
          {(from || to) && <Button variant="ghost" onClick={() => navigate({ to: ".", search: (p) => ({ ...p, from: undefined, to: undefined, page: undefined }), resetScroll: false })}>{tr("All dates", "Բոլոր ամսաթվերը", "Все даты")}</Button>}
        </div>
        {(from || to) && <p className="mb-3 text-sm text-muted-foreground">{from ? fmtDate(from, lang) : "—"} — {to ? fmtDate(to, lang) : "—"}</p>}
        {list.length === 0 ? (
          <EmptyState title={tr("No messages yet", "Հաղորդագրություններ դեռ չկան", "Сообщений пока нет")} />
        ) : (
          <ul className="divide-y" aria-label={tr("Message list", "Հաղորդագրությունների ցանկ", "Список сообщений")}>
            {list.map((m) => {
              const g = byGuest.get(m.guestId);
              const open = openId === m.id;
              return (
                <li key={m.id}>
                  <button onClick={() => setOpenId(open ? null : m.id)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-2 py-3 text-left hover:bg-accent/60 md:grid-cols-[9rem_minmax(0,1fr)_11rem_7rem_7rem]">
                    <span className="text-sm font-semibold tabular-nums">{fmtDate(m.sendAt, lang, { day: "numeric", month: "short" })} · {fmtTime(m.sendAt)}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold md:font-normal">{g ? guestName(g) : "—"}</span>
                      <span className={cn("block text-xs text-muted-foreground", open ? "whitespace-pre-wrap" : "truncate")}>{m.body}</span>
                    </span>
                    <span className="hidden items-center gap-2 text-sm md:flex"><ChannelIcon channel={m.channel} className="text-primary" />{tl(TEMPLATE_KIND_LABEL[m.kind])}</span>
                    <span className="hidden md:block"><Badge variant={STATUS_VARIANT[m.status]}>{tl(OUTBOX_STATUS_LABEL[m.status])}</Badge></span>
                    <span className="text-xs font-semibold">
                      {m.reply === "confirmed" && <span className="inline-flex items-center gap-1 text-success"><CheckCheck className="size-4" />{tr("Confirmed", "Հաստատել է", "Подтвердил")}</span>}
                      {m.reply === "cancelled" && <span className="inline-flex items-center gap-1 text-destructive"><XCircle className="size-4" />{tr("Cancelled", "Չեղարկել է", "Отменил")}</span>}
                    </span>
                  </button>
                  {open && repo().mode === "demo" && guestLink(m.body) && (
                    <a href={guestLink(m.body) ?? undefined} target="_blank" rel="noreferrer" className="mb-3 ml-2 inline-flex text-xs font-semibold text-primary hover:underline">
                      {m.kind === "review" ? tr("Open the guest's review page", "Բացել հյուրի կարծիքի էջը", "Открыть страницу отзыва гостя") : tr("Open the guest's booking page", "Բացել հյուրի ամրագրման էջը", "Открыть страницу брони гостя")}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {total > 0 && <div className="mt-4 space-y-3 border-t pt-4">
          <p className="text-sm text-muted-foreground" aria-live="polite">{tr(`${start + 1}–${start + list.length} of ${total} messages`, `${start + 1}–${start + list.length}՝ ${total} հաղորդագրությունից`, `${start + 1}–${start + list.length} из ${total} сообщений`)}</p>
          {pages > 1 && <nav className="flex flex-wrap items-center justify-center gap-2" aria-label={tr("Pages", "Էջեր", "Страницы")}>
            <Button size="icon-sm" variant="outline" className="size-9 text-muted-foreground" aria-label={tr("Previous", "Նախորդ", "Назад")} disabled={page === 1} onClick={() => navigate({ to: ".", search: (p) => ({ ...p, page: page - 1 }), resetScroll: false })}><ChevronLeft /></Button>
            {Array.from({ length: Math.min(3, pages) }, (_, i) => Math.max(1, Math.min(page - 1, pages - 2)) + i).map((n) => <Button key={n} size="icon-sm" variant={n === page ? "solid" : "outline"} className={cn("size-9 text-sm font-medium", n !== page && "text-muted-foreground")} aria-label={tr(`Page ${n}`, `Էջ ${n}`, `Страница ${n}`)} aria-current={n === page ? "page" : undefined} onClick={() => navigate({ to: ".", search: (p) => ({ ...p, page: n }), resetScroll: false })}>{n}</Button>)}
            <Button size="icon-sm" variant="outline" className="size-9 text-muted-foreground" aria-label={tr("Next", "Հաջորդ", "Вперёд")} disabled={page === pages} onClick={() => navigate({ to: ".", search: (p) => ({ ...p, page: page + 1 }), resetScroll: false })}><ChevronRight /></Button>
          </nav>}
        </div>}
      </div>
    </div>
  );
}

/** Demo: the review or manage link inside a message, so you can try what the guest sees. */
function guestLink(body: string): string | null {
  const m = /https?:\/\/\S+\/(?:r|m)\/[a-z0-9]+/i.exec(body);
  return m ? m[0] : null;
}

