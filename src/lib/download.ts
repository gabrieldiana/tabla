import { toCsv } from "@/lib/domain/csv";

/** Saves rows as a CSV file in the browser (call from a click handler). */
export function downloadCsv(fileName: string, rows: readonly (readonly unknown[])[]) {
  const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
