import { useState } from "react";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

type Props = { onStay: () => void; onLeave: () => void; onSave: () => Promise<unknown> };

/** Mounted only while a requested navigation is blocked by unsaved seating. */
export function UnsavedSeatingDialog({ onStay, onLeave, onSave }: Props) {
  const { tr } = useI18n();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const stay = () => { if (!saving) onStay(); };
  const saveAndLeave = async () => {
    setSaving(true);
    setFailed(false);
    try {
      await onSave();
      onLeave();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };
  return (
    <AlertDialog open onOpenChange={(open) => { if (!open) stay(); }}>
      <AlertDialogContent className="w-[calc(100%-2rem)] rounded-3xl" onOverlayPointerDown={stay} onEscapeKeyDown={(e) => { e.preventDefault(); stay(); }}>
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display text-xl font-medium">{tr("Leave without saving?", "Դուրս գա՞լ առանց պահպանելու", "Уйти без сохранения?")}</AlertDialogTitle>
          <AlertDialogDescription>{tr("You have unsaved seating changes.", "Դուք ունեք նստատեղերի չպահպանված փոփոխություններ։", "У вас есть несохранённые изменения рассадки.")}</AlertDialogDescription>
        </AlertDialogHeader>
        {failed && <p role="alert" className="text-sm text-destructive">{tr("Could not save your changes. Please try again.", "Չհաջողվեց պահպանել փոփոխությունները։ Փորձեք կրկին։", "Не удалось сохранить изменения. Попробуйте ещё раз.")}</p>}
        <AlertDialogFooter className="gap-2 sm:flex-wrap sm:space-x-0">
          <Button variant="outline" disabled={saving} onClick={stay}>{tr("Stay", "Մնալ", "Остаться")}</Button>
          <Button variant="outline" disabled={saving} onClick={onLeave}>{tr("Leave without saving", "Դուրս գալ առանց պահպանելու", "Уйти без сохранения")}</Button>
          <Button variant="solid" disabled={saving} onClick={() => void saveAndLeave()}>{saving ? tr("Saving…", "Պահպանվում է…", "Сохранение…") : tr("Save and leave", "Պահպանել և դուրս գալ", "Сохранить и выйти")}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}