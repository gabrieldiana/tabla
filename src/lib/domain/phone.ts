// Phone numbers are a guest's identity: normalise every input to E.164 before matching.
// Default country is Armenia (+374); local numbers are typed as 0XX XXXXXX or XX XXXXXX.

export const DEFAULT_COUNTRY_CODE = "374";

/** Returns "+<digits>" (E.164) or null when the input cannot be a phone number. */
export function normalizePhone(input: string, countryCode = DEFAULT_COUNTRY_CODE): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const hasPlus = raw.startsWith("+");
  let digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (!hasPlus && digits.startsWith("00")) digits = digits.slice(2);
  else if (!hasPlus) {
    if (digits.startsWith(countryCode) && digits.length === countryCode.length + 8) {
      // already has the country code without "+"
    } else if (digits.startsWith("0") && digits.length === 9) {
      digits = countryCode + digits.slice(1);
    } else if (digits.length === 8) {
      digits = countryCode + digits;
    } else if (digits.length < 10) {
      return null;
    }
  }
  if (digits.length < 8 || digits.length > 15 || digits.startsWith("0")) return null;
  return `+${digits}`;
}

/** True when both inputs normalise to the same number. Never falls back to comparing names. */
export function samePhone(a: string, b: string): boolean {
  const na = normalizePhone(a);
  return na !== null && na === normalizePhone(b);
}

/** "+37491234567" → "+374 91 234 567" for display. */
export function formatPhone(e164: string): string {
  if (e164.startsWith("+374") && e164.length === 12) {
    return `+374 ${e164.slice(4, 6)} ${e164.slice(6, 9)} ${e164.slice(9)}`;
  }
  return e164;
}

/** SMS is only offered for Armenian numbers (local SMS gateway). */
export const smsAllowed = (e164: string) => e164.startsWith("+374");
