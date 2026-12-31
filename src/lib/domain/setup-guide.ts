import type { Restaurant } from "./types";

/** The step-by-step setup a new restaurant follows after registering. */
export type SetupStepId = "details" | "hours" | "tables" | "booking" | "link";
export const SETUP_STEPS: readonly SetupStepId[] = ["details", "hours", "tables", "booking", "link"];

export type SetupGuideState = {
  /** welcome: first popup; open: step card; done: finished or skipped. */
  status: "welcome" | "open" | "done";
  checked: SetupStepId[];
};

export type SetupFacts = { restaurant: Pick<Restaurant, "address" | "phone"> | null; tableCount: number };

/** Steps the data already proves done, plus the ones the owner ticked. */
export function completedSteps(state: SetupGuideState, facts: SetupFacts): Set<SetupStepId> {
  const done = new Set<SetupStepId>(state.checked);
  const r = facts.restaurant;
  if (r && r.phone.trim() && (r.address.am.trim() || r.address.en.trim() || r.address.ru.trim())) done.add("details");
  if (facts.tableCount > 0) done.add("tables");
  return done;
}

export function nextStep(done: Set<SetupStepId>): SetupStepId | null {
  return SETUP_STEPS.find((s) => !done.has(s)) ?? null;
}

export function checkStep(state: SetupGuideState, step: SetupStepId): SetupGuideState {
  return state.checked.includes(step) ? state : { ...state, checked: [...state.checked, step] };
}
