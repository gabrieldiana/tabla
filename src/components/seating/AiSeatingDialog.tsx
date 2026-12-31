import { useMemo, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ImagePlus, Loader2, Sparkles, WandSparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { FloorCanvas } from "@/components/app/FloorCanvas";
import { FloorElementView } from "@/components/app/FloorElementView";
import { TableIcon } from "@/components/app/TableIcon";
import { suggestSeating } from "@/lib/ai/floor-ai.functions";
import { repo } from "@/lib/data";
import { layoutFromSuggestion, type SeatingSuggestion } from "@/lib/domain/ai-seating";
import type { DiningTable, Floor, FloorElement, Zone } from "@/lib/domain/types";
import { shrinkImage } from "@/lib/image-shrink";
import { useI18n } from "@/lib/i18n";

export type AiSeatingResult = { tables: DiningTable[]; elements: FloorElement[]; replace: boolean; backgroundUrl: string | null };

type Picked = { dataUrl: string; aspect: number; file: File };

/** Upload a photo, sketch or floor plan of one room; AI proposes tables and room features to review before applying. */
export function AiSeatingDialog({ open, onOpenChange, zone, onZoneChange, floor, onApply }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  zone: Zone;
  onZoneChange: (zoneId: string) => void;
  floor: Floor;
  onApply: (r: AiSeatingResult) => void;
}) {
  const { tr, lang, pick } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [hint, setHint] = useState("");
  const [suggestion, setSuggestion] = useState<SeatingSuggestion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [replace, setReplace] = useState(true);
  const [useAsBackground, setUseAsBackground] = useState(true);
  const [applying, setApplying] = useState(false);
  const run = useServerFn(suggestSeating);
  const read = useMutation({ mutationFn: (input: { image: string; hint: string; lang: "am" | "en" | "ru" }) => run({ data: input }) });

  const errorText = (code: string) => {
    switch (code) {
      case "forbidden": return tr("Only owners and managers can use AI seating.", "AI դասավորությունը հասանելի է միայն սեփականատերերին և մենեջերներին։", "ИИ-рассадка доступна только владельцам и менеджерам.");
      case "credits": return tr("AI credits have run out. Add credits and try again.", "AI կրեդիտները սպառվել են։ Ավելացրեք և փորձեք կրկին։", "Закончились кредиты ИИ. Пополните и попробуйте снова.");
      case "busy": return tr("AI is busy right now. Try again in a minute.", "AI-ն հիմա զբաղված է։ Փորձեք մեկ րոպեից։", "ИИ сейчас занят. Попробуйте через минуту.");
      case "unreadable": return tr("AI couldn't read this image. Try a clearer photo or a top-down drawing.", "AI-ն չկարողացավ կարդալ նկարը։ Փորձեք ավելի պարզ լուսանկար կամ վերևից գծագիր։", "ИИ не смог прочитать изображение. Попробуйте более чёткое фото или план сверху.");
      default: return tr("Something went wrong. Please try again.", "Ինչ-որ բան սխալ գնաց։ Փորձեք կրկին։", "Что-то пошло не так. Попробуйте ещё раз.");
    }
  };

  const reset = () => {
    setPicked(null); setHint(""); setSuggestion(null); setError(null); setReplace(true); setUseAsBackground(true); read.reset();
  };
  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setSuggestion(null);
    try {
      setPicked(await shrinkImage(file));
    } catch {
      setError(errorText("unreadable"));
    }
  };
  const analyse = () => {
    if (!picked) return;
    setError(null);
    read.mutate({ image: picked.dataUrl, hint: hint.trim(), lang }, {
      onSuccess: (r) => {
        if (r.ok) {
          if (r.suggestion.tables.length === 0 && r.suggestion.elements.length === 0) setError(r.suggestion.notes || errorText("unreadable"));
          else setSuggestion(r.suggestion);
        } else setError(errorText(r.error));
      },
      onError: () => setError(errorText("failed")),
    });
  };

  const others = floor.tables.filter((t) => replace ? t.zoneId !== zone.id : true).map((t) => t.label);
  const layout = useMemo(() => {
    if (!suggestion || !picked) return null;
    return layoutFromSuggestion({ suggestion, imageAspect: picked.aspect, zoneId: zone.id, restaurantId: zone.restaurantId, usedLabels: others, newId: () => crypto.randomUUID() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestion, picked, zone.id, replace]);
  const seats = layout?.tables.reduce((a, t) => a + t.maxSeats, 0) ?? 0;

  const apply = async () => {
    if (!layout || !picked) return;
    setApplying(true);
    try {
      const backgroundUrl = useAsBackground ? await repo().uploadFile("floor_plan", picked.file) : null;
      onApply({ ...layout, replace, backgroundUrl });
      onOpenChange(false);
      reset();
    } catch {
      setError(errorText("failed"));
    } finally {
      setApplying(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o && !read.isPending) reset(); }}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><WandSparkles className="size-5 text-primary" />{tr("Create seating with AI", "Ստեղծել դասավորություն AI-ով", "Рассадка с помощью ИИ")}</DialogTitle>
          <DialogDescription>
            {tr(`Upload a photo, sketch or floor plan of “${pick(zone.name)}”. AI finds the tables, seats, walls, windows and bar — you review everything before it's added.`,
              `Վերբեռնեք «${pick(zone.name)}» սրահի լուսանկարը, էսքիզը կամ հատակագիծը։ AI-ն կգտնի սեղանները, տեղերը, պատերը, պատուհաններն ու բարը — դուք ամեն ինչ կստուգեք ավելացնելուց առաջ։`,
              `Загрузите фото, эскиз или план зала «${pick(zone.name)}». ИИ найдёт столы, места, стены, окна и бар — вы всё проверите перед добавлением.`)}
          </DialogDescription>
        </DialogHeader>

        {!suggestion && (
          <div className="space-y-4">
            {floor.zones.length > 1 && (
              <div className="max-w-xs">
                <Label>{tr("Which zone is this?", "Ո՞ր գոտին է սա", "Какая это зона?")}</Label>
                <Select value={zone.id} onValueChange={onZoneChange}>
                  <SelectTrigger aria-label={tr("Zone", "Գոտի", "Зона")}><SelectValue /></SelectTrigger>
                  <SelectContent className="rounded-2xl">{floor.zones.map((z) => <SelectItem key={z.id} value={z.id}>{pick(z.name)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label={tr("Room image", "Սրահի նկար", "Фото зала")} onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ""; }} />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); void choose(e.dataTransfer.files[0]); }}
              className="grid w-full place-items-center gap-2 overflow-hidden rounded-3xl border-2 border-dashed border-primary/30 bg-secondary/40 p-4 text-center hover:border-primary hover:bg-accent/40"
            >
              {picked ? (
                <img src={picked.dataUrl} alt={tr("Selected room image", "Ընտրված սրահի նկար", "Выбранное фото зала")} className="max-h-72 rounded-2xl object-contain" />
              ) : (
                <>
                  <ImagePlus className="size-8 text-primary" />
                  <span className="font-semibold">{tr("Choose or drop an image", "Ընտրեք կամ քաշեք նկարը", "Выберите или перетащите изображение")}</span>
                  <span className="text-xs text-muted-foreground">{tr("A top-down plan works best. Photos and hand sketches are fine too.", "Լավագույնը վերևից հատակագիծն է։ Լուսանկարներն ու էսքիզները նույնպես հարմար են։", "Лучше всего план сверху. Фото и эскизы тоже подойдут.")}</span>
                </>
              )}
            </button>
            {picked && <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()}><ImagePlus />{tr("Choose another image", "Ընտրել այլ նկար", "Выбрать другое")}</Button>}
            <div>
              <Label htmlFor="ai-hint">{tr("Anything AI should know? (optional)", "Ինչ-որ բան AI-ի համար (ըստ ցանկության)", "Подсказка для ИИ (необязательно)")}</Label>
              <Textarea id="ai-hint" maxLength={500} rows={2} value={hint} onChange={(e) => setHint(e.target.value)} placeholder={tr("e.g. about 20 tables, the terrace is on the right, booths seat 6", "օր.՝ մոտ 20 սեղան, տեռասը աջ կողմում է, բազմոցները 6 տեղանոց են", "напр.: около 20 столов, терраса справа, диваны на 6")} />
            </div>
            {read.isPending && (
              <p className="flex items-center gap-2 rounded-2xl bg-accent px-4 py-3 text-sm font-semibold text-accent-foreground" role="status">
                <Loader2 className="size-4 animate-spin" />{tr("Reading the room… this can take up to a minute.", "Կարդում ենք սրահը… կարող է տևել մինչև մեկ րոպե։", "Читаем зал… это может занять до минуты.")}
              </p>
            )}
          </div>
        )}

        {suggestion && layout && picked && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="rounded-full bg-accent px-3 py-1 font-semibold text-accent-foreground">{tr(`${layout.tables.length} tables`, `${layout.tables.length} սեղան`, `столов: ${layout.tables.length}`)}</span>
              <span className="rounded-full bg-accent px-3 py-1 font-semibold text-accent-foreground">{tr(`${seats} seats`, `${seats} տեղ`, `мест: ${seats}`)}</span>
              <span className="rounded-full bg-secondary px-3 py-1 font-semibold">{tr(`${layout.elements.length} room features`, `${layout.elements.length} սրահի տարր`, `элементов зала: ${layout.elements.length}`)}</span>
            </div>
            <FloorCanvas background={picked.dataUrl} backgroundOpacity={0.45}>
              {(scale) => (
                <>
                  {layout.elements.map((el) => <FloorElementView key={el.id} element={el} scale={scale} />)}
                  {layout.tables.map((t) => (
                    <div key={t.id} className="absolute" style={{ left: t.x * scale, top: t.y * scale, width: t.w * scale, height: t.h * scale }}>
                      <TableIcon shape={t.shape} className="size-full" />
                      <span className="absolute -top-1 left-1/2 -translate-x-1/2 rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground ring-2 ring-card">{t.label}</span>
                    </div>
                  ))}
                </>
              )}
            </FloorCanvas>
            {suggestion.notes && <p className="flex gap-2 rounded-2xl bg-secondary/70 px-4 py-3 text-sm"><Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />{suggestion.notes}</p>}
            <RadioGroup value={replace ? "replace" : "add"} onValueChange={(v) => setReplace(v === "replace")} className="grid gap-2 sm:grid-cols-2">
              <label className="flex items-start gap-2 rounded-2xl border p-3 text-sm">
                <RadioGroupItem value="replace" className="mt-0.5" />
                <span><span className="block font-semibold">{tr("Replace this zone", "Փոխարինել այս գոտին", "Заменить эту зону")}</span><span className="text-xs text-muted-foreground">{tr("Current tables and features in this zone are removed.", "Այս գոտու ներկայիս սեղաններն ու տարրերը կհեռացվեն։", "Текущие столы и элементы этой зоны удаляются.")}</span></span>
              </label>
              <label className="flex items-start gap-2 rounded-2xl border p-3 text-sm">
                <RadioGroupItem value="add" className="mt-0.5" />
                <span><span className="block font-semibold">{tr("Add to this zone", "Ավելացնել այս գոտուն", "Добавить в эту зону")}</span><span className="text-xs text-muted-foreground">{tr("Keep what's there and add the new items.", "Պահել եղածը և ավելացնել նորերը։", "Оставить текущее и добавить новое.")}</span></span>
              </label>
            </RadioGroup>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={useAsBackground} onCheckedChange={(v) => setUseAsBackground(v === true)} />{tr("Keep the image under the map", "Պահել նկարը քարտեզի տակ", "Оставить фото под картой")}</label>
            <p className="text-xs text-muted-foreground">{tr("Nothing is saved yet: after adding, adjust anything on the map and click Save changes.", "Դեռ ոչինչ չի պահպանվել․ ավելացնելուց հետո ճշգրտեք քարտեզը և սեղմեք «Պահպանել»։", "Пока ничего не сохранено: после добавления поправьте карту и нажмите «Сохранить».")}</p>
          </div>
        )}

        {error && <p className="rounded-2xl bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive" role="alert">{error}</p>}

        <DialogFooter>
          {suggestion ? (
            <>
              <Button variant="ghost" onClick={() => { setSuggestion(null); setError(null); }}>{tr("Try again", "Կրկին փորձել", "Ещё раз")}</Button>
              <Button variant="solid" disabled={applying} onClick={() => void apply()}>{applying && <Loader2 className="animate-spin" />}{tr("Add to floor plan", "Ավելացնել պլանին", "Добавить на план")}</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>{tr("Cancel", "Չեղարկել", "Отмена")}</Button>
              <Button variant="solid" disabled={!picked || read.isPending} onClick={analyse}>{read.isPending ? <Loader2 className="animate-spin" /> : <WandSparkles />}{tr("Read my room", "Կարդալ սրահը", "Прочитать зал")}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
