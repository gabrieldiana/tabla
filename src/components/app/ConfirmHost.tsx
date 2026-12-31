import { useEffect, useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Req = { title: string; description?: string; danger?: boolean; resolve: (ok: boolean) => void };
let push: ((r: Req) => void) | null = null;

/** In-page confirmation (never window.confirm), as in Lumea. Mount <ConfirmHost /> once. */
export function confirmDialog(opts: Omit<Req, "resolve">): Promise<boolean> {
  return new Promise((resolve) => {
    if (!push) return resolve(false);
    push({ ...opts, resolve });
  });
}

export function ConfirmHost() {
  const { tr } = useI18n();
  const [req, setReq] = useState<Req | null>(null);
  useEffect(() => {
    push = setReq;
    return () => {
      push = null;
    };
  }, []);
  const close = (ok: boolean) => {
    req?.resolve(ok);
    setReq(null);
  };
  return (
    <AlertDialog open={req !== null} onOpenChange={(o) => !o && close(false)}>
      <AlertDialogContent className="rounded-3xl">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display text-xl font-medium">{req?.title}</AlertDialogTitle>
          {req?.description && <AlertDialogDescription>{req.description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-full" onClick={() => close(false)}>{tr("Back", "Հետ", "Назад")}</AlertDialogCancel>
          <AlertDialogAction className={cn("rounded-full", req?.danger ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : "bg-primary")} onClick={() => close(true)}>
            {tr("Yes, continue", "Այո, շարունակել", "Да, продолжить")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
