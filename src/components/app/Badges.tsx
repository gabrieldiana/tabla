import { Mail, MessageCircle, MessageSquareText, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { AutoLabelRules, Channel, GuestStats, GuestTag, ReservationSource, ReservationStatus } from "@/lib/domain/types";
import { activeAutoLabelRules, guestBadges, normalizeAutoLabelRules } from "@/lib/domain/auto-labels";
import type { GuestBadge } from "@/lib/domain/guests";
import { useI18n } from "@/lib/i18n";
import { BADGE_LABEL, CHANNEL_LABEL, RESERVATION_STATUS_LABEL, SOURCE_LABEL } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { isCustomLabel } from "@/lib/domain/label-insights";

import { useQuery } from "@tanstack/react-query";
import { settingsQuery } from "@/lib/data/queries";

const STATUS_VARIANT: Record<ReservationStatus, "mint" | "default" | "muted" | "danger" | "warning" | "seating"> = {
  confirmed: "mint",
  seated: "seating",
  completed: "muted",
  cancelled: "muted",
  no_show: "danger",
};

export function StatusBadge({ status, className }: { status: ReservationStatus; className?: string }) {
  const { tl } = useI18n();
  return (
    <Badge variant={STATUS_VARIANT[status]} className={cn(status === "cancelled" && "line-through", className)}>
      {tl(RESERVATION_STATUS_LABEL[status])}
    </Badge>
  );
}

export function SourceBadge({ source }: { source: ReservationSource }) {
  const { tl } = useI18n();
  return <Badge variant="outline" className="font-medium text-muted-foreground">{tl(SOURCE_LABEL[source])}</Badge>;
}

export function ChannelIcon({ channel, className }: { channel: Channel; className?: string }) {
  const { tl } = useI18n();
  const Icon = channel === "email" ? Mail : channel === "sms" ? MessageSquareText : MessageCircle;
  return <Icon aria-label={tl(CHANNEL_LABEL[channel])} className={cn("size-4", className)} />;
}

const TAG_STYLE: Record<GuestTag["color"], string> = {
  green: "bg-info-soft text-info",
  amber: "bg-secondary text-secondary-foreground",
  red: "bg-destructive-soft text-destructive",
  blue: "bg-info-soft text-info",
  neutral: "bg-secondary text-secondary-foreground",
};

export function TagChip({ tag, className }: { tag: GuestTag; className?: string }) {
  const { pick } = useI18n();
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", isCustomLabel(tag) ? "bg-warning-soft text-warning-foreground" : TAG_STYLE[tag.color], className)}>{pick(tag.name)}</span>;
}

/** Automatic label rules in force for this restaurant, or null when turned off. */
export function useAutoLabelRules(): AutoLabelRules | null {
  const { data: settings } = useQuery(settingsQuery());
  return activeAutoLabelRules(settings);
}

/** Returns a function giving the automatic labels for a guest's stats. */
export function useGuestBadges() {
  const rules = useAutoLabelRules();
  return (stats: GuestStats) => guestBadges(stats, rules);
}

/** Why tabla gave this label, in the current language. */
export function useAutoLabelReason() {
  const { tr } = useI18n();
  const { data: settings } = useQuery(settingsQuery());
  const r = normalizeAutoLabelRules(settings?.autoLabels);
  return (badge: GuestBadge, s: GuestStats): string => {
    switch (badge) {
      case "at_risk": return tr("Regular guest has gone quiet", "Մշտական հյուրը չի վերադարձել", "Постоянный гость давно не приходил");
      case "new": return tr("No visits yet", "Դեռ այցեր չկան", "Ещё не было визитов");
      case "loyal": return tr(`${s.loyalVisits} visits in the last ${r.loyal.withinDays} days`, `${s.loyalVisits} այց վերջին ${r.loyal.withinDays} օրում`, `${s.loyalVisits} визитов за последние ${r.loyal.withinDays} дн.`);
      case "top_spender": return tr(`Among the top ${r.topSpender.topPercent}% of guests by average check`, `Միջին չեկով լավագույն ${r.topSpender.topPercent}%-ի մեջ է`, `Входит в топ ${r.topSpender.topPercent}% гостей по среднему чеку`);
      case "large_groups": return tr(`${s.largeGroupVisits} visits with ${r.largeGroups.minParty}+ guests`, `${s.largeGroupVisits} այց ${r.largeGroups.minParty}+ անձով`, `${s.largeGroupVisits} визитов компанией от ${r.largeGroups.minParty} человек`);
      case "lapsed": return tr(`${s.visits} visits, none in the last ${r.lapsed.afterDays} days`, `${s.visits} այց, վերջին ${r.lapsed.afterDays} օրում՝ ոչ մեկը`, `${s.visits} визитов, но ни одного за ${r.lapsed.afterDays} дн.`);
      case "frequent_canceller": return tr(`Cancelled late ${s.lateCancellations ?? 0} times`, `Ուշ չեղարկել է ${s.lateCancellations ?? 0} անգամ`, `Поздно отменял ${s.lateCancellations ?? 0} раз`);
      case "frequent_no_show": return tr(`Didn't come ${s.noShows} times`, `Չի ներկայացել ${s.noShows} անգամ`, `Не пришёл ${s.noShows} раз`);
    }
  };
}

/** A label tabla assigned from behaviour — marked with a sparkle so hosts can tell it from their own labels. */
export function GuestBadgeChip({ badge, stats }: { badge: GuestBadge; stats?: GuestStats }) {
  const { tl, tr } = useI18n();
  const reason = useAutoLabelReason();
  const why = stats ? reason(badge, stats) : tr("Assigned automatically by Tabla", "Ավտոմատ նշանակվել է Tabla-ի կողմից", "Назначено автоматически Tabla");
  return <span title={why} className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground">
    <Sparkles aria-hidden="true" className="size-3 shrink-0" />{tl(BADGE_LABEL[badge])}<span className="sr-only"> · {why}</span>
  </span>;
}
