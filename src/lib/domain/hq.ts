import type { L10n, Session } from "./types";
import { isBookingSlug } from "./booking-link";
export type HqRestaurantInput = { name: L10n; slug: string; email: string; phone: string };
export type HqUser = { id: string; name: string; email: string; restaurantId: string; restaurantName: L10n; role: string };
export type HqActivity = { id: string; actor: string; action: string; restaurantId: string | null; createdAt: string };
export type HqSettings = { supportEmail: string; supportPhone: string };
export function requireTablaAdmin(session: Session | null): void {
  if (!session?.platformAdmin) throw new Error("Tabla admin access required");
}
export function validateHqRestaurant(input: HqRestaurantInput): void {
  if (!Object.values(input.name).some((n) => n.trim())) throw new Error("Restaurant name required");
  if (!isBookingSlug(input.slug)) throw new Error("Invalid booking link");
}
export type HqPlan = { id: string; name: string; priceAmd: number | null; interval: "month" | "year"; active: boolean };
export type HqSubscription = { restaurantId: string; planId: string | null; status: "unassigned" | "trial" | "active" | "past_due" | "paused" };
export type HqBilling = { plans: HqPlan[]; subscriptions: HqSubscription[] };
/** Forecast only, never money collected: annual fees are spread over 12 months. */
export function monthlyForecast(billing: HqBilling): number {
  return billing.subscriptions.filter((s) => s.status === "active").reduce((total, s) => {
    const p = billing.plans.find((p) => p.id === s.planId);
    return total + (p?.priceAmd == null ? 0 : p.priceAmd / (p.interval === "year" ? 12 : 1));
  }, 0);
}
