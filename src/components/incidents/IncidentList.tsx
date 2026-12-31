import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useWrite } from "@/lib/data/queries";
import { repo } from "@/lib/data";
import { incidentTypeLabel, type Incident } from "@/lib/domain/incidents";
import type { Guest } from "@/lib/domain/types";
import { guestName } from "@/lib/domain/guests";
import { useI18n } from "@/lib/i18n";
import { ANONYMOUS_GUEST_LABEL } from "@/lib/labels";
export function IncidentList({ items, guests }: { items: Incident[]; guests: Guest[] }) {
  const { tr } = useI18n();
  return (
    <div className="space-y-3">
      {items.length === 0 ? (
        <p className="surface p-5 text-muted-foreground">
          {tr(
            "No incidents in this view",
            "Այս տեսքում միջադեպեր չկան",
            "Нет инцидентов в этом разделе",
          )}
        </p>
      ) : (
        items.map((i) => (
          <IncidentCard key={i.id} incident={i} guest={guests.find((g) => g.id === i.guestId)} />
        ))
      )}
    </div>
  );
}
function IncidentCard({ incident: i, guest }: { incident: Incident; guest: Guest | undefined }) {
  const { tr, tl, lang } = useI18n(),
    [note, setNote] = useState("");
  const save = useWrite(() => repo().resolveIncident(i.id, note));
  return (
    <article className="surface space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg">{incidentTypeLabel(i.type, lang)}</h3>
        <span
          className={
            i.severity === "high" ? "text-destructive text-sm" : "text-muted-foreground text-sm"
          }
        >
          {i.severity === "high"
            ? tr("High", "Բարձր", "Высокая")
            : i.severity === "low"
              ? tr("Low", "Ցածր", "Низкая")
              : tr("Medium", "Միջին", "Средняя")}{" "}
          · {i.status === "open" ? tr("Open", "Բաց", "Открыт") : tr("Resolved", "Լուծված", "Решён")}
        </span>
      </div>
      {i.guestId ? (
        <Link
          className="text-sm font-semibold text-primary"
          to="/guests/$guestId"
          params={{ guestId: i.guestId }}
        >
          {guest ? guestName(guest) : "—"}
        </Link>
      ) : (
        <p className="text-sm font-semibold text-muted-foreground">{tl(ANONYMOUS_GUEST_LABEL)}</p>
      )}
      <p className="whitespace-pre-wrap text-sm">
        {i.description === i.type ? incidentTypeLabel(i.type, lang) : i.description}
      </p>
      <p className="text-xs text-muted-foreground">
        {i.author} · {new Date(i.createdAt).toLocaleDateString()}
        {i.reservationId && ` · ${tr("Visit", "Այց", "Визит")} ${i.reservationId.slice(0, 8)}`}
      </p>
      {i.status === "resolved" ? (
        <p className="rounded-xl bg-secondary p-3 text-sm">{i.resolution}</p>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Label htmlFor={`incident-resolution-${i.id}`}>
              {tr("How was this handled?", "Ինչպե՞ս է սա լուծվել", "Как это было решено?")}
            </Label>
          <Textarea
            id={`incident-resolution-${i.id}`}
            className="min-w-0"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={4000}
          />
          </div>
          <Button
            variant="outline"
            disabled={!note.trim() || save.isPending}
            onClick={() => save.mutate(undefined)}
          >
            {tr("Mark as resolved", "Նշել որպես լուծված", "Отметить как решённый")}
          </Button>
        </div>
      )}
    </article>
  );
}
