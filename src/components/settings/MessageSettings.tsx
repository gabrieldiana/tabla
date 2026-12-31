import { TranslatedFields } from "@/components/app/TranslatedFields";
import { useEffect, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { BellRing, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChannelIcon } from "@/components/app/Badges";
import { repo } from "@/lib/data";
import { restaurantQuery, settingsQuery, useWrite } from "@/lib/data/queries";
import { renderTemplate } from "@/lib/domain/templates";
import { CHANNELS, TEMPLATE_KINDS, type MessageTemplate, type NotificationSettings, type TemplateKind } from "@/lib/domain/types";
import { leadLabel } from "@/lib/lead-time";
import { useI18n } from "@/lib/i18n";
import { CHANNEL_LABEL, TEMPLATE_KIND_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

const PRESETS = [60, 120, 180, 360, 720, 1440, 2880];

export function MessageSettings() {
  const { tr, tl, lang, pick } = useI18n();
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const { data: restaurant } = useSuspenseQuery(restaurantQuery());
  const [n, setN] = useState<NotificationSettings>(settings.notifications);
  const [templates, setTemplates] = useState<MessageTemplate[]>(settings.templates);
  const [kind, setKind] = useState<TemplateKind>("reminder");
  const [customHours, setCustomHours] = useState("");
  useEffect(() => { setN(settings.notifications); setTemplates(settings.templates); }, [settings]);
  const dirty = JSON.stringify(n) !== JSON.stringify(settings.notifications) || JSON.stringify(templates) !== JSON.stringify(settings.templates);
  const save = useWrite(() => repo().updateSettings({ notifications: n, templates }), tr("Message settings saved", "Պահպանված է", "Настройки сохранены"));
  const tpl = templates.find((t) => t.kind === kind) ?? { kind, body: { am: "", en: "", ru: "" } };
  const custom = !PRESETS.includes(n.reminderLeadMinutes);

  return (
    <div className="space-y-5">
      <div className="flex justify-end"><Button variant="solid" disabled={!dirty || save.isPending} onClick={() => save.mutate(undefined)}><Save />{tr("Save", "Պահպանել", "Сохранить")}</Button></div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="surface space-y-4 p-5">
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-mint text-primary"><BellRing className="size-5" /></span>
            <div>
              <h2 className="text-xl">{tr("When to remind guests", "Երբ հիշեցնել հյուրերին", "Когда напоминать гостям")}</h2>
              <p className="text-sm text-muted-foreground">{tr("Your restaurant decides — not a fixed 24 hours.", "Որոշում է ձեր ռեստորանը՝ ոչ թե ֆիքսված 24 ժամ։", "Решает ваш ресторан — не фиксированные 24 часа.")}</p>
            </div>
          </div>
          <div>
            <Label className="mb-2 block">{tr("Reminder", "Հիշեցում", "Напоминание")}</Label>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((m) => (
                <button key={m} onClick={() => setN({ ...n, reminderLeadMinutes: m })} className={cn("rounded-full border px-3 py-1.5 text-sm font-semibold", n.reminderLeadMinutes === m ? "border-primary bg-primary text-primary-foreground" : "hover:bg-secondary")}>{leadLabel(m, tr)}</button>
              ))}
              <span className={cn("flex items-center gap-1.5 rounded-full border px-2 py-0.5", custom && "border-primary")}>
                <Input aria-label={tr("Custom hours", "Այլ ժամ", "Свои часы")} className="h-7 w-16 border-0 px-1 shadow-none" type="number" min={1} max={168} placeholder={custom ? String(n.reminderLeadMinutes / 60) : "…"} value={customHours} onChange={(e) => { setCustomHours(e.target.value); const h = Number(e.target.value); if (h >= 1 && h <= 168) setN({ ...n, reminderLeadMinutes: Math.round(h * 60) }); }} />
                <span className="text-xs text-muted-foreground">{tr("hours", "ժամ", "ч")}</span>
              </span>
            </div>
          </div>
          <div>
            <Label htmlFor="second" className="mb-2 block">{tr("Second reminder", "Երկրորդ հիշեցում", "Второе напоминание")}</Label>
            <Select value={String(n.secondReminderLeadMinutes ?? "off")} onValueChange={(v) => setN({ ...n, secondReminderLeadMinutes: v === "off" ? null : Number(v) })}>
              <SelectTrigger id="second" className="sm:w-64"><SelectValue /></SelectTrigger>
              <SelectContent className="rounded-2xl">
                <SelectItem value="off">{tr("Off", "Անջատված", "Выключено")}</SelectItem>
                {[30, 60, 120, 180].map((m) => <SelectItem key={m} value={String(m)}>{leadLabel(m, tr)} {tr("before", "առաջ", "до")}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <p className="rounded-2xl bg-secondary/70 px-3 py-2 text-sm">
            {tr("Guests get a reminder", "Հյուրերը հիշեցում են ստանում", "Гости получают напоминание")} <b>{leadLabel(n.reminderLeadMinutes, tr)}</b>{n.secondReminderLeadMinutes ? <> {tr("and", "և", "и")} <b>{leadLabel(n.secondReminderLeadMinutes, tr)}</b></> : null} {tr("before their visit. Bookings made later than that skip the reminder.", "այցից առաջ։ Ավելի ուշ արված ամրագրումները հիշեցում չեն ստանում։", "до визита. Если бронь сделана позже, напоминание пропускается.")}
          </p>
          <label className="flex items-center justify-between gap-3 text-sm"><span>{tr("Send a confirmation right after booking", "Ուղարկել հաստատում ամրագրումից անմիջապես հետո", "Отправлять подтверждение сразу после брони")}</span><Switch checked={n.sendConfirmation} onCheckedChange={(v) => setN({ ...n, sendConfirmation: v })} /></label>
          <label className="flex items-center justify-between gap-3 text-sm"><span>{tr("Ask the guest to tap Confirm in the reminder", "Խնդրել հյուրին սեղմել «Հաստատել» հիշեցման մեջ", "Просить гостя нажать «Подтвердить» в напоминании")}</span><Switch checked={n.askToConfirm} onCheckedChange={(v) => setN({ ...n, askToConfirm: v })} /></label>
        </section>

        <section className="surface space-y-3 p-5">
          <h2 className="text-xl">{tr("Channels", "Ալիքներ", "Каналы")}</h2>
          <p className="text-sm text-muted-foreground">{tr("Guests choose one when they book.\n\n", "Հյուրն ընտրում է մեկը ամրագրելիս։\n\n", "Гость выбирает канал при брони.\n\n")}</p>
          {CHANNELS.map((c) => (
            <label key={c} className="flex items-center gap-3 rounded-2xl border px-4 py-3">
              <ChannelIcon channel={c} className="size-5 text-primary" />
              <span className="flex-1">
                <span className="block text-sm font-semibold">{tl(CHANNEL_LABEL[c])}</span>
                <span className="block text-xs text-warning-foreground">{repo().mode === "demo" ? tr("Provider not connected — messages are only logged", "Մատակարարը միացված չէ — հաղորդագրությունները միայն գրանցվում են", "Провайдер не подключён — сообщения только записываются") : ""}{c === "sms" ? ` · ${tr("Armenian numbers only", "միայն հայկական համարներ", "только армянские номера")}` : ""}</span>
              </span>
              <Switch checked={n.channels[c]} onCheckedChange={(v) => setN({ ...n, channels: { ...n.channels, [c]: v } })} />
            </label>
          ))}
        </section>

        <section className="surface space-y-3 p-5 lg:col-span-2">
          <div className="grid gap-2 sm:flex sm:items-center sm:justify-between">
            <h2 className="text-xl">{tr("Message texts", "Հաղորդագրությունների տեքստեր", "Тексты сообщений")}</h2>
            <Select value={kind} onValueChange={(v) => setKind(v as TemplateKind)}>
              <SelectTrigger className="sm:w-64" aria-label={tr("Message type", "Տեսակ", "Тип")}><SelectValue /></SelectTrigger>
              <SelectContent className="rounded-2xl">{TEMPLATE_KINDS.map((k) => <SelectItem key={k} value={k}>{tl(TEMPLATE_KIND_LABEL[k])}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <p className="text-xs text-muted-foreground">{tr("Placeholders", "Փոփոխականներ", "Подстановки")}: <code>{"{name} {restaurant} {date} {time} {party} {link}"}</code> · {tr("each guest gets the text in their language", "յուրաքանչյուր հյուր ստանում է իր լեզվով", "каждый гость получает текст на своём языке")}</p>
          <TranslatedFields key={kind} id="tpl" label={tr("Message", "Հաղորդագրություն", "Сообщение")} value={tpl.body} multiline rows={5} columns maxLength={5000} onChange={(body) => setTemplates((ts) => { const next = { kind, body }; return ts.some((t) => t.kind === kind) ? ts.map((t) => t.kind === kind ? next : t) : [...ts, next]; })} />
          <div className="rounded-2xl bg-primary-deep p-3 text-sm text-primary-foreground">
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-primary-foreground/75">{tr("Preview", "Նախադիտում", "Предпросмотр")}</p>
            {renderTemplate(tpl.body[lang], { name: "Armen", restaurant: pick(restaurant.name), date: tr("14 May", "մայիսի 14", "14 мая"), time: "20:00", party: 4, link: `tabla.am/m/…` })}
          </div>
        </section>
      </div>
    </div>
  );
}
