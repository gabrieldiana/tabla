import {GroupGuestLabels} from '@/components/groups/GroupGuestLabels';
import { useEffect, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { RotateCcw, Save, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { GuestBadgeChip } from "@/components/app/Badges";
import { repo } from "@/lib/data";
import { guestsQuery, settingsQuery, useWrite } from "@/lib/data/queries";
import { AUTO_LABEL_LIMITS, BADGE_RULE, BEHAVIOUR_SHARE, DEFAULT_AUTO_LABEL_RULES, GUEST_BADGES, guestBadges, normalizeAutoLabelRules, type GuestBadge } from "@/lib/domain/auto-labels";
import type { AutoLabelRules } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";

type Limit = readonly [number, number];
type Field = { key: string; label: string; limit: Limit };

export function AutoLabelSettings() {
  const { tr } = useI18n();
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const { data: guests } = useSuspenseQuery(guestsQuery());
  const saved = normalizeAutoLabelRules(settings.autoLabels);
  const masterOn = settings.automaticGuestLabels !== false;
  const [draft, setDraft] = useState<AutoLabelRules>(saved);
  const savedKey = JSON.stringify(saved);
  useEffect(() => { setDraft(JSON.parse(savedKey) as AutoLabelRules); }, [savedKey]);

  const toggleAll = useWrite((enabled: boolean) => repo().updateSettings({ automaticGuestLabels: enabled }), tr("Automatic labels preference saved", "Ավտոմատ պիտակների կարգավորումը պահպանված է", "Настройка автоматических меток сохранена"));
  const save = useWrite((rules: AutoLabelRules) => repo().updateSettings({ autoLabels: normalizeAutoLabelRules(rules) }), tr("Automatic label rules saved", "Ավտոմատ պիտակների կանոնները պահպանված են", "Правила автоматических меток сохранены"));

  const L = AUTO_LABEL_LIMITS;
  const share = Math.round(BEHAVIOUR_SHARE * 100);
  const rule = (b: GuestBadge) => (draft[BADGE_RULE[b]] ?? {}) as Record<string, number | boolean>;
  const num = (b: GuestBadge, key: string) => Number(rule(b)[key] ?? 0);

  const describe = (b: GuestBadge): string => {
    switch (b) {
      case "at_risk": return tr(`No visit for ${num(b, "afterDays")} days and nothing booked.`, `${num(b, "afterDays")} օր այց և ամրագրում չկա։`, `Нет визитов ${num(b, "afterDays")} дней и будущей брони.`);
      case "new": return tr("Has not visited yet.", "Դեռ չի այցելել։", "Ещё не приходил.");
      case "loyal": return tr(`At least ${num(b, "minVisits")} visits in the last ${num(b, "withinDays")} days.`, `Առնվազն ${num(b, "minVisits")} այց վերջին ${num(b, "withinDays")} օրում։`, `Не менее ${num(b, "minVisits")} визитов за последние ${num(b, "withinDays")} дн.`);
      case "top_spender": return tr(`In the top ${num(b, "topPercent")}% of guests by average check, with at least ${num(b, "minVisits")} visits.`, `Միջին չեկով հյուրերի լավագույն ${num(b, "topPercent")}%-ում է՝ առնվազն ${num(b, "minVisits")} այցով։`, `В топ ${num(b, "topPercent")}% гостей по среднему чеку и не менее ${num(b, "minVisits")} визитов.`);
      case "large_groups": return tr(`At least ${num(b, "minTimes")} visits with ${num(b, "minParty")} or more guests.`, `Առնվազն ${num(b, "minTimes")} այց՝ ${num(b, "minParty")} կամ ավելի անձով։`, `Не менее ${num(b, "minTimes")} визитов компанией от ${num(b, "minParty")} человек.`);
      case "lapsed": return tr(`At least ${num(b, "minVisits")} visits, but none in the last ${num(b, "afterDays")} days and no upcoming booking.`, `Առնվազն ${num(b, "minVisits")} այց, բայց վերջին ${num(b, "afterDays")} օրում այց և առաջիկա ամրագրում չկա։`, `Не менее ${num(b, "minVisits")} визитов, но ни одного за последние ${num(b, "afterDays")} дн. и нет будущей брони.`);
      case "frequent_canceller": return tr(`Cancelled late at least ${num(b, "minTimes")} times, making up at least ${share}% of their bookings.`, `Ուշ է չեղարկել առնվազն ${num(b, "minTimes")} անգամ, ինչը ամրագրումների առնվազն ${share}%-ն է։`, `Поздно отменял не менее ${num(b, "minTimes")} раз — это не менее ${share}% его броней.`);
      case "frequent_no_show": return tr(`Didn't come at least ${num(b, "minTimes")} times, making up at least ${share}% of their bookings.`, `Չի ներկայացել առնվազն ${num(b, "minTimes")} անգամ, ինչը ամրագրումների առնվազն ${share}%-ն է։`, `Не пришёл не менее ${num(b, "minTimes")} раз — это не менее ${share}% его броней.`);
    }
  };

  const visitsField: Field = { key: "minVisits", label: tr("Minimum visits", "Նվազագույն այցեր", "Минимум визитов"), limit: L.times };
  const timesField: Field = { key: "minTimes", label: tr("Minimum times", "Նվազագույն անգամ", "Минимум раз"), limit: L.times };
  const fields: Record<GuestBadge, Field[]> = {
    at_risk: [visitsField, { key: "afterDays", label: tr("No visit for (days)", "Այց չկա (օր)", "Нет визитов (дней)"), limit: L.days }],
    new: [],
    loyal: [visitsField, { key: "withinDays", label: tr("In the last (days)", "Վերջին (օր)", "За последние (дней)"), limit: L.days }],
    top_spender: [{ key: "topPercent", label: tr("Top share of guests (%)", "Հյուրերի լավագույն մասը (%)", "Доля лучших гостей (%)"), limit: L.percent }, visitsField],
    large_groups: [{ key: "minParty", label: tr("Group size from", "Խմբի չափը՝ սկսած", "Размер компании от"), limit: L.party }, timesField],
    lapsed: [visitsField, { key: "afterDays", label: tr("No visit for (days)", "Այց չկա (օր)", "Нет визитов (дней)"), limit: L.days }],
    frequent_canceller: [timesField, { key: "withinHours", label: tr("Cancel within (hours)", "Չեղարկել մինչև (ժամ)", "Отмена за (часов)"), limit: [1, 168] }],
    frequent_no_show: [timesField],
  };

  const invalid = GUEST_BADGES.some((b) => fields[b].some((f) => { const v = num(b, f.key); return !Number.isInteger(v) || v < f.limit[0] || v > f.limit[1]; }));
  const dirty = JSON.stringify(draft) !== savedKey;
  const setValue = (b: GuestBadge, key: string, value: number | boolean) => setDraft((d) => ({ ...d, [BADGE_RULE[b]]: { ...d[BADGE_RULE[b]], [key]: value } }));
  const matching = (b: GuestBadge) => guests.filter((g) => guestBadges(g.stats, saved).includes(b)).length;

  return <div className="space-y-4">
    <section className="surface space-y-3 p-5">
      <h2 className="flex items-center gap-2 text-xl"><Sparkles aria-hidden="true" className="size-5 text-primary" />{tr("Labels Tabla assigns", "Tabla-ի նշանակած պիտակներ", "Метки от Tabla")}</h2>
      <p className="text-sm text-muted-foreground">{tr("Tabla gives these labels from each guest's booking history and updates them as guests visit, cancel or miss bookings. Hosts don't add or remove them by hand. One cancellation or missed booking can happen to anyone, so repeat rules always need at least 2 times.", "Tabla-ն այս պիտակները տալիս է յուրաքանչյուր հյուրի ամրագրումների պատմության հիման վրա և թարմացնում դրանք, երբ հյուրը գալիս է, չեղարկում կամ չի ներկայանում։ Աշխատակիցները դրանք ձեռքով չեն ավելացնում կամ հեռացնում։ Մեկ չեղարկում կամ չներկայանալ կարող է պատահել յուրաքանչյուրի հետ, ուստի կրկնվող կանոնները միշտ պահանջում են առնվազն 2 անգամ։", "Tabla назначает эти метки по истории бронирований и обновляет их, когда гость приходит, отменяет или не является. Сотрудники не добавляют и не удаляют их вручную. Одна отмена или неявка может случиться с каждым, поэтому повторные правила всегда требуют минимум 2 раза.")}</p>
      <label className="flex items-center justify-between gap-3 rounded-2xl bg-secondary p-4 text-sm"><span className="min-w-0">{tr("Use automatic labels", "Օգտագործել ավտոմատ պիտակներ", "Использовать автоматические метки")}<span className="mt-1 block text-xs text-muted-foreground">{tr("Turning these off hides them everywhere. Visit history and your own labels stay unchanged.", "Անջատելիս դրանք ամենուր թաքցվում են։ Այցերի պատմությունը և ձեր պիտակները չեն փոխվում։", "При отключении они скрываются везде. История визитов и ваши метки не меняются.")}</span></span><Switch aria-label={tr("Use automatic labels", "Օգտագործել ավտոմատ պիտակներ", "Использовать автоматические метки")} checked={masterOn} disabled={toggleAll.isPending} onCheckedChange={(v) => toggleAll.mutate(v)} /></label>
    </section>

    {masterOn && <>
      <section className="surface space-y-3 p-5"><h2 className="text-xl">{tr('Connected restaurant labels','Կապված ռեստորանների պիտակներ','Метки связанных ресторанов')}</h2><div className="flex flex-wrap gap-2"><GroupGuestLabels preview="multi_branch"/><GroupGuestLabels preview="group_guest"/></div><p className="text-sm text-muted-foreground">{tr('Assigned after visits at two connected locations: Multi-branch for restaurant branches, Group guest for a restaurant group. Set up connections and enable Guest labels sharing in Branches & groups.','Նշանակվում են երկու կապված վայրերում այցերից հետո․ մասնաճյուղերի դեպքում՝ «Մի քանի մասնաճյուղի հյուր», խմբի դեպքում՝ «Խմբի հյուր»։ Կարգավորեք կապերն ու միացրեք պիտակների փոխանակումը «Մասնաճյուղեր և խմբեր» բաժնում։','Назначаются после визитов в два связанных заведения: «Гость нескольких филиалов» для филиалов, «Гость группы» для ресторанной группы. Настройте связи и включите обмен метками в разделе «Филиалы и группы».')}</p></section>
      <ul className="grid gap-3 lg:grid-cols-2">
        {GUEST_BADGES.map((b) => {
          const enabled = rule(b)["enabled"] === true;
          const savedOn = saved[BADGE_RULE[b]]?.enabled;
          return <li key={b} className="surface space-y-3 p-4" data-testid={`auto-rule-${b}`}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <div className="min-w-0 space-y-1.5">
                <GuestBadgeChip badge={b} />
                <p className="text-sm">{describe(b)}</p>
                {savedOn && <p className="text-xs text-muted-foreground">{tr(`${matching(b)} guests now`, `Այժմ՝ ${matching(b)} հյուր`, `Сейчас гостей: ${matching(b)}`)}</p>}
              </div>
              <Switch className="shrink-0" checked={enabled} onCheckedChange={(v) => setValue(b, "enabled", v)} aria-label={tr("Use this label", "Օգտագործել այս պիտակը", "Использовать эту метку")} />
            </div>
            {enabled && fields[b].length > 0 && <div className="flex flex-wrap gap-3">
              {fields[b].map((f) => {
                const v = num(b, f.key);
                const bad = !Number.isInteger(v) || v < f.limit[0] || v > f.limit[1];
                const id = `auto-${b}-${f.key}`;
                return <div key={f.key} className="w-36 space-y-1">
                  <label htmlFor={id} className="block text-xs font-medium">{f.label}</label>
                  <Input id={id} type="number" inputMode="numeric" min={f.limit[0]} max={f.limit[1]} step={1} value={Number.isNaN(v) ? "" : v} aria-invalid={bad} onChange={(e) => setValue(b, f.key, e.target.value === "" ? Number.NaN : Number(e.target.value))} className="h-9" />
                  <span className={bad ? "block text-xs text-destructive" : "block text-xs text-muted-foreground"}>{tr(`From ${f.limit[0]} to ${f.limit[1]}`, `${f.limit[0]}-ից ${f.limit[1]}`, `От ${f.limit[0]} до ${f.limit[1]}`)}</span>
                </div>;
              })}
            </div>}
          </li>;
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="solid" disabled={!dirty || invalid || save.isPending} onClick={() => save.mutate(draft)}><Save />{tr("Save automatic labels", "Պահպանել ավտոմատ պիտակները", "Сохранить автоматические метки")}</Button>
        <Button variant="outline" disabled={JSON.stringify(draft) === JSON.stringify(DEFAULT_AUTO_LABEL_RULES)} onClick={() => setDraft(DEFAULT_AUTO_LABEL_RULES)}><RotateCcw />{tr("Use recommended values", "Օգտագործել առաջարկվող արժեքները", "Рекомендуемые значения")}</Button>
      </div>
    </>}
  </div>;
}
