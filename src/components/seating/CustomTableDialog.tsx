import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TableIcon } from "@/components/app/TableIcon";
import { TABLE_SHAPES, type TableShape } from "@/lib/domain/types";
import { SHAPE_LABEL } from "@/lib/labels";
import { CANVAS_H, CANVAS_W } from "@/lib/domain/floor-elements";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type CustomTable = { shape: TableShape; label: string; w: number; h: number; minSeats: number; maxSeats: number };

export function CustomTableDialog({ nextLabel, disabled, onAdd }: { nextLabel: string; disabled: boolean; onAdd: (table: CustomTable) => void }) {
  const { tr, tl } = useI18n();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CustomTable>({ shape: "square4", label: nextLabel, w: 200, h: 120, minSeats: 1, maxSeats: 4 });
  const valid = draft.label.trim() && [draft.w, draft.h, draft.minSeats, draft.maxSeats].every(Number.isInteger) && draft.w >= 50 && draft.w <= CANVAS_W && draft.h >= 50 && draft.h <= CANVAS_H && draft.minSeats >= 1 && draft.maxSeats >= draft.minSeats && draft.maxSeats <= 100;
  const patch = (value: Partial<CustomTable>) => setDraft((d) => ({ ...d, ...value }));
  const previewScale = Math.min(160 / Math.max(draft.w, 1), 90 / Math.max(draft.h, 1));
  return <>
    <Button variant="outline" size="sm" disabled={disabled} onClick={() => { setDraft({ shape: "square4", label: nextLabel, w: 200, h: 120, minSeats: 1, maxSeats: 4 }); setOpen(true); }}><Plus />{tr("Custom table", "Անհատական սեղան", "Свой стол")}</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="w-[calc(100%-2rem)]">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!valid) return; onAdd({ ...draft, label: draft.label.trim() }); setOpen(false); }}>
          <DialogHeader>
            <DialogTitle>{tr("Add a custom table", "Ավելացնել անհատական սեղան", "Добавить свой стол")}</DialogTitle>
            <DialogDescription>{tr("Choose a base shape and customize its proportions and seating capacity. Sizes are floor-map units, not centimetres.", "Ընտրեք հիմնական ձևը և փոխեք դրա համամասնություններն ու տեղերի քանակը։ Չափերը քարտեզի միավորներով են, ոչ թե սանտիմետրերով։", "Выберите основу и настройте пропорции и вместимость. Размеры указаны в единицах карты, не в сантиметрах.")}</DialogDescription>
          </DialogHeader>
          <fieldset className="space-y-2"><legend className="text-sm font-semibold">{tr("Base shape", "Հիմնական ձև", "Основа")}</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{TABLE_SHAPES.map((shape) => <button key={shape} type="button" aria-pressed={draft.shape === shape} onClick={() => patch({ shape })} className={cn("flex min-w-0 items-center gap-2 rounded-2xl border p-2 text-left text-xs font-semibold", draft.shape === shape ? "border-primary bg-accent" : "hover:bg-secondary")}><TableIcon shape={shape} className="size-8 shrink-0" /><span>{tl(SHAPE_LABEL[shape])}</span></button>)}</div>
          </fieldset>
          <div className="grid h-28 place-items-center rounded-2xl bg-secondary/60" aria-label={tr("Table preview", "Սեղանի նախադիտում", "Предпросмотр стола")}>
            <div style={{ width: `${Math.max(1, draft.w * previewScale)}px`, height: `${Math.max(1, draft.h * previewScale)}px` }}><TableIcon shape={draft.shape} footprint={draft} className="size-full" /></div>
          </div>
          <div><Label htmlFor="custom-table-name">{tr("Table name", "Սեղանի անուն", "Название стола")}</Label><Input id="custom-table-name" value={draft.label} maxLength={30} required onChange={(e) => patch({ label: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="custom-table-width">{tr("Width", "Լայնություն", "Ширина")}</Label><Input id="custom-table-width" type="number" min={50} max={CANVAS_W} required value={draft.w || ""} onChange={(e) => patch({ w: Number(e.target.value) })} /></div>
            <div><Label htmlFor="custom-table-height">{tr("Height", "Բարձրություն", "Высота")}</Label><Input id="custom-table-height" type="number" min={50} max={CANVAS_H} required value={draft.h || ""} onChange={(e) => patch({ h: Number(e.target.value) })} /></div>
            <div><Label htmlFor="custom-table-min">{tr("Minimum guests", "Հյուրերի նվազագույն քանակ", "Минимум гостей")}</Label><Input id="custom-table-min" type="number" min={1} max={draft.maxSeats} required value={draft.minSeats || ""} onChange={(e) => patch({ minSeats: Number(e.target.value) })} /></div>
            <div><Label htmlFor="custom-table-max">{tr("Maximum guests", "Հյուրերի առավելագույն քանակ", "Максимум гостей")}</Label><Input id="custom-table-max" type="number" min={draft.minSeats} max={100} required value={draft.maxSeats || ""} onChange={(e) => patch({ maxSeats: Number(e.target.value) })} /></div>
          </div>
          <DialogFooter><Button type="button" variant="ghost" onClick={() => setOpen(false)}>{tr("Cancel", "Չեղարկել", "Отмена")}</Button><Button type="submit" variant="solid" disabled={!valid}>{tr("Add table", "Ավելացնել սեղան", "Добавить стол")}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}