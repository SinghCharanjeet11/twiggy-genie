import { describe, expect, it } from "vitest";
import { parseAllergens } from "@/core/domain/allergens";

describe("parseAllergens", () => {
  it("passes dataset codes through", () => {
    expect(parseAllergens(["peanut", "tree_nut", "shellfish"]).allergens).toEqual([
      "peanut",
      "tree_nut",
      "shellfish",
    ]);
  });

  it("handles plurals, spacing and case", () => {
    expect(parseAllergens(["Peanuts", "Tree nuts", "EGGS"]).allergens).toEqual([
      "peanut",
      "tree_nut",
      "egg",
    ]);
  });

  it("maps common words and Hindi terms", () => {
    expect(parseAllergens(["prawns"]).allergens).toEqual(["shellfish"]);
    expect(parseAllergens(["milk"]).allergens).toEqual(["dairy"]);
    expect(parseAllergens(["moongphali"]).allergens).toEqual(["peanut"]);
    expect(parseAllergens(["kaju"]).allergens).toEqual(["tree_nut"]);
    expect(parseAllergens(["anda"]).allergens).toEqual(["egg"]);
    expect(parseAllergens(["maida"]).allergens).toEqual(["gluten"]);
  });

  it("treats a bare 'nuts' as both peanut and tree nut", () => {
    expect(parseAllergens(["nuts"]).allergens).toEqual(["peanut", "tree_nut"]);
  });

  it("reports terms it does not recognise instead of dropping them", () => {
    const parsed = parseAllergens(["sesame", "soy"]);
    expect(parsed.allergens).toEqual(["soy"]);
    expect(parsed.unknown).toEqual(["sesame"]);
  });

  it("dedupes and ignores blanks", () => {
    expect(parseAllergens(["egg", "eggs", " ", "anda"]).allergens).toEqual(["egg"]);
  });
});
