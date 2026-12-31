/** Shared with the restaurants slug constraint: 3–60 lowercase URL-safe characters. */
export function isBookingSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{1,58}[a-z0-9]$/.test(slug);
}

export function bookingLink(origin: string, slug: string): string {
  return `${origin.replace(/\/$/, "")}/b/${encodeURIComponent(slug)}`;
}