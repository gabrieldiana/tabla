import { useEffect, useMemo, useRef, useState } from "react";
import { Combine, Copy, ImagePlus, Magnet, MapPin, Maximize, Minimize, Plus, Search, Redo2, RotateCw, Trash2, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FloorCanvas } from "@/components/app/FloorCanvas";
import { FloorElementView } from "@/components/app/FloorElementView";
import { TableIcon } from "@/components/app/TableIcon";
import { confirmDialog } from "@/components/app/ConfirmHost";
import { repo } from "@/lib/data";
import { clampBox as clampToRoom, roomSize, resizedRoom, ELEMENT_SIZE, makeElement, nextFreeSpot, nextTableLabel } from "@/lib/domain/floor-elements";
import { SHAPE_SIZE } from "@/lib/domain/shapes";
import { FLOOR_ELEMENT_KINDS, TABLE_SHAPES, type DiningTable, type Floor, type FloorElement, type FloorElementKind, type TableShape, type Zone } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import { ELEMENT_LABEL, SHAPE_LABEL, TABLE_ATTRIBUTES } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { newCombination } from "./CombinationsPanel";
import { ZoneActions } from "./ZoneActions";
import { CustomTableDialog, type CustomTable } from "./CustomTableDialog";
import type { FloorChange } from "./useFloorDraft";
import type { SeatingSaveControl } from "./section-save";

const DEFAULT_SEATS: Record<TableShape, [number, number]> = {
  round2: [1, 2], square4: [2, 4], round6: [4, 6], long8: [6, 10], booth: [2, 4], hightop: [1, 2], lounge: [2, 5],
};
const MIN_TABLE = 50;

type Sel = { kind: "table" | "element"; id: string } | null;
type Drag = { mode: "move" | "resize"; kind: "table" | "element"; id: string; x: number; y: number; ox: number; oy: number; ow: number; oh: number; factor: number };

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || !!t.closest("[role=dialog],[role=listbox]"));

/** Level 3: drag-and-drop floor map with tables and room features (walls, windows, bar, terrace…). */
export function FloorMapEditor({ floor, change, checkpoint, undo, redo, canUndo, canRedo, zoneId, onZoneChange, restaurantId, saveControl, startCombining = false }: {
  restaurantId: string;
  floor: Floor;
  change: FloorChange;
  checkpoint: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  zoneId: string;
  onZoneChange: (id: string) => void;
  saveControl?: SeatingSaveControl;
  startCombining?: boolean;
}) {
  const { tr, tl, pick } = useI18n();
  const [sel, setSel] = useState<Sel>(null);
  const [combineMode, setCombineMode] = useState<string[] | null>(startCombining ? [] : null);
  const [expanded, setExpanded] = useState(false);
  const [tableSearch, setTableSearch] = useState("");
  const [focusTable, setFocusTable] = useState<DiningTable | null>(null);
  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") setExpanded(false); };
    document.addEventListener("keydown", close);
    return () => { document.body.style.overflow = previous; document.removeEventListener("keydown", close); };
  }, [expanded]);
  const [snapOn, setSnapOn] = useState(true);
  const [opacity, setOpacity] = useState(35);
  const fileRef = useRef<HTMLInputElement>(null);
  const mergeRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  useEffect(() => {
    if (combineMode) mergeRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [combineMode !== null]);

  const zone = floor.zones.find((z) => z.id === zoneId) ?? floor.zones[0];
  const dimensions = roomSize(zone);
  const clampBox = <T extends { x: number; y: number; w: number; h: number }>(box: T) => clampToRoom(box, dimensions);
  const zoneTables = floor.tables.filter((t) => t.zoneId === zone?.id);
  const zoneElements = floor.elements.filter((e) => e.zoneId === zone?.id);
  const table = sel?.kind === "table" ? floor.tables.find((t) => t.id === sel.id) ?? null : null;
  const element = sel?.kind === "element" ? floor.elements.find((e) => e.id === sel.id) ?? null : null;
  const step = snapOn ? 10 : 1;
  const snap = (v: number) => Math.round(v / step) * step;

  const updateTable = (id: string, patch: Partial<DiningTable>, record = true) => change((fl) => ({ ...fl, tables: fl.tables.map((t) => (t.id === id ? { ...t, ...patch } : t)) }), { record });
  const rotateTable = (t: DiningTable) => {
    setSel({ kind: "table", id: t.id });
    updateTable(t.id, { ...clampBox({ x: t.x + (t.w - t.h) / 2, y: t.y + (t.h - t.w) / 2, w: t.h, h: t.w }), rotation: (t.rotation + 90) % 360 });
  };
  const updateElement = (id: string, patch: Partial<FloorElement>, record = true) => change((fl) => ({ ...fl, elements: fl.elements.map((e) => (e.id === id ? clampBox({ ...e, ...patch }) : e)) }), { record });
  const updateZone = (id: string, patch: Partial<Zone>) => change((fl) => ({ ...fl, zones: fl.zones.map((z) => (z.id === id ? { ...z, ...patch } : z)) }));

  const addTable = (shape: TableShape, custom?: CustomTable) => {
    if (!zone) return;
    const size = custom ? { w: custom.w, h: custom.h } : SHAPE_SIZE[shape];
    const spot = nextFreeSpot(shape, zoneTables, size, dimensions);
    const t: DiningTable = {
      id: crypto.randomUUID(), restaurantId: zone.restaurantId, zoneId: zone.id, label: nextTableLabel(floor.tables.map((x) => x.label)), shape,
      minSeats: DEFAULT_SEATS[shape][0], maxSeats: DEFAULT_SEATS[shape][1], ...spot, ...size, rotation: 0, attributes: [], onlineBookable: true,
      ...(custom ? { label: custom.label, minSeats: custom.minSeats, maxSeats: custom.maxSeats } : {}),
    };
    change((fl) => ({ ...fl, tables: [...fl.tables, t] }));
    setSel({ kind: "table", id: t.id });
  };
  const addElement = (kind: FloorElementKind) => {
    if (!zone) return;
    const n = zoneElements.filter((e) => e.kind === kind).length;
    const size = ELEMENT_SIZE[kind];
    const el = makeElement(kind, zone.id, zone.restaurantId, crypto.randomUUID(), { x: dimensions.width / 2 - size.w / 2 + n * 20, y: dimensions.height / 2 - size.h / 2 + n * 20 }, dimensions);
    change((fl) => ({ ...fl, elements: [...fl.elements, el] }));
    setSel({ kind: "element", id: el.id });
  };
  const removeSelected = async () => {
    if (table) {
      if (!(await confirmDialog({ title: tr(`Delete table ${table.label}?`, `Ջնջե՞լ ${table.label} սեղանը`, `Удалить стол ${table.label}?`), danger: true }))) return;
      change((fl) => ({ ...fl, tables: fl.tables.filter((t) => t.id !== table.id), combinations: fl.combinations.filter((c) => !c.tableIds.includes(table.id)) }));
    } else if (element) {
      change((fl) => ({ ...fl, elements: fl.elements.filter((e) => e.id !== element.id) }));
    }
    setSel(null);
  };
  const duplicate = () => {
    if (table) {
      const copy: DiningTable = { ...table, id: crypto.randomUUID(), label: nextTableLabel(floor.tables.map((t) => t.label)), ...clampBox({ x: table.x + 30, y: table.y + 30, w: table.w, h: table.h }) };
      change((fl) => ({ ...fl, tables: [...fl.tables, copy] }));
      setSel({ kind: "table", id: copy.id });
    } else if (element) {
      const copy = clampBox({ ...element, id: crypto.randomUUID(), x: element.x + 20, y: element.y + 20 });
      change((fl) => ({ ...fl, elements: [...fl.elements, copy] }));
      setSel({ kind: "element", id: copy.id });
    }
  };
  const nudge = (dx: number, dy: number) => {
    if (table) updateTable(table.id, clampBox({ x: table.x + dx, y: table.y + dy, w: table.w, h: table.h }));
    else if (element) updateElement(element.id, { x: element.x + dx, y: element.y + dy });
  };

  // Keyboard: arrows move (Shift = 1 unit), Delete removes, Ctrl/⌘+D duplicates, Ctrl/⌘+Z undoes, Esc deselects.
  const keys = useRef({ nudge, removeSelected, duplicate, undo, redo, step });
  keys.current = { nudge, removeSelected, duplicate, undo, redo, step };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const k = keys.current;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) k.redo(); else k.undo(); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); k.redo(); return; }
      if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); k.duplicate(); return; }
      if (e.key === "Escape") { setSel(null); setCombineMode(null); return; }
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); void k.removeSelected(); return; }
      const d = e.shiftKey ? 1 : k.step;
      const move: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
      const m = move[e.key];
      if (m) { e.preventDefault(); k.nudge(m[0], m[1]); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const startDrag = (e: React.PointerEvent, kind: "table" | "element", box: { id: string; x: number; y: number; w: number; h: number }, mode: Drag["mode"], factor: number) => {
    e.stopPropagation();
    if (combineMode && kind === "table") {
      setCombineMode((ids) => (ids ? (ids.includes(box.id) ? ids.filter((x) => x !== box.id) : [...ids, box.id]) : ids));
      return;
    }
    setSel({ kind, id: box.id });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    checkpoint();
    drag.current = { mode, kind, id: box.id, x: e.clientX, y: e.clientY, ox: box.x, oy: box.y, ow: box.w, oh: box.h, factor };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / d.factor;
    const dy = (e.clientY - d.y) / d.factor;
    if (d.mode === "move") {
      const box = clampBox({ x: snap(d.ox + dx), y: snap(d.oy + dy), w: d.ow, h: d.oh });
      if (d.kind === "table") updateTable(d.id, { x: box.x, y: box.y }, false);
      else updateElement(d.id, { x: box.x, y: box.y }, false);
    } else {
      const min = d.kind === "table" ? MIN_TABLE : 12;
      const w = Math.max(min, Math.min(dimensions.width - d.ox, snap(d.ow + dx)));
      const h = Math.max(min, Math.min(dimensions.height - d.oy, snap(d.oh + dy)));
      if (d.kind === "table") updateTable(d.id, { w, h }, false);
      else updateElement(d.id, { w, h }, false);
    }
  };
  const onUp = () => {
    drag.current = null;
  };

  const handle = (kind: "table" | "element", box: { id: string; x: number; y: number; w: number; h: number }, factor: number) => (
    <span
      role="presentation"
      onPointerDown={(e) => startDrag(e, kind, box, "resize", factor)}
      className="absolute -bottom-2 -right-2 z-10 size-4 cursor-nwse-resize rounded-full border-2 border-card bg-primary shadow"
    />
  );
  const label = (id: string) => floor.tables.find((t) => t.id === id)?.label ?? "?";
  const seats = useMemo(() => zoneTables.reduce((a, t) => a + t.maxSeats, 0), [zoneTables]);

  return (
    <div data-testid="floor-map-editor" className={cn("space-y-3", expanded && "fixed inset-0 z-50 overflow-y-auto bg-background p-4 sm:p-6")} >
      <div className="flex flex-wrap items-center justify-end gap-1.5">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f || !zone) return;
            const url = await repo().uploadFile("floor_plan", f);
            updateZone(zone.id, { backgroundUrl: url });
            e.target.value = "";
          }} />
          {zone?.backgroundUrl && <Button variant="ghost" size="sm" onClick={() => updateZone(zone.id, { backgroundUrl: null })}><X />{tr("Remove image", "Հեռացնել նկարը", "Убрать фото")}</Button>}
      </div>
      <section aria-label={tr("Zones", "Գոտիներ", "Зоны")} className="overflow-hidden rounded-2xl border bg-card">
        <div className="space-y-3 p-4">
          <div>
            <h2 className="text-sm font-bold">{tr("Zones", "Գոտիներ", "Зоны")}</h2>
            <p className="mt-1 text-xs text-muted-foreground">{tr("Select a zone. The builder shows only this zone.", "Ընտրեք գոտին․ խմբագրիչը ցույց է տալիս միայն այդ գոտին։", "Выберите зону. Редактор показывает только эту зону.")}</p>
          </div>
          <div className="min-w-0 overflow-hidden">
            <Tabs value={zone?.id ?? ""} onValueChange={(v) => { onZoneChange(v); setSel(null); }}>
              <TabsList className="no-scrollbar max-w-full justify-start overflow-x-auto">
                {floor.zones.map((z) => <TabsTrigger key={z.id} value={z.id}>{pick(z.name)}</TabsTrigger>)}
              </TabsList>
            </Tabs>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-accent/50 px-4 py-3">
          <div className="min-w-0">
            <p className="eyebrow">{tr("Manage zones", "Կառավարել գոտիները", "Управление зонами")}</p>
            {zone && <p className="mt-1 text-sm font-semibold">{pick(zone.name)}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-1">
            <ZoneActions floor={floor} change={change} restaurantId={restaurantId} {...(zone ? { zone } : {})} add onSelect={(id) => { onZoneChange(id); setSel(null); setCombineMode(null); }} />
          </div>
        </div>
        <div className="px-4 pb-4">{saveControl?.({ kind: "zones" })}</div>
      </section>
      <div className="flex justify-end">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="ghost" size="icon-sm" disabled={!canUndo} onClick={undo} aria-label={tr("Undo", "Հետարկել", "Отменить")} title="Ctrl/⌘ + Z"><Undo2 /></Button>
          <Button variant="ghost" size="icon-sm" disabled={!canRedo} onClick={redo} aria-label={tr("Redo", "Վերադարձնել", "Повторить")} title="Ctrl/⌘ + Shift + Z"><Redo2 /></Button>

        </div>
      </div>

      <div className={cn("grid items-start gap-5", expanded ? "xl:grid-cols-[minmax(0,1fr)_280px]" : "2xl:grid-cols-[minmax(0,1fr)_280px]")}>
        <section data-testid="floor-map-builder" aria-label={tr("Floor map builder", "Սրահի քարտեզի խմբագրիչ", "Редактор карты зала")} className="min-w-0 space-y-3 rounded-3xl border bg-card p-3 sm:p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <Label htmlFor="find-floor-table" className="inline-flex items-center gap-2"><Search className="size-4" />{tr("Find table", "Գտնել սեղան", "Найти стол")}</Label>
              <Input id="find-floor-table" value={tableSearch} onChange={(e) => setTableSearch(e.target.value)} placeholder={tr("Table name or number, in any zone", "Սեղանի անուն կամ համար՝ ցանկացած գոտում", "Название или номер стола в любой зоне")} />
              {tableSearch.trim() && <div className="max-h-48 overflow-y-auto rounded-xl border p-2" role="region" aria-label={tr("Matching tables", "Գտնված սեղաններ", "Найденные столы")}>
                {floor.tables.filter((t) => t.label.toLowerCase().includes(tableSearch.trim().toLowerCase())).map((t) => <Button key={t.id} variant="ghost" size="sm" className="mr-1 mb-1" onClick={() => { onZoneChange(t.zoneId); setSel({ kind: "table", id: t.id }); setFocusTable({ ...t }); setTableSearch(""); }}>{tr("Table", "Սեղան", "Стол")} {t.label} · {pick(floor.zones.find((z) => z.id === t.zoneId)?.name ?? { am: "", en: "", ru: "" })}</Button>)}
                {!floor.tables.some((t) => t.label.toLowerCase().includes(tableSearch.trim().toLowerCase())) && <p className="text-sm text-muted-foreground">{tr("No matching tables", "Համապատասխան սեղաններ չկան", "Подходящих столов нет")}</p>}
              </div>}
            </div>
            <Button variant="outline" onClick={() => setExpanded((v) => !v)}>{expanded ? <Minimize /> : <Maximize />}{expanded ? tr("Exit full screen", "Դուրս գալ ամբողջ էկրանից", "Выйти из полного экрана") : tr("Full screen", "Ամբողջ էկրանով", "На весь экран")}</Button>
          </div>
          {zone && <div className="rounded-2xl bg-secondary/60 p-3">
            <p className="mb-2 text-sm font-semibold">{tr("Room size", "Սրահի չափ", "Размер зала")}</p>
            <div className="grid grid-cols-2 gap-3">
              {(["width", "height"] as const).map((axis) => <div key={axis}><Label htmlFor={`room-${axis}`}>{axis === "width" ? tr("Room width", "Սրահի լայնություն", "Ширина зала") : tr("Room height", "Սրահի բարձրություն", "Высота зала")}</Label><Input id={`room-${axis}`} type="number" min={axis === "width" ? 1000 : 620} max={10000} step={100} value={dimensions[axis]} onChange={(e) => { const next = resizedRoom({ ...dimensions, [axis]: Number(e.target.value) || dimensions[axis] }, [...zoneTables, ...zoneElements]); updateZone(zone.id, { canvasWidth: next.width, canvasHeight: next.height }); }} /></div>)}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{tr("Drawing units, not metres. Enlarge the room for more tables; existing positions stay unchanged. The room cannot shrink past existing objects.", "Գծագրի միավորներ են, ոչ թե մետրեր։ Մեծացրեք սրահը՝ ավելի շատ սեղանների համար․ եղած դիրքերը չեն փոխվում։ Սրահը չի փոքրանում եղած տարրերի սահմաններից ներս։", "Единицы рисунка, не метры. Увеличьте зал для дополнительных столов — их позиции сохраняются. Нельзя уменьшить зал за границы существующих объектов.")}</p>
          </div>}
          {zone && <div className="flex items-center gap-3 rounded-2xl bg-primary px-4 py-3 text-primary-foreground" aria-live="polite">
            <MapPin className="size-6 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs">{tr("Editing zone", "Խմբագրվող գոտի", "Редактируемая зона")}</p>
              <h2 className="break-words text-xl font-semibold">{pick(zone.name)}</h2>
              <p className="mt-1 text-xs">{tr(`${zoneTables.length} tables · ${seats} seats`, `${zoneTables.length} սեղան · ${seats} տեղ`, `${zoneTables.length} столов · ${seats} мест`)}</p>
            </div>
          </div>}



          {combineMode && (
            <div ref={mergeRef} className="flex flex-wrap items-center gap-2 rounded-2xl bg-info-soft px-4 py-2 text-sm text-info">
              <Combine className="size-4" />
              <span className="font-semibold">{tr("Tap the tables to merge", "Սեղմեք միացվող սեղաններին", "Нажмите на столы для объединения")}: {combineMode.map(label).join(" + ") || "—"}</span>
              <span className="flex-1" />
              <Button size="xs" variant="solid" disabled={combineMode.length < 2} onClick={() => {
                const parts = combineMode.map((id) => floor.tables.find((t) => t.id === id)).filter((t): t is DiningTable => !!t);
                change((fl) => ({ ...fl, combinations: [...fl.combinations, newCombination(parts, crypto.randomUUID())] }));
                setCombineMode(null);
              }}>{tr("Create", "Ստեղծել", "Создать")}</Button>
              <Button size="xs" variant="ghost" onClick={() => setCombineMode(null)}>{tr("Cancel", "Չեղարկել", "Отмена")}</Button>
            </div>
          )}

          {zone && (
            <div onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
              <FloorCanvas
                key={zone.id}
                canvasWidth={dimensions.width}
                canvasHeight={dimensions.height}
                focusBox={focusTable?.zoneId === zone.id ? focusTable : null}
                zoomable
                background={zone.backgroundUrl}
                backgroundOpacity={opacity / 100}
                onBackgroundPointerDown={() => setSel(null)}
                overlay={zoneTables.length === 0 && zoneElements.length === 0 ? (
                  <div className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center">
                    <p className="max-w-sm rounded-2xl bg-card/90 px-4 py-3 text-sm text-muted-foreground shadow-soft">{tr("Use the Tables and Room controls to add items to this zone.", "Այս գոտում տարրեր ավելացնելու համար օգտագործեք «Սեղաններ» և «Սրահ» բաժինները։", "Используйте разделы «Столы» и «Зал», чтобы добавить объекты в эту зону.")}</p>
                  </div>
                ) : undefined}
              >
                {(scale, zoom) => (
                  <>
                    {zoneElements.map((el) => (
                      <FloorElementView
                        key={el.id}
                        element={el}
                        scale={scale}
                        selected={sel?.id === el.id}
                        role="button"
                        tabIndex={0}
                        aria-label={el.label || tl(ELEMENT_LABEL[el.kind])}
                        onPointerDown={(e) => startDrag(e, "element", el, "move", scale * zoom)}
                        className={cn("touch-none select-none", combineMode ? "pointer-events-none opacity-60" : "cursor-move", sel?.id === el.id && "z-10")}
                      >
                        {sel?.id === el.id && handle("element", el, scale * zoom)}
                      </FloorElementView>
                    ))}
                    {zoneTables.map((t) => {
                      const inCombo = combineMode?.includes(t.id);
                      return (
                        <div
                          key={t.id}
                          className={cn("absolute rounded-3xl", sel?.id === t.id && !combineMode && "z-20 ring-2 ring-primary ring-offset-2 ring-offset-cream", inCombo && "ring-2 ring-info ring-offset-2 ring-offset-cream")}
                          style={{ left: t.x * scale, top: t.y * scale, width: t.w * scale, height: t.h * scale }}
                        >
                        <div
                          role="button"
                          tabIndex={0}
                          aria-label={`${tr("Table", "Սեղան", "Стол")} ${t.label}`}
                          onPointerDown={(e) => startDrag(e, "table", t, "move", scale * zoom)}
                          onFocus={() => !combineMode && setSel({ kind: "table", id: t.id })}
                          className={cn("absolute inset-0 touch-none select-none rounded-3xl", combineMode ? "cursor-pointer" : "cursor-move")}
                        >
                          <TableIcon shape={t.shape} footprint={t} className="size-full" />
                          <span className="absolute -top-1 left-1/2 -translate-x-1/2 rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground ring-2 ring-card">{t.label}</span>
                          <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-card px-2 py-0.5 text-[10px] font-semibold text-muted-foreground ring-1 ring-border">{t.minSeats}–{t.maxSeats}</span>
                          {sel?.id === t.id && !combineMode && handle("table", t, scale * zoom)}
                        </div>
                        {!combineMode && <Button variant="outline" size="icon-sm" className="absolute -right-4 top-1/2 z-10 -translate-y-1/2 rounded-full bg-card shadow-sm"
                          aria-label={tr(`Rotate table ${t.label} 90°`, `Պտտել ${t.label} սեղանը 90°`, `Повернуть стол ${t.label} на 90°`)}
                          title={tr(`Rotate table ${t.label} 90°`, `Պտտել ${t.label} սեղանը 90°`, `Повернуть стол ${t.label} на 90°`)}
                          onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); rotateTable(t); }}><RotateCw /></Button>}
                        </div>
                      );
                    })}
                  </>
                )}
              </FloorCanvas>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <div className="w-full space-y-1">
              <label className="flex items-center gap-2"><Switch checked={snapOn} onCheckedChange={setSnapOn} aria-describedby="floor-grid-help" aria-label={tr("Align tables to grid", "Հավասարեցնել սեղանները ցանցին", "Выравнивать столы по сетке")} /><Magnet className="size-3.5" />{tr("Align tables to grid", "Հավասարեցնել սեղանները ցանցին", "Выравнивать столы по сетке")}</label>
              <p id="floor-grid-help" className="leading-relaxed">{tr("On: tables and room objects move and resize in fixed steps for easy alignment. Off: position and size them freely.", "Միացված՝ սեղաններն ու սրահի տարրերը տեղափոխվում և չափափոխվում են հավասար քայլերով՝ հեշտ հավասարեցնելու համար։ Անջատված՝ տեղադրեք և չափափոխեք ազատորեն։", "Включено: столы и объекты зала перемещаются и меняют размер с фиксированным шагом для удобного выравнивания. Выключено: размещайте и меняйте размер свободно.")} <span className="ml-2">{tr("Scroll or pinch to zoom · drag the floor to move around · arrows nudge · Del removes", "Պտտեք կամ սեղմեք երկու մատով՝ մեծացնելու համար · քաշեք հատակը՝ տեղաշարժվելու · սլաքներով տեղափոխեք · Del՝ ջնջել", "Колесо или щипок — масштаб · тяните пол — перемещение · стрелки двигают · Del удаляет")}</span></p>
            </div>
            {zone?.backgroundUrl && (
              <label className="flex w-48 items-center gap-2">{tr("Image", "Նկար", "Фото")}<Slider aria-label={tr("Room image visibility", "Նկարի տեսանելիություն", "Видимость фото")} min={0} max={100} step={5} value={[opacity]} onValueChange={(v) => setOpacity(v[0] ?? 35)} /></label>
            )}

          </div>
          {saveControl?.({ kind: "map", id: zoneId })}
        </section>

        <aside className={cn("grid min-w-0 items-start gap-4", expanded ? "grid-cols-1" : "md:grid-cols-2 2xl:grid-cols-1")}>
          <div className={cn("grid min-w-0 gap-4", expanded ? "grid-cols-1" : "sm:grid-cols-2 md:col-span-2 2xl:col-span-1 2xl:grid-cols-1")}>
            <section aria-label={tr("Tables", "Սեղաններ", "Столы")} className="overflow-hidden rounded-2xl border bg-card">
              <div className="p-4">
                <h2 className="text-sm font-bold">{tr("Tables", "Սեղաններ", "Столы")}{zone && <span className="mt-1 block text-xs font-normal text-muted-foreground">{pick(zone.name)}</span>}</h2>
                <p className="mt-1 text-xs text-muted-foreground">{tr("Choose a shape to add a table to the selected zone.", "Ընտրեք ձևը՝ ընտրված գոտում սեղան ավելացնելու համար։", "Выберите форму, чтобы добавить стол в выбранную зону.")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t bg-accent/50 px-4 py-3">
              {TABLE_SHAPES.map((shape) => (
                <button key={shape} type="button" onClick={() => addTable(shape)} aria-label={tr(`Add table: ${tl(SHAPE_LABEL[shape])}`, `Ավելացնել սեղան՝ ${tl(SHAPE_LABEL[shape])}`, `Добавить стол: ${tl(SHAPE_LABEL[shape])}`)} className="flex shrink-0 items-center gap-2 rounded-2xl border bg-card px-3 py-1.5 text-xs font-semibold hover:border-primary hover:bg-accent">
                  <TableIcon shape={shape} className="size-8" />
                  <span className="text-left">{tl(SHAPE_LABEL[shape])}</span>
                  <Plus className="size-3.5 text-primary" />
                </button>
              ))}
              <CustomTableDialog nextLabel={nextTableLabel(floor.tables.map((t) => t.label))} disabled={!zone} onAdd={(custom) => addTable(custom.shape, custom)} />
              </div>
              <div className="px-4 pb-4">{saveControl?.({ kind: "tables", id: zoneId })}</div>
            </section>
            <section aria-label={tr("Room", "Սրահ", "Зал")} className="overflow-hidden rounded-2xl border bg-card">
              <div className="p-4">
                <h2 className="text-sm font-bold">{tr("Room", "Սրահ", "Зал")}{zone && <span className="mt-1 block text-xs font-normal text-muted-foreground">{pick(zone.name)}</span>}</h2>
                <p className="mt-1 text-xs text-muted-foreground">{tr("Add walls, windows and other features to the selected zone.", "Ավելացրեք պատեր, պատուհաններ և այլ տարրեր ընտրված գոտում։", "Добавьте стены, окна и другие элементы в выбранную зону.")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t bg-accent/50 px-4 py-3">
              {FLOOR_ELEMENT_KINDS.map((kind) => (
                <button key={kind} type="button" onClick={() => addElement(kind)} aria-label={tr(`Add ${tl(ELEMENT_LABEL[kind])}`, `Ավելացնել՝ ${tl(ELEMENT_LABEL[kind])}`, `Добавить: ${tl(ELEMENT_LABEL[kind])}`)} className="flex shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs font-semibold hover:border-primary hover:bg-accent">
                  <ElementSwatch kind={kind} />
                  {tl(ELEMENT_LABEL[kind])}
                </button>
              ))}
              </div>
              <div className="px-4 pb-4">{saveControl?.({ kind: "room", id: zoneId })}</div>
            </section>
          </div>
          {table ? (
            <section className="surface space-y-3 p-4" aria-label={tr("Selected table", "Ընտրված սեղան", "Выбранный стол")}>
              <div className="flex items-center gap-3">
                <TableIcon shape={table.shape} className="size-14" />
                <div>
                  <p className="eyebrow">{tr("Table", "Սեղան", "Стол")}</p>
                  <p className="font-display text-2xl">{table.label}</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div><Label htmlFor="t-label">{tr("Name", "Անուն", "Номер")}</Label><Input id="t-label" value={table.label} onChange={(e) => updateTable(table.id, { label: e.target.value })} /></div>
                <div><Label htmlFor="t-min">{tr("Min", "Նվազ.", "Мин.")}</Label><Input id="t-min" type="number" min={1} value={table.minSeats} onChange={(e) => updateTable(table.id, { minSeats: Math.max(1, Number(e.target.value)) })} /></div>
                <div><Label htmlFor="t-max">{tr("Max", "Առավ.", "Макс.")}</Label><Input id="t-max" type="number" min={1} value={table.maxSeats} onChange={(e) => updateTable(table.id, { maxSeats: Math.max(table.minSeats, Number(e.target.value)) })} /></div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><Label htmlFor="t-width">{tr("Width", "Լայնություն", "Ширина")}</Label><Input id="t-width" type="number" min={MIN_TABLE} max={dimensions.width} value={Math.round(table.w)} onChange={(e) => updateTable(table.id, clampBox({ x: table.x, y: table.y, w: Math.max(MIN_TABLE, Number(e.target.value) || MIN_TABLE), h: table.h }))} /></div>
                <div><Label htmlFor="t-height">{tr("Height", "Բարձրություն", "Высота")}</Label><Input id="t-height" type="number" min={MIN_TABLE} max={dimensions.height} value={Math.round(table.h)} onChange={(e) => updateTable(table.id, clampBox({ x: table.x, y: table.y, w: table.w, h: Math.max(MIN_TABLE, Number(e.target.value) || MIN_TABLE) }))} /></div>
              </div>
              <div>
                <Label>{tr("Shape", "Ձև", "Форма")}</Label>
                <Select value={table.shape} onValueChange={(v) => updateTable(table.id, { shape: v as TableShape })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent className="rounded-2xl">{TABLE_SHAPES.map((s) => <SelectItem key={s} value={s}>{tl(SHAPE_LABEL[s])}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label>{tr("Zone", "Գոտի", "Зона")}</Label>
                <Select value={table.zoneId} onValueChange={(v) => updateTable(table.id, { zoneId: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent className="rounded-2xl">{floor.zones.map((z) => <SelectItem key={z.id} value={z.id}>{pick(z.name)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label className="mb-1.5 block">{tr("Details", "Մանրամասներ", "Особенности")}</Label>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(TABLE_ATTRIBUTES).map(([k, v]) => {
                    const on = table.attributes.includes(k);
                    return <button key={k} type="button" onClick={() => updateTable(table.id, { attributes: on ? table.attributes.filter((a) => a !== k) : [...table.attributes, k] })} className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold", on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-secondary")}>{tl(v)}</button>;
                  })}
                </div>
              </div>
              <label className="flex items-center justify-between gap-3 rounded-2xl bg-secondary/70 px-3 py-2.5 text-sm">
                <span>{tr("Guests can book it online", "Հյուրերը կարող են ամրագրել առցանց", "Можно бронировать онлайн")}</span>
                <Switch checked={table.onlineBookable} onCheckedChange={(v) => updateTable(table.id, { onlineBookable: v })} />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={duplicate}><Copy />{tr("Duplicate", "Կրկնօրինակել", "Дублировать")}</Button>
                <Button variant="ghost" size="sm" className="text-destructive" onClick={() => void removeSelected()}><Trash2 />{tr("Delete", "Ջնջել", "Удалить")}</Button>
              </div>
              {saveControl?.({ kind: "table", id: table.id })}
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

const SWATCH: Record<FloorElementKind, string> = {
  wall: "h-1.5 w-5 rounded-sm bg-primary-deep/85",
  window: "h-1.5 w-5 rounded-sm border border-info/70 bg-info-soft",
  door: "size-3.5 rounded-br-full border border-dashed border-primary/60",
  bar: "h-2.5 w-5 rounded-md border border-oak bg-oak/35",
  terrace: "h-3.5 w-5 rounded-md border-2 border-dashed border-primary/45 bg-mint/25",
  pillar: "size-3 rounded-full bg-muted-foreground/60",
  plant: "size-3.5 rounded-full bg-mint ring-1 ring-primary/30",
  stage: "h-3 w-5 rounded-md border border-primary/30 bg-secondary",
  service: "h-3 w-5 rounded-md border border-muted-foreground/30 bg-muted floor-hatch",
};

function ElementSwatch({ kind, big }: { kind: FloorElementKind; big?: boolean }) {
  return <span aria-hidden className={cn("grid shrink-0 place-items-center", big ? "size-14 rounded-2xl bg-secondary" : "size-5")}><span className={cn(SWATCH[kind], big && "scale-[2]")} /></span>;
}
