import type { Guest } from "./types";
import { parseCsv } from "./csv";
import { normalizePhone } from "./phone";

export type ImportedGuest = {
  phone: string;
  firstName: string;
  lastName: string;
  email: string | null;
  birthday: string | null;
  notes: string | null;
  tags: string[];
};

export type ImportPlan = {
  create: ImportedGuest[];
  /** Existing guests (matched by phone) that get missing fields filled in. */
  merge: { guestId: string; data: ImportedGuest }[];
  skipped: { row: number; reason: "no_phone" | "duplicate_in_file" }[];
};

const HEADERS: Record<string, keyof ImportedGuest | "name"> = {
  phone: "phone",
  mobile: "phone",
  tel: "phone",
  telephone: "phone",
  "հեռախոս": "phone",
  "телефон": "phone",
  name: "name",
  "full name": "name",
  "անուն": "name",
  "имя": "name",
  first_name: "firstName",
  "first name": "firstName",
  firstname: "firstName",
  last_name: "lastName",
  "last name": "lastName",
  lastname: "lastName",
  surname: "lastName",
  "ազգանուն": "lastName",
  "фамилия": "lastName",
  email: "email",
  "e-mail": "email",
  birthday: "birthday",
  "date of birth": "birthday",
  dob: "birthday",
  "ծննդյան օր": "birthday",
  "день рождения": "birthday",
  notes: "notes",
  note: "notes",
  "նշումներ": "notes",
  "заметки": "notes",
  tags: "tags",
};

/** Accepts "1990-05-14", "14.05.1990", "14/05", "05-14" → "MM-DD". */
export function parseBirthday(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return pad(m[2], m[3]);
  m = s.match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?$/);
  if (m) return pad(m[2], m[1]);
  m = s.match(/^(\d{1,2})-(\d{1,2})$/);
  if (m) return pad(m[1], m[2]);
  return null;
}
function pad(month: string | undefined, day: string | undefined): string | null {
  const mo = Number(month);
  const d = Number(day);
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  return `${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Reads a spreadsheet export and plans the import: rows are matched to guests by phone only. */
export function planGuestImport(csvText: string, existing: readonly Pick<Guest, "id" | "phone">[]): ImportPlan {
  const rows = parseCsv(csvText);
  const header = (rows[0] ?? []).map((h) => HEADERS[h.trim().toLowerCase()]);
  const plan: ImportPlan = { create: [], merge: [], skipped: [] };
  const seen = new Set<string>();
  rows.slice(1).forEach((cells, i) => {
    const get = (key: keyof ImportedGuest | "name") => {
      const idx = header.indexOf(key);
      return idx >= 0 ? (cells[idx] ?? "").trim() : "";
    };
    const phone = normalizePhone(get("phone"));
    if (!phone) {
      plan.skipped.push({ row: i + 2, reason: "no_phone" });
      return;
    }
    if (seen.has(phone)) {
      plan.skipped.push({ row: i + 2, reason: "duplicate_in_file" });
      return;
    }
    seen.add(phone);
    let firstName = get("firstName");
    let lastName = get("lastName");
    const full = get("name");
    if (!firstName && full) {
      const [f = "", ...rest] = full.split(/\s+/);
      firstName = f;
      lastName = lastName || rest.join(" ");
    }
    const data: ImportedGuest = {
      phone,
      firstName,
      lastName,
      email: get("email") || null,
      birthday: parseBirthday(get("birthday")),
      notes: get("notes") || null,
      tags: get("tags")
        .split(/[|,]/)
        .map((t) => t.trim())
        .filter(Boolean),
    };
    const match = existing.find((g) => g.phone === phone);
    if (match) plan.merge.push({ guestId: match.id, data });
    else plan.create.push(data);
  });
  return plan;
}
