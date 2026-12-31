import { format } from "date-fns";
import { hy, enGB, ru } from "date-fns/locale";
import { localeFor, type Lang } from "@/lib/i18n";

export const fmtTime = (iso: string | Date) =>
  new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export const calendarLocale = (lang: Lang) => lang === "am" ? hy : lang === "ru" ? ru : enGB;

export const fmtDate = (iso: string | Date, lang: Lang, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) => {
  const date = new Date(iso);
  if (lang !== "am") return date.toLocaleDateString(localeFor(lang), opts);
  // Some browsers omit Armenian ICU data. Use bundled Armenian names instead.
  return new Intl.DateTimeFormat("en-GB", opts).formatToParts(date).map((part) => {
    if (part.type === "month" && opts.month && !["numeric", "2-digit"].includes(opts.month)) {
      return format(date, opts.month === "long" ? "MMMM" : opts.month === "narrow" ? "MMMMM" : "MMM", { locale: hy });
    }
    if (part.type === "weekday") {
      return format(date, opts.weekday === "long" ? "EEEE" : opts.weekday === "narrow" ? "EEEEE" : "EEE", { locale: hy });
    }
    return part.value;
  }).join("");
};

export const fmtDay = (day: string, lang: Lang) => {
  const [y = "1970", m = "1", d = "1"] = day.split("-");
  return fmtDate(new Date(Number(y), Number(m) - 1, Number(d)), lang, { weekday: "long", day: "numeric", month: "long" });
};

export const fmtAmd = (amd: number, lang: Lang) =>
  `${new Intl.NumberFormat(localeFor(lang)).format(amd)} ֏`;

/** "MM-DD" → "14 May" */
export const fmtMonthDay = (md: string | null, lang: Lang) => {
  if (!md) return "";
  const [m = "1", d = "1"] = md.split("-");
  return fmtDate(new Date(2000, Number(m) - 1, Number(d)), lang, { day: "numeric", month: "long" });
};

export const initials = (first: string, last: string) => `${first.charAt(0)}${last.charAt(0)}`.toUpperCase() || "?";
