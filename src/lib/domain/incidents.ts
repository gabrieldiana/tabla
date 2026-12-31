import type { L10n } from "./types";
export type Incident = {
  id: string;
  restaurantId: string;
  /** Null for an anonymous guest (for example a walk-in who gave no details). */
  guestId: string | null;
  reservationId: string | null;
  tableIds: string[];
  tagId: string | null;
  type: string;
  description: string;
  severity: "low" | "medium" | "high";
  status: "open" | "resolved";
  resolution: string;
  author: string;
  createdAt: string;
  resolvedAt: string | null;
};
export type IncidentInput = Omit<
  Incident,
  "id" | "restaurantId" | "author" | "createdAt" | "resolvedAt"
>;
export const INCIDENT_LABELS: { name: L10n; severity: Incident["severity"] }[] = [
  { name: { en: "Bad food", am: "Սննդի վատ որակ", ru: "Плохая еда" }, severity: "medium" },
  {
    name: { en: "Allergy missed", am: "Ալերգիան հաշվի չի առնվել", ru: "Аллергия не учтена" },
    severity: "high",
  },
  {
    name: { en: "In-person complaint", am: "Տեղում բողոք", ru: "Жалоба на месте" },
    severity: "medium",
  },
  { name: { en: "Long wait", am: "Երկար սպասում", ru: "Долгое ожидание" }, severity: "low" },
];
export function validateIncident(input: IncidentInput): IncidentInput {
  if (
    input.guestId === "" ||
    !input.type.trim() ||
    input.type.length > 80 ||
    !input.description.trim() ||
    input.description.length > 4000 ||
    input.resolution.length > 4000 ||
    !["low", "medium", "high"].includes(input.severity) ||
    !["open", "resolved"].includes(input.status)
  )
    throw new Error("Invalid incident");
  return { ...input, type: input.type.trim(), description: input.description.trim() };
}
export function incidentFromLabel(
  tagId: string,
  guestId: string | null,
  incidents: readonly Incident[],
): boolean {
  return !incidents.some((i) => i.tagId === tagId && i.guestId === guestId && i.status === "open");
}

export function incidentTypeLabel(type: string, lang: keyof L10n) {
  return INCIDENT_LABELS.find((x) => x.name.en === type)?.name[lang] ?? type;
}
