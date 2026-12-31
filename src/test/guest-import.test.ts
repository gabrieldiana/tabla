import { describe, expect, it } from "vitest";
import { parseBirthday, planGuestImport } from "@/lib/domain/guest-import";
import { toCsv } from "@/lib/domain/csv";

describe("guest list import", () => {
  it("creates new guests and merges existing ones by phone only", () => {
    const csv = "Name;Phone;Birthday\nAnna Petrosyan;091 11 11 11;14.05.1990\nAram Hakobyan;+374 77 123456;\nNo Phone;;\nAnna Again;091111111;";
    const plan = planGuestImport(csv, [{ id: "g-aram", phone: "+37477123456" }]);
    expect(plan.create.map((g) => [g.firstName, g.lastName, g.phone, g.birthday])).toEqual([["Anna", "Petrosyan", "+37491111111", "05-14"]]);
    expect(plan.merge).toEqual([expect.objectContaining({ guestId: "g-aram" })]);
    expect(plan.skipped).toEqual([{ row: 4, reason: "no_phone" }, { row: 5, reason: "duplicate_in_file" }]);
  });
  it("reads Armenian and Russian headers", () => {
    const plan = planGuestImport("Անուն,Հեռախոս\nՍոնա,093123456", []);
    expect(plan.create[0]).toMatchObject({ firstName: "Սոնա", phone: "+37493123456" });
    const ru = planGuestImport("Имя,Телефон\nОльга,+79161234567", []);
    expect(ru.create[0]).toMatchObject({ firstName: "Ольга", phone: "+79161234567" });
  });
  it("parses common birthday formats", () => {
    expect(parseBirthday("1990-05-14")).toBe("05-14");
    expect(parseBirthday("14/05")).toBe("05-14");
    expect(parseBirthday("31.13.2000")).toBeNull();
  });
  it("exports safely for spreadsheets", () => {
    expect(toCsv([["=SUM(A1)", "a,b"]])).toBe("\uFEFF'=SUM(A1),\"a,b\"");
  });
});
