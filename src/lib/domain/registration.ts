import { isBookingSlug } from "./booking-link";
import { normalizePhone } from "./phone";
import type { Lang } from "./types";

/** Basic details a restaurant gives on tabla's business page; everything else is set up afterwards. */
export type RegisterRestaurantInput = {
  restaurantName: string;
  ownerName: string;
  email: string;
  phone: string;
  password: string;
  lang: Lang;
};

export type RegistrationField = "restaurantName" | "ownerName" | "email" | "phone" | "password" | "password2";
export type RegistrationProblem = "required" | "too_long" | "invalid_email" | "invalid_phone" | "short_password" | "password_mismatch";

export const MIN_PASSWORD = 8;

/** Field problems for the registration form; an empty object means the details can be sent. */
export function registrationProblems(input: RegisterRestaurantInput & { password2: string }): Partial<Record<RegistrationField, RegistrationProblem>> {
  const out: Partial<Record<RegistrationField, RegistrationProblem>> = {};
  const name = input.restaurantName.trim();
  if (name.length < 2) out.restaurantName = "required";
  else if (name.length > 80) out.restaurantName = "too_long";
  const owner = input.ownerName.trim();
  if (owner.length < 2) out.ownerName = "required";
  else if (owner.length > 80) out.ownerName = "too_long";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(input.email.trim())) out.email = "invalid_email";
  if (!normalizePhone(input.phone)) out.phone = "invalid_phone";
  if (input.password.length < MIN_PASSWORD) out.password = "short_password";
  if (input.password2 !== input.password) out.password2 = "password_mismatch";
  return out;
}

const ARMENIAN: Record<string, string> = {
  ա: "a", բ: "b", գ: "g", դ: "d", ե: "e", զ: "z", է: "e", ը: "y", թ: "t", ժ: "zh", ի: "i", լ: "l", խ: "kh", ծ: "ts", կ: "k",
  հ: "h", ձ: "dz", ղ: "gh", ճ: "ch", մ: "m", յ: "y", ն: "n", շ: "sh", ո: "o", չ: "ch", պ: "p", ջ: "j", ռ: "r", ս: "s", վ: "v",
  տ: "t", ր: "r", ց: "ts", ւ: "v", փ: "p", ք: "k", և: "ev", օ: "o", ֆ: "f",
};
const RUSSIAN: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o",
  п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

/** A booking-link name from a restaurant name in any of the three languages, e.g. "Արենի Հաուս" → "areni_haus". */
export function slugFromName(name: string): string {
  const latin = Array.from(name.toLowerCase().replace(/ու/g, "u"))
    .map((ch) => ARMENIAN[ch] ?? RUSSIAN[ch] ?? ch)
    .join("")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
  const slug = latin.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 50).replace(/_+$/g, "");
  return isBookingSlug(slug) ? slug : "restaurant";
}

/** First free link name: the base, then base_2, base_3 … */
export function uniqueSlug(base: string, taken: (slug: string) => boolean): string {
  if (!taken(base)) return base;
  for (let i = 2; ; i++) {
    const next = `${base}_${i}`;
    if (!taken(next)) return next;
  }
}
