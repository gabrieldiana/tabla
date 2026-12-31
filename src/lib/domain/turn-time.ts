import type { TurnTimeRule } from "./types";

/** How long a party holds its table: first matching rule, else the restaurant default. */
export function turnTimeFor(partySize: number, rules: readonly TurnTimeRule[], fallbackMinutes = 120): number {
  const rule = rules.find((r) => partySize >= r.minParty && partySize <= r.maxParty);
  return rule ? rule.minutes : fallbackMinutes;
}
