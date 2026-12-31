import { useState } from "react";
import { PasswordInput } from "@/components/app/PasswordInput";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { repo } from "@/lib/data";
import { useWrite } from "@/lib/data/queries";
import { MIN_PASSWORD } from "@/lib/domain/registration";
import { useI18n } from "@/lib/i18n";

export function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { tr } = useI18n();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const save = useWrite((next: string) => repo().changePassword(next), tr("Password changed", "Գաղտնաբառը փոխվեց", "Пароль изменён"));
  const close = (next: boolean) => {
    if (!next) { setPassword(""); setAgain(""); }
    onOpenChange(next);
  };
  const mismatch = again !== "" && again !== password;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-sm rounded-3xl">
        <DialogHeader><DialogTitle>{tr("Change password", "Փոխել գաղտնաբառը", "Сменить пароль")}</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(password, { onSuccess: () => close(false) }); }}>
          <div><Label htmlFor="cp-new">{tr("New password", "Նոր գաղտնաբառ", "Новый пароль")}</Label><PasswordInput id="cp-new" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          <div><Label htmlFor="cp-again">{tr("Repeat password", "Կրկնեք գաղտնաբառը", "Повторите пароль")}</Label><PasswordInput id="cp-again" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></div>
          {mismatch && <p role="alert" className="text-sm text-destructive">{tr("Passwords don't match.", "Գաղտնաբառերը չեն համընկնում։", "Пароли не совпадают.")}</p>}
          <Button type="submit" variant="solid" className="w-full" disabled={save.isPending || password.length < MIN_PASSWORD || password !== again}>{tr("Save", "Պահպանել", "Сохранить")}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
