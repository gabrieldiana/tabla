import { SETUP_STEPS, type SetupGuideState, type SetupStepId } from "@/lib/domain/setup-guide";

// The guide is a per-user browser preference, like Lumea's; skipping it never changes restaurant data.
const KEY = (userId: string) => `tabla-setup-guide-${userId}`;
const EVENT = "tabla-setup-guide";

const isStep = (v: unknown): v is SetupStepId => typeof v === "string" && (SETUP_STEPS as readonly string[]).includes(v);

export function readSetupGuide(userId: string): SetupGuideState | null {
  try {
    const raw = localStorage.getItem(KEY(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SetupGuideState>;
    const status = parsed.status === "welcome" || parsed.status === "open" || parsed.status === "done" ? parsed.status : "done";
    return { status, checked: Array.isArray(parsed.checked) ? parsed.checked.filter(isStep) : [] };
  } catch {
    return null;
  }
}

export function writeSetupGuide(userId: string, state: SetupGuideState) {
  try {
    localStorage.setItem(KEY(userId), JSON.stringify(state));
  } catch {
    // storage unavailable: the guide just won't remember
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Called right after a restaurant registers: the welcome popup opens on the settings page. */
export const startSetupGuide = (userId: string) => writeSetupGuide(userId, { status: "welcome", checked: [] });

/** Reopen from Settings, keeping steps already ticked. */
export const reopenSetupGuide = (userId: string) => writeSetupGuide(userId, { status: "open", checked: readSetupGuide(userId)?.checked ?? [] });

export const SETUP_GUIDE_EVENT = EVENT;
