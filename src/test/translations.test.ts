import { describe, expect, it } from "vitest";
import { translationSourceLanguage, validateTranslations } from "@/lib/domain/translations";
describe("AI translations", () => {
  it("uses the last edited language rather than a populated Armenian field", () => {
    expect(translationSourceLanguage({ am: "Սրահ", en: "Garden", ru: "Зал" }, "en", "am")).toBe("en");
  });
  it("does not translate stale text when the last edited field was cleared", () => {
    expect(translationSourceLanguage({ am: "Սրահ", en: "", ru: "" }, "en", "am")).toBeNull();
  });
  it("finds an existing source before any field is edited", () => {
    expect(translationSourceLanguage({ am: "", en: "Garden", ru: "" }, null, "am")).toBe("en");
  });
  it("preserves the original source including formatting", () => {
    expect(validateTranslations({ am: "Այգի", en: "Garden", ru: "Сад" }, " Garden\n", "en", 80).en).toBe(" Garden\n");
  });
  it("keeps template placeholders and their repeated occurrences", () => {
    expect(() => validateTranslations({ am: "Բարև {name} {link}", en: "Hello {name} {link}", ru: "Привет {name}" }, "Hello {name} {link}", "en", 1000)).toThrow();
    expect(() => validateTranslations({ am: "{name}", en: "{name} {name}", ru: "{name} {name}" }, "{name} {name}", "en", 1000)).toThrow();
    expect(validateTranslations({ am: "Բարև {name} {link}", en: "Hello {name} {link}", ru: "Привет {name} {link}" }, "Hello {name} {link}", "en", 1000).ru).toBe("Привет {name} {link}");
  });
  it("rejects overlong or missing translations", () => {
    expect(() => validateTranslations({ am: "Այգի", en: "Garden", ru: "Long garden" }, "Garden", "en", 6)).toThrow();
    expect(() => validateTranslations({ am: "", en: "Garden", ru: "Сад" }, "Garden", "en", 80)).toThrow();
  });
});