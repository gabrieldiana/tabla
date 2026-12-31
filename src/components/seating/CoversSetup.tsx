import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PACING_CHOICES } from "@/lib/domain/seating";
import type { SeatingSettings } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";

/** Level 1: total seats plus how many new guests may arrive per pacing window. */
export function CoversSetup({ seating, onChange, tablesKept }: { seating: SeatingSettings; onChange: (s: SeatingSettings) => void; tablesKept: number }) {
  const { tr } = useI18n();
  const limit = seating.maxNewCovers;
  const summary = limit === null
    ? tr(`${seating.totalSeats} seats in total, no limit on arrivals.`, `Ընդհանուր ${seating.totalSeats} տեղ, առանց ժամանումների սահմանափակման։`, `Всего ${seating.totalSeats} мест, без ограничения прихода.`)
    : tr(`${seating.totalSeats} seats in total, up to ${limit} new guests every ${seating.pacingMinutes} minutes.`, `Ընդհանուր ${seating.totalSeats} տեղ, մինչև ${limit} նոր հյուր յուրաքանչյուր ${seating.pacingMinutes} րոպեում։`, `Всего ${seating.totalSeats} мест, до ${limit} новых гостей каждые ${seating.pacingMinutes} минут.`);
  return (
    <section className="surface max-w-2xl space-y-5 p-5">
      <div>
        <h2 className="text-xl">{tr("Seats and pacing", "Տեղեր և ժամանումների տեմպ", "Места и темп посадки")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{tr("Tabla tracks only headcount: no tables to draw or assign.", "Tabla-ն հետևում է միայն հյուրերի թվին՝ առանց սեղաններ գծելու կամ նշանակելու։", "Tabla считает только гостей: столы не нужно рисовать или назначать.")}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="cv-total">{tr("Total seats", "Ընդհանուր տեղեր", "Всего мест")}</Label>
          <Input id="cv-total" type="number" min={1} max={5000} value={seating.totalSeats} onChange={(e) => onChange({ ...seating, totalSeats: Math.max(1, Math.min(5000, Number(e.target.value) || 1)) })} />
          <p className="mt-1 text-xs text-muted-foreground">{tr("Guests seated at the same time never go above this.", "Միաժամանակ նստած հյուրերը երբեք չեն գերազանցի այս թիվը։", "Одновременно сидящих гостей никогда не будет больше.")}</p>
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <Label htmlFor="cv-limit">{tr("New guests per window", "Նոր հյուրեր մեկ պատուհանում", "Новых гостей за окно")}</Label>
            <Switch
              aria-label={tr("Limit new arrivals", "Սահմանափակել ժամանումները", "Ограничить приход")}
              checked={limit !== null}
              onCheckedChange={(on) => onChange({ ...seating, maxNewCovers: on ? 16 : null })}
            />
          </div>
          <Input id="cv-limit" type="number" min={1} disabled={limit === null} value={limit ?? ""} placeholder={tr("No limit", "Առանց սահմանի", "Без ограничения")} onChange={(e) => onChange({ ...seating, maxNewCovers: Math.max(1, Number(e.target.value) || 1) })} />
          <p className="mt-1 text-xs text-muted-foreground">{tr("Keeps the kitchen and hosts from getting everyone at once.", "Խոհանոցն ու հոստեսները բոլորին միանգամից չեն ստանա։", "Кухня и хостес не получат всех гостей сразу.")}</p>
        </div>
      </div>
      <div>
        <Label className="mb-2 block">{tr("Window length", "Պատուհանի տևողություն", "Длина окна")}</Label>
        <ToggleGroup type="single" variant="outline" value={String(seating.pacingMinutes)} onValueChange={(v) => v && onChange({ ...seating, pacingMinutes: Number(v) })} className="justify-start">
          {PACING_CHOICES.map((m) => <ToggleGroupItem key={m} value={String(m)} className="rounded-full px-4">{m} {tr("min", "ր", "мин")}</ToggleGroupItem>)}
        </ToggleGroup>
      </div>
      <p className="rounded-2xl bg-accent px-4 py-3 text-sm font-semibold text-accent-foreground">{summary}</p>
      <p className="text-xs text-muted-foreground">
        {tr("Hosts can still add phone bookings and walk-ins above the arrival limit, never above the total seats.", "Հոստեսները կարող են ավելացնել հեռախոսային ամրագրումներ ժամանումների սահմանից ավել, բայց ոչ ընդհանուր տեղերից ավել։", "Хостес могут добавлять брони по телефону сверх лимита прихода, но не сверх общего числа мест.")}
        {tablesKept > 0 && " " + tr(`Your ${tablesKept} tables stay saved — switch back any time.`, `Ձեր ${tablesKept} սեղանները պահպանված են — կարող եք վերադառնալ ցանկացած պահի։`, `Ваши ${tablesKept} столов сохранены — можно вернуться в любой момент.`)}
      </p>
    </section>
  );
}
