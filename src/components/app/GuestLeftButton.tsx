import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Reservation } from "@/lib/domain/types";
import { repo } from "@/lib/data";
import { useWrite } from "@/lib/data/queries";
import { useI18n } from "@/lib/i18n";

export function GuestLeftButton({ reservation }: { reservation: Reservation }) {
  const { tr } = useI18n();
  const leave = useWrite(() => repo().updateReservation(reservation.id, { status: "completed" }),
    tr("Guests left — table available", "Հյուրերը գնացին — սեղանն ազատ է", "Гости ушли — стол свободен"));
  if (reservation.status !== "seated") return null;
  return (
    <Button size="xs" variant="outline" className="shrink-0 bg-card text-foreground"
      aria-label={tr("Mark guests as left", "Նշել՝ հյուրերը գնացին", "Отметить: гости ушли")}
      disabled={leave.isPending}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); leave.mutate(undefined); }}>
      <LogOut />
    </Button>
  );
}