import { describe, expect, it } from "vitest";
import { bookingLink, isBookingSlug } from "@/lib/domain/booking-link";
import { demoRepository } from "@/lib/data/demo-adapter";

describe("Custom restaurant booking links", () => {
  it("supports the requested underscore-style restaurant name", () => {
    expect(isBookingSlug("areni_house")).toBe(true);
    expect(bookingLink("https://www.table.am", "areni_house")).toBe("https://www.table.am/b/areni_house");
  });
  it("continues to allow existing hyphen-style names", () => {
    expect(isBookingSlug("areni-house")).toBe(true);
  });
  it("rejects names that are not safe restaurant URL segments", () => {
    for (const slug of ["", "ab", "Areni", "areni house", "../areni", "_areni", "areni_", "a".repeat(61)]) {
      expect(isBookingSlug(slug)).toBe(false);
    }
  });
  it("saves the custom link and resolves its restaurant without a guest account", async () => {
    await demoRepository.resetDemo?.();
    await demoRepository.updateRestaurant({ slug: "areni_house" });
    expect((await demoRepository.getPublicRestaurant("areni_house"))?.restaurant.slug).toBe("areni_house");
    expect(await demoRepository.getPublicRestaurant("areni-house")).toBeNull();
  });
  it("does not let a restaurant take another restaurant's link", async () => {
    await demoRepository.resetDemo?.();
    await demoRepository.openDemoHq?.();
    await demoRepository.createRestaurant({ name: { am: "Other", en: "Other", ru: "Other" }, slug: "other_house", email: "", phone: "" });
    await demoRepository.signIn("lilit@arenihouse.am", "demo");
    await expect(demoRepository.updateRestaurant({ slug: "other_house" })).rejects.toMatchObject({ code: "slug_taken" });
    await expect(demoRepository.updateRestaurant({ slug: "invalid/name" })).rejects.toMatchObject({ code: "invalid_slug" });
  });
});