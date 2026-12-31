import { useState } from "react";
import { Check, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/lib/i18n";
import { WEEKDAY_SHORT } from "@/lib/labels";
import { applyWeeklySchedule, validWeeklyHours, type PendingWeeklyHours, type WeeklyHoursDraft } from "@/lib/domain/opening-hours";
import type { Shift } from "@/lib/domain/types";

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const draftFrom = (shift: Shift | undefined): WeeklyHoursDraft => ({ open: !!shift?.weekdays.length, start: shift?.start ?? "12:00", lastSeating: shift?.lastSeating ?? "22:00", end: shift?.end ?? "23:30", intervalMinutes: shift?.intervalMinutes ?? 15, maxCoversPerSlot: shift?.maxCoversPerSlot ?? null });

export function WeeklyHoursEditor({ shifts, onChange, onPendingChange }: { shifts: Shift[]; onChange: (shifts: Shift[]) => void; onPendingChange: (pending: PendingWeeklyHours | null) => void }) {
  const { tr, tl } = useI18n();
  const [selected, setSelected] = useState<number[]>(EVERY_DAY);
  const [draft, setDraft] = useState(() => draftFrom(shifts.find((s) => s.weekdays.length) ?? shifts[0]));
  const [applied, setApplied] = useState(false);
  const change = (patch: Partial<WeeklyHoursDraft>) => { const next = { ...draft, ...patch }; setDraft(next); onPendingChange({ weekdays: selected, draft: next }); setApplied(false); };
  const select = (days: number[]) => { setSelected(days); onPendingChange(null); setApplied(false); };
  const customize = (weekday: number, shift: Shift) => { select([weekday]); setDraft(draftFrom(shift)); };
  return <section className="surface space-y-5 p-5" aria-label={tr("Weekly opening hours", "Շաբաթական աշխատանքային ժամեր", "Часы работы по дням")}>
    <div className="space-y-2">
      <h2 className="text-xl">{tr("Weekly opening hours", "Շաբաթական աշխատանքային ժամեր", "Часы работы по дням")}</h2>
      <p className="text-sm text-muted-foreground">{tr("Select days, enter their hours, then click Save. Use Apply to selected days to stage several changes before saving.", "Ընտրեք օրերը, մուտքագրեք ժամերը և սեղմեք «Պահպանել»։ Մի քանի փոփոխություն նախապատրաստելու համար օգտագործեք «Կիրառել ընտրված օրերին»։", "Выберите дни, введите часы и нажмите «Сохранить». Чтобы подготовить несколько изменений, используйте «Применить к выбранным дням».")}</p>
    </div>
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-2 text-sm font-semibold">{tr("Select days", "Ընտրեք օրերը", "Выберите дни")}</h3>
        <Button size="xs" variant="outline" className={selected.length === 7 ? "border-primary/30 bg-mint text-accent-foreground hover:bg-mint" : "bg-secondary/60 text-muted-foreground"} aria-pressed={selected.length === 7} onClick={() => select(EVERY_DAY)}>{tr("All days", "Բոլոր օրերը", "Все дни")}</Button>
        <Button size="xs" variant="outline" className={selected.length === 5 && [1, 2, 3, 4, 5].every((d) => selected.includes(d)) ? "border-primary/30 bg-mint text-accent-foreground hover:bg-mint" : "bg-secondary/60 text-muted-foreground"} aria-pressed={selected.length === 5 && [1, 2, 3, 4, 5].every((d) => selected.includes(d))} onClick={() => select([1, 2, 3, 4, 5])}>{tr("Weekdays", "Աշխատանքային օրեր", "Будни")}</Button>
        <Button size="xs" variant="outline" className={selected.length === 2 && selected.includes(0) && selected.includes(6) ? "border-primary/30 bg-mint text-accent-foreground hover:bg-mint" : "bg-secondary/60 text-muted-foreground"} aria-pressed={selected.length === 2 && selected.includes(0) && selected.includes(6)} onClick={() => select([0, 6])}>{tr("Weekend", "Հանգստյան օրեր", "Выходные")}</Button>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label={tr("Select days", "Ընտրեք օրերը", "Выберите дни")}>
        {[1, 2, 3, 4, 5, 6, 0].map((weekday) => <Button key={weekday} size="sm" className="min-w-12" variant={selected.includes(weekday) ? "solid" : "outline"} aria-pressed={selected.includes(weekday)} onClick={() => select(selected.includes(weekday) ? selected.filter((d) => d !== weekday) : [...selected, weekday])}>{tl(WEEKDAY_SHORT[weekday]!)}</Button>)}
      </div>
      <div className="space-y-4 rounded-2xl bg-secondary/50 p-4" role="group" aria-label={tr("Hours for selected days", "Ընտրված օրերի ժամերը", "Часы для выбранных дней")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">{selected.length ? selected.slice().sort((a, b) => (a || 7) - (b || 7)).map((d) => tl(WEEKDAY_SHORT[d]!)).join(" · ") : tr("Choose at least one day", "Ընտրեք առնվազն մեկ օր", "Выберите хотя бы один день")}</p>
          <div className="flex items-center gap-2"><Switch id="weekly-open" checked={draft.open} onCheckedChange={(open) => change({ open })} /><Label htmlFor="weekly-open">{draft.open ? tr("Open", "Բաց", "Открыто") : tr("Closed", "Փակ", "Закрыто")}</Label></div>
        </div>
        {draft.open && <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><Label htmlFor="weekly-start" className="text-xs">{tr("Opens", "Բացվում է", "Открытие")}</Label><Input id="weekly-start" type="time" step={900} value={draft.start} onChange={(e) => change({ start: e.target.value })} /></div>
            <div><Label htmlFor="weekly-last" className="text-xs">{tr("Last seating", "Վերջին նստեցում", "Последняя посадка")}</Label><Input id="weekly-last" type="time" step={900} value={draft.lastSeating} onChange={(e) => change({ lastSeating: e.target.value })} /></div>
            <div><Label htmlFor="weekly-end" className="text-xs">{tr("Closes", "Փակվում է", "Закрытие")}</Label><Input id="weekly-end" type="time" step={900} value={draft.end} onChange={(e) => change({ end: e.target.value })} /></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label htmlFor="weekly-interval" className="text-xs">{tr("Booking every (min)", "Ամրագրում ամեն (ր)", "Шаг брони (мин)")}</Label><Input id="weekly-interval" type="number" min={5} step={5} value={draft.intervalMinutes} onChange={(e) => change({ intervalMinutes: Math.max(5, Number(e.target.value)) })} /></div>
            <div><Label htmlFor="weekly-max" className="text-xs">{tr("Max guests arriving per slot", "Առավ. հյուր մեկ ժամին", "Макс. гостей на слот")}</Label><Input id="weekly-max" type="number" min={0} placeholder={tr("No limit", "Առանց սահմանի", "Без лимита")} value={draft.maxCoversPerSlot ?? ""} onChange={(e) => change({ maxCoversPerSlot: e.target.value ? Number(e.target.value) : null })} /></div>
          </div>
        </>}
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!selected.length || !validWeeklyHours(draft)} onClick={() => { onChange(applyWeeklySchedule(shifts, selected, draft)); onPendingChange(null); setApplied(true); }}><Check />{tr("Apply to selected days", "Կիրառել ընտրված օրերին", "Применить к выбранным дням")}</Button>
          {applied && <p role="status" className="text-xs text-primary">{tr("Applied. Click Save to keep your changes.", "Կիրառված է։ Փոփոխությունները պահելու համար սեղմեք «Պահպանել»։", "Применено. Нажмите «Сохранить», чтобы сохранить изменения.")}</p>}
        </div>
        {!validWeeklyHours(draft) && <p role="alert" className="text-xs text-destructive">{tr("Opening must be before closing, and last seating must be between them. Use a booking interval of 5–120 minutes and a positive guest limit, or leave the limit empty.", "Բացման ժամը պետք է լինի փակման ժամից առաջ, իսկ վերջին նստեցումը՝ դրանց միջև։ Ընտրեք 5–120 րոպե միջակայք և հյուրերի դրական սահմանաչափ կամ թողեք այն դատարկ։", "Открытие должно быть раньше закрытия, а последняя посадка — между ними. Укажите шаг 5–120 минут и положительный лимит гостей или оставьте лимит пустым.")}</p>}
      </div>
    </div>
    <div className="border-t pt-4">
      <h3 className="mb-2 text-sm font-semibold">{tr("Your weekly schedule", "Ձեր շաբաթական ժամանակացույցը", "Ваше недельное расписание")}</h3>
      <ul className="divide-y">
        {[1, 2, 3, 4, 5, 6, 0].map((weekday) => {
          const shift = shifts[weekday];
          if (!shift) return null;
          const day = tl(WEEKDAY_SHORT[weekday]!);
          return <li key={shift.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2.5" aria-label={day}>
            <div className="grid min-w-0 gap-1 text-sm sm:grid-cols-[3rem_1fr] sm:items-center"><b>{day}</b><span className={shift.weekdays.length ? "" : "text-muted-foreground"}>{shift.weekdays.length ? <>{shift.start}–{shift.end}<span className="ml-2 text-xs text-muted-foreground">{tr("Last seating", "Վերջին նստեցում", "Последняя посадка")} {shift.lastSeating}</span></> : tr("Closed", "Փակ", "Закрыто")}</span></div>
            <Button variant="ghost" size="xs" aria-label={tr(`Customize ${day}`, `Կարգավորել ${day}`, `Настроить ${day}`)} onClick={() => customize(weekday, shift)}><Pencil />{tr("Customize", "Կարգավորել", "Настроить")}</Button>
          </li>;
        })}
      </ul>
    </div>
  </section>;
}
