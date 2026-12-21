import { ALLERGENS, type Allergen } from "./types";

/**
 * Words people actually type (English and common Hindi) mapped to the dataset's
 * seven allergen codes. When a word is ambiguous we map to every allergen it could
 * mean: "nuts" blocks both peanuts and tree nuts. Over-blocking costs a menu option;
 * under-blocking can put someone in hospital.
 */
const SYNONYMS: Record<string, readonly Allergen[]> = {
  dairy: ["dairy"],
  milk: ["dairy"],
  lactose: ["dairy"],
  cheese: ["dairy"],
  butter: ["dairy"],
  ghee: ["dairy"],
  cream: ["dairy"],
  doodh: ["dairy"],

  gluten: ["gluten"],
  wheat: ["gluten"],
  maida: ["gluten"],
  atta: ["gluten"],

  soy: ["soy"],
  soya: ["soy"],
  soybean: ["soy"],

  peanut: ["peanut"],
  groundnut: ["peanut"],
  moongphali: ["peanut"],
  moongfali: ["peanut"],

  tree_nut: ["tree_nut"],
  treenut: ["tree_nut"],
  cashew: ["tree_nut"],
  kaju: ["tree_nut"],
  almond: ["tree_nut"],
  badam: ["tree_nut"],
  pistachio: ["tree_nut"],
  pista: ["tree_nut"],
  walnut: ["tree_nut"],
  akhrot: ["tree_nut"],
  nut: ["peanut", "tree_nut"],

  egg: ["egg"],
  anda: ["egg"],
  ande: ["egg"],

  shellfish: ["shellfish"],
  prawn: ["shellfish"],
  shrimp: ["shellfish"],
  crab: ["shellfish"],
  lobster: ["shellfish"],
  jhinga: ["shellfish"],
};

export function isAllergen(value: string): value is Allergen {
  return (ALLERGENS as readonly string[]).includes(value);
}

/** "Tree nuts" → "tree_nut", "Peanuts" → "peanut", "eggs" → "egg". */
function toKey(term: string): string {
  const key = term
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (key in SYNONYMS) return key;
  const singular = key.replace(/s$/, "");
  return singular;
}

export interface ParsedAllergens {
  allergens: Allergen[];
  unknown: string[];
}

/**
 * Normalise free-text allergen terms. Unknown terms are reported, not dropped
 * silently, so callers can ask the user what they meant.
 */
export function parseAllergens(terms: readonly string[]): ParsedAllergens {
  const found = new Set<Allergen>();
  const unknown: string[] = [];

  for (const term of terms) {
    if (!term.trim()) continue;
    const mapped = SYNONYMS[toKey(term)];
    if (mapped) mapped.forEach((a) => found.add(a));
    else unknown.push(term.trim());
  }

  return { allergens: ALLERGENS.filter((a) => found.has(a)), unknown };
}
