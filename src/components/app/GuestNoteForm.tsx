import { useState } from "react";
import { Plus, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TagChip } from "./Badges";
import { labelAvailable, labelKey, matchingLabel, noteLabelNames, type NoteLabel } from "@/lib/domain/guest-labels";
import type { Guest, GuestTag, Reservation } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import { fmtDate, fmtTime } from "@/lib/format";
import { useWrite } from "@/lib/data/queries";
import { repo } from "@/lib/data";

export function GuestNoteForm({ guest, reservation, tags }: { guest: Guest; reservation: Reservation; tags: GuestTag[] }) {
  const { tr, pick, lang } = useI18n();
  const [body, setBody] = useState("");
  const [scopes, setScopes] = useState<Record<string, NoteLabel["scope"]>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [showPicker, setShowPicker] = useState(false);
  const available = tags.filter((tag) => labelAvailable(tag, guest.id));
  const typed: NoteLabel[] = noteLabelNames(body).map((name) => ({ name, scope: scopes[labelKey(name)] ?? "guest" }));
  const labels = [...typed, ...available.filter((t) => selected.includes(t.id)).map((t): NoteLabel => ({ name: pick(t.name), scope: t.guestId ? "guest" : "restaurant", tagId: t.id }))];
  const save = useWrite(async () => {
    const visit = fmtDate(reservation.start, lang, { day: "numeric", month: "short", year: "numeric" });
    const prefix = reservation.status === "completed" ? tr("Post-visit", "Այցից հետո", "После визита") : tr("Booking", "Ամրագրում", "Бронь");
    await repo().addNoteWithLabels(guest.id, `${prefix} · ${visit} ${fmtTime(reservation.start)} — ${body.trim()}`, labels);
  }, tr("Guest note and labels saved", "Հյուրի նշումը և պիտակները պահպանված են", "Заметка и метки гостя сохранены"));
  return <form className="space-y-3 rounded-2xl border p-3" onSubmit={(e) => {
    e.preventDefault();
    if (!body.trim() || save.isPending) return;
    save.mutate(undefined, { onSuccess: () => { setBody(""); setSelected([]); setScopes({}); setShowPicker(false); } });
  }}>
    <Label htmlFor="rs-guest-note" className="block">{reservation.status === "completed" ? tr("Post-visit guest note", "Հյուրի նշում այցից հետո", "Заметка о госте после визита") : tr("Guest profile note", "Նշում հյուրի էջում", "Заметка в профиле гостя")}</Label>
    <p className="text-xs text-muted-foreground">{tr("Saved on the guest profile for future visits, separate from this booking’s requests.", "Պահպանվում է հյուրի էջում ապագա այցերի համար՝ այս ամրագրման ցանկություններից առանձին։", "Сохраняется в профиле гостя для будущих визитов, отдельно от пожеланий к этой брони.")}</p>
    <Textarea id="rs-guest-note" maxLength={3800} value={body} onChange={(e) => setBody(e.target.value)} placeholder={tr("Enjoyed dinner. :loves oat milk cappuccino:", "Հավանեց ընթրիքը։ :սիրում է վարսակի կաթով կապուչինո:", "Понравился ужин. :любит капучино на овсяном молоке:")} />
    <p className="text-xs text-muted-foreground">{tr("Wrap a phrase in colons, like :VIP:, to create a label when you save. New labels are guest-specific unless you choose Restaurant-wide.", "Արտահայտությունը գրեք երկու կետի միջև, օրինակ՝ :VIP:, որպեսզի պահպանելիս պիտակ ստեղծվի։ Նոր պիտակները միայն այս հյուրի համար են, եթե չընտրեք ամբողջ ռեստորանի համար։", "Окружите фразу двоеточиями, например :VIP:, чтобы создать метку при сохранении. Новые метки относятся к этому гостю, если не выбрать «Для ресторана».")}</p>
    {typed.length > 0 && <div className="space-y-2 rounded-xl bg-secondary/60 p-2" aria-label={tr("Label preview", "Պիտակների նախադիտում", "Предпросмотр меток")}>
      {typed.map((label) => {
        const existing = matchingLabel(available, label, guest.id);
        return <div key={labelKey(label.name)} className="flex flex-wrap items-center gap-2">
          <TagChip tag={existing ?? { id: "preview", restaurantId: guest.restaurantId, name: { am: label.name, en: label.name, ru: label.name }, color: "amber", category: "preference", custom: true }} className="max-w-full break-words" />
          <Select value={label.scope} onValueChange={(v) => setScopes({ ...scopes, [labelKey(label.name)]: v as NoteLabel["scope"] })}>
            <SelectTrigger aria-label={tr(`Label type: ${label.name}`, `Պիտակի տեսակ՝ ${label.name}`, `Тип метки: ${label.name}`)} className="h-8 w-40 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="guest">{tr("Guest-specific", "Միայն այս հյուրին", "Для этого гостя")}</SelectItem><SelectItem value="restaurant">{tr("Restaurant-wide", "Ամբողջ ռեստորանի համար", "Для ресторана")}</SelectItem></SelectContent>
          </Select>
          <span className="text-xs text-muted-foreground">{existing ? tr("Existing label", "Առկա պիտակ", "Существующая метка") : tr("New label", "Նոր պիտակ", "Новая метка")}</span>
        </div>;
      })}
    </div>}
    <Button type="button" variant="outline" size="sm" aria-expanded={showPicker} onClick={() => setShowPicker(!showPicker)}><Plus />{tr("Add label", "Ավելացնել պիտակ", "Добавить метку")}</Button>
    {showPicker && <div className="space-y-3 rounded-xl border p-3">
      {([false, true] as const).map((personal) => <div key={String(personal)}>
        <p className="mb-2 text-xs font-semibold">{personal ? tr("Guest-specific", "Միայն այս հյուրին", "Для этого гостя") : tr("Restaurant-wide", "Ամբողջ ռեստորանի համար", "Для ресторана")}</p>
        <div className="flex flex-wrap gap-2">{available.filter((tag) => Boolean(tag.guestId) === personal).map((tag) => <button key={tag.id} type="button" aria-pressed={selected.includes(tag.id)} aria-label={tr(`Assign ${pick(tag.name)}`, `Նշանակել ${pick(tag.name)}`, `Назначить ${pick(tag.name)}`)} className="inline-flex items-center gap-1 rounded-full border p-1" onClick={() => setSelected(selected.includes(tag.id) ? selected.filter((id) => id !== tag.id) : [...selected, tag.id])}><TagChip tag={tag} />{selected.includes(tag.id) && <Check className="size-3.5" />}</button>)}</div>
      </div>)}
    </div>}
    <Button type="submit" variant="solid" size="sm" disabled={!body.trim() || labels.length > 30 || save.isPending}>{tr("Save guest note", "Պահպանել հյուրի նշումը", "Сохранить заметку о госте")}</Button>
  </form>;
}