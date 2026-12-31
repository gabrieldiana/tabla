import { Check, Combine, LayoutList, Map } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { SEATING_MODE_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

export type SeatingSetupView = "tables" | "floor" | "combinations";

const MODES = ["tables", "floor", "combinations"] as const;
const ICON = { tables: LayoutList, floor: Map, combinations: Combine } as const;

/** Choose a table list or an interactive floor map. */
export function SeatingLevelPicker({ value, onChange }: { value: SeatingSetupView; onChange: (m: SeatingSetupView) => void }) {
  const { tr, tl } = useI18n();
  return (
    <div role="radiogroup" aria-label={tr("How do you want to set up seating?", "Ինչպե՞ս կարգավորել նստատեղերը", "Как настроить рассадку?")} className="grid gap-3 md:grid-cols-3">
      {MODES.map((m) => {
        const L = m === "combinations" ? { title: ["Combinable tables", "Միացվող սեղաններ", "Объединяемые столы"] as const, how: ["Create groups of tables for larger parties.", "Ստեղծեք սեղանների խմբեր՝ մեծ խմբերի համար։", "Создавайте группы столов для больших компаний."] as const, who: ["", "", ""] as const } : SEATING_MODE_LABEL[m];
        const Icon = ICON[m];
        const on = value === m;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(m)}
            className={cn(
              "relative flex flex-col gap-2 rounded-3xl border-2 bg-card p-4 text-left transition-colors",
              on ? "border-primary shadow-soft" : "border-border hover:border-primary/40 hover:bg-accent/40",
            )}
          >
            <span className="flex items-center gap-3">
              <span className={cn("grid size-10 shrink-0 place-items-center rounded-2xl", on ? "bg-primary text-primary-foreground" : "bg-secondary text-primary")}><Icon className="size-5" /></span>
              <span className="min-w-0">
                <span className="block font-display text-lg leading-tight">{tl(L.title)}</span>
              </span>
              {on && <Check className="ml-auto size-5 shrink-0 text-primary" aria-hidden />}
            </span>
            <span className="text-sm text-muted-foreground">{tl(L.how)}</span>
            {tl(L.who) && <span className="mt-auto rounded-2xl bg-secondary/70 px-3 py-1.5 text-xs font-semibold text-secondary-foreground">{tl(L.who)}</span>}
          </button>
        );
      })}
    </div>
  );
}
