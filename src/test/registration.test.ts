import { beforeEach, describe, expect, it } from "vitest";
import { demoRepository as repo } from "@/lib/data/demo-adapter";
import { registrationProblems, slugFromName, uniqueSlug } from "@/lib/domain/registration";
import { checkStep, completedSteps, nextStep } from "@/lib/domain/setup-guide";

const input = { restaurantName: "Dolmama Garden", ownerName: "Ani Petrosyan", email: "Ani@Dolmama.test", phone: "091 234567", password: "longpass1", lang: "en" as const };

describe("restaurant registration", () => {
  // The demo keeps registered restaurants across resets, so each test registers its own email.
  beforeEach(async () => { await repo.resetDemo?.(); await repo.signOut(); });

  it("asks only for valid basic details", () => {
    expect(registrationProblems({ ...input, password2: input.password })).toEqual({});
    expect(registrationProblems({ ...input, restaurantName: " a ", email: "nope", phone: "12", password: "short", password2: "other" }))
      .toEqual({ restaurantName: "required", email: "invalid_email", phone: "invalid_phone", password: "short_password", password2: "password_mismatch" });
  });

  it("makes a link name from Armenian, Russian or English names and numbers taken ones", () => {
    expect(slugFromName("Արենի Հաուս")).toBe("areni_haus");
    expect(slugFromName("Ресторан Ереван")).toBe("restoran_erevan");
    expect(slugFromName("Café Paris!")).toBe("cafe_paris");
    expect(slugFromName("!!")).toBe("restaurant");
    expect(uniqueSlug("areni_haus", (s) => ["areni_haus", "areni_haus_2"].includes(s))).toBe("areni_haus_3");
  });

  it("creates the restaurant with its owner signed in, one daily schedule and no standard zones", async () => {
    const result = await repo.registerRestaurant(input);
    if (!("session" in result)) throw new Error("expected a session");
    expect(result.session.role).toBe("owner");
    expect(result.session.platformAdmin).toBe(false);
    const restaurant = await repo.getRestaurant();
    expect(restaurant.id).toBe(result.session.restaurantId);
    expect(restaurant.name).toEqual({ am: "Dolmama Garden", en: "Dolmama Garden", ru: "Dolmama Garden" });
    expect(restaurant.slug).toBe("dolmama_garden");
    expect(restaurant.phone).toBe("+37491234567");
    const settings = await repo.getSettings();
    expect(settings.team).toEqual([{ id: result.session.userId, name: "Ani Petrosyan", email: "ani@dolmama.test", role: "owner" }]);
    expect(settings.shifts.every((s) => s.weekdays.length <= 1)).toBe(true);
    expect(settings.shifts.some((s) => /lunch|dinner/i.test(s.name.en))).toBe(false);
    expect((await repo.getFloor()).zones).toEqual([]);
  });

  it("starts a new restaurant from scratch, with only the database's starting workflows and incident labels", async () => {
    await repo.registerRestaurant({ ...input, restaurantName: "Scratch Kitchen", email: "owner@scratch.test" });
    expect(await repo.listGuests()).toEqual([]);
    expect(await repo.listReservations({ from: "2000-01-01T00:00:00Z", to: "2100-01-01T00:00:00Z" })).toEqual([]);
    expect((await repo.getFloor()).tables).toEqual([]);
    expect(await repo.listWaitlist()).toEqual([]);
    expect(await repo.listReviews()).toEqual([]);
    expect(await repo.listIncidents()).toEqual([]);
    const tags = await repo.listTags();
    expect(tags.every((t) => t.category === "incident")).toBe(true);
    expect(tags).toHaveLength(4);
    expect(await repo.listCampaigns()).toHaveLength(5);
  });

  it("rejects a second registration with the same email and signs the owner back in to their restaurant", async () => {
    const first = await repo.registerRestaurant({ ...input, restaurantName: "Lavash Corner", email: "owner@lavash.test" });
    if (!("session" in first)) throw new Error("expected a session");
    await repo.signOut();
    await expect(repo.registerRestaurant({ ...input, restaurantName: "Other", email: " OWNER@lavash.test" })).rejects.toThrow("email_taken");
    const again = await repo.signIn("owner@lavash.test", "longpass1");
    expect(again.restaurantId).toBe(first.session.restaurantId);
    await repo.resetDemo?.();
    expect((await repo.getRestaurant()).slug).toBe("lavash_corner");
  });
});

describe("setup guide", () => {
  const blank = { restaurant: { address: { am: "", en: "", ru: "" }, phone: "" }, tableCount: 0 };
  it("counts steps the data proves and the ones the owner marks done", () => {
    expect(nextStep(completedSteps({ status: "open", checked: [] }, blank))).toBe("details");
    const filled = { restaurant: { address: { am: "Աբովյան 1", en: "", ru: "" }, phone: "+37491234567" }, tableCount: 3 };
    const state = checkStep({ status: "open", checked: [] }, "hours");
    expect([...completedSteps(state, filled)].sort()).toEqual(["details", "hours", "tables"]);
    expect(nextStep(completedSteps(state, filled))).toBe("booking");
    const all = ["booking", "link"].reduce((s, id) => checkStep(s, id as "booking" | "link"), state);
    expect(nextStep(completedSteps(all, filled))).toBeNull();
  });
});
