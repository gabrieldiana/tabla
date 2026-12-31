import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { L10n, Lang } from "@/lib/domain/types";

export type { Lang };
export const LANGS: readonly Lang[] = ["am", "en", "ru"];
export const isLang = (v: unknown): v is Lang => v === "am" || v === "en" || v === "ru";
export const LANG_LABEL: Record<Lang, string> = { am: "Հայերեն", en: "English", ru: "Русский" };
export const LANG_SHORT: Record<Lang, string> = { am: "ՀԱՅ", en: "ENG", ru: "РУС" };

/** Locale for dates and numbers. */
export const localeFor = (lang: Lang) => (lang === "am" ? "hy-AM" : lang === "ru" ? "ru-RU" : "en-GB");

/** A label in all three languages: [en, am, ru] — same order as tr(). */
export type Tri = readonly [string, string, string];

type Ctx = {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** One-off text: tr(english, armenian, russian) */
  tr: (en: string, am: string, ru: string) => string;
  /** A Tri label */
  tl: (t: Tri) => string;
  /** A database value with *_am / *_en / *_ru columns */
  pick: (v: L10n | null | undefined) => string;
};

const STORAGE_KEY = "tabla-lang";

const make = (lang: Lang, setLang: (l: Lang) => void): Ctx => ({
  lang,
  setLang,
  tr: (en, am, ru) => (lang === "am" ? am : lang === "ru" ? ru : en),
  tl: (t) => (lang === "am" ? t[1] : lang === "ru" ? t[2] : t[0]),
  pick: (v) => (v ? v[lang] || v.en || v.am || v.ru : ""),
});

const I18nContext = createContext<Ctx>(make("am", () => {}));

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("am");
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLang(saved)) setLangState(saved);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang === "am" ? "hy" : lang;
  }, [lang]);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    localStorage.setItem(STORAGE_KEY, l);
  }, []);
  const value = useMemo(() => make(lang, setLang), [lang, setLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
