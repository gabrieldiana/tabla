import { splitLead } from "@/lib/domain/reminders";

type Tr = (en: string, am: string, ru: string) => string;

/** 1440 → "24 hours" / "1 day" in the current language. */
export function leadLabel(minutes: number, tr: Tr): string {
  const { value, unit } = splitLead(minutes);
  if (unit === "d") return value === 1 ? tr("24 hours", "24 ժամ", "24 часа") : tr(`${value} days`, `${value} օր`, `${value} дн.`);
  if (unit === "h") return tr(`${value} hour${value === 1 ? "" : "s"}`, `${value} ժամ`, `${value} ч`);
  return tr(`${value} minutes`, `${value} րոպե`, `${value} мин`);
}
