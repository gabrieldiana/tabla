import { labelAvailable } from "@/lib/domain/guest-labels";
import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MonthDayField } from "./MonthDayField";
import { TagChip } from "./Badges";
import { repo } from "@/lib/data";
import { guestsQuery, tagsQuery, useWrite } from "@/lib/data/queries";
import { findGuestByPhone, guestName } from "@/lib/domain/guests";
import { normalizePhone } from "@/lib/domain/phone";
import type { Channel, Guest, Lang } from "@/lib/domain/types";
import { LANG_LABEL, LANGS, useI18n } from "@/lib/i18n";
import { CHANNEL_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";

type Form = Omit<Guest, "id" | "restaurantId" | "createdAt" | "source">;
const EMPTY: Form = { phone: "", firstName: "", lastName: "", email: null, language: "am", birthday: null, anniversary: null, marketingConsent: false, preferredChannel: "whatsapp", tagIds: [] };

/** Add a guest who called in (or edit one). Phone numbers are unique per restaurant. */
export function GuestFormDialog({ open, onOpenChange, guest }: { open: boolean; onOpenChange: (o: boolean) => void; guest?: Guest }) {
  const { tr, tl } = useI18n();
  const navigate = useNavigate();
  const [f, setF] = useState<Form>(EMPTY);
  const { data: tags = [] } = useQuery(tagsQuery());
  const { data: guests = [] } = useQuery(guestsQuery());
  useEffect(() => {
    if (open) setF(guest ? { ...guest } : EMPTY);
  }, [open, guest]);
  const save = useWrite((input: Form & { id?: string }) => repo().saveGuest({ ...input, ...(guest ? {} : { source: "phone" as const }) }), tr("Guest saved", "Հյուրը պահպանված է", "Гость сохранён"));
  const phoneOk = f.phone.trim() === "" || normalizePhone(f.phone) !== null;
  const duplicate = f.phone.trim() ? findGuestByPhone(guests, f.phone) : undefined;
  const isDup = duplicate && duplicate.id !== guest?.id;
  const valid = f.firstName.trim() && f.phone.trim() && phoneOk && !isDup;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-medium">{guest ? tr("Edit guest", "Խմբագրել հյուրին", "Изменить гостя") : tr("Add guest", "Ավելացնել հյուր", "Добавить гостя")}</DialogTitle>
          <DialogDescription>{tr("Everything about this guest is kept under their phone number.", "Հյուրի մասին ամեն ինչ պահվում է նրա հեռախոսահամարով։", "Всё о госте хранится под его номером телефона.")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="gf-phone">{tr("Phone", "Հեռախոս", "Телефон")}</Label>
            <Input id="gf-phone" inputMode="tel" placeholder="+374 91 234 567" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} aria-invalid={!phoneOk} />
            {!phoneOk && <p className="mt-1 text-xs text-destructive">{tr("Check the number", "Ստուգեք համարը", "Проверьте номер")}</p>}
            {isDup && duplicate && (
              <button type="button" className="mt-2 w-full rounded-xl bg-warning-soft px-3 py-2 text-left text-xs font-semibold text-warning-foreground" onClick={() => { onOpenChange(false); navigate({ to: "/guests/$guestId", params: { guestId: duplicate.id } }); }}>
                {tr(`Already saved as ${guestName(duplicate)} — open profile`, `Արդեն պահպանված է որպես ${guestName(duplicate)} — բացել էջը`, `Уже сохранён как ${guestName(duplicate)} — открыть профиль`)}
              </button>
            )}
          </div>
          <div><Label htmlFor="gf-first">{tr("First name", "Անուն", "Имя")}</Label><Input id="gf-first" value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></div>
          <div><Label htmlFor="gf-last">{tr("Last name", "Ազգանուն", "Фамилия")}</Label><Input id="gf-last" value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label htmlFor="gf-email">{tr("Email", "Էլ. փոստ", "Эл. почта")}</Label><Input id="gf-email" type="email" value={f.email ?? ""} onChange={(e) => setF({ ...f, email: e.target.value || null })} /></div>
          <div><Label htmlFor="gf-bday">{tr("Birthday", "Ծննդյան օր", "День рождения")}</Label><MonthDayField id="gf-bday" value={f.birthday} onChange={(v) => setF({ ...f, birthday: v })} /></div>
          <div>
            <Label htmlFor="gf-lang">{tr("Messages in", "Հաղորդագրությունների լեզու", "Язык сообщений")}</Label>
            <Select value={f.language} onValueChange={(v) => setF({ ...f, language: v as Lang })}>
              <SelectTrigger id="gf-lang"><SelectValue /></SelectTrigger>
              <SelectContent className="rounded-2xl">{LANGS.map((l) => <SelectItem key={l} value={l}>{LANG_LABEL[l]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="gf-channel">{tr("Preferred channel", "Նախընտրելի ալիք", "Предпочтительный канал")}</Label>
            <Select value={f.preferredChannel} onValueChange={(v) => setF({ ...f, preferredChannel: v as Channel })}>
              <SelectTrigger id="gf-channel"><SelectValue /></SelectTrigger>
              <SelectContent className="rounded-2xl">{(["whatsapp", "sms", "email"] as const).map((c) => <SelectItem key={c} value={c}>{tl(CHANNEL_LABEL[c])}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label className="mb-1.5 block">{tr("Tags", "Պիտակներ", "Теги")}</Label>
            <div className="flex flex-wrap gap-1.5">
              {tags.filter((t) => labelAvailable(t, guest?.id)).map((t) => {
                const on = f.tagIds.includes(t.id);
                return (
                  <button key={t.id} type="button" onClick={() => setF({ ...f, tagIds: on ? f.tagIds.filter((x) => x !== t.id) : [...f.tagIds, t.id] })} className={cn("rounded-full ring-2 ring-offset-1 ring-offset-card transition", on ? "ring-primary" : "opacity-60 ring-transparent hover:opacity-100")}>
                    <TagChip tag={t} />
                  </button>
                );
              })}
            </div>
          </div>
          <label className="flex items-center justify-between gap-3 rounded-2xl bg-secondary/70 px-3 py-2.5 text-sm sm:col-span-2">
            <span>{tr("Agreed to receive marketing messages from this restaurant", "Համաձայն է ստանալ այս ռեստորանի մարքեթինգային հաղորդագրությունները", "Согласен получать маркетинговые сообщения от этого ресторана")}</span>
            <Switch checked={f.marketingConsent} onCheckedChange={(v) => setF({ ...f, marketingConsent: v })} />
          </label>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{tr("Cancel", "Չեղարկել", "Отмена")}</Button>
          <Button
            variant="solid"
            disabled={!valid || save.isPending}
            onClick={() => save.mutate({ ...f, ...(guest ? { id: guest.id } : {}) }, { onSuccess: (g) => { onOpenChange(false); if (!guest) navigate({ to: "/guests/$guestId", params: { guestId: g.id } }); } })}
          >
            {tr("Save guest", "Պահպանել", "Сохранить")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
