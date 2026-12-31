import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, UserRound, UserRoundX, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { guestsQuery, tagsQuery } from "@/lib/data/queries";
import { findGuestByPhone, guestName, searchGuests } from "@/lib/domain/guests";
import { formatPhone, normalizePhone } from "@/lib/domain/phone";
import type { GuestWithStats } from "@/lib/domain/types";
import { useI18n } from "@/lib/i18n";
import { GuestBadgeChip, TagChip, useGuestBadges } from "./Badges";

export type PickedGuest =
  | { kind: "existing"; guest: GuestWithStats }
  | { kind: "new"; phone: string; firstName: string; lastName: string; email: string }
  /** A guest who gave no details: nothing is saved about them. */
  | { kind: "anonymous" };

/**
 * Find a guest by name and/or phone, or add a new one (phone is the identity).
 * Only matches for the typed text are listed — never the whole guest list.
 */
export function GuestPicker({ value, onChange, phoneOptional = false, nameOptional = false, allowNew = true, allowAnonymous = false }: { value: PickedGuest | null; onChange: (g: PickedGuest | null) => void; phoneOptional?: boolean; nameOptional?: boolean; allowNew?: boolean; allowAnonymous?: boolean }) {
  const { tr } = useI18n();
  const badgesFor = useGuestBadges();
  const { data: guests = [] } = useQuery(guestsQuery());
  const { data: tags = [] } = useQuery(tagsQuery());
  const [q, setQ] = useState("");
  const results = useMemo(() => (q.trim().length >= 2 ? searchGuests(guests, q).slice(0, 6) : []), [guests, q]);

  if (value?.kind === "existing") {
    const g = value.guest;
    const gTags = tags.filter((t) => g.tagIds.includes(t.id));
    return (
      <div className="rounded-2xl border bg-secondary/60 p-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
          <div className="min-w-0">
            <p className="truncate font-semibold">{guestName(g)}</p>
            <p className="text-xs text-muted-foreground">
              {g.phone ? formatPhone(g.phone) : "—"} · {tr(`${g.stats.visits} visits`, `${g.stats.visits} այց`, `визитов: ${g.stats.visits}`)}
              {g.stats.noShows > 0 && <span className="text-destructive"> · {tr(`${g.stats.noShows} no-shows`, `${g.stats.noShows} չներկայանալ`, `неявок: ${g.stats.noShows}`)}</span>}
            </p>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={() => { setQ(""); onChange(null); }} aria-label={tr("Change guest", "Փոխել հյուրին", "Сменить гостя")}>
            <X />
          </Button>
        </div>
        {(gTags.length > 0 || badgesFor(g.stats).length > 0) && (
          <div className="mt-2 flex flex-wrap gap-1">
            {badgesFor(g.stats).map((b) => <GuestBadgeChip key={b} badge={b} stats={g.stats} />)}
            {gTags.map((t) => <TagChip key={t.id} tag={t} />)}
          </div>
        )}
      </div>
    );
  }

  const anonymousChosen = value?.kind === "anonymous";
  let details = null;
  if (value?.kind === "new") {
    const phoneOk = value.phone.trim() === "" ? phoneOptional : normalizePhone(value.phone) !== null;
    const existing = value.phone.trim() ? findGuestByPhone(guests, value.phone) : undefined;
    details = (
      <div className="space-y-3 rounded-2xl border p-3">
        <p className="text-sm font-semibold">{tr("Guest details", "Հյուրի տվյալները", "Данные гостя")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="ng-phone">{tr("Phone", "Հեռախոս", "Телефон")}{phoneOptional ? ` (${tr("optional", "ըստ ցանկության", "необязательно")})` : ""}</Label>
            <Input id="ng-phone" inputMode="tel" placeholder="+374 91 234 567" value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} aria-invalid={!phoneOk} />
            {!phoneOk && value.phone.trim() !== "" && <p className="mt-1 text-xs text-destructive">{tr("Check the number", "Ստուգեք համարը", "Проверьте номер")}</p>}
            {existing && (
              <button type="button" onClick={() => onChange({ kind: "existing", guest: existing })} className="mt-2 w-full rounded-xl bg-warning-soft px-3 py-2 text-left text-xs font-semibold text-warning-foreground">
                {tr(`This number belongs to ${guestName(existing)} — use their profile`, `Այս համարը պատկանում է ${guestName(existing)}-ին — օգտագործել նրա էջը`, `Этот номер у гостя ${guestName(existing)} — выбрать его`)}
              </button>
            )}
          </div>
          <div>
            <Label htmlFor="ng-first">{tr("First name", "Անուն", "Имя")}{nameOptional ? ` (${tr("optional", "ըստ ցանկության", "необязательно")})` : ""}</Label>
            <Input id="ng-first" value={value.firstName} onChange={(e) => onChange({ ...value, firstName: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="ng-last">{tr("Last name", "Ազգանուն", "Фамилия")}</Label>
            <Input id="ng-last" value={value.lastName} onChange={(e) => onChange({ ...value, lastName: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="ng-email">{tr("Email (optional)", "Էլ. փոստ (ըստ ցանկության)", "Эл. почта (необязательно)")}</Label>
            <Input id="ng-email" type="email" value={value.email} onChange={(e) => onChange({ ...value, email: e.target.value })} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <UserRound className="absolute left-3 top-3 size-4 text-muted-foreground" />
        <Input
          autoFocus
          className="pl-9"
          placeholder={tr("Type a phone number or name", "Մուտքագրեք հեռախոսահամար կամ անուն", "Введите телефон или имя")}
          value={q}
          onChange={(e) => {
            const text = e.target.value;
            setQ(text);
            if (!text.trim()) { onChange(null); return; }
            if (!allowNew) { onChange(null); return; }
            const draft = value?.kind === "new" ? value : { kind: "new" as const, phone: "", firstName: "", lastName: "", email: "" };
            if (/^[\d\s+()-]+$/.test(text.trim())) {
              onChange({ ...draft, phone: text.trim() });
            } else {
              const words = text.trim().split(/\s+/);
              onChange({ ...draft, firstName: words[0] ?? "", lastName: words.slice(1).join(" ") });
            }
          }}
          aria-label={tr("Phone number or name", "Հեռախոսահամար կամ անուն", "Телефон или имя")}
        />
      </div>
      {results.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-2xl border">
          {results.map((g) => (
            <li key={g.id}>
              <button type="button" onClick={() => onChange({ kind: "existing", guest: g })} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 text-left hover:bg-accent">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{guestName(g)}</span>
                  <span className="block text-xs text-muted-foreground">{g.phone ? formatPhone(g.phone) : "—"}</span>
                </span>
                <span className="text-xs text-muted-foreground">{tr(`${g.stats.visits} visits`, `${g.stats.visits} այց`, `${g.stats.visits} виз.`)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && results.length === 0 && (
        <p className="px-1 text-sm text-muted-foreground">
          {allowNew
            ? tr("No matching guest. Enter their details below.", "Համապատասխան հյուր չկա։ Մուտքագրեք տվյալները ստորև։", "Совпадений нет. Введите данные ниже.")
            : tr("No matching guest.", "Համապատասխան հյուր չկա։", "Совпадений нет.")}
        </p>
      )}
      {details}
      {allowAnonymous && (
        <div className="space-y-1">
          <Button type="button" variant={anonymousChosen ? "default" : "outline"} size="sm" className={anonymousChosen ? "w-full justify-start bg-primary text-primary-foreground hover:bg-primary/90" : "w-full justify-start"} aria-pressed={anonymousChosen} aria-describedby={anonymousChosen ? "guest-anonymous-note" : undefined} onClick={() => { setQ(""); onChange(anonymousChosen ? null : { kind: "anonymous" }); }}>
            {anonymousChosen ? <Check /> : <UserRoundX />}
            {tr("Continue without guest details", "Շարունակել առանց հյուրի տվյալների", "Продолжить без данных гостя")}
          </Button>
          {anonymousChosen && (
            <p id="guest-anonymous-note" className="px-1 text-xs text-muted-foreground">
              {tr("Selected: anonymous guest, no details will be saved. Tap again to undo.", "Ընտրված է՝ անանուն հյուր, տվյալներ չեն պահպանվի։ Սեղմեք կրկին՝ չեղարկելու համար։", "Выбрано: анонимный гость, данные не сохраняются. Нажмите ещё раз, чтобы отменить.")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
