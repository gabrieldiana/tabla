import { useState } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { TableIcon } from "@/components/app/TableIcon";
import { ZoneActions } from "./ZoneActions";
import { nextFreeSpot, nextTableLabel, roomSize } from "@/lib/domain/floor-elements";
import { SHAPE_SIZE } from "@/lib/domain/shapes";
import { TABLE_SHAPES, type DiningTable, type Floor, type TableShape, type Zone } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import { SHAPE_LABEL } from "@/lib/labels";
import type { FloorChange } from "./useFloorDraft";
import type { SeatingSaveControl } from "./section-save";

/** Typical shape for a seat count, so list users never have to think about drawings. */
export function shapeForSeats(max: number): TableShape {
  if (max <= 2) return "round2";
  if (max <= 4) return "square4";
  if (max <= 6) return "round6";
  return "long8";
}

export function newZone(restaurantId: string, sort: number): Zone {
  return { id: crypto.randomUUID(), restaurantId, name: { en: "New zone", am: "Նոր գոտի", ru: "Новая зона" }, sort, backgroundUrl: null };
}

/** Adds tables to a zone in free spots of the map, with the next free names. */
export function addTables(fl: Floor, zone: Zone, count: number, min: number, max: number): Floor {
  const shape = shapeForSeats(max);
  const added: DiningTable[] = [];
  for (let i = 0; i < count; i++) {
    const taken = [...fl.tables, ...added].filter((t) => t.zoneId === zone.id);
    const spot = nextFreeSpot(shape, taken, SHAPE_SIZE[shape], roomSize(zone));
    added.push({
      id: crypto.randomUUID(), restaurantId: zone.restaurantId, zoneId: zone.id,
      label: nextTableLabel([...fl.tables, ...added].map((t) => t.label)), shape, minSeats: min, maxSeats: max,
      ...spot, ...SHAPE_SIZE[shape], rotation: 0, attributes: [], onlineBookable: true,
    });
  }
  return { ...fl, tables: [...fl.tables, ...added] };
}

/** Level 2: a spreadsheet-like list of tables per zone — exact assignment and combinations without drawing. */
export function TableListEditor({ floor, change, restaurantId, saveControl }: { floor: Floor; change: FloorChange; restaurantId: string; saveControl?: SeatingSaveControl }) {
  const { tr, tl, lang } = useI18n();
  const [collapsedZones, setCollapsedZones] = useState<Set<string>>(() => new Set());
  const updateTable = (id: string, patch: Partial<DiningTable>) => change((fl) => ({ ...fl, tables: fl.tables.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  const totalSeats = floor.tables.reduce((a, t) => a + t.maxSeats, 0);

  return (
    <div className="grid gap-5">
      <div className="min-w-0 space-y-4">
        <p className="text-sm text-muted-foreground">{tr(`${floor.tables.length} tables · up to ${totalSeats} seats`, `${floor.tables.length} սեղան · մինչև ${totalSeats} տեղ`, `столов: ${floor.tables.length} · до ${totalSeats} мест`)}</p>
        <ZoneActions floor={floor} change={change} restaurantId={restaurantId} add />
        {floor.zones.map((z) => {
          const tables = floor.tables.filter((t) => t.zoneId === z.id).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
          const collapsed = collapsedZones.has(z.id);
          const zoneName = z.name[lang] || z.name.en;
          const toggleLabel = collapsed
            ? tr(`Expand zone: ${zoneName}`, `Բացել գոտին՝ ${zoneName}`, `Развернуть зону: ${zoneName}`)
            : tr(`Collapse zone: ${zoneName}`, `Փակել գոտին՝ ${zoneName}`, `Свернуть зону: ${zoneName}`);
          return (
            <section key={z.id} className="surface p-4" aria-label={z.name[lang] || z.name.en}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                <div className="min-w-0">
                  <Label htmlFor={`zl-${z.id}`} className="text-xs">{tr("Zone", "Գոտի", "Зона")}</Label>
                  <Input id={`zl-${z.id}`} className="font-semibold" value={z.name[lang]} onChange={(e) => change((fl) => ({ ...fl, zones: fl.zones.map((x) => (x.id === z.id ? { ...x, name: { ...x.name, [lang]: e.target.value } } : x)) }))} />
                </div>
                <div className="flex items-start gap-2">
                  <span className="max-w-24 pt-2 text-xs text-muted-foreground sm:max-w-none">{tr(`${tables.length} tables · ${tables.reduce((a, t) => a + t.maxSeats, 0)} seats`, `${tables.length} սեղան · ${tables.reduce((a, t) => a + t.maxSeats, 0)} տեղ`, `${tables.length} ст. · ${tables.reduce((a, t) => a + t.maxSeats, 0)} мест`)}</span>
                  <Button type="button" variant="ghost" size="icon-sm" className="shrink-0" aria-label={toggleLabel} title={toggleLabel} aria-expanded={!collapsed} aria-controls={`zone-content-${z.id}`} onClick={() => setCollapsedZones((current) => {
                    const next = new Set(current);
                    if (next.has(z.id)) next.delete(z.id); else next.add(z.id);
                    return next;
                  })}>{collapsed ? <ChevronDown /> : <ChevronUp />}</Button>
                </div>
              </div>

              <div id={`zone-content-${z.id}`} hidden={collapsed} className="mt-3">
              {tables.length > 0 && (
                <div className="hidden grid-cols-[2.5rem_5rem_minmax(8rem,1fr)_4.5rem_4.5rem_6rem_2rem] gap-2 px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground md:grid">
                  <span /><span>{tr("Name", "Անուն", "Номер")}</span><span>{tr("Type", "Տեսակ", "Тип")}</span><span>{tr("Min", "Նվազ.", "Мин.")}</span><span>{tr("Max", "Առավ.", "Макс.")}</span><span>{tr("Online", "Առցանց", "Онлайн")}</span><span />
                </div>
              )}
              <ul className="space-y-2">
                {tables.map((t) => (
                  <li key={t.id} className="grid grid-cols-[2.5rem_minmax(0,1fr)_4.5rem_4.5rem] items-center gap-2 rounded-2xl bg-secondary/50 p-2 md:grid-cols-[2.5rem_5rem_minmax(8rem,1fr)_4.5rem_4.5rem_6rem_2rem] md:bg-transparent md:p-1">
                    <TableIcon shape={t.shape} className="size-10" />
                    <Input aria-label={tr("Table name", "Սեղանի անուն", "Номер стола")} value={t.label} onChange={(e) => updateTable(t.id, { label: e.target.value })} className="h-9" />
                    <div className="col-span-2 md:col-span-1">
                      <Select value={t.shape} onValueChange={(v) => updateTable(t.id, { shape: v as TableShape, ...SHAPE_SIZE[v as TableShape] })}>
                        <SelectTrigger aria-label={tr("Table type", "Սեղանի տեսակ", "Тип стола")} className="h-9"><SelectValue /></SelectTrigger>
                        <SelectContent className="rounded-2xl">{TABLE_SHAPES.map((s) => <SelectItem key={s} value={s}>{tl(SHAPE_LABEL[s])}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <Input aria-label={tr(`Min seats, table ${t.label}`, `Նվազագույն տեղ, սեղան ${t.label}`, `Мин. мест, стол ${t.label}`)} type="number" min={1} className="h-9" value={t.minSeats} onChange={(e) => updateTable(t.id, { minSeats: Math.max(1, Number(e.target.value) || 1) })} />
                    <Input aria-label={tr(`Max seats, table ${t.label}`, `Առավելագույն տեղ, սեղան ${t.label}`, `Макс. мест, стол ${t.label}`)} type="number" min={1} className="h-9" value={t.maxSeats} onChange={(e) => updateTable(t.id, { maxSeats: Math.max(t.minSeats, Number(e.target.value) || 1) })} />
                    <label className="col-span-2 flex items-center gap-2 text-xs md:col-span-1">
                      <Switch checked={t.onlineBookable} onCheckedChange={(v) => updateTable(t.id, { onlineBookable: v })} aria-label={tr(`Guests can book table ${t.label} online`, `Հյուրերը կարող են առցանց ամրագրել ${t.label} սեղանը`, `Стол ${t.label} можно бронировать онлайн`)} />
                      <span className="md:sr-only">{tr("Online", "Առցանց", "Онлайн")}</span>
                    </label>
                    <Button size="icon-xs" variant="ghost" className="justify-self-end text-destructive" aria-label={tr(`Delete table ${t.label}`, `Ջնջել ${t.label} սեղանը`, `Удалить стол ${t.label}`)} onClick={() => change((fl) => ({ ...fl, tables: fl.tables.filter((x) => x.id !== t.id), combinations: fl.combinations.filter((c) => !c.tableIds.includes(t.id)) }))}><Trash2 /></Button>
                  </li>
                ))}
              </ul>
              {tables.length === 0 && <p className="rounded-2xl bg-secondary/60 px-3 py-3 text-sm text-muted-foreground">{tr("No tables in this zone yet.", "Այս գոտում դեռ սեղաններ չկան։", "В этой зоне пока нет столов.")}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <BulkAdd onAdd={(count, min, max) => change((fl) => addTables(fl, z, count, min, max))} />
                <ZoneActions floor={floor} change={change} restaurantId={restaurantId} zone={z} />
              </div>
              {saveControl?.({ kind: "zone", id: z.id })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function BulkAdd({ onAdd }: { onAdd: (count: number, min: number, max: number) => void }) {
  const { tr } = useI18n();
  const [count, setCount] = useState(1);
  const [min, setMin] = useState(2);
  const [max, setMax] = useState(4);
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border bg-card px-2 py-1.5 text-sm">
      <span className="pl-1 text-muted-foreground">{tr("Add", "Ավելացնել", "Добавить")}</span>
      <Input aria-label={tr("How many tables", "Քանի սեղան", "Сколько столов")} type="number" min={1} max={30} className="h-8 w-14 px-2" value={count} onChange={(e) => setCount(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} />
      <span className="text-muted-foreground">{tr("tables for", "սեղան՝", "стол(ов) на")}</span>
      <Input aria-label={tr("Min guests", "Նվազագույն հյուր", "Мин. гостей")} type="number" min={1} className="h-8 w-14 px-2" value={min} onChange={(e) => setMin(Math.max(1, Number(e.target.value) || 1))} />
      <span>–</span>
      <Input aria-label={tr("Max guests", "Առավելագույն հյուր", "Макс. гостей")} type="number" min={1} className="h-8 w-14 px-2" value={max} onChange={(e) => setMax(Math.max(1, Number(e.target.value) || 1))} />
      <span className="text-muted-foreground">{tr("guests", "հյուրի", "гостей")}</span>
      <Button size="xs" variant="solid" onClick={() => onAdd(count, Math.min(min, max), Math.max(min, max))}><Plus />{tr("Add", "Ավելացնել", "Добавить")}</Button>
    </div>
  );
}
