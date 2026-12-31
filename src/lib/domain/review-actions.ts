import type { Review, Role } from './types';
export type ReviewAction = { id: string; restaurantId: string; reviewId: string; guestId: string; status: 'todo' | 'contacted' | 'resolved'; note: string; handledBy: string; read: boolean; createdAt: string };
export const DEFAULT_REVIEW_ALERTS = { threshold: 3, roles: ['owner','manager','host'] as Role[], email: false, whatsapp: false };
export function needsReviewAction(review: Pick<Review,'rating'>, threshold = 3) { return review.rating <= threshold; }
export function publicReviewEligible(rating: number) { return rating >= 4 && rating <= 5; }
export function safeReviewUrl(url: string) { try { const u = new URL(url); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; } }
