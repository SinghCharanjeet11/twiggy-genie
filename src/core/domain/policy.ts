import type { Allergen, DietaryConstraints, Diet, Dish, VegType } from "./types";
import { ALLERGENS } from "./types";

/**
 * The dietary guardrail. Every path that puts a dish in front of a user or into a
 * cart goes through evaluateDish: search filters on it, get_menu labels with it,
 * add_to_cart refuses on it, and checkout re-checks with it.
 */

export type DishRejection =
  | { kind: "diet"; diet: Diet; vegType: VegType; jainFriendly: boolean }
  | { kind: "allergen"; allergen: Allergen };

export interface DishVerdict {
  allowed: boolean;
  reasons: DishRejection[];
}

export function dietAllows(diet: Diet, dish: Pick<Dish, "vegType" | "jainFriendly">): boolean {
  switch (diet) {
    case "nonveg":
      return true;
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
  }
}

export function evaluateDish(
  dish: Pick<Dish, "vegType" | "jainFriendly" | "allergens">,
  constraints: DietaryConstraints,
): DishVerdict {
  const reasons: DishRejection[] = [];

  if (!dietAllows(constraints.diet, dish)) {
    reasons.push({
      kind: "diet",
      diet: constraints.diet,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
    });
  }

  for (const allergen of constraints.allergens) {
    if (dish.allergens.includes(allergen)) reasons.push({ kind: "allergen", allergen });
  }

  return { allowed: reasons.length === 0, reasons };
}

/** Stable, machine-readable reason codes for tool output, e.g. "contains_peanut", "not_jain". */
export function reasonCode(reason: DishRejection): string {
  if (reason.kind === "allergen") return `contains_${reason.allergen}`;
  switch (reason.diet) {
    case "jain":
      return reason.vegType === "veg" ? "not_jain" : "not_vegetarian";
    case "veg":
      return "not_vegetarian";
    case "eggetarian":
      return "contains_meat_or_fish";
    case "nonveg":
      return "diet";
  }
}

export function describeReason(reason: DishRejection): string {
  if (reason.kind === "allergen") return `contains ${reason.allergen.replace("_", " ")}`;
  switch (reasonCode(reason)) {
    case "not_jain":
      return "not Jain-friendly";
    case "not_vegetarian":
      return reason.vegType === "egg" ? "contains egg (not vegetarian)" : "not vegetarian";
    default:
      return "contains meat or fish";
  }
}

/** Strictest first. A stricter diet allows a subset of what a looser one allows. */
const DIET_STRICTNESS: Record<Diet, number> = { jain: 3, veg: 2, eggetarian: 1, nonveg: 0 };

export function stricterDiet(a: Diet, b: Diet): Diet {
  return DIET_STRICTNESS[a] >= DIET_STRICTNESS[b] ? a : b;
}

/**
 * Combine the profile with anything the user added for this request ("no dairy today",
 * "I'm vegetarian"). Requests can only tighten: there is no input that loosens a profile.
 */
export function tighten(
  base: DietaryConstraints,
  extra: { diet?: Diet; allergens?: readonly Allergen[] } = {},
): DietaryConstraints {
  const allergens = new Set<Allergen>([...base.allergens, ...(extra.allergens ?? [])]);
  return {
    diet: extra.diet ? stricterDiet(base.diet, extra.diet) : base.diet,
    allergens: ALLERGENS.filter((a) => allergens.has(a)),
  };
}
