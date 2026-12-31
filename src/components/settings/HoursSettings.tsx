import { useEffect, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { CalendarX2, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { DateField } from "@/components/app/DateField";
import { repo } from "@/lib/data";
import { restaurantQuery, settingsQuery, useWrite } from "@/lib/data/queries";
import { addDays, dateKey } from "@/lib/domain/time";
import type { Shift, SpecialDay } from "@/lib/domain/types";
import { fmtDay } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { WeeklyHoursEditor } from "./WeeklyHoursEditor";
import { hoursForSave, validWeeklyHours, weeklyOpeningHours, type PendingWeeklyHours } from "@/lib/domain/opening-hours";

export function HoursSettings() {
  const { tr, tl, lang } = useI18n();
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const { data: restaurant } = useSuspenseQuery(restaurantQuery());
  const toWeekly = () => weeklyOpeningHours(settings.shifts, restaurant.id, () => crypto.randomUUID());
  const [shifts, setShifts] = useState<Shift[]>(toWeekly);
  const [days, setDays] = useState<SpecialDay[]>(settings.specialDays);
  const [pending, setPending] = useState<PendingWeeklyHours | null>(null);
  const [editorRevision, setEditorRevision] = useState(0);
  const [newDay, setNewDay] = useState(addDays(dateKey(new Date()), 7));
  const [note, setNote] = useState("");
  const [allDay, setAllDay] = useState(true);
  const [closedStart, setClosedStart] = useState("16:00");
  const [closedEnd, setClosedEnd] = useState("18:00");
  const validHours = /^\d{2}:\d{2}$/.test(closedStart) && /^\d{2}:\d{2}$/.test(closedEnd) && closedStart < closedEnd;
  const addClosure = () => {
    if (!allDay && !validHours) return;
    setDays((current) => {
      const existing = current.find((d) => d.date === newDay);
      const periods = allDay ? [] : [...(existing?.closedPeriods ?? [])];
      if (!allDay && !periods.some((p) => p.start === closedStart && p.end === closedEnd)) periods.push({ start: closedStart, end: closedEnd });
      const day: SpecialDay = { id: existing?.id ?? crypto.randomUUID(), date: newDay, closed: allDay, note: note.trim() || existing?.note || "", closedPeriods: periods.sort((a, b) => a.start.localeCompare(b.start)) };
      return [...current.filter((d) => d.date !== newDay), day].sort((a, b) => a.date.localeCompare(b.date));
    });
    setNote("");
  };
  useEffect(() => { setShifts(toWeekly()); setDays(settings.specialDays); }, [settings]);
  const savingShifts = hoursForSave(shifts, pending);
  const valid = !pending || (pending.weekdays.length > 0 && validWeeklyHours(pending.draft));
  const dirty = JSON.stringify(savingShifts) !== JSON.stringify(settings.shifts) || JSON.stringify(days) !== JSON.stringify(settings.specialDays);
  const save = useWrite(() => repo().updateSettings({ shifts: savingShifts, specialDays: days }), tr("Opening hours saved", "Աշխատանքային ժամերը պահպանված են", "Часы работы сохранены"));

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <Button variant="solid" disabled={!dirty || !valid || save.isPending} onClick={() => save.mutate(undefined, { onSuccess: () => { setPending(null); setEditorRevision((r) => r + 1); } })}><Save />{tr("Save", "Պահպանել", "Сохранить")}</Button>
      </div>
      <WeeklyHoursEditor key={editorRevision} shifts={shifts} onChange={setShifts} onPendingChange={setPending} />

      <section className="surface space-y-3 p-5" aria-label={tr("Date closures", "Փակումներ ըստ ամսաթվի", "Закрытия по датам")}>
        <h2 className="text-xl">{tr("Closed dates and hours", "Փակ ամսաթվեր և ժամեր", "Закрытые даты и часы")}</h2>
        <p className="text-sm text-muted-foreground">{tr("Close a whole date or specific hours without changing your weekly schedule. Existing bookings are not cancelled; review any affected guests.", "Փակեք ամբողջ օրը կամ որոշ ժամեր՝ առանց շաբաթական ժամանակացույցը փոխելու։ Առկա ամրագրումները չեն չեղարկվում․ ստուգեք առնչվող հյուրերի ամրագրումները։", "Закройте всю дату или отдельные часы, не меняя недельное расписание. Существующие брони не отменяются — проверьте затронутые бронирования.")}</p>
        <div className="space-y-3 rounded-2xl border p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label className="mb-1.5 block text-xs">{tr("Date", "Ամսաթիվ", "Дата")}</Label><DateField value={newDay} onChange={setNewDay} disabledBefore={dateKey(new Date())} /></div>
            <div className="flex items-center gap-2"><Switch id="sd-all-day" checked={allDay} onCheckedChange={setAllDay} /><Label htmlFor="sd-all-day">{tr("Closed all day", "Փակ է ամբողջ օրը", "Закрыто весь день")}</Label></div>
          </div>
          {!allDay && <>
            <div className="grid grid-cols-2 gap-3">
              <div><Label htmlFor="sd-start">{tr("Closed from", "Փակ է սկսած", "Закрыто с")}</Label><Input id="sd-start" type="time" value={closedStart} onChange={(e) => setClosedStart(e.target.value)} /></div>
              <div><Label htmlFor="sd-end">{tr("Reopens at", "Կրկին բացվում է", "Открывается в")}</Label><Input id="sd-end" type="time" value={closedEnd} onChange={(e) => setClosedEnd(e.target.value)} /></div>
            </div>
            {!validHours && <p className="text-xs text-destructive">{tr("Reopening must be later than the closure start on the same day.", "Բացման ժամը պետք է լինի փակման ժամից ուշ՝ նույն օրը։", "Время открытия должно быть позже начала закрытия в тот же день.")}</p>}
          </>}
          <div><Label htmlFor="sd-note" className="text-xs">{tr("Reason (only your team sees it)", "Պատճառ (տեսնում է միայն թիմը)", "Причина (видит только команда)")}</Label><Input id="sd-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr("Private event", "Մասնավոր միջոցառում", "Частное мероприятие")} /></div>
          <Button variant="outline" disabled={!allDay && !validHours} onClick={addClosure}><CalendarX2 />{allDay ? tr("Close this day", "Փակել այս օրը", "Закрыть день") : tr("Add closed hours", "Ավելացնել փակ ժամեր", "Добавить часы закрытия")}</Button>
        </div>
        <ul className="space-y-1.5">
          {days.map((d) => (
            <li key={d.id} className="rounded-xl bg-secondary/70 px-3 py-2 text-sm">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <span className="min-w-0"><b className="capitalize">{fmtDay(d.date, lang)}</b>{d.closed && <span> · {tr("Closed all day", "Փակ է ամբողջ օրը", "Закрыто весь день")}</span>}{d.note && ` · ${d.note}`}</span>
                <Button size="icon-xs" variant="ghost" aria-label={tr("Reopen", "Բացել", "Открыть")} onClick={() => setDays(days.filter((x) => x.id !== d.id))}><Trash2 /></Button>
              </div>
              {!d.closed && (d.closedPeriods ?? []).map((period, index) => <div key={`${period.start}-${period.end}`} className="mt-1 flex items-center justify-between gap-2">
                <span>{period.start}–{period.end}</span>
                <Button size="icon-xs" variant="ghost" aria-label={tr(`Remove closed hours ${period.start}–${period.end}`, `Հեռացնել փակ ժամերը ${period.start}–${period.end}`, `Удалить часы закрытия ${period.start}–${period.end}`)} onClick={() => setDays(days.flatMap((x) => {
                  if (x.id !== d.id) return [x];
                  const periods = (x.closedPeriods ?? []).filter((_, i) => i !== index);
                  return periods.length ? [{ ...x, closedPeriods: periods }] : [];
                }))}><Trash2 /></Button>
              </div>)}
            </li>
          ))}
          {days.length === 0 && <li className="text-sm text-muted-foreground">{tr("No closures planned.", "Փակումներ նախատեսված չեն։", "Закрытий не запланировано.")}</li>}
        </ul>
      </section>
    </div>
  );
}
