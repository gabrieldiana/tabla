import { useState } from "react";
import type { DateRange } from "react-day-picker";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { atMinutes, dateKey } from "@/lib/domain/time";
import { calendarLocale, fmtDate, fmtDay } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export function DateRangeField({ from, to, active, onApply, allowSingle = false, label }: { from: string; to: string; active: boolean; onApply: (from: string, to: string) => void; allowSingle?: boolean; label?: string }) {
  const { tr, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();
  return <Popover open={open} onOpenChange={(o) => { if (o) setDraft(allowSingle && !active ? undefined : { from: atMinutes(from, 0), to: atMinutes(to, 0) }); setOpen(o); }}>
    <PopoverTrigger asChild><Button variant={active ? "solid" : "outline"} aria-label={label ?? tr("Custom date range", "Ընտրել ամսաթվերի միջակայք", "Свой диапазон дат")}><CalendarDays />{label ?? tr("Custom range", "Ընտրել միջակայք", "Свой период")}</Button></PopoverTrigger>
    <PopoverContent align="end" className="pointer-events-auto w-auto max-w-[calc(100vw-2rem)] p-3">
      <p className="mb-2 text-sm font-semibold">{allowSingle ? tr("Select one date or a start and end date", "Ընտրեք մեկ ամսաթիվ կամ սկզբի և ավարտի ամսաթվերը", "Выберите одну дату или начало и конец периода") : tr("Select start and end dates", "Ընտրեք սկզբի և ավարտի ամսաթվերը", "Выберите начальную и конечную даты")}</p>
      <Calendar locale={calendarLocale(lang)} mode="range" selected={draft} onSelect={setDraft} defaultMonth={atMinutes(from, 0)} className="pointer-events-auto" formatters={{ formatCaption: (d) => fmtDate(d, lang, { month: "long", year: "numeric" }) }} labels={{ labelDayButton: (d) => dateKey(d) }} />
      <p className="my-2 text-center text-xs text-muted-foreground" aria-live="polite">{draft?.from ? fmtDay(dateKey(draft.from), lang) : "—"} — {draft?.to ? fmtDay(dateKey(draft.to), lang) : "—"}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setDraft(undefined)}>{tr("Clear selection", "Մաքրել ընտրությունը", "Очистить выбор")}</Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>{tr("Cancel", "Չեղարկել", "Отмена")}</Button>
        <Button size="sm" variant="solid" disabled={!draft?.from || (!allowSingle && !draft.to)} onClick={() => { if (draft?.from && (draft.to || allowSingle)) { onApply(dateKey(draft.from), dateKey(draft.to ?? draft.from)); setOpen(false); } }}>{tr("Apply range", "Կիրառել միջակայքը", "Применить период")}</Button>
      </div>
    </PopoverContent>
  </Popover>;
}
