import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { repo } from "./index";
import { atMinutes } from "@/lib/domain/time";
import { useI18n } from "@/lib/i18n";
import { bookingErrorText } from "@/lib/errors";

export const sessionQuery = () => queryOptions({ queryKey: ["session"], queryFn: () => repo().getSession() });
export const restaurantQuery = () => queryOptions({ queryKey: ["restaurant"], queryFn: () => repo().getRestaurant() });
export const floorQuery = () => queryOptions({ queryKey: ["floor"], queryFn: () => repo().getFloor() });
export const liveQuery = () => queryOptions({ queryKey: ["live"], queryFn: () => repo().getLiveStatuses(), refetchInterval: 30_000 });
export const settingsQuery = () => queryOptions({ queryKey: ["settings"], queryFn: () => repo().getSettings() });
export const guestNotificationsQuery = () => queryOptions({ queryKey: ["guest-notifications"], queryFn: () => repo().listGuestNotifications() });
export const guestsQuery = () => queryOptions({ queryKey: ["guests"], queryFn: () => repo().listGuests() });
export const guestQuery = (id: string) => queryOptions({ queryKey: ["guest", id], queryFn: () => repo().getGuest(id) });
export const tagsQuery = () => queryOptions({ queryKey: ["tags"], queryFn: () => repo().listTags() });
export const waitlistQuery = () => queryOptions({ queryKey: ["waitlist"], queryFn: () => repo().listWaitlist() });
export const messagesQuery = () => queryOptions({ queryKey: ["messages"], queryFn: () => repo().listMessages() });
export const reviewsQuery = () => queryOptions({ queryKey: ["reviews"], queryFn: () => repo().listReviews() });
export const googleReviewsQuery = () => queryOptions({ queryKey: ["google-reviews"], queryFn: () => repo().listGoogleReviews() });
export const reviewTokenQuery = (token: string) =>
  queryOptions({ queryKey: ["review-token", token], queryFn: () => repo().getReviewByToken(token) });
export const guestAccountQuery = () => queryOptions({ queryKey: ["guest-account"], queryFn: () => repo().getGuestAccount() });
export const myBookingsQuery = () => queryOptions({ queryKey: ["my-bookings"], queryFn: () => repo().listMyBookings() });
export const hqBillingQuery = () => queryOptions({ queryKey: ["hq-billing"], queryFn: () => repo().getHqBilling() });
export const hqUsersQuery = () => queryOptions({ queryKey: ["hq-users"], queryFn: () => repo().listHqUsers() });
export const hqActivityQuery = () => queryOptions({ queryKey: ["hq-activity"], queryFn: () => repo().listHqActivity() });
export const hqSettingsQuery = () => queryOptions({ queryKey: ["hq-settings"], queryFn: () => repo().getHqSettings() });
export const restaurantsQuery = () => queryOptions({ queryKey: ["restaurants"], queryFn: () => repo().listRestaurants() });

/** Reservations starting on [fromDay, toDay) (local days). */
export const reservationsQuery = (fromDay: string, toDay: string) =>
  queryOptions({
    queryKey: ["reservations", fromDay, toDay],
    queryFn: () => repo().listReservations({ from: atMinutes(fromDay, 0).toISOString(), to: atMinutes(toDay, 0).toISOString() }),
    refetchInterval: 30_000,
  });

export const publicRestaurantQuery = (slug: string) =>
  queryOptions({ queryKey: ["public-restaurant", slug], queryFn: () => repo().getPublicRestaurant(slug) });
export const publicSlotsQuery = (slug: string, day: string, party: number) =>
  queryOptions({ queryKey: ["public-slots", slug, day, party], queryFn: () => repo().getPublicSlots(slug, day, party) });
export const tokenQuery = (token: string) =>
  queryOptions({ queryKey: ["token", token], queryFn: () => repo().getReservationByToken(token) });

/**
 * Every write refreshes the screens that show data (cheap in demo mode; with Supabase only
 * the queries on screen refetch). Errors show a translated toast.
 */
export function useWrite<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>, success?: string) {
  const qc = useQueryClient();
  const { tr } = useI18n();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await qc.invalidateQueries();
      if (success) toast.success(success);
    },
    onError: (e) => toast.error(bookingErrorText(e, tr)),
  });
}

export const incidentsQuery = () => queryOptions({queryKey:["incidents"],queryFn:()=>repo().listIncidents()});
export const reviewActionsQuery = () => queryOptions({queryKey:["review-actions"],queryFn:()=>repo().listReviewActions()});
export const campaignsQuery = () => queryOptions({queryKey:["campaigns"],queryFn:()=>repo().listCampaigns()});

export const eventsQuery = () => queryOptions({queryKey:["events"],queryFn:()=>repo().listEvents()});
