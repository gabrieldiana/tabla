import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { repo } from "@/lib/data";
import { useWrite } from "@/lib/data/queries";
import { reassignmentSuggestions } from "@/lib/domain/table-reassignment";
import type { DiningTable, Reservation, Zone } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";

export function BookingTableEditor({ reservation, tables, zones }: { reservation: Reservation; tables: DiningTable[]; zones: Zone[] }) {
  const { tr, pick } = useI18n();
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState(reservation.tableIds);
  const update = useWrite((ids: string[]) => repo().updateReservation(reservation.id, { tableIds: ids }), tr("Table assignment saved", "Սեղանների նշանակումը պահպանվել է", "Назначение столов сохранено"));
  const capacity = tables.filter((t) => selected.includes(t.id)).reduce((sum, t) => sum + t.maxSeats, 0);
  // Refetch the inventory on opening; final availability is checked by the write operation.
  const { isFetching } = useQuery({ queryKey: ["floor"], queryFn: () => repo().getFloor(), enabled: editing });
  if (!editing) return <Button size="sm" variant="outline" onClick={() => { setSelected(reservation.tableIds); setEditing(true); }}><ArrowLeftRight />{tr("Change table", "Փոխել սեղանը", "Изменить стол")}</Button>;
  return <section className="space-y-3 rounded-2xl border p-3" aria-label={tr("Change table", "Փոխել սեղանը", "Изменить стол")}>
    <p className="font-semibold">{tr("Choose tables", "Ընտրեք սեղանները", "Выберите столы")}</p>
    <p className="text-xs text-muted-foreground">{tr("Similar-sized tables appear first. Choose any size or several tables. Availability is checked when saving.", "Նման չափի սեղանները ցուցադրված են սկզբում։ Ընտրեք ցանկացած չափի մեկ կամ մի քանի սեղան։ Հասանելիությունը ստուգվում է պահպանելիս։", "Столы похожего размера показаны первыми. Выберите любой размер или несколько столов. Доступность проверяется при сохранении.")}</p>
    <div className="max-h-60 space-y-2 overflow-y-auto">
      {reassignmentSuggestions(tables, reservation).map((t) => <label key={t.id} className="flex cursor-pointer items-center gap-3 rounded-xl border p-3">
        <Checkbox checked={selected.includes(t.id)} disabled={update.isPending} onCheckedChange={(checked) => setSelected((ids) => checked ? [...ids, t.id] : ids.filter((id) => id !== t.id))} />
        <span className="min-w-0"><span className="block font-semibold">{tr(`Table ${t.label}`, `Սեղան ${t.label}`, `Стол ${t.label}`)}</span><span className="text-xs text-muted-foreground">{pick(zones.find((z) => z.id === t.zoneId)?.name ?? { am: "", en: "", ru: "" })} · {tr(`${t.minSeats}–${t.maxSeats} guests`, `${t.minSeats}–${t.maxSeats} անձ`, `${t.minSeats}–${t.maxSeats} гостей`)}</span></span>
      </label>)}
    </div>
    {selected.length > 0 && capacity < reservation.partySize && <p role="status" className="text-xs text-warning-foreground">{tr("Fewer seats than guests. You can still save this manual assignment.", "Նստատեղերը հյուրերից քիչ են։ Կարող եք պահպանել այս ձեռքով նշանակումը։", "Мест меньше, чем гостей. Вы всё равно можете сохранить ручное назначение.")}</p>}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="solid" disabled={!selected.length || update.isPending || isFetching} onClick={() => update.mutate(selected, { onSuccess: () => setEditing(false) })}>{tr("Save tables", "Պահպանել սեղանները", "Сохранить столы")}</Button>
      <Button size="sm" variant="ghost" disabled={update.isPending} onClick={() => setEditing(false)}>{tr("Cancel", "Չեղարկել", "Отмена")}</Button>
    </div>
  </section>;
}