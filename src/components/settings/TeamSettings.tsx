import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Trash2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { confirmDialog } from "@/components/app/ConfirmHost";
import { PasswordInput } from "@/components/app/PasswordInput";
import { repo } from "@/lib/data";
import { settingsQuery, useWrite } from "@/lib/data/queries";
import type { Repository } from "@/lib/data/repository";
import { MIN_PASSWORD } from "@/lib/domain/registration";
import { initials } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { ROLE_LABEL } from "@/lib/labels";

type StaffRole = "manager" | "host";

export function TeamSettings() {
  const { tr, tl } = useI18n();
  const { data: settings } = useSuspenseQuery(settingsQuery());
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<StaffRole>("host");
  const updated = tr("Team updated", "Թիմը թարմացված է", "Команда обновлена");
  const add = useWrite((input: Parameters<Repository["addTeamMember"]>[0]) => repo().addTeamMember(input), updated);
  const changeRole = useWrite(({ id, role }: { id: string; role: StaffRole }) => repo().setTeamRole(id, role), updated);
  const remove = useWrite((id: string) => repo().removeTeamMember(id), updated);
  const team = settings.team;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <section className="surface p-5">
        <h2 className="mb-3 text-xl">{tr("Team", "Թիմ", "Команда")}</h2>
        <ul className="divide-y">
          {team.map((m) => (
            <li key={m.id} className="grid grid-cols-[2.5rem_minmax(0,1fr)_9rem_auto] items-center gap-3 py-3">
              <span className="flex size-10 items-center justify-center rounded-full bg-mint text-sm font-bold text-accent-foreground">{initials(m.name.split(" ")[0] ?? "", m.name.split(" ")[1] ?? "")}</span>
              <span className="min-w-0"><span className="block truncate font-semibold">{m.name}</span><span className="block truncate text-xs text-muted-foreground">{m.email}</span></span>
              <Select value={m.role} onValueChange={(v) => changeRole.mutate({ id: m.id, role: v as StaffRole })} disabled={m.role === "owner"}>
                <SelectTrigger aria-label={tr("Role", "Դեր", "Роль")}><SelectValue /></SelectTrigger>
                <SelectContent className="rounded-2xl">{(m.role === "owner" ? (["owner"] as const) : (["manager", "host"] as const)).map((r) => <SelectItem key={r} value={r}>{tl(ROLE_LABEL[r])}</SelectItem>)}</SelectContent>
              </Select>
              <Button size="icon-sm" variant="ghost" disabled={m.role === "owner"} aria-label={tr("Remove", "Հեռացնել", "Удалить")} onClick={async () => (await confirmDialog({ title: tr(`Remove ${m.name} from the team?`, `Հեռացնե՞լ ${m.name}-ին թիմից։`, `Удалить ${m.name} из команды?`), danger: true })) && remove.mutate(m.id)}><Trash2 /></Button>
            </li>
          ))}
        </ul>
      </section>
      <section className="surface space-y-3 p-5">
        <h2 className="text-xl">{tr("Add someone", "Ավելացնել աշխատակից", "Добавить сотрудника")}</h2>
        <div><Label htmlFor="tm-name">{tr("Name", "Անուն", "Имя")}</Label><Input id="tm-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><Label htmlFor="tm-email">{tr("Email", "Էլ. փոստ", "Эл. почта")}</Label><Input id="tm-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div>
          <Label htmlFor="tm-password">{tr("Temporary password", "Ժամանակավոր գաղտնաբառ", "Временный пароль")}</Label>
          <PasswordInput id="tm-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <p className="mt-1 text-xs text-muted-foreground">{tr("At least 8 characters. Share it privately; they can change it from the account menu.", "Առնվազն 8 նիշ։ Փոխանցեք անձամբ․ կարող են փոխել հաշվի մենյուից։", "Минимум 8 символов. Передайте лично; сменить можно в меню аккаунта.")}</p>
        </div>
        <div>
          <Label htmlFor="tm-role">{tr("Role", "Դեր", "Роль")}</Label>
          <Select value={role} onValueChange={(v) => setRole(v as StaffRole)}>
            <SelectTrigger id="tm-role"><SelectValue /></SelectTrigger>
            <SelectContent className="rounded-2xl">{(["manager", "host"] as const).map((r) => <SelectItem key={r} value={r}>{tl(ROLE_LABEL[r])}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <ul className="space-y-1 text-xs text-muted-foreground">
          <li><b>{tl(ROLE_LABEL.manager)}</b> — {tr("everything except removing the owner", "ամեն ինչ, բացի սեփականատիրոջը հեռացնելուց", "всё, кроме удаления владельца")}</li>
          <li><b>{tl(ROLE_LABEL.host)}</b> — {tr("bookings, floor, guests and notes", "ամրագրումներ, սրահ, հյուրեր և նշումներ", "брони, зал, гости и заметки")}</li>
        </ul>
        <Button variant="solid" disabled={add.isPending || !name.trim() || password.length < MIN_PASSWORD || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)} onClick={() => add.mutate({ name: name.trim(), email: email.trim(), password, role }, { onSuccess: () => { setName(""); setEmail(""); setPassword(""); } })}>
          <UserPlus />{tr("Add to team", "Ավելացնել թիմին", "Добавить в команду")}
        </Button>
      </section>
    </div>
  );
}
