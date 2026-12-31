import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { NewBookingDialog, type NewBookingPrefill } from "./NewBookingDialog";
import { ReservationSheet } from "./ReservationSheet";
import { ConfirmHost } from "./ConfirmHost";
import type { Reservation } from "@/lib/domain/types";

type Ctx = { open: (prefill?: NewBookingPrefill) => void; show: (r: Reservation) => void };
const EMPTY: NewBookingPrefill = {};
const BookingCtx = createContext<Ctx>({ open: () => {}, show: () => {} });

/** One "New booking" dialog and one reservation drawer for the whole portal. */
export function NewBookingProvider({ children }: { children: ReactNode }) {
  const [prefill, setPrefill] = useState<NewBookingPrefill | null>(null);
  const [shown, setShown] = useState<Reservation | null>(null);
  const open = useCallback((p?: NewBookingPrefill) => setPrefill(p ?? {}), []);
  const show = useCallback((r: Reservation) => setShown(r), []);
  const value = useMemo(() => ({ open, show }), [open, show]);
  return (
    <BookingCtx.Provider value={value}>
      {children}
      <NewBookingDialog open={prefill !== null} onOpenChange={(o) => !o && setPrefill(null)} prefill={prefill ?? EMPTY} />
      <ReservationSheet reservation={shown} onOpenChange={(o) => !o && setShown(null)} />
      <ConfirmHost />
    </BookingCtx.Provider>
  );
}

export const useNewBooking = () => useContext(BookingCtx);
