import type { AutoLabelRules, GuestStats } from "./types";

export type GuestBadge = "at_risk" | "new" | "loyal" | "top_spender" | "large_groups" | "lapsed" | "frequent_canceller" | "frequent_no_show";
export const GUEST_BADGES: readonly GuestBadge[] = ["new", "loyal", "at_risk", "top_spender", "large_groups", "lapsed", "frequent_canceller", "frequent_no_show"];

/** Cancellations and no-shows must also be at least this share of the guest's bookings. */
export const BEHAVIOUR_SHARE = 0.3;

export const DEFAULT_AUTO_LABEL_RULES: AutoLabelRules = {
  newGuest: { enabled: true },
  loyal: { enabled: true, minVisits: 3, withinDays: 60 },
  topSpender: { enabled: true, topPercent: 10, minVisits: 3 },
  largeGroups: { enabled: true, minParty: 8, minTimes: 2 },
  atRisk: { enabled: true, minVisits: 3, afterDays: 60 },
  lapsed: { enabled: true, minVisits: 3, afterDays: 90 },
  frequentCanceller: { enabled: true, minTimes: 2, withinHours: 24 },
  frequentNoShow: { enabled: true, minTimes: 2 },
};

/** Allowed ranges; repeat counts start at 2 so one-off behaviour never earns a label. */
export const AUTO_LABEL_LIMITS = {
  times: [2, 50],
  days: [30, 730],
  party: [4, 60],
  percent: [1, 50],
} as const satisfies Record<string, readonly [number, number]>;

const DAY = 86_400_000;

/** Which rule in AutoLabelRules produces each label. */
export const BADGE_RULE: Record<GuestBadge, keyof AutoLabelRules> = {
  at_risk: "atRisk", new: "newGuest", loyal: "loyal", top_spender: "topSpender", large_groups: "largeGroups",
  lapsed: "lapsed", frequent_canceller: "frequentCanceller", frequent_no_show: "frequentNoShow",
};

/** Labels the restaurant currently uses, in display order. */
export function enabledBadges(rules: AutoLabelRules | null): GuestBadge[] {
  return rules ? GUEST_BADGES.filter((b) => rules[BADGE_RULE[b]]?.enabled) : [];
}

function clampInt(value: unknown, fallback: number, [lo, hi]: readonly [number, number]): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(hi, Math.max(lo, n));
}

function part(input: unknown, key: string): Record<string, unknown> {
  if (!input || typeof input !== "object") return {};
  const v = (input as Record<string, unknown>)[key];
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

const on = (r: Record<string, unknown>, fallback: boolean) => (typeof r["enabled"] === "boolean" ? r["enabled"] : fallback);

/** Fills missing values with defaults and clamps every number into its allowed range. */
export function normalizeAutoLabelRules(input: unknown): AutoLabelRules {
  const d = DEFAULT_AUTO_LABEL_RULES;
  const L = AUTO_LABEL_LIMITS;
  const n = part(input, "newGuest"), lo = part(input, "loyal"), ts = part(input, "topSpender"), lg = part(input, "largeGroups"), la = part(input, "lapsed"), fc = part(input, "frequentCanceller"), fn = part(input, "frequentNoShow");
  return {
    newGuest: { enabled: on(n, d.newGuest.enabled) },
    loyal: { enabled: on(lo, d.loyal.enabled), minVisits: clampInt(lo["minVisits"], d.loyal.minVisits, L.times), withinDays: clampInt(lo["withinDays"], d.loyal.withinDays, L.days) },
    topSpender: { enabled: on(ts, d.topSpender.enabled), topPercent: clampInt(ts["topPercent"], d.topSpender.topPercent, L.percent), minVisits: clampInt(ts["minVisits"], d.topSpender.minVisits, L.times) },
    largeGroups: { enabled: on(lg, d.largeGroups.enabled), minParty: clampInt(lg["minParty"], d.largeGroups.minParty, L.party), minTimes: clampInt(lg["minTimes"], d.largeGroups.minTimes, L.times) },
    atRisk: { enabled: on(part(input, "atRisk"), true), minVisits: clampInt(part(input, "atRisk")["minVisits"], 3, L.times), afterDays: clampInt(part(input, "atRisk")["afterDays"], 60, L.days) },
    lapsed: { enabled: on(la, d.lapsed.enabled), minVisits: clampInt(la["minVisits"], d.lapsed.minVisits, L.times), afterDays: clampInt(la["afterDays"], d.lapsed.afterDays, L.days) },
    frequentCanceller: { enabled: on(fc, d.frequentCanceller.enabled), minTimes: clampInt(fc["minTimes"], d.frequentCanceller.minTimes, L.times), withinHours: clampInt(fc["withinHours"], 24, [1, 168]) },
    frequentNoShow: { enabled: on(fn, d.frequentNoShow.enabled), minTimes: clampInt(fn["minTimes"], d.frequentNoShow.minTimes, L.times) },
  };
}

/** Rules in force for a restaurant, or null when it turned automatic labels off. */
export function activeAutoLabelRules(settings: { automaticGuestLabels?: boolean; autoLabels?: AutoLabelRules } | undefined): AutoLabelRules | null {
  if (settings?.automaticGuestLabels === false) return null;
  return normalizeAutoLabelRules(settings?.autoLabels);
}

const bookings = (s: GuestStats) => s.visits + s.noShows + s.cancellations;
const repeated = (count: number, min: number, s: GuestStats) => count >= min && count / Math.max(1, bookings(s)) >= BEHAVIOUR_SHARE;

/** Labels tabla assigns from behaviour; hosts never add or remove them by hand. */
export function guestBadges(stats: GuestStats, rules: AutoLabelRules | null = DEFAULT_AUTO_LABEL_RULES, now: Date = new Date()): GuestBadge[] {
  if (!rules) return [];
  const out: GuestBadge[] = [];
  const lapsed = rules.lapsed.enabled && stats.visits >= rules.lapsed.minVisits && stats.upcoming === 0 && !!stats.lastVisit && now.getTime() - Date.parse(stats.lastVisit) >= rules.lapsed.afterDays * DAY;
  const risk = rules.atRisk;
  if (!lapsed && risk?.enabled && stats.visits >= risk.minVisits && stats.upcoming === 0 && stats.lastVisit && now.getTime() - Date.parse(stats.lastVisit) >= risk.afterDays * DAY) out.push("at_risk");
  if (rules.newGuest.enabled && stats.visits === 0) out.push("new");
  // A guest who stopped coming is shown as "hasn't returned", not as loyal.
  if (rules.loyal.enabled && !lapsed && stats.loyalVisits >= rules.loyal.minVisits) out.push("loyal");
  if (rules.topSpender.enabled && stats.visits >= rules.topSpender.minVisits && stats.spendTopShare !== null && stats.spendTopShare < rules.topSpender.topPercent / 100) out.push("top_spender");
  if (rules.largeGroups.enabled && stats.largeGroupVisits >= rules.largeGroups.minTimes) out.push("large_groups");
  if (lapsed) out.push("lapsed");
  if (rules.frequentCanceller.enabled && repeated(stats.lateCancellations ?? 0, rules.frequentCanceller.minTimes, stats)) out.push("frequent_canceller");
  if (rules.frequentNoShow.enabled && repeated(stats.noShows, rules.frequentNoShow.minTimes, stats)) out.push("frequent_no_show");
  return out;
}

/** Fills spendTopShare: the share of spending guests who spent strictly more than this guest. */
export function withSpendRanks<T extends { stats: GuestStats }>(rows: T[]): T[] {
  const totals = rows.map((r) => (r.stats.averageCheck ?? r.stats.totalSpendAmd / Math.max(1, r.stats.visits))).filter((v) => v > 0).sort((a, b) => b - a);
  return rows.map((r) => {
    const spend = (r.stats.averageCheck ?? r.stats.totalSpendAmd / Math.max(1, r.stats.visits));
    if (spend <= 0 || !totals.length) return { ...r, stats: { ...r.stats, spendTopShare: null } };
    let higher = 0;
    while (higher < totals.length && (totals[higher] ?? 0) > spend) higher++;
    return { ...r, stats: { ...r.stats, spendTopShare: higher / totals.length } };
  });
}
