import { useState, type ReactNode } from "react";
import { Combine, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { DiningTable, Floor, TableCombination } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import type { FloorChange } from "./useFloorDraft";

export function newCombination(parts: DiningTable[], id: string): TableCombination {
  return {
    id, restaurantId: parts[0]?.restaurantId ?? "", name: parts.map((p) => p.label).join(" + "), tableIds: parts.map((p) => p.id),
    minSeats: Math.max(...parts.map((p) => p.maxSeats)) + 1, maxSeats: parts.reduce((a, t) => a + t.maxSeats, 0),
  };
}

/** Combinable tables (e.g. 5 + 6 = 8 seats). On the map hosts tap tables; in the list they tick them. */
export function CombinationsPanel({ floor, change, zoneId, onStartMerge, saveControl }: { floor: Floor; change: FloorChange; zoneId?: string; onStartMerge?: () => void; saveControl?: ReactNode }) {
  const { tr, pick } = useI18n();
  const [picking, setPicking] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const selectedTables = floor.tables.filter((t) => ids.includes(t.id));
  const totalSeats = selectedTables.reduce((sum, t) => sum + t.maxSeats, 0);
  const label = (id: string) => floor.tables.find((t) => t.id === id)?.label ?? "?";
  const combos = zoneId ? floor.combinations.filter((c) => c.tableIds.some((id) => floor.tables.find((t) => t.id === id)?.zoneId === zoneId)) : floor.combinations;
  const setCombo = (id: string, patch: Partial<TableCombination>) => change((fl) => ({ ...fl, combinations: fl.combinations.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));

  return (
    <section className="surface p-4">
      <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h2 className="text-lg">{tr("Combinable tables", "Միացվող սեղաններ", "Объединяемые столы")}</h2>
        <Button size="xs" variant="default" onClick={() => { setIds([]); setPicking(true); }}><Combine />{tr("New", "Նոր", "Новое")}</Button>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">{tr("Save groups of tables you can push together for a larger party. Minimum and maximum guests set the group size; a booking uses all tables in the group.", "Պահպանեք սեղանների խմբեր, որոնք կարող եք միացնել մեծ խմբի համար։ Նվազագույն և առավելագույն հյուրերը սահմանում են խմբի չափը․ ամրագրումը զբաղեցնում է խմբի բոլոր սեղանները։", "Сохраните группы столов, которые можно сдвинуть для большой компании. Минимум и максимум гостей задают размер компании; бронь занимает все столы группы.")}</p>
      <ul className="space-y-2">
        {combos.map((c) => (
          <li key={c.id} className="rounded-2xl bg-secondary/70 px-3 py-3 text-sm">
            <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <span className="min-w-0 font-semibold">{tr("Tables", "Սեղաններ", "Столы")}: {c.tableIds.map(label).join(" + ")}</span>
            <Button size="icon-xs" variant="ghost" aria-label={tr("Remove", "Հեռացնել", "Удалить")} onClick={() => change((fl) => ({ ...fl, combinations: fl.combinations.filter((x) => x.id !== c.id) }))}><X /></Button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="min-w-0 text-xs text-muted-foreground">{tr("Minimum guests", "Նվազագույն հյուրեր", "Минимум гостей")}
                <Input aria-label={tr("Minimum guests", "Նվազագույն հյուրեր", "Минимум гостей")} type="number" className="mt-1 h-8 px-2 text-foreground" value={c.minSeats} onChange={(e) => setCombo(c.id, { minSeats: Number(e.target.value) })} />
              </label>
              <label className="min-w-0 text-xs text-muted-foreground">{tr("Maximum guests", "Առավելագույն հյուրեր", "Максимум гостей")}
                <Input aria-label={tr("Maximum guests", "Առավելագույն հյուրեր", "Максимум гостей")} type="number" className="mt-1 h-8 px-2 text-foreground" value={c.maxSeats} onChange={(e) => setCombo(c.id, { maxSeats: Number(e.target.value) })} />
              </label>
            </div>
          </li>
        ))}
        {combos.length === 0 && <li className="text-sm text-muted-foreground">{zoneId ? tr("None in this zone yet.", "Այս գոտում դեռ չկան։", "В этой зоне пока нет.") : tr("None yet.", "Դեռ չկան։", "Пока нет.")}</li>}
      </ul>
      {saveControl}

      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent className="w-[calc(100%_-_2rem)] max-w-xl gap-3 p-4 sm:p-6">
          <DialogHeader className="pr-6 text-left">
            <DialogTitle>{tr("Combine tables", "Միացնել սեղանները", "Объединить столы")}</DialogTitle>
            <DialogDescription>{tr("Choose at least 2 tables you can physically push together for one party. Each card shows the table name and how many guests it seats.", "Ընտրեք առնվազն 2 սեղան, որոնք կարող եք իրար մոտեցնել մեկ խմբի համար։ Յուրաքանչյուր քարտում սեղանի անունն է և հյուրերի տարողությունը։", "Выберите минимум 2 стола, которые можно сдвинуть для одной компании. На карточке — название стола и число гостей.")}</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 max-h-[42dvh] space-y-4 overflow-y-auto pr-1">
            {floor.zones.map((z) => {
              const tables = floor.tables.filter((t) => t.zoneId === z.id);
              if (!tables.length) return null;
              return (
                <div key={z.id}>
                  <p className="mb-1 text-xs font-semibold text-muted-foreground">{pick(z.name)}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {tables.map((t) => (
                      <label key={t.id} className={`grid min-w-0 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-xl border px-3 py-3 text-sm ${ids.includes(t.id) ? "border-primary bg-accent" : "border-border bg-card"}`}>
                        <Checkbox aria-label={tr(`Table ${t.label}`, `Սեղան ${t.label}`, `Стол ${t.label}`)} checked={ids.includes(t.id)} onCheckedChange={(v) => setIds((cur) => (v ? [...cur, t.id] : cur.filter((x) => x !== t.id)))} />
                        <span className="min-w-0">
                          <span className="block break-words font-semibold">{tr("Table", "Սեղան", "Стол")} {t.label}</span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">{tr(`Seats ${t.minSeats}–${t.maxSeats} guests`, `${t.minSeats}–${t.maxSeats} հյուրի համար`, `На ${t.minSeats}–${t.maxSeats} гостей`)}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="rounded-xl bg-secondary px-3 py-2 text-sm" aria-live="polite">
            {ids.length === 0 ? <p className="text-muted-foreground">{tr("Select tables to see your group here.", "Ընտրեք սեղանները՝ խումբն այստեղ տեսնելու համար։", "Выберите столы — здесь появится ваша группа.")}</p> : <>
              <p className="break-words font-semibold">{tr("Selected tables", "Ընտրված սեղաններ", "Выбранные столы")}: {ids.map(label).join(" + ")}</p>
              <p className="mt-1 text-xs text-muted-foreground">{ids.length < 2 ? tr("Choose one more table.", "Ընտրեք ևս մեկ սեղան։", "Выберите ещё один стол.") : tr(`Together: up to ${totalSeats} guests. You can adjust the guest limits after creating the group.`, `Միասին՝ մինչև ${totalSeats} հյուր։ Խումբը ստեղծելուց հետո կարող եք փոխել հյուրերի սահմանները։`, `Вместе: до ${totalSeats} гостей. После создания группы можно изменить лимиты гостей.`)}</p>
            </>}
          </div>
          {onStartMerge && <Button variant="link" className="h-auto justify-self-start px-0 py-1 text-xs" onClick={() => { setPicking(false); onStartMerge(); }}>{tr("Select on map", "Ընտրել քարտեզի վրա", "Выбрать на карте")}</Button>}
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setPicking(false)}>{tr("Cancel", "Չեղարկել", "Отмена")}</Button>
            <Button variant="solid" disabled={ids.length < 2} onClick={() => {
              const parts = ids.map((id) => floor.tables.find((t) => t.id === id)).filter((t): t is DiningTable => !!t);
              change((fl) => ({ ...fl, combinations: [...fl.combinations, newCombination(parts, crypto.randomUUID())] }));
              setPicking(false);
            }}>{tr("Create", "Ստեղծել", "Создать")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
