import { describe, expect, it } from "vitest";
import { dietAllows, evaluateDish, reasonCode, stricterDiet, tighten } from "@/core/domain/policy";
import type { Dish } from "@/core/domain/types";

const dish = (overrides: Partial<Dish>): Dish => ({
  id: "D9999",
  restaurantId: "R999",
  name: "Test dish",
  vegType: "veg",
  jainFriendly: false,
  spiceLevel: 2,
  allergens: [],
  price: 200,
  prepMinutes: 15,
  rating: 4,
  ...overrides,
});

const paneer = dish({ vegType: "veg", jainFriendly: false, allergens: ["dairy"] });
const jainDal = dish({ vegType: "veg", jainFriendly: true });
const eggCurry = dish({ vegType: "egg", allergens: ["egg"] });
const prawnCurry = dish({ vegType: "nonveg", allergens: ["shellfish"] });

describe("diet rules", () => {
  it.each([
    ["veg", jainDal, true],
    ["veg", paneer, true],
    ["veg", eggCurry, false],
    ["veg", prawnCurry, false],
    ["eggetarian", eggCurry, true],
    ["eggetarian", prawnCurry, false],
    ["jain", jainDal, true],
    ["jain", paneer, false],
    ["jain", eggCurry, false],
    ["nonveg", prawnCurry, true],
  ] as const)("%s diet on a %s dish → %s", (diet, d, expected) => {
    expect(dietAllows(diet, d)).toBe(expected);
  });
});

describe("evaluateDish", () => {
  it("allows a dish that fits diet and allergens", () => {
    expect(evaluateDish(jainDal, { diet: "jain", allergens: ["peanut"] })).toEqual({
      allowed: true,
      reasons: [],
    });
  });

  it("blocks on allergen even when the diet fits", () => {
    const verdict = evaluateDish(paneer, { diet: "veg", allergens: ["dairy"] });
    expect(verdict.allowed).toBe(false);
    expect(verdict.reasons.map(reasonCode)).toEqual(["contains_dairy"]);
  });

  it("reports every reason, not just the first", () => {
    const verdict = evaluateDish(prawnCurry, { diet: "veg", allergens: ["shellfish"] });
    expect(verdict.reasons.map(reasonCode)).toEqual(["not_vegetarian", "contains_shellfish"]);
  });

  it("an egg allergy blocks a non-veg dish that contains egg, for a non-veg eater", () => {
    const biryani = dish({ vegType: "nonveg", allergens: ["egg", "dairy"] });
    expect(evaluateDish(biryani, { diet: "nonveg", allergens: ["egg"] }).allowed).toBe(false);
  });

  it("labels a vegetarian but non-Jain dish as not_jain", () => {
    const verdict = evaluateDish(paneer, { diet: "jain", allergens: [] });
    expect(verdict.reasons.map(reasonCode)).toEqual(["not_jain"]);
  });
});

describe("tighten", () => {
  it("adds request allergens on top of the profile", () => {
    expect(tighten({ diet: "nonveg", allergens: ["egg"] }, { allergens: ["peanut"] })).toEqual({
      diet: "nonveg",
      allergens: ["peanut", "egg"],
    });
  });

  it("never loosens the profile diet", () => {
    expect(tighten({ diet: "jain", allergens: [] }, { diet: "nonveg" }).diet).toBe("jain");
    expect(tighten({ diet: "veg", allergens: [] }, { diet: "eggetarian" }).diet).toBe("veg");
  });

  it("does tighten when the request is stricter", () => {
    expect(tighten({ diet: "nonveg", allergens: [] }, { diet: "veg" }).diet).toBe("veg");
  });

  it("orders diets jain > veg > eggetarian > nonveg", () => {
    expect(stricterDiet("veg", "jain")).toBe("jain");
    expect(stricterDiet("eggetarian", "veg")).toBe("veg");
    expect(stricterDiet("nonveg", "eggetarian")).toBe("eggetarian");
  });
});
