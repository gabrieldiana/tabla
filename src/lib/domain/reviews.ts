import { REVIEW_ASPECTS, type Channel, type Guest, type Reservation, type Review, type ReviewAspect, type ReviewInput, type ReviewState } from "./types";
import { addDays, atMinutes, dateKey } from "./time";

/** A review link stays open this many days after the visit. */
export const REVIEW_WINDOW_DAYS = 30;
/** "0 days" means a short while after the guests leave. */
export const REVIEW_SAME_DAY_DELAY_MINUTES = 120;
/** Later days send in the morning, restaurant time. */
export const REVIEW_MORNING_MINUTES = 10 * 60;
export const REVIEW_COMMENT_MAX = 1000;

/**
 * When the review request goes out, by the restaurant's "Review after the visit" setting:
 * 0 days → 2 hours after the visit ends; N days → 10:00 on the Nth day after the visit.
 */
export function reviewRequestAt(end: string, daysAfter: number): Date {
  if (daysAfter <= 0) return new Date(Date.parse(end) + REVIEW_SAME_DAY_DELAY_MINUTES * 60_000);
  return atMinutes(addDays(dateKey(new Date(end)), daysAfter), REVIEW_MORNING_MINUTES);
}

/** Whether this visit can be reviewed now. Only completed visits get reviews. */
export function reviewState(r: Pick<Reservation, "status" | "end" | "leftAt">, reviewed: boolean, now: Date): ReviewState {
  if (reviewed) return "reviewed";
  if (r.status !== "completed") return "none";
  const end = Date.parse(r.leftAt??r.end);
  if (now.getTime() < end) return "not_yet";
  if (now.getTime() > end + REVIEW_WINDOW_DAYS * 86_400_000) return "expired";
  return "open";
}

const star = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;

/** Cleans a submitted review; null when it is not valid (overall 1–5 stars required). */
export function normalizeReview(input: ReviewInput): ReviewInput | null {
  if (!star(input.rating)) return null;
  for (const a of REVIEW_ASPECTS) if (input[a] !== null && !star(input[a])) return null;
  const comment = input.comment?.trim() ?? "";
  if (comment.length > REVIEW_COMMENT_MAX) return null;
  return { rating: input.rating, food: input.food, service: input.service, ambience: input.ambience, comment: comment || null };
}

/** Whether a completed visit should get a review request, sent by the channel used for the booking. */
export function shouldRequestReview(
  r: Pick<Reservation, "status" | "notifyChannel">,
  guest: Pick<Guest, "phone" | "email">,
  enabled: boolean,
  channels: Record<Channel, boolean>,
): boolean {
  if (!enabled || r.status !== "completed" || !channels[r.notifyChannel]) return false;
  return r.notifyChannel === "email" ? !!guest.email : !!guest.phone;
}

export type ReviewSummary = {
  count: number;
  average: number | null;
  /** Index 0 = 1 star … index 4 = 5 stars. */
  distribution: [number, number, number, number, number];
  aspects: Record<ReviewAspect, number | null>;
  /** Reviews with 3 stars or fewer — worth a call. */
  lowCount: number;
};

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

export function reviewSummary(reviews: readonly (Pick<Review, "rating"> & Partial<Pick<Review, ReviewAspect>>)[]): ReviewSummary {
  const distribution: ReviewSummary["distribution"] = [0, 0, 0, 0, 0];
  for (const r of reviews) distribution[r.rating - 1] = (distribution[r.rating - 1] ?? 0) + 1;
  const aspect = (a: ReviewAspect) => avg(reviews.map((r) => r[a] ?? null).filter((v): v is number => v !== null));
  return {
    count: reviews.length,
    average: avg(reviews.map((r) => r.rating)),
    distribution,
    aspects: { food: aspect("food"), service: aspect("service"), ambience: aspect("ambience") },
    lowCount: reviews.filter((r) => r.rating <= 3).length,
  };
}

export const isLowRating = (r: Pick<Review, "rating">) => r.rating <= 3;

/** Inclusive local calendar dates, based on when the guest submitted the review. */
export function reviewDateRange(from?: string, to?: string): { from: string; to: string } | null {
  const valid = (day?: string): day is string => !!day && /^\d{4}-\d{2}-\d{2}$/.test(day) && dateKey(atMinutes(day, 0)) === day;
  if (!valid(from) || !valid(to ?? from) || from > (to ?? from)) return null;
  return { from, to: to ?? from };
}

export function inReviewDateRange(iso: string, range: { from: string; to: string } | null): boolean {
  if (!range) return true;
  const date = dateKey(new Date(iso));
  return date >= range.from && date <= range.to;
}
