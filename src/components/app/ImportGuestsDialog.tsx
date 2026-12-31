import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { repo } from "@/lib/data";
import { guestsQuery, useWrite } from "@/lib/data/queries";
import { planGuestImport, type ImportPlan } from "@/lib/domain/guest-import";
import { toCsv } from "@/lib/domain/csv";
import { useI18n } from "@/lib/i18n";

/** Import an existing guest list (CSV exported from Excel/Google Sheets). Rows merge by phone. */
export function ImportGuestsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { tr } = useI18n();
  const { data: guests = [] } = useQuery(guestsQuery());
  const [file, setFile] = useState<File | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useWrite(({ name, p }: { name: string; p: ImportPlan }) => repo().importGuests(name, p));

  const pick = async (f: File | undefined) => {
    setError(null);
    setPlan(null);
    if (!f) return;
    if (!/\.(csv|txt)$/i.test(f.name)) {
      setError(tr("Save the spreadsheet as CSV (File → Download → CSV) and upload that file.", "Պահպանեք աղյուսակը CSV ձևաչափով (Ֆայլ → Ներբեռնել → CSV) և վերբեռնեք այն։", "Сохраните таблицу в CSV (Файл → Скачать → CSV) и загрузите этот файл."));
      return;
    }
    setFile(f);
    const p = planGuestImport(await f.text(), guests);
    setPlan(p);
    if (p.create.length + p.merge.length === 0) setError(tr("No rows with a phone number were found. The first row must hold column names such as Name, Phone.", "Հեռախոսահամարով տողեր չգտնվեցին։ Առաջին տողը պետք է պարունակի սյունակների անունները, օրինակ՝ Անուն, Հեռախոս։", "Строк с телефоном не найдено. Первая строка должна содержать названия столбцов, например Имя, Телефон."));
  };

  const template = () => {
    const blob = new Blob([toCsv([["Name", "Phone", "Email", "Birthday", "Tags", "Notes"], ["Armen Sargsyan", "+374 91 234567", "armen@mail.am", "14.05", "VIP", "Window table"]])], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "Tabla-guests-template.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setFile(null); setPlan(null); setError(null); } }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-medium">{tr("Import guest list", "Ներմուծել հյուրերի ցուցակը", "Импорт списка гостей")}</DialogTitle>
          <DialogDescription>{tr("Upload a CSV with columns like Name, Phone, Email, Birthday, Tags, Notes. Guests already saved (same phone) are updated, not duplicated.", "Վերբեռնեք CSV՝ Անուն, Հեռախոս, Էլ. փոստ, Ծննդյան օր, Պիտակներ, Նշումներ սյունակներով։ Արդեն պահպանված հյուրերը (նույն հեռախոսով) թարմացվում են, ոչ թե կրկնվում։", "Загрузите CSV со столбцами Имя, Телефон, Почта, День рождения, Теги, Заметки. Уже сохранённые гости (тот же телефон) обновятся, а не задвоятся.")}</DialogDescription>
        </DialogHeader>
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-primary/30 bg-accent/40 px-4 py-8 text-center hover:bg-accent">
          <FileSpreadsheet className="size-8 text-primary" />
          <span className="text-sm font-semibold">{file ? file.name : tr("Choose a CSV file", "Ընտրեք CSV ֆայլ", "Выберите CSV-файл")}</span>
          <input type="file" accept=".csv,text/csv,.txt" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
        </label>
        <button type="button" onClick={template} className="text-left text-xs font-semibold text-primary hover:underline">{tr("Download an example file", "Ներբեռնել օրինակ ֆայլ", "Скачать пример файла")}</button>
        {error && <p className="rounded-xl bg-destructive-soft px-3 py-2 text-sm text-destructive">{error}</p>}
        {plan && plan.create.length + plan.merge.length > 0 && (
          <div className="grid grid-cols-3 gap-2 text-center">
            <Count n={plan.create.length} label={tr("new guests", "նոր հյուր", "новых")} />
            <Count n={plan.merge.length} label={tr("updated", "թարմացված", "обновится")} />
            <Count n={plan.skipped.length} label={tr("skipped", "բաց թողնված", "пропущено")} />
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{tr("Cancel", "Չեղարկել", "Отмена")}</Button>
          <Button variant="solid" disabled={!plan || !file || plan.create.length + plan.merge.length === 0 || run.isPending} onClick={() => plan && file && run.mutate({ name: file.name, p: plan }, { onSuccess: () => onOpenChange(false) })}>
            <Upload />{tr("Import", "Ներմուծել", "Импортировать")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Count({ n, label }: { n: number; label: string }) {
  return <div className="rounded-2xl bg-secondary p-3"><p className="font-display text-3xl">{n}</p><p className="text-xs text-muted-foreground">{label}</p></div>;
}
