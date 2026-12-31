import { expect, it } from "vitest";
import { shortGuestName, bookingLabelSummary } from "@/lib/domain/booking-summary";
import type { GuestTag } from "@/lib/domain/types";

it("shows the first name and only the surname initial without changing provided details", () => {
  expect(shortGuestName({ firstName: "Ruben", lastName: "Khachatryan" })).toBe("Ruben K.");
  expect(shortGuestName({ firstName: "Անի", lastName: "Պետրոսյան" })).toBe("Անի Պ.");
  expect(shortGuestName({ firstName: "Ani", lastName: "" })).toBe("Ani");
});
const tag = (id: string, custom = false): GuestTag => ({ id, custom, restaurantId: "r", name: { en: id, am: id, ru: id }, category: "preference", color: "blue" });
it("prioritizes note labels before restaurant and tabla labels and counts all hidden labels", () => {
  const custom = tag("oat milk", true), generic = tag("VIP");
  expect(bookingLabelSummary([generic.id, custom.id], [generic, custom], ["loyal", "top_spender"])).toEqual({ tag: custom, badge: undefined, more: 3 });
  expect(bookingLabelSummary([generic.id], [generic], ["loyal"])).toEqual({ tag: generic, badge: undefined, more: 1 });
  expect(bookingLabelSummary([], [], ["loyal", "top_spender"])).toEqual({ tag: undefined, badge: "loyal", more: 1 });
  expect(bookingLabelSummary([], [], [])).toEqual({ tag: undefined, badge: undefined, more: 0 });
});
it("shows the supplied contact instead of inventing a name", () => {
  expect(shortGuestName({ firstName: "", lastName: "", phone: "+37491000111" })).toBe("+37491000111");
  expect(shortGuestName({ firstName: "", lastName: "", email: "guest@example.com" })).toBe("guest@example.com");
});
