import type { Lang, MessageTemplate, TemplateKind } from "./types";

export type TemplateVars = {
  name: string;
  restaurant: string;
  date: string;
  time: string;
  party: number | string;
  link: string;
};

/** Fills {name}, {restaurant}, {date}, {time}, {party}, {link}. Unknown placeholders stay as typed. */
export function renderTemplate(body: string, vars: TemplateVars): string {
  return body.replace(/\{(\w+)\}/g, (all, key: string) => {
    const v = (vars as Record<string, string | number>)[key];
    return v === undefined ? all : String(v);
  });
}

export function templateBody(templates: readonly MessageTemplate[], kind: TemplateKind, lang: Lang): string {
  const t = templates.find((x) => x.kind === kind);
  return t ? t.body[lang] || t.body.en : "";
}
