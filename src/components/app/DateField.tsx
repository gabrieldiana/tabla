import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { addDays, atMinutes, dateKey } from "@/lib/domain/time";
import { calendarLocale, fmtDate, fmtDay } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Pill date picker; value is a local "YYYY-MM-DD". */
export function DateField({ value, onChange, withArrows = false, className, disabledBefore }: {
  value: string;
  onChange: (day: string) => void;
  withArrows?: boolean;
  className?: string;
  disabledBefore?: string;
}) {
  const { lang, tr } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("flex items-center gap-1", className)}>
      {withArrows && (
        <Button variant="outline" size="icon-sm" aria-label={tr("Previous day", "Նախորդ օր", "Предыдущий день")} onClick={() => onChange(addDays(value, -1))}>
          <ChevronLeft />
        </Button>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="min-w-0 justify-start font-semibold">
            <CalendarDays className="text-primary" />
            <span className="truncate capitalize">{fmtDay(value, lang)}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-1">
          <Calendar
            mode="single"
            selected={atMinutes(value, 0)}
            defaultMonth={atMinutes(value, 0)}
            locale={calendarLocale(lang)}
            formatters={{ formatCaption: (d) => fmtDate(d, lang, { month: "long", year: "numeric" }) }}
            disabled={disabledBefore ? { before: atMinutes(disabledBefore, 0) } : undefined}
            onSelect={(d) => {
              if (d) {
                onChange(dateKey(d));
                setOpen(false);
              }
            }}
          />
          <div className="flex justify-center pb-2">
            <Button variant="ghost" size="sm" onClick={() => { onChange(dateKey(new Date())); setOpen(false); }}>
              {tr("Today", "Այսօր", "Сегодня")}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      {withArrows && (
        <Button variant="outline" size="icon-sm" aria-label={tr("Next day", "Հաջորդ օր", "Следующий день")} onClick={() => onChange(addDays(value, 1))}>
          <ChevronRight />
        </Button>
      )}
    </div>
  );
}
