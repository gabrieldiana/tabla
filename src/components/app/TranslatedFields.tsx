import { useEffect, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Languages, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { LANGS, LANG_LABEL, useI18n } from "@/lib/i18n";
import type { L10n, Lang } from "@/lib/domain/types";
import { translationSourceLanguage } from "@/lib/domain/translations";
import { translateText } from "@/lib/ai/translate.functions";

export function TranslatedFields({ id, label, value, onChange, multiline = false, rows = 3, maxLength = 2000, columns = false }: {
  id: string; label: string; value: L10n; onChange: (value: L10n) => void;
  multiline?: boolean; rows?: number; maxLength?: number; columns?: boolean;
}) {
  const { tr, lang } = useI18n();
  const latest = useRef<Lang | null>(null);
  const current = useRef(value);
  current.current = value;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const translate = useServerFn(translateText);
  const mutation = useMutation({ mutationFn: translate });
  const source = translationSourceLanguage(value, latest.current, lang);
  const run = async () => {
    if (!source || mutation.isPending) return;
    const snapshot = JSON.stringify(value);
    try {
      const result = await mutation.mutateAsync({ data: { text: value[source], language: source, maxLength } });
      if (!mounted.current || JSON.stringify(current.current) !== snapshot) return;
      if (result.ok) {
        onChange(result.value);
        toast.success(tr("Translations ready — review before saving.", "Թարգմանությունները պատրաստ են․ ստուգեք պահպանելուց առաջ։", "Переводы готовы — проверьте перед сохранением."));
      } else {
        toast.error(result.error === "credits" ? tr("AI credits are unavailable. Your text is unchanged.", "AI կրեդիտները հասանելի չեն։ Տեքստը չի փոխվել։", "Кредиты ИИ недоступны. Текст не изменён.") : result.error === "forbidden" ? tr("Only restaurant managers and Tabla admins can translate.", "Թարգմանել կարող են միայն ռեստորանի ղեկավարներն ու Tabla ադմինները։", "Перевод доступен только руководителям ресторана и администраторам Tabla.") : result.error === "busy" ? tr("AI is busy. Try again later; your text is unchanged.", "AI-ն զբաղված է։ Փորձեք ավելի ուշ․ տեքստը չի փոխվել։", "ИИ занят. Попробуйте позже; текст не изменён.") : tr("Translation failed or exceeded the field limit. Your text is unchanged.", "Թարգմանությունը չհաջողվեց կամ գերազանցեց դաշտի սահմանը։ Տեքստը չի փոխվել։", "Перевод не удался или превысил лимит поля. Текст не изменён."));
      }
    } catch {
      if (mounted.current) toast.error(tr("Translation failed. Your text is unchanged.", "Թարգմանությունը չհաջողվեց։ Տեքստը չի փոխվել։", "Перевод не удался. Текст не изменён."));
    }
  };
  return <fieldset className="min-w-0 space-y-3" disabled={mutation.isPending}>
    <legend className="mb-2 text-sm font-semibold">{label}</legend>
    <div className={columns ? "grid gap-3 lg:grid-cols-3" : "space-y-3"}>
      {LANGS.map((l) => <div key={l} className="min-w-0 space-y-1">
        <Label htmlFor={`${id}-${l}`} className="text-xs text-muted-foreground">{LANG_LABEL[l]}</Label>
        {multiline ? <Textarea id={`${id}-${l}`} rows={rows} maxLength={maxLength} value={value[l]} onChange={(e) => { latest.current = l; onChange({ ...value, [l]: e.target.value }); }} /> : <Input id={`${id}-${l}`} maxLength={maxLength} value={value[l]} onChange={(e) => { latest.current = l; onChange({ ...value, [l]: e.target.value }); }} />}
      </div>)}
    </div>
    <div className="rounded-xl bg-accent/50 p-3">
      <Button type="button" variant="outline" size="sm" disabled={!source || mutation.isPending} onClick={() => void run()}>
        {mutation.isPending ? <Loader2 className="animate-spin" /> : <Languages />}
        {mutation.isPending ? tr("Translating…", "Թարգմանվում է…", "Перевод…") : tr("Translate with AI", "Թարգմանել AI-ով", "Перевести с ИИ")}
      </Button>
      <p className="mt-2 text-xs text-muted-foreground">{tr("Sends the last edited text to AI and replaces the other translations. Your original stays unchanged. Review before saving; do not include private guest details.", "Վերջին խմբագրված տեքստն ուղարկվում է AI-ին՝ մյուս լեզուները թարգմանելու համար։ Բնօրինակը չի փոխվում։ Ստուգեք պահպանելուց առաջ․ մի ներառեք հյուրերի անձնական տվյալները։", "Последний изменённый текст отправляется ИИ и заменяет остальные переводы. Оригинал сохраняется. Проверьте перед сохранением; не включайте личные данные гостей.")}</p>
    </div>
  </fieldset>;
}