import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { Download, Sparkles } from "lucide-react";
import { GuestBadgeChip, TagChip, useAutoLabelRules } from "@/components/app/Badges";
import { Button } from "@/components/ui/button";
import { guestsQuery, tagsQuery } from "@/lib/data/queries";
import { labelInsights, type LabelInsight, type LabelKind } from "@/lib/domain/label-insights";
import type { Reservation } from "@/lib/domain/types";
import { downloadCsv } from "@/lib/download";
import { useI18n } from "@/lib/i18n";
import { BADGE_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

const route = getRouteApi("/_portal/analytics");
const SHOWN = 10;
const KINDS = ["custom", "restaurant", "automatic"] as const;

/** How common each guest label is among guests who visited in the selected period. */
export function LabelInsights({ reservations }: { reservations: readonly Reservation[] }) {
  const { tr, tl, pick } = useI18n();
  const { data: guests } = useSuspenseQuery(guestsQuery());
  const { data: tags } = useSuspenseQuery(tagsQuery());
  const rules = useAutoLabelRules();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const [showAll, setShowAll] = useState(false);
  const kind = KINDS.find((k) => k === search.labels) ?? null;
  const { visitors, rows } = labelInsights({ guests, tags, reservations, rules });
  const filtered = kind ? rows.filter((r) => r.kind === kind) : rows;
  const shown = showAll ? filtered : filtered.slice(0, SHOWN);
  const kindLabel = (k: LabelKind) => k === "custom" ? tr("Typed in notes", "Գրված նշումներում", "Из заметок") : k === "restaurant" ? tr("Restaurant-wide", "Ամբողջ ռեստորանի համար", "Для ресторана") : tr("Automatic by Tabla", "Ավտոմատ՝ Tabla-ից", "Автоматически от Tabla");
  const name = (r: LabelInsight) => r.tag ? pick(r.tag.name) : r.badge ? tl(BADGE_LABEL[r.badge]) : "";
  const filters: { id: LabelKind | null; label: string; count: number }[] = [
    { id: null, label: tr("All", "Բոլորը", "Все"), count: rows.length },
    ...KINDS.map((k) => ({ id: k, label: kindLabel(k), count: rows.filter((r) => r.kind === k).length })),
  ];

  return <section className="surface p-4 sm:p-5" aria-label={tr("Guest labels", "Հյուրերի պիտակներ", "Метки гостей")}>
    <div className="mb-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <h2 className="truncate text-lg">{tr("Guest labels", "Հյուրերի պիտակներ", "Метки гостей")}</h2>
      <Button variant="ghost" size="icon-sm" disabled={!filtered.length} aria-label={tr("Download CSV", "Ներբեռնել CSV", "Скачать CSV")} onClick={() => downloadCsv("Tabla-guest-labels.csv", [[tr("Label", "Պիտակ", "Метка"), tr("Type", "Տեսակ", "Тип"), tr("Guests", "Հյուրեր", "Гости"), tr("Share of visiting guests", "Այցելած հյուրերի մասնաբաժին", "Доля посетивших гостей")], ...filtered.map((r) => [name(r), kindLabel(r.kind), r.guests, `${r.share}%`])])}><Download /></Button>
    </div>
    <p className="mb-3 text-sm text-muted-foreground">{tr(`How many of the ${visitors} guests who visited in this period carry each label.`, `Այս ժամանակահատվածում այցելած ${visitors} հյուրերից քանիսն ունեն յուրաքանչյուր պիտակը։`, `Сколько из ${visitors} гостей, посетивших ресторан за этот период, имеют каждую метку.`)}</p>
    <div className="mb-4 flex flex-wrap gap-1.5">
      {filters.map((f) => <button key={f.id ?? "all"} type="button" aria-pressed={kind === f.id} onClick={() => { setShowAll(false); navigate({ to: ".", resetScroll: false, search: (prev) => ({ ...prev, labels: f.id ?? undefined }) }); }} className={cn("inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold", kind === f.id ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-secondary")}>
        {f.id === "automatic" && <Sparkles aria-hidden="true" className="size-3" />}{f.label}<span className="opacity-70">{f.count}</span>
      </button>)}
    </div>
    {!visitors ? <p className="rounded-2xl bg-secondary p-4 text-sm">{tr("No guest visits in this period yet.", "Այս ժամանակահատվածում դեռ այցեր չկան։", "За этот период визитов пока нет.")}</p>
      : !filtered.length ? <p className="rounded-2xl bg-secondary p-4 text-sm">{tr("No guests who visited have labels of this type.", "Այցելած հյուրերից ոչ ոք այս տեսակի պիտակ չունի։", "У посетивших гостей нет меток этого типа.")}</p>
      : <ul className="space-y-2.5">{shown.map((r) => <li key={r.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_11rem]">
        <div className="min-w-0 space-y-0.5">{r.tag ? <TagChip tag={r.tag} className="max-w-full truncate" /> : r.badge ? <GuestBadgeChip badge={r.badge} /> : null}<span className="block text-xs text-muted-foreground">{kindLabel(r.kind)}</span></div>
        <div className="order-3 col-span-2 h-2.5 overflow-hidden rounded-full bg-secondary sm:order-none sm:col-span-1" aria-hidden="true"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(r.share, 1)}%` }} /></div>
        <p className="text-right text-sm"><span className="font-display text-lg">{r.share}%</span> <span className="text-xs text-muted-foreground">{tr(`${r.guests} of ${visitors} guests`, `${visitors}-ից ${r.guests} հյուր`, `${r.guests} из ${visitors} гостей`)}</span></p>
      </li>)}</ul>}
    {filtered.length > SHOWN && <Button variant="ghost" size="sm" className="mt-3" onClick={() => setShowAll(!showAll)}>{showAll ? tr("Show fewer", "Ցույց տալ ավելի քիչ", "Показать меньше") : tr(`Show all ${filtered.length}`, `Ցույց տալ բոլոր ${filtered.length}-ը`, `Показать все ${filtered.length}`)}</Button>}
  </section>;
}
