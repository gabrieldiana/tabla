import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { GuestPicker, type PickedGuest } from "@/components/app/GuestPicker";
import { guestsQuery, tagsQuery, useWrite } from "@/lib/data/queries";
import { repo } from "@/lib/data";
import type { Incident, IncidentInput } from "@/lib/domain/incidents";
import { useI18n } from "@/lib/i18n";
import { guestName } from "@/lib/domain/guests";
import { formatPhone } from "@/lib/domain/phone";
import { ANONYMOUS_GUEST_LABEL } from "@/lib/labels";

/**
 * guestId: a fixed guest (string), a fixed anonymous guest (null), or omitted so staff
 * search by name or phone, or log the incident for an anonymous guest.
 */
export function IncidentDialog({
  open,
  onOpenChange,
  guestId,
  reservationId = null,
  tableIds = [],
  description = "",
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  guestId?: string | null;
  reservationId?: string | null;
  tableIds?: string[];
  description?: string;
}) {
  const { tr, tl, pick } = useI18n(),
    { data: guests = [] } = useQuery(guestsQuery()),
    { data: tags = [] } = useQuery(tagsQuery());
  const [picked, setPicked] = useState<PickedGuest | null>(null),
    [selectedType, setSelectedType] = useState(""),
    [customType, setCustomType] = useState(""),
    [body, setBody] = useState(description),
    [severity, setSeverity] = useState<Incident["severity"]>("medium");
  const type = customType.trim() || selectedType;
  // undefined = no guest chosen yet; null = anonymous guest.
  const chosenGuestId: string | null | undefined =
    guestId !== undefined
      ? guestId
      : picked?.kind === "existing"
        ? picked.guest.id
        : picked?.kind === "anonymous"
          ? null
          : undefined;
  const fixedGuest = guestId ? guests.find((g) => g.id === guestId) : undefined;
  const save = useWrite((input: IncidentInput) => repo().saveIncident(input));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr("Log incident", "Գրանցել միջադեպ", "Записать инцидент")}</DialogTitle>
          <DialogDescription>
            {tr(
              "Private record for your team. Keep the description factual.",
              "Գրառում միայն ձեր թիմի համար։ Նկարագրեք փաստերը։",
              "Запись только для команды. Опишите факты.",
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (chosenGuestId === undefined) return;
            save.mutate(
              {
                guestId: chosenGuestId,
                reservationId,
                tableIds,
                tagId:
                  tags.find((t) => t.category === "incident" && t.name.en === type)?.id ?? null,
                type,
                description: body,
                severity,
                status: "open",
                resolution: "",
              },
              { onSuccess: () => onOpenChange(false) },
            );
          }}
        >
          {guestId === undefined ? (
            <GuestPicker value={picked} onChange={setPicked} allowNew={false} allowAnonymous />
          ) : (
            <div className="rounded-2xl border bg-secondary/60 p-3">
              <p className="truncate font-semibold">
                {guestId === null ? tl(ANONYMOUS_GUEST_LABEL) : fixedGuest ? guestName(fixedGuest) : "—"}
              </p>
              {fixedGuest?.phone && <p className="text-xs text-muted-foreground">{formatPhone(fixedGuest.phone)}</p>}
            </div>
          )}
          <Select
            value={selectedType}
            onValueChange={(v) => {
              setSelectedType(v);
              setCustomType("");
            }}
          >
            <SelectTrigger aria-label={tr("Incident type", "Միջադեպի տեսակ", "Тип инцидента")}>
              <SelectValue
                placeholder={tr("Choose incident type", "Ընտրեք միջադեպի տեսակը", "Выберите тип")}
              />
            </SelectTrigger>
            <SelectContent>
              {tags
                .filter((t) => t.category === "incident")
                .map((t) => (
                  <SelectItem key={t.id} value={t.name.en}>
                    {pick(t.name)}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <Input
            aria-label={tr("Custom incident type", "Այլ միջադեպի տեսակ", "Другой тип инцидента")}
            placeholder={tr("Or enter a custom type", "Կամ գրեք այլ տեսակ", "Или укажите свой тип")}
            value={customType}
            onChange={(e) => setCustomType(e.target.value)}
            maxLength={80}
          />
          <Textarea
            aria-label={tr("Incident description", "Միջադեպի նկարագրություն", "Описание инцидента")}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={4000}
          />
          <Select value={severity} onValueChange={(v) => setSeverity(v as Incident["severity"])}>
            <SelectTrigger aria-label={tr("Severity", "Լրջություն", "Важность")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="low">{tr("Low", "Ցածր", "Низкая")}</SelectItem>
              <SelectItem value="medium">{tr("Medium", "Միջին", "Средняя")}</SelectItem>
              <SelectItem value="high">{tr("High", "Բարձր", "Высокая")}</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="solid"
            disabled={chosenGuestId === undefined || !type.trim() || !body.trim() || save.isPending}
          >
            {tr("Save incident", "Պահպանել միջադեպը", "Сохранить инцидент")}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
