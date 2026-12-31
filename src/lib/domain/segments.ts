import type { GuestWithStats, AutoLabelRules } from './types';
import { guestBadges, DEFAULT_AUTO_LABEL_RULES } from './auto-labels';
export function guestInSegment(g: GuestWithStats, segment: string, rules: AutoLabelRules | null = DEFAULT_AUTO_LABEL_RULES, now = new Date()) {
 const badges = guestBadges(g.stats,rules,now);
 if (segment === 'all') return true;
 if (segment === 'risk') return badges.includes('frequent_canceller') || badges.includes('frequent_no_show');
 if (segment === 'anniversaries') return g.anniversary?.slice(0,2) === String(now.getMonth()+1).padStart(2,'0');
 return badges.includes(segment as typeof badges[number]);
}
