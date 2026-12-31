import { VisitRecommendations } from "./VisitRecommendations";
import { useEffect, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { repo } from "@/lib/data";
import { settingsQuery, useWrite } from "@/lib/data/queries";
import type { BookingSettings } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";

export function BookingRulesSettings() {
  const { tr } = useI18n();
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const [b, setB] = useState<BookingSettings>(settings.booking);
  useEffect(() => setB(settings.booking), [settings.booking]);
  const dirty = JSON.stringify(b) !== JSON.stringify(settings.booking);
  const save = useWrite((x: BookingSettings) => repo().updateSettings({ booking: x }), tr("Booking rules saved", "Կանոնները պահպանված են", "Правила сохранены"));
  const num = (k: keyof BookingSettings) => (e: React.ChangeEvent<HTMLInputElement>) => setB({ ...b, [k]: Math.max(0, Number(e.target.value)) });

  return (
    <div className="space-y-5">
      <div className="flex justify-end"><Button variant="solid" disabled={!dirty || save.isPending} onClick={() => save.mutate(b)}><Save />{tr("Save", "Պահպանել", "Сохранить")}</Button></div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="surface space-y-4 p-5">
          <h2 className="text-xl">{tr("Online booking", "Առցանց ամրագրում", "Онлайн-бронирование")}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label htmlFor="b-max">{tr("Largest party online", "Առավելագույն խումբ առցանց", "Макс. компания онлайн")}</Label><Input id="b-max" type="number" min={1} value={b.maxPartyOnline} onChange={num("maxPartyOnline")} /><p className="mt-1 text-xs text-muted-foreground">{tr("Bigger groups are asked to call.", "Մեծ խմբերին խնդրում ենք զանգահարել։", "Большим компаниям предлагаем позвонить.")}</p></div>
            <div><Label htmlFor="b-notice">{tr("Book at least (min ahead)", "Ամրագրել առնվազն (րոպե առաջ)", "Бронь минимум за (мин)")}</Label><Input id="b-notice" type="number" min={0} step={15} value={b.minNoticeMinutes} onChange={num("minNoticeMinutes")} /></div>
            <div><Label htmlFor="b-window">{tr("Open for booking (days ahead)", "Ամրագրումը բաց է (օր առաջ)", "Бронь открыта (дней вперёд)")}</Label><Input id="b-window" type="number" min={1} value={b.bookingWindowDays} onChange={num("bookingWindowDays")} /></div>
            <div><Label htmlFor="b-turn">{tr("Default table time (min)", "Սեղանի ժամանակը ըստ կանոնի (ր)", "Время стола по умолчанию (мин)")}</Label><Input id="b-turn" type="number" min={15} step={15} value={b.defaultTurnMinutes} onChange={num("defaultTurnMinutes")} /></div>
          </div>
        </section>

        <section className="surface space-y-3 p-5">
          <h2 className="text-xl">{tr("How long a table is held", "Որքան է պահվում սեղանը", "Сколько держим стол")}</h2>
          <p className="text-sm text-muted-foreground">{tr("e.g. a table for 2 is blocked for 1.5 hours, a table for 6 for 2.5 hours.", "օր․՝ 2 անձի սեղանը զբաղված է 1,5 ժամ, 6 անձինը՝ 2,5 ժամ։", "Например, стол на 2 занят 1,5 часа, на 6 — 2,5 часа.")}</p>
          <ul className="space-y-2">
            {b.turnTimes.map((t, i) => (
              <li key={i} className="grid grid-cols-[4.5rem_auto_4.5rem_minmax(0,1fr)_auto] items-center gap-2 text-sm">
                <Input aria-label={tr("From guests", "Սկսած", "От гостей")} type="number" min={1} value={t.minParty} onChange={(e) => setB({ ...b, turnTimes: b.turnTimes.map((x, j) => (j === i ? { ...x, minParty: Number(e.target.value) } : x)) })} />
                <span className="text-muted-foreground">–</span>
                <Input aria-label={tr("To guests", "Մինչև", "До гостей")} type="number" min={1} value={t.maxParty} onChange={(e) => setB({ ...b, turnTimes: b.turnTimes.map((x, j) => (j === i ? { ...x, maxParty: Number(e.target.value) } : x)) })} />
                <span className="flex items-center gap-2"><Input aria-label={tr("Minutes", "Րոպե", "Минут")} type="number" min={15} step={15} value={t.minutes} onChange={(e) => setB({ ...b, turnTimes: b.turnTimes.map((x, j) => (j === i ? { ...x, minutes: Number(e.target.value) } : x)) })} />{tr("min", "ր", "мин")}</span>
                <Button size="icon-xs" variant="ghost" aria-label={tr("Remove", "Հեռացնել", "Удалить")} onClick={() => setB({ ...b, turnTimes: b.turnTimes.filter((_, j) => j !== i) })}><Trash2 /></Button>
              </li>
            ))}
          </ul>
          <Button variant="ghost" size="sm" onClick={() => { const last = b.turnTimes[b.turnTimes.length - 1]; setB({ ...b, turnTimes: [...b.turnTimes, { minParty: (last?.maxParty ?? 0) + 1, maxParty: (last?.maxParty ?? 0) + 4, minutes: 180 }] }); }}><Plus />{tr("Add rule", "Ավելացնել կանոն", "Добавить правило")}</Button>
        </section>

        <section className="surface space-y-3 p-5"><h2 className="text-xl">{tr('High no-show risk','Չներկայանալու բարձր ռիսկ','Высокий риск неявки')}</h2><Label htmlFor="high-risk-action">{tr('Action for high-risk bookings','Գործողություն բարձր ռիսկի դեպքում','Действие для броней высокого риска')}</Label><Select value={b.highRiskAction??'off'} onValueChange={v=>setB({...b,highRiskAction:v==='reminder'?'reminder':v==='reconfirm'?'reconfirm':v==='deposit'?'deposit':'off'})}><SelectTrigger id="high-risk-action"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="off">{tr('Off','Անջատված','Выключено')}</SelectItem><SelectItem value="reminder">{tr('Extra reminder','Լրացուցիչ հիշեցում','Дополнительное напоминание')}</SelectItem><SelectItem value="reconfirm">{tr('Request reconfirmation','Խնդրել վերահաստատում','Запросить повторное подтверждение')}</SelectItem><SelectItem value="deposit" disabled>{tr('Deposit — connect payments first','Կանխավճար՝ նախ միացրեք վճարումները','Депозит — сначала подключите оплату')}</SelectItem></SelectContent></Select><p className="text-xs text-muted-foreground">{tr('Only high-risk bookings. Ordinary guests do not reconfirm. Messages stay queued until providers are connected; no automatic cancellations.','Միայն բարձր ռիսկի համար։ Սովորական հյուրերը չեն վերահաստատում։ Հաղորդագրությունները սպասում են մատակարարին․ ինքնաշխատ չեղարկում չկա։','Только высокий риск. Обычные гости не подтверждают повторно. Сообщения ждут подключения; автоматической отмены нет.')}</p><Label htmlFor="guests-per-waiter">{tr('Guests per waiter in a two-hour window','Հյուրեր մեկ մատուցողի համար երկու ժամում','Гостей на официанта за два часа')}</Label><Input id="guests-per-waiter" type="number" min={1} max={100} value={b.guestsPerWaiter??20} onChange={num('guestsPerWaiter')}/></section>
        <section className="surface space-y-4 p-5"><h2 className="text-xl">{tr("Online events","Առցանց միջոցառումներ","Онлайн-мероприятия")}</h2><Label htmlFor="event-policy">{tr("Confirmation rule","Հաստատման կանոն","Правило подтверждения")}</Label><Select value={b.eventConfirmation??"manual"} onValueChange={v=>setB({...b,eventConfirmation:v==='auto'?'auto':v==='party_size'?'party_size':'manual'})}><SelectTrigger id="event-policy"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="manual">{tr("Manual confirmation","Ձեռքով հաստատում","Ручное подтверждение")}</SelectItem><SelectItem value="auto">{tr("Auto-confirm","Ինքնաշխատ հաստատում","Автоподтверждение")}</SelectItem><SelectItem value="party_size">{tr("Depending on party size","Ըստ հյուրերի քանակի","По размеру группы")}</SelectItem></SelectContent></Select>{b.eventConfirmation==='party_size'&&<div><Label htmlFor="event-threshold">{tr("Auto-confirm up to guests","Ինքնաշխատ հաստատել մինչև","Автоподтверждение до числа гостей")}</Label><Input id="event-threshold" type="number" min={1} max={200} value={b.eventAutoConfirmMax??12} onChange={num("eventAutoConfirmMax")}/><p className="text-xs text-muted-foreground">{tr("Larger groups require approval.","Մեծ խմբերը պահանջում են հաստատում։","Большие группы требуют одобрения.")}</p></div>}</section>
        <section className="surface space-y-4 p-5"><div className="flex items-center justify-between gap-3"><h2 className="text-xl">{tr("Allow shorter visits","Թույլատրել կարճ այցեր","Разрешить короткие визиты")}</h2><Switch aria-label={tr("Allow shorter visits","Թույլատրել կարճ այցեր","Разрешить короткие визиты")} checked={b.shortVisitsEnabled??false} onCheckedChange={shortVisitsEnabled=>setB({...b,shortVisitsEnabled})}/></div><p className="text-sm text-muted-foreground">{tr("Offer safe gaps between bookings. Guests must accept the shorter duration online.","Առաջարկեք անվտանգ ազատ միջակայքներ։ Հյուրերը պետք է համաձայնեն կարճ տևողությանը։","Предлагайте безопасные промежутки между бронями. Гость должен принять короткий визит онлайн.")}</p><div><Label htmlFor="minimum-visit">{tr("Minimum visit (minutes)","Նվազագույն այց (րոպե)","Минимальный визит (минуты)")}</Label><Input id="minimum-visit" type="number" min={15} step={5} disabled={!b.shortVisitsEnabled} value={b.minimumVisitMinutes??60} onChange={num("minimumVisitMinutes")}/></div><div><Label htmlFor="clearing-minutes">{tr("Clearing buffer (minutes)","Մաքրման պահուստ (րոպե)","Время на уборку (минуты)")}</Label><Input id="clearing-minutes" type="number" min={0} step={5} disabled={!b.shortVisitsEnabled} value={b.clearingMinutes??15} onChange={num("clearingMinutes")}/></div></section>
        <div className="lg:col-span-2"><VisitRecommendations onApply={(party,minutes)=>setB({...b,turnTimes:[{minParty:party,maxParty:party,minutes},...b.turnTimes.filter(rule=>!(rule.minParty===party&&rule.maxParty===party))]})}/></div>
        <section className="surface space-y-4 p-5 lg:col-span-2">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div>
              <h2 className="text-xl">{tr("Deposits for big parties", "Կանխավճար մեծ խմբերի համար", "Депозит для больших компаний")}</h2>
              <p className="text-sm text-muted-foreground">{tr("Placeholder — payments with Idram, Telcell or card are connected later in your own setup.", "Նախապատրաստված է — Idram, Telcell կամ քարտով վճարումները կմիացվեն ավելի ուշ։", "Заготовка — оплата через Idram, Telcell или карту подключается позже.")}</p>
            </div>
            <Switch aria-label={tr("Deposits", "Կանխավճար", "Депозит")} checked={b.depositEnabled} onCheckedChange={(v) => setB({ ...b, depositEnabled: v })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><Label htmlFor="d-from">{tr("From party size", "Սկսած հյուրերի քանակից", "От размера компании")}</Label><Input id="d-from" type="number" min={1} value={b.depositFromParty} onChange={num("depositFromParty")} disabled={!b.depositEnabled} /></div>
            <div><Label htmlFor="d-amt">{tr("Per guest (AMD)", "Մեկ հյուրի համար (֏)", "С гостя (֏)")}</Label><Input id="d-amt" type="number" min={0} step={500} value={b.depositPerGuestAmd} onChange={num("depositPerGuestAmd")} disabled={!b.depositEnabled} /></div>
            <div>
              <Label htmlFor="d-prov">{tr("Payment provider", "Վճարման համակարգ", "Платёжная система")}</Label>
              <Select value={b.depositProvider} onValueChange={(v) => setB({ ...b, depositProvider: v as BookingSettings["depositProvider"] })} disabled={!b.depositEnabled}>
                <SelectTrigger id="d-prov"><SelectValue /></SelectTrigger>
                <SelectContent className="rounded-2xl"><SelectItem value="idram">Idram</SelectItem><SelectItem value="telcell">Telcell</SelectItem><SelectItem value="card">{tr("Bank card", "Բանկային քարտ", "Банковская карта")}</SelectItem></SelectContent>
              </Select>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
