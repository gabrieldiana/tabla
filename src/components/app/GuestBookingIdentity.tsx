import { Link } from "@tanstack/react-router";
import type { GuestTag, GuestWithStats } from "@/lib/domain/types";
import { guestName } from "@/lib/domain/guests";
import { useI18n } from "@/lib/i18n";
import { GuestBadgeChip, TagChip, useGuestBadges } from "./Badges";

import { useQuery } from "@tanstack/react-query";
import { settingsQuery } from "@/lib/data/queries";
import { bookingLabelSummary, shortGuestName } from "@/lib/domain/booking-summary";

export function CompactGuestBookingStatus({ guest, tags, onOpen }: { guest: GuestWithStats; tags: GuestTag[]; onOpen: () => void }) {
  const { tr } = useI18n();
  const badges = useGuestBadges()(guest.stats);
  const summary = bookingLabelSummary(guest.tagIds, tags, badges);
  return <>
    <span className="min-w-0 truncate [&>span]:max-w-full [&>span]:truncate">
      {summary.tag ? <TagChip tag={summary.tag} /> : summary.badge ? <GuestBadgeChip badge={summary.badge} stats={guest.stats} /> : null}
    </span>
    {summary.more > 0 && <button type="button"
      onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onOpen(); }}
      className="shrink-0 text-[10px] font-semibold underline underline-offset-2">
      {tr(`+${summary.more} more`, `+${summary.more} այլ`, `+ещё ${summary.more}`)}
    </button>}
  </>;
}

export function GuestBookingStatus({ guest, tags = [] }: { guest: GuestWithStats; tags?: GuestTag[] }) {
  const { tr } = useI18n();
  const { data: settings } = useQuery(settingsQuery());
  const enabled = settings?.automaticGuestLabels !== false;
  const badges = useGuestBadges()(guest.stats);
  return <>
    {badges.map((badge) => <GuestBadgeChip key={badge} badge={badge} stats={guest.stats} />)}
    {enabled && !badges.length && <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">{tr(`${guest.stats.visits} visits`, `${guest.stats.visits} այց`, `визитов: ${guest.stats.visits}`)}</span>}
    {tags.filter((tag) => tag.category === "status" && guest.tagIds.includes(tag.id)).map((tag) => <TagChip key={tag.id} tag={tag} />)}
  </>;
}

export function GuestBookingName({ guest, compact = false, onOpen }: { guest: GuestWithStats; compact?: boolean; onOpen?: () => void }) {
  if (onOpen) return <button type="button"
    onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}
    onKeyDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onOpen(); }}
    className="block w-full min-w-0 truncate text-left font-semibold underline decoration-current/30 underline-offset-4 hover:decoration-current focus-visible:rounded focus-visible:outline-2 focus-visible:outline-ring">
    {compact ? shortGuestName(guest) : guestName(guest)}
  </button>;
  return <Link to="/guests/$guestId" params={{ guestId: guest.id }}
    onPointerDown={(e) => e.stopPropagation()}
    onPointerUp={(e) => e.stopPropagation()}
    onKeyDown={(e) => e.stopPropagation()}
    onClick={(e) => e.stopPropagation()}
    className="block min-w-0 truncate font-semibold underline decoration-current/30 underline-offset-4 hover:decoration-current focus-visible:rounded focus-visible:outline-2 focus-visible:outline-ring">
    {compact ? shortGuestName(guest) : guestName(guest)}
  </Link>;
}
