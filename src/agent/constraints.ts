import { parseAllergens } from "@/core/domain/allergens";
import { stricterDiet } from "@/core/domain/policy";
import { ALLERGENS, type Allergen, type Diet } from "@/core/domain/types";
import { words } from "./replies";

export interface StatedConstraints {
  diet?: Diet;
  allergens: Allergen[];
}

/** Words allowed inside a list of allergens: "allergic to soy, eggs and any nuts". */
const CONNECTORS = new Set(["and", "or", "any", "to", "all", "aur", "ya", "tree", "in", "it"]);

/** "No butter" is usually about one ingredient, not an allergy; blocking all dairy would surprise people. */
const PREFERENCE_ONLY = new Set(["butter", "cheese", "cream", "ghee"]);

function allergenOf(token: string, previous?: string): Allergen[] {
  if (previous === "tree") return parseAllergens([`tree ${token}`]).allergens;
  return parseAllergens([token]).allergens;
}

/** Reads allergens from `start` until the first word that is neither an allergen nor a connector. */
function readList(tokens: string[], start: number, skip = new Set<string>()): Allergen[] {
  const found: Allergen[] = [];
  for (let i = start; i < tokens.length; i++) {
    const token = tokens[i]!;
    const hits = skip.has(token) ? [] : allergenOf(token, tokens[i - 1]);
    if (hits.length) found.push(...hits);
    else if (!CONNECTORS.has(token)) break;
  }
  return found;
}

const FIRST_PERSON_DIET =
  /\b(?:i am|im|i m|we are|were|main|mai|hum)\s+(?:(?:a|an|pure|strict|strictly|currently|also)\s+)*(vegetarian|veg|jain|eggetarian|vegan)\b/;
const ONLY_DIET =
  /\b(?:pure|only|sirf|strictly)\s+(vegetarian|veg|jain|vegan)\b|\b(vegetarian|veg|jain|vegan)\s+only\b/;

/**
 * Diet and allergies the user states about themselves in chat. They are kept for the
 * whole conversation and enforced by every tool, so a model that forgets them still
 * can't add the wrong dish. They only ever tighten the profile.
 *
 * "Veg biryani" describes a dish, not the person, so it is left to the model.
 */
export function readConstraints(text: string): StatedConstraints {
  const tokens = words(text);
  const joined = tokens.join(" ");
  const allergens = new Set<Allergen>();
  const add = (list: Allergen[]) => list.forEach((a) => allergens.add(a));

  tokens.forEach((token, i) => {
    const before = tokens[i - 1];
    const negated = before === "not" || before === "no" || before === "isnt" || before === "arent";

    if (/^allerg(y|ic|ies)$/.test(token) && !negated) {
      if (tokens[i + 1] === "to") add(readList(tokens, i + 2));
      // "peanut allergy", "nut allergies"
      if (before) add(allergenOf(before, tokens[i - 2]));
      // "moongphali se allergy hai"
      if (before === "se" && tokens[i - 2]) add(allergenOf(tokens[i - 2]!, tokens[i - 3]));
    }
    if (token === "no" || token === "without" || token === "bina" || token === "avoid") {
      add(readList(tokens, i + 1, PREFERENCE_ONLY));
    }
    if (token === "free" && before) add(allergenOf(before, tokens[i - 2]));
    if (/^(cant|cannot)$/.test(token) && /^(eat|have|take)$/.test(tokens[i + 1] ?? "")) {
      add(readList(tokens, i + 2));
    }
  });

  let diet: Diet | undefined;
  const stated =
    joined.match(FIRST_PERSON_DIET)?.[1] ?? joined.match(ONLY_DIET)?.slice(1).find(Boolean);
  if (stated === "vegan") {
    diet = "veg";
    allergens.add("dairy");
    allergens.add("egg");
  } else if (stated === "vegetarian" || stated === "veg") diet = "veg";
  else if (stated === "jain" || stated === "eggetarian") diet = stated;

  return { ...(diet ? { diet } : {}), allergens: ALLERGENS.filter((a) => allergens.has(a)) };
}

export function mergeConstraints(a: StatedConstraints, b: StatedConstraints): StatedConstraints {
  const diet = a.diet && b.diet ? stricterDiet(a.diet, b.diet) : (a.diet ?? b.diet);
  const all = new Set([...a.allergens, ...b.allergens]);
  return { ...(diet ? { diet } : {}), allergens: ALLERGENS.filter((x) => all.has(x)) };
}

// At least two digits, and not a time or distance: "within 30 minutes" is no price.
const AMOUNT = String.raw`(?:₹|rs\.?|inr)?\s*(\d[\d,]+)\b(?!\s*(?:min|hour|hr|km|%))`;
const LIMIT = new RegExp(
  String.raw`\b(?:under|below|within|less than|cheaper than|not more than|up ?to|max|maximum|budget(?: is| of)?)\s*${AMOUNT}`,
);
const LIMIT_HINDI = new RegExp(
  String.raw`${AMOUNT}\s*(?:rs|rupees|rupaye|rupay)?\s*(?:(?:ke|k)\s+(?:andar|under|neeche|niche)|se\s+kam|tak)\b`,
);
const AGREED_AMOUNT = new RegExp(
  String.raw`${AMOUNT}\s*(?:rs|rupees)?\s*(?:is|also)?\s*(?:fine|ok|okay|works|chalega)\b`,
);
const LIFTED =
  /\b(?:any price|no (?:price |budget )?limit|(?:price|budget|cost|money) (?:does ?n.?t|is ?n.?t|is not|is no|does not)|go (?:higher|above|over)|spend more|more is (?:fine|ok|okay)|(?:thoda )?(?:zyada|jyada) (?:chalega|ok))/;

/**
 * A price limit said in chat. Returns the amount, null when the user drops the limit,
 * and undefined when the message says nothing about it.
 */
export function readPriceLimit(text: string): number | null | undefined {
  const t = text.toLowerCase();
  const amount = [LIMIT, LIMIT_HINDI, AGREED_AMOUNT].map((r) => t.match(r)?.[1]).find(Boolean);
  if (amount) return Number(amount.replaceAll(",", ""));
  return LIFTED.test(t) ? null : undefined;
}
