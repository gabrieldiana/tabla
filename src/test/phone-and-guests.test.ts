import { describe, expect, it } from "vitest";
import { normalizePhone, samePhone } from "@/lib/domain/phone";
import { findGuestByPhone, searchGuests } from "@/lib/domain/guests";

describe("phone numbers identify guests", () => {
  it("normalises Armenian local and international formats to one number", () => {
    expect(normalizePhone("091 23 45 67")).toBe("+37491234567");
    expect(normalizePhone("91234567")).toBe("+37491234567");
    expect(normalizePhone("+374 91 234567")).toBe("+37491234567");
    expect(normalizePhone("0037491234567")).toBe("+37491234567");
    expect(normalizePhone("37491234567")).toBe("+37491234567");
    expect(normalizePhone("+7 916 123-45-67")).toBe("+79161234567");
  });
  it("rejects text that is not a phone number", () => {
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("Armen")).toBeNull();
    expect(normalizePhone("123")).toBeNull();
  });
  it("matches a guest by phone whatever format the host typed", () => {
    const guests = [{ id: "g1", phone: "+37491234567" }];
    expect(findGuestByPhone(guests, "091-234-567")?.id).toBe("g1");
    expect(samePhone("091234567", "+37491234567")).toBe(true);
  });
  it("never merges two different people who share a name", () => {
    const guests = [
      { id: "a", firstName: "Armen", lastName: "Sargsyan", phone: "+37491111111", email: null },
      { id: "b", firstName: "Armen", lastName: "Sargsyan", phone: "+37493222222", email: null },
    ];
    expect(findGuestByPhone(guests, "093222222")?.id).toBe("b");
    expect(searchGuests(guests, "Armen")).toHaveLength(2);
  });
  it("searches by name and/or phone", () => {
    const guests = [
      { id: "a", firstName: "Anna", lastName: "Petrosyan", phone: "+37491111111", email: null },
      { id: "b", firstName: "Aram", lastName: "Hakobyan", phone: "+37477123456", email: null },
    ];
    expect(searchGuests(guests, "petro").map((g) => g.id)).toEqual(["a"]);
    expect(searchGuests(guests, "077 123").map((g) => g.id)).toEqual(["b"]);
    expect(searchGuests(guests, "aram 123456").map((g) => g.id)).toEqual(["b"]);
    expect(searchGuests(guests, "anna 123456")).toEqual([]);
  });
  it("finds the same guest from local, spaced and international phone searches", () => {
    const guests = [{ id: "g", firstName: "Hasmik", lastName: "", phone: "+37455271393", email: null }];
    for (const q of ["055271393", "55271393", "055 271 393", "055-271-393", "+374 55 271 393", "00374 55 271 393", "Hasmik 055 271 393", "055 271 393 Hasmik"]) {
      expect(searchGuests(guests, q).map((g) => g.id), q).toEqual(["g"]);
    }
    expect(searchGuests(guests, "055 393 271")).toEqual([]);
    expect(searchGuests(guests, "+37555271393")).toEqual([]);
    expect(searchGuests([{ ...guests[0]!, phone: "+37555272393" }], "055271393")).toEqual([]);
  });
});
