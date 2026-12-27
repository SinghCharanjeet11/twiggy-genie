import type { SearchResult } from "@/core/services/catalog";
import { inr } from "./api-client";

export interface DishOption {
  id: string;
  name: string;
  price: number;
  vegType: string;
  rating: number;
  eta: number;
  restaurant: string;
}

export function optionsFrom(results: SearchResult["results"]): DishOption[] {
  return results.flatMap((r) =>
    r.matching_dishes.map((d) => ({
      id: d.id,
      name: d.name,
      price: d.price,
      vegType: d.veg_type,
      rating: d.rating,
      eta: d.eta_minutes,
      restaurant: r.name,
    })),
  );
}

/** Bold marks out, and the narrow or non-breaking spaces and hyphens some models write made plain. */
const plainText = (line: string) =>
  line
    .replaceAll("**", "")
    .replace(/\s/g, " ")
    .replace(/[\u2010\u2011]/g, "-");

const has = (line: string, words: string) => {
  const at = line.toLowerCase().indexOf(words.toLowerCase());
  return at >= 0 && !/[\p{L}\d]/u.test(line[at + words.length] ?? "");
};

/** Genie often shortens "Rasmalai (Regular)" to "Rasmalai", but never swaps one size for another. */
function hasShortName(line: string, name: string) {
  const short = name.replace(/\s*\([^)]*\)$/, "");
  const at = line.toLowerCase().indexOf(short.toLowerCase());
  return has(line, short) && !/^\s*\(\p{L}/u.test(line.slice(at + short.length));
}

/**
 * The one search result a line of Genie's reply is about. Restaurants repeat a dish name,
 * even at one price, so the delivery time decides between them. A tie is no match: the
 * line then stays plain text instead of offering the wrong dish.
 */
export function dishInLine(line: string, options: DishOption[]): DishOption | null {
  const plain = plainText(line);
  const minutes = Number(/(\d+)\s*min/i.exec(plain)?.[1]);
  let found = options.filter(
    (o) =>
      has(plain, o.restaurant) &&
      (has(plain, o.name) || hasShortName(plain, o.name)) &&
      (has(plain, inr(o.price)) || has(plain, `₹${o.price}`)),
  );
  if (found.some((o) => o.eta === minutes)) found = found.filter((o) => o.eta === minutes);
  const full = found.filter((o) => has(plain, o.name));
  if (full.length) {
    const longest = Math.max(...full.map((o) => o.name.length));
    found = full.filter((o) => o.name.length === longest);
  }
  const ids = new Map(found.map((o) => [o.id, o]));
  return ids.size === 1 ? [...ids.values()][0]! : null;
}

/** Whether the line says more than its card will show, such as why Genie picked the dish. */
export function saysMore(line: string, o: DishOption): boolean {
  let rest = plainText(line).toLowerCase();
  const short = o.name.replace(/\s*\([^)]*\)$/, "");
  for (const known of [o.name, short, o.restaurant, inr(o.price), `₹${o.price}`])
    rest = rest.replace(known.toLowerCase(), " ");
  return /\p{L}/u.test(rest.replace(/\b(from|at|in|for|about|mins?|minutes?|rated)\b/g, " "));
}
