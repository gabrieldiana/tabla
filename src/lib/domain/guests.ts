import type { AutoLabelRules, Guest, GuestStats, Reservation } from "./types";
import { DEFAULT_AUTO_LABEL_RULES } from "./auto-labels";

export { guestBadges, type GuestBadge } from "./auto-labels";
import { normalizePhone } from "./phone";

/** One guest, one profile: matching is by phone number only — never by name. */
export function findGuestByPhone<G extends Pick<Guest, "phone">>(guests: readonly G[], phone: string): G | undefined {
  const n = normalizePhone(phone);
  if (!n) return undefined;
  return guests.find((g) => g.phone === n);
}

export function guestName(g: Pick<Guest, "firstName" | "lastName"> & Partial<Pick<Guest, "phone" | "email">>): string {
  return `${g.firstName} ${g.lastName}`.trim() || g.phone || g.email || "";
}

/**
 * Search by name and/or phone: every word must match. Words with digits match the phone
 * (any part), other words match the first or last name (case-insensitive, any script).
 */
export function searchGuests<G extends Pick<Guest, "firstName" | "lastName" | "phone" | "email">>(
  guests: readonly G[],
  query: string,
): G[] {
  // Keep a spaced phone as one search term so its digits must match in order.
  const words = query.trim().toLowerCase().match(/[+\d(][\d\s()+-]*\d|\S+/g)?.map((w) => w.trim()) ?? [];
  if (!words.length) return [...guests];
  return guests.filter((g) => {
    const digits = g.phone.replace(/\D/g, "");
    const name = `${g.firstName} ${g.lastName} ${g.email ?? ""}`.toLowerCase();
    return words.every((w) => {
      const wd = w.replace(/\D/g, "");
      if (wd.length >= 2 && wd.length >= w.replace(/[\s+()-]/g, "").length) {
        // International prefixes are explicit; local trunk "0" is not part of the stored number.
        if (w.startsWith("+") || wd.startsWith("00")) {
          const international = wd.startsWith("00") ? wd.slice(2) : wd;
          return digits.startsWith(international);
        }
        const local = wd.startsWith("0") ? wd.slice(1) : wd;
        return local.length >= 2 && digits.includes(local);
      }
      return name.includes(w);
    });
  });
}

export function guestStats(guestId: string, reservations: readonly Reservation[], now: Date, rules: AutoLabelRules = DEFAULT_AUTO_LABEL_RULES): GuestStats {
  let lateCancellations = 0, partyTotal = 0, paidVisits = 0;
  let visits = 0;
  let noShows = 0;
  let cancellations = 0;
  let upcoming = 0;
  let lastVisit: string | null = null;
  let totalSpendAmd = 0;
  let loyalVisits = 0;
  let largeGroupVisits = 0;
  const loyalFrom = now.getTime() - rules.loyal.withinDays * 86_400_000;
  for (const r of reservations) {
    if (r.guestId !== guestId) continue;
    if (r.status === "completed" || r.status === "seated") {
      visits++;
      partyTotal += r.partySize;
      if (r.spendAmd !== null) paidVisits++;
      totalSpendAmd += r.spendAmd ?? 0;
      const at = Date.parse(r.start);
      if (at <= now.getTime() && (!lastVisit || r.start > lastVisit)) lastVisit = r.start;
      if (at <= now.getTime() && at > loyalFrom) loyalVisits++;
      if (r.partySize >= rules.largeGroups.minParty) largeGroupVisits++;
    } else if (r.status === "no_show") noShows++;
    else if (r.status === "cancelled") {
      cancellations++;
      const hours = r.cancelledAt ? (Date.parse(r.start) - Date.parse(r.cancelledAt)) / 3_600_000 : Infinity;
      if (hours >= 0 && hours <= (rules.frequentCanceller.withinHours ?? 24)) lateCancellations++;
    }
    else if (r.status === "confirmed" && Date.parse(r.start) > now.getTime()) upcoming++;
  }
  return { lateCancellations, typicalPartySize: visits ? Math.round(partyTotal / visits * 10) / 10 : 0, averageCheck: paidVisits ? totalSpendAmd / paidVisits : 0, visits, noShows, cancellations, upcoming, lastVisit, totalSpendAmd, loyalVisits, largeGroupVisits, spendTopShare: null };
}
