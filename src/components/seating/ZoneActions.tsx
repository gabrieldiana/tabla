import { TranslatedFields } from "@/components/app/TranslatedFields";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useI18n } from "@/lib/i18n";
import type { Floor, L10n, Zone } from "@/lib/domain/types";
import { removeZone } from "@/lib/domain/zones";
import type { FloorChange } from "./useFloorDraft";

export function ZoneActions({ floor, change, restaurantId, zone, onSelect, add = false }: { floor: Floor; change: FloorChange; restaurantId: string; zone?: Zone; onSelect?: (id: string) => void; add?: boolean }) {
  const { tr, pick, lang } = useI18n();
  const [action, setAction] = useState<"add" | "edit" | "delete" | null>(null);
  const [name, setName] = useState<L10n>({ am: "", en: "", ru: "" });
  const [destination, setDestination] = useState("");
  const occupied = !!zone && (floor.tables.some((t) => t.zoneId === zone.id) || floor.elements.some((e) => e.zoneId === zone.id));
  const others = floor.zones.filter((z) => z.id !== zone?.id);
  const open = (a: "add" | "edit" | "delete") => { setName(a === "edit" && zone ? { ...zone.name } : { am: "", en: "", ru: "" }); setDestination(""); setAction(a); };
  return <>
    {add && <Button variant="outline" size="sm" onClick={() => open("add")}><Plus />{tr("Add zone", "Ավելացնել գոտի", "Добавить зону")}</Button>}
    {zone && <>
      <Button variant="ghost" size="sm" onClick={() => open("edit")}><Pencil />{tr("Edit zone", "Խմբագրել գոտին", "Изменить зону")}</Button>
      <Button variant="ghost" size="sm" className="text-destructive" onClick={() => open("delete")}><Trash2 />{tr("Delete zone", "Ջնջել գոտին", "Удалить зону")}</Button>
    </>}
    <Dialog open={action !== null} onOpenChange={(o) => !o && setAction(null)}>
      <DialogContent>
        <DialogHeader><DialogTitle>{action === "delete" ? tr("Delete zone", "Ջնջել գոտին", "Удалить зону") : action === "edit" ? tr("Edit zone", "Խմբագրել գոտին", "Изменить зону") : tr("Add zone", "Ավելացնել գոտի", "Добавить зону")}</DialogTitle>
          <DialogDescription>{action === "delete" ? tr("Tables, room features and booking assignments are preserved. The removed zone's background image is not transferred.", "Սեղանները, սրահի տարրերն ու ամրագրումները պահպանվում են։ Գոտու ֆոնային նկարը չի տեղափոխվում։", "Столы, элементы зала и бронирования сохраняются. Фоновое изображение удаляемой зоны не переносится.") : tr("Use your own zone names. One name is enough; translations are optional.", "Օգտագործեք ձեր գոտիների անունները։ Մեկ անունը բավարար է, թարգմանություններն ըստ ցանկության են։", "Используйте свои названия зон. Достаточно одного названия; переводы необязательны.")}</DialogDescription>
        </DialogHeader>
        {action !== "delete" ? <TranslatedFields key={`${action}-${zone?.id ?? "new"}`} id="zone-name" label={tr("Zone name", "Գոտու անուն", "Название зоны")} value={name} onChange={setName} maxLength={80} /> : occupied ? others.length ? <div><Label>{tr("Move tables and room features to", "Տեղափոխել սեղաններն ու տարրերը", "Перенести столы и элементы в")}</Label><Select value={destination} onValueChange={setDestination}><SelectTrigger aria-label={tr("Destination zone", "Նպատակային գոտի", "Зона назначения")}><SelectValue /></SelectTrigger><SelectContent>{others.map((z) => <SelectItem key={z.id} value={z.id}>{pick(z.name)}</SelectItem>)}</SelectContent></Select></div> : <p className="text-sm text-muted-foreground">{tr("Add another zone first to move these tables and room features into it.", "Նախ ավելացրեք մեկ այլ գոտի՝ սեղաններն ու տարրերը տեղափոխելու համար։", "Сначала добавьте другую зону для переноса столов и элементов.")}</p> : <p>{zone && pick(zone.name)}</p>}
        <DialogFooter><Button variant="ghost" onClick={() => setAction(null)}>{tr("Cancel", "Չեղարկել", "Отмена")}</Button><Button variant={action === "delete" ? "destructive" : "solid"} disabled={action === "delete" ? occupied && !destination : !Object.values(name).some((n) => n.trim())} onClick={() => {
          if (action === "delete" && zone) { change((fl) => removeZone(fl, zone.id, destination || undefined)); onSelect?.(destination || others[0]?.id || ""); }
          else {
            const fallback = name[lang].trim() || name.am.trim() || name.en.trim() || name.ru.trim();
            const names = { am: name.am.trim() || fallback, en: name.en.trim() || fallback, ru: name.ru.trim() || fallback };
            if (action === "edit" && zone) change((fl) => ({ ...fl, zones: fl.zones.map((z) => z.id === zone.id ? { ...z, name: names } : z) }));
            else { const z: Zone = { id: crypto.randomUUID(), restaurantId, name: names, sort: Math.max(-1, ...floor.zones.map((x) => x.sort)) + 1, backgroundUrl: null }; change((fl) => ({ ...fl, zones: [...fl.zones, z] })); onSelect?.(z.id); }
          }
          setAction(null);
        }}>{action === "delete" ? tr("Delete zone", "Ջնջել գոտին", "Удалить зону") : tr("Apply", "Կիրառել", "Применить")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
