import type { ProfileRow } from "../repositories/users";

/** The profile as clients see it. Coordinates stay server-side; they're only for ETA maths. */
export function formatProfile(p: ProfileRow) {
  return {
    diet: p.diet,
    allergens: p.allergens,
    city: p.city,
    address_line: p.addressLine,
    default_budget: p.defaultBudget,
  };
}
