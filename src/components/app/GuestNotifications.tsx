import { TranslatedFields } from "@/components/app/TranslatedFields";
import { useEffect, useState } from "react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Bell, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link } from "@tanstack/react-router";
import { repo } from "@/lib/data";
import { guestNotificationsQuery, guestsQuery, reservationsQuery, restaurantQuery, settingsQuery, useWrite } from "@/lib/data/queries";
import type { GuestNotification, GuestNotificationInput, NotificationTrigger } from "@/lib/domain/types";
import { NOTIFICATION_TRIGGERS, guestNotificationAudience, normalizeGuestNotification, occasionNotification } from "@/lib/domain/guest-notifications";
import { guestName } from "@/lib/domain/guests";
import { addDays, dateKey } from "@/lib/domain/time";
import { renderTemplate } from "@/lib/domain/templates";
import { useI18n, type Tri } from "@/lib/i18n";
import { CHANNEL_LABEL } from "@/lib/labels";
import { confirmDialog } from "./ConfirmHost";

const TRIGGER: Record<NotificationTrigger, Tri> = {
  before_booking: ["Before a booking", "Ամրագրումից առաջ", "До бронирования"],
  after_visit: ["After a completed visit", "Ավարտված այցից հետո", "После завершённого визита"],
  birthday: ["Birthday", "Ծննդյան օր", "День рождения"],
  anniversary: ["Anniversary", "Տարեդարձ", "Годовщина"],
  winback: ["No visit for a while", "Երկար ժամանակ չի այցելել", "Давно не был"],
};
const EMPTY: GuestNotificationInput = { name: "", trigger: "before_booking", offset: 1440, sendTime: "10:00", channel: "preferred", body: { am: "", en: "", ru: "" }, enabled: true, requireConsent: false };

export function GuestNotifications({ adding, onAddingChange }: { adding: boolean; onAddingChange: (v: boolean) => void }) {
  const { tr, tl, pick, lang } = useI18n();
  const { data: rules } = useSuspenseQuery(guestNotificationsQuery());
  const { data: guests } = useSuspenseQuery(guestsQuery());
  const { data: restaurant } = useSuspenseQuery(restaurantQuery());
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const today = dateKey(new Date());
  const { data: reservations = [] } = useQuery(reservationsQuery(addDays(today, -367), addDays(today, 367)));
  const [editing, setEditing] = useState<GuestNotification | null>(null);
  const [form, setForm] = useState<GuestNotificationInput>(EMPTY);
  const [unit, setUnit] = useState<"minutes" | "hours" | "days">("hours");
  const open = adding || editing !== null;
  useEffect(() => {
    if (open) { setForm(editing ? { ...editing, body: { ...editing.body } } : { ...EMPTY, body: { ...EMPTY.body } }); setUnit(editing && !occasionNotification(editing.trigger) && editing.offset % 60 !== 0 ? "minutes" : "hours"); }
  }, [open, editing]);
  const close = () => { onAddingChange(false); setEditing(null); };
  const save = useWrite(({ input, id }: { input: GuestNotificationInput; id?: string }) => repo().saveGuestNotification(input, id), tr("Notification saved", "Ծանուցումը պահպանված է", "Уведомление сохранено"));
  const remove = useWrite((id: string) => repo().deleteGuestNotification(id), tr("Notification removed", "Ծանուցումը հեռացված է", "Уведомление удалено"));
  const toggle = useWrite((rule: GuestNotification) => repo().saveGuestNotification({ ...rule, enabled: !rule.enabled }, rule.id));
  const occasion = occasionNotification(form.trigger);
  const factor = occasion || unit === "minutes" ? 1 : unit === "hours" ? 60 : 1440;
  let valid = true;
  try { normalizeGuestNotification(form); } catch { valid = false; }
  const timing = (rule: GuestNotification) => occasionNotification(rule.trigger)
    ? tr(`${rule.offset} days ${rule.trigger === "winback" ? "without a visit" : "before"} · ${rule.sendTime}`, `${rule.offset} օր ${rule.trigger === "winback" ? "առանց այցի" : "առաջ"} · ${rule.sendTime}`, `${rule.offset} дн. ${rule.trigger === "winback" ? "без визита" : "до события"} · ${rule.sendTime}`)
    : tr(`${rule.offset % 60 === 0 ? `${rule.offset / 60} ${rule.offset === 60 ? "hour" : "hours"}` : `${rule.offset} ${rule.offset === 1 ? "minute" : "minutes"}`} ${rule.trigger === "before_booking" ? "before the booking" : "after the visit ends"}`, `${rule.offset} րոպե ${rule.trigger === "before_booking" ? "ամրագրումից առաջ" : "այցի ավարտից հետո"}`, `${rule.offset} мин. ${rule.trigger === "before_booking" ? "до брони" : "после окончания визита"}`);
  const sampleVars = { name: tr("Guest", "Հյուր", "Гость"), restaurant: pick(restaurant.name), date: tr("booking date", "ամրագրման օրը", "дата брони"), time: "19:00", party: 2, link: `/b/${restaurant.slug}` };
  return <>
    <div className="mb-4">
      <h2 className="text-2xl">{tr("Your guest notifications", "Ձեր հյուրերի ծանուցումները", "Ваши уведомления гостям")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{tr("Create notifications for guests", "Ստեղծեք ծանուցումներ հյուրերի համար", "Создавайте уведомления для гостей")}</p>
    </div>
    {!rules.length && <div className="surface mb-6 flex items-center gap-3 p-5"><Bell className="size-6 shrink-0 text-primary" /><p className="text-sm text-muted-foreground">{tr("No custom notifications yet. Choose Add notification to create your first one.", "Ծանուցումներ դեռ չկան։ Ընտրեք «Ավելացնել ծանուցում»։", "Своих уведомлений пока нет. Нажмите «Добавить уведомление».")}</p></div>}
    <div className="mb-7 grid gap-4 xl:grid-cols-2">{rules.map((rule) => {
      const candidates = guestNotificationAudience(rule, guests, reservations, new Date(), restaurant.timezone, settings.notifications.channels);
      const sample = candidates[0];
      const preview = renderTemplate(pick(rule.body), sample ? { ...sampleVars, name: sample.guest.firstName, date: sample.reservation ? new Intl.DateTimeFormat(lang === "am" ? "hy" : lang, { timeZone: restaurant.timezone, month: "short", day: "numeric" }).format(new Date(sample.reservation.start)) : "", time: sample.reservation ? new Intl.DateTimeFormat("en-GB", { timeZone: restaurant.timezone, hour: "2-digit", minute: "2-digit" }).format(new Date(sample.reservation.start)) : "", party: sample.reservation?.partySize ?? "", link: sample.reservation ? `/m/${sample.reservation.manageToken}` : `/b/${restaurant.slug}` } : sampleVars);
      return <section key={rule.id} className="surface space-y-3 p-5" aria-label={rule.name}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2"><div className="min-w-0"><h3 className="break-words text-xl">{rule.name}</h3><p className="mt-1 text-xs font-semibold text-primary">{tl(TRIGGER[rule.trigger])} · {rule.channel === "preferred" ? tr("Guest's preferred channel", "Հյուրի նախընտրած ալիք", "Канал гостя") : tl(CHANNEL_LABEL[rule.channel])}</p></div><Switch aria-label={tr(`Enable ${rule.name}`, `Միացնել ${rule.name}`, `Включить ${rule.name}`)} checked={rule.enabled} disabled={toggle.isPending} onCheckedChange={() => toggle.mutate(rule)} /></div>
        <p className="text-sm text-muted-foreground">{timing(rule)}</p>
        <p className="whitespace-pre-wrap break-words rounded-2xl bg-secondary/70 p-3 text-sm">{preview}</p>
        {(rule.requireConsent || occasionNotification(rule.trigger)) && <p className="text-xs text-muted-foreground">{tr("Only guests who agreed to receive offers", "Միայն առաջարկներ ստանալու համաձայնություն տված հյուրերին", "Только гостям, согласившимся на рассылку")}</p>}
        <p className="text-sm font-semibold">{rule.enabled ? tr(`Today: ${candidates.length} eligible messages`, `Այսօր՝ ${candidates.length} համապատասխան հաղորդագրություն`, `Сегодня: ${candidates.length} подходящих сообщений`) : tr("Paused", "Դադարեցված է", "Приостановлено")}</p>
        <ul className="space-y-1 text-xs text-muted-foreground">{candidates.slice(0, 4).map((c) => <li key={`${c.guest.id}-${c.eventKey}`}><Link to="/guests/$guestId" params={{ guestId: c.guest.id }} className="font-semibold hover:text-primary hover:underline">{guestName(c.guest)}</Link> · {c.time} · {tl(CHANNEL_LABEL[c.channel])}</li>)}</ul>
        <div className="flex justify-end gap-2"><Button size="sm" variant="ghost" onClick={() => setEditing(rule)}><Pencil />{tr("Edit notification", "Խմբագրել ծանուցումը", "Изменить уведомление")}</Button><Button size="icon-sm" variant="ghost" disabled={remove.isPending} aria-label={tr(`Delete ${rule.name}`, `Հեռացնել ${rule.name}`, `Удалить ${rule.name}`)} onClick={async () => { if (await confirmDialog({ title: tr(`Delete ${rule.name}?`, `Հեռացնե՞լ ${rule.name}։`, `Удалить ${rule.name}?`), description: tr("This removes the notification rule, not guest profiles or bookings.", "Կհեռացվի միայն ծանուցման կանոնը, ոչ թե հյուրերը կամ ամրագրումները։", "Удалится только правило, не профили гостей или брони."), danger: true })) remove.mutate(rule.id); }}><Trash2 /></Button></div>
      </section>;
    })}</div>
    <Dialog open={open} onOpenChange={(v) => { if (!v) close(); }}><DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>{editing ? tr("Edit notification", "Խմբագրել ծանուցումը", "Изменить уведомление") : tr("Add notification", "Ավելացնել ծանուցում", "Добавить уведомление")}</DialogTitle><DialogDescription>{tr("Choose when it should happen and write what your guest receives. Saving does not send a message in demo mode.", "Ընտրեք ժամանակը և գրեք հյուրի հաղորդագրությունը։ Դեմո ռեժիմում պահպանումը հաղորդագրություն չի ուղարկում։", "Выберите время и напишите текст для гостя. В демо сохранение не отправляет сообщения.")}</DialogDescription></DialogHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Label htmlFor="notification-name">{tr("Notification name", "Ծանուցման անուն", "Название уведомления")}</Label><Input id="notification-name" maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <div><Label htmlFor="notification-trigger">{tr("When to send", "Երբ ուղարկել", "Когда отправлять")}</Label><Select value={form.trigger} onValueChange={(v) => { const trigger = v as NotificationTrigger; setForm({ ...form, trigger, offset: occasionNotification(trigger) ? (trigger === "winback" ? 60 : 0) : 1440, requireConsent: occasionNotification(trigger) }); setUnit("hours"); }}><SelectTrigger id="notification-trigger"><SelectValue /></SelectTrigger><SelectContent>{NOTIFICATION_TRIGGERS.map((t) => <SelectItem key={t} value={t}>{tl(TRIGGER[t])}</SelectItem>)}</SelectContent></Select></div>
        <div><Label htmlFor="notification-channel">{tr("Send via", "Ուղարկել միջոցով", "Отправлять через")}</Label><Select value={form.channel} onValueChange={(v) => setForm({ ...form, channel: v as GuestNotificationInput["channel"] })}><SelectTrigger id="notification-channel"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="preferred">{tr("Guest's preferred channel", "Հյուրի նախընտրած ալիք", "Канал гостя")}</SelectItem>{(["whatsapp", "sms", "email"] as const).map((c) => <SelectItem key={c} value={c}>{tl(CHANNEL_LABEL[c])}</SelectItem>)}</SelectContent></Select></div>
        <div><Label htmlFor="notification-offset">{occasion ? form.trigger === "winback" ? tr("Days without a visit", "Օրեր առանց այցի", "Дней без визита") : tr("Days before occasion", "Օրեր առիթից առաջ", "Дней до события") : tr("Time before / after", "Ժամանակ առաջ / հետո", "Время до / после")}</Label><div className="flex gap-2"><Input id="notification-offset" type="number" min={0} max={occasion ? 365 : 365 * 1440 / factor} step={1} value={form.offset / factor} onChange={(e) => setForm({ ...form, offset: Number(e.target.value) * factor })} />{!occasion && <Select value={unit} onValueChange={(v) => { const next = v as typeof unit; const nextFactor = next === "minutes" ? 1 : next === "hours" ? 60 : 1440; setForm({ ...form, offset: (form.offset / factor) * nextFactor }); setUnit(next); }}><SelectTrigger aria-label={tr("Time unit", "Ժամանակի միավոր", "Единица времени")} className="w-28 shrink-0"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="minutes">{tr("Minutes", "Րոպե", "Минуты")}</SelectItem><SelectItem value="hours">{tr("Hours", "Ժամ", "Часы")}</SelectItem><SelectItem value="days">{tr("Days", "Օր", "Дни")}</SelectItem></SelectContent></Select>}</div></div>
        {occasion && <div><Label htmlFor="notification-time">{tr("Send at (restaurant time)", "Ուղարկել ժամը (ռեստորանի ժամով)", "Отправлять в (время ресторана)")}</Label><Input id="notification-time" type="time" value={form.sendTime} onChange={(e) => setForm({ ...form, sendTime: e.target.value })} /></div>}
        <p className="text-xs text-muted-foreground sm:col-span-2">{form.trigger === "winback" ? tr("Guests with 2+ visits, no upcoming booking, and the chosen number of days since their last visit. Once per absence.", "2+ այցով հյուրեր՝ առանց հաջորդ ամրագրման, վերջին այցից ընտրված օրերի քանակով։ Մեկ անգամ յուրաքանչյուր բացակայության ընթացքում։", "Гости с 2+ визитами, без предстоящей брони, через указанное число дней после последнего визита. Один раз за период отсутствия.") : tr("Cancelled and no-show bookings do not receive these messages. Set 0 days for an occasion greeting on the day itself.", "Չեղարկված և չներկայացած հյուրերի ամրագրումներին չի ուղարկվում։ Նույն օրը շնորհավորելու համար նշեք 0 օր։", "Отменённые брони и неявки не получают эти сообщения. Укажите 0 дней для поздравления в день события.")}</p>
        <div className="sm:col-span-2"><TranslatedFields key={editing?.id ?? String(adding)} id="notification-body" label={tr("Message", "Հաղորդագրություն", "Сообщение")} value={form.body} onChange={(body) => setForm((current) => ({ ...current, body }))} multiline rows={2} maxLength={1000} /></div>
        <p className="text-xs text-muted-foreground sm:col-span-2">{tr("Write in at least one language; missing translations use that text. Personalize with {name}, {restaurant}, {link}.", "Գրեք գոնե մեկ լեզվով։ Մյուսներում օգտագործվում է նույն տեքստը։ Անհատականացրեք՝ {name}, {restaurant}, {link}։", "Напишите хотя бы на одном языке; для остальных используется этот текст. Персонализация: {name}, {restaurant}, {link}.")}{!occasion && " {date}, {time}, {party}"}</p>
        <label className="flex items-center justify-between gap-2 rounded-2xl bg-secondary p-3 text-sm sm:col-span-2"><span>{tr("Only guests who agreed to receive offers", "Միայն առաջարկներ ստանալուն համաձայն հյուրերին", "Только согласившимся на рассылку")}</span><Switch checked={occasion || form.requireConsent} disabled={occasion} onCheckedChange={(v) => setForm({ ...form, requireConsent: v })} /></label>
        <div className="rounded-2xl bg-secondary/70 p-3 text-sm sm:col-span-2"><p className="mb-1 font-semibold">{tr("Message preview", "Հաղորդագրության օրինակ", "Предпросмотр сообщения")}</p><p className="whitespace-pre-wrap break-words">{renderTemplate(pick(form.body), sampleVars) || tr("Your message appears here", "Այստեղ կերևա ձեր տեքստը", "Здесь появится ваш текст")}</p></div>
      </div>
      <DialogFooter><Button variant="ghost" onClick={close}>{tr("Cancel", "Չեղարկել", "Отмена")}</Button><Button variant="solid" disabled={!valid || save.isPending} onClick={() => save.mutate({ input: form, ...(editing ? { id: editing.id } : {}) }, { onSuccess: close })}>{tr("Save notification", "Պահպանել ծանուցումը", "Сохранить уведомление")}</Button></DialogFooter>
    </DialogContent></Dialog>
  </>;
}