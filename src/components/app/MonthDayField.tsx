import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fmtDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

/** "MM-DD" picker (birthdays and anniversaries — year not needed). */
export function MonthDayField({ value, onChange, id }: { value: string | null; onChange: (v: string | null) => void; id?: string }) {
  const { lang, tr } = useI18n();
  const [m = "", d = ""] = value ? value.split("-") : [];
  const months = Array.from({ length: 12 }, (_, i) => fmtDate(new Date(2000, i, 1), lang, { month: "long" }));
  const set = (mm: string, dd: string) => onChange(mm && dd ? `${mm}-${dd}` : null);
  return (
    <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
      <Select value={d || "none"} onValueChange={(v) => set(m || "01", v === "none" ? "" : v)}>
        <SelectTrigger id={id} aria-label={tr("Day", "Օր", "День")}><SelectValue placeholder="—" /></SelectTrigger>
        <SelectContent className="max-h-64 rounded-2xl">
          <SelectItem value="none">—</SelectItem>
          {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0")).map((x) => <SelectItem key={x} value={x}>{Number(x)}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={m || "none"} onValueChange={(v) => set(v === "none" ? "" : v, d || "01")}>
        <SelectTrigger aria-label={tr("Month", "Ամիս", "Месяц")}><SelectValue placeholder="—" /></SelectTrigger>
        <SelectContent className="max-h-64 rounded-2xl">
          <SelectItem value="none">—</SelectItem>
          {months.map((name, i) => <SelectItem key={name} value={String(i + 1).padStart(2, "0")}>{name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}
