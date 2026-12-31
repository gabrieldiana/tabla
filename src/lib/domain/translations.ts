import { z } from "zod";
import type { L10n, Lang } from "./types";

export function translationSourceLanguage(value: L10n, latest: Lang | null, preferred: Lang): Lang | null {
  if (latest) return value[latest].trim() ? latest : null;
  if (value[preferred].trim()) return preferred;
  return (["am", "en", "ru"] as const).find((l) => value[l].trim()) ?? null;
}
const placeholders = (text: string) => (text.match(/\{[^{}]+\}/g) ?? []).sort().join("\n");
export function validateTranslations(raw: unknown, source: string, language: Lang, maxLength: number): L10n {
  const field = z.string().trim().min(1).max(maxLength);
  const value = z.object({ am: field, en: field, ru: field }).parse(raw);
  for (const l of ["am", "en", "ru"] as const) {
    if (l !== language && placeholders(value[l]) !== placeholders(source)) throw new Error("Translation changed placeholders");
  }
  return { ...value, [language]: source };
}
