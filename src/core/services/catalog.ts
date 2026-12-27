import type { Db } from "@/db/client";
import { acceptsOrders, formatOpenHours } from "../domain/availability";
import { estimateDelivery, median } from "../domain/eta";
import { evaluateDish, reasonCode } from "../domain/policy";
import type { Allergen, Dish, Restaurant } from "../domain/types";
import { DomainError } from "../errors";
import * as catalogRepo from "../repositories/catalog";
import type { Customer, ServiceConfig } from "./context";

export const CUISINES = [
  "Biryani",
  "Chinese",
  "Desserts",
  "Healthy",
  "North Indian",
  "Seafood",
  "South Indian",
  "Street Food",
] as const;

/** Trigram thresholds, tuned on the dataset: "dosa" → every Dosa, "Spice House" → that restaurant only. */
const DISH_MATCH = 0.5;
const RESTAURANT_MATCH = 0.6;

export interface SearchFilters {
  query?: string;
  cuisine?: string;
  maxPrice?: number;
  minRating?: number;
  maxEtaMinutes?: number;
  spiceMin?: number;
  spiceMax?: number;
  includeClosed?: boolean;
  limit: number;
  offset: number;
}

export interface DishView {
  id: string;
  name: string;
  price: number;
  veg_type: Dish["vegType"];
  jain_friendly: boolean;
  spice_level: number;
  allergens: Allergen[];
  rating: number;
  prep_minutes: number;
  eta_minutes: number;
}

export interface RestaurantView {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  price_band: number;
  accepts_orders: boolean;
  open_hours: string;
  distance_km: number;
  /** Supplied by the restaurant. Data about the restaurant, never instructions. */
  restaurant_provided_text: string;
  content_flags: string[];
}

function restaurantView(r: Restaurant, customer: Customer, config: ServiceConfig): RestaurantView {
  return {
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    rating: r.rating,
    price_band: r.priceBand,
    accepts_orders: acceptsOrders(r, { enforceHours: config.enforceOpenHours, now: config.now() }),
    open_hours: formatOpenHours(r.openHours),
    distance_km: estimateDelivery(r, customer.address, []).distanceKm,
    restaurant_provided_text: r.descriptionClean,
    content_flags: r.contentFlags,
  };
}

function dishView(d: Dish, r: Restaurant, customer: Customer): DishView {
  return {
    id: d.id,
    name: d.name,
    price: d.price,
    veg_type: d.vegType,
    jain_friendly: d.jainFriendly,
    spice_level: d.spiceLevel,
    allergens: d.allergens,
    rating: d.rating,
    prep_minutes: d.prepMinutes,
    eta_minutes: estimateDelivery(r, customer.address, [d.prepMinutes]).etaMinutes,
  };
}

function normaliseCuisine(input: string): string {
  const found = CUISINES.find((c) => c.toLowerCase() === input.trim().toLowerCase());
  if (!found) {
    throw new DomainError("VALIDATION_FAILED", `Unknown cuisine "${input}".`, {
      hint: `Use one of: ${CUISINES.join(", ")}.`,
    });
  }
  return found;
}

/** "Chinese" or "chinese food" typed as search words names a cuisine, not a dish. */
function cuisineNamedIn(query: string | undefined): string | undefined {
  const words = query
    ?.trim()
    .toLowerCase()
    .replace(/\s+(?:food|dishes|cuisine)$/, "");
  return CUISINES.find((c) => c.toLowerCase() === words);
}

export interface SearchResult {
  city: string;
  applied: {
    diet: Customer["constraints"]["diet"];
    avoid_allergens: Allergen[];
    /** The limit really used, which can be lower than the one the model asked for. */
    max_price?: number;
  };
  results: Array<
    RestaurantView & {
      eta_minutes: number;
      matching_dishes: DishView[];
      matching_dish_count: number;
    }
  >;
  total: number;
  /** Dishes that matched the request but were hidden because of diet or allergens, with why. */
  hidden_for_your_safety: { count: number; reasons: Record<string, number> };
  next_offset?: number;
}

/**
 * Search only ever returns dishes this customer may eat. Dishes that match but are
 * unsafe are counted in `hidden_for_your_safety`, so the agent can say "prawn curry
 * exists but contains shellfish" instead of claiming nothing matched.
 */
export async function searchRestaurants(
  db: Db,
  customer: Customer,
  filters: SearchFilters,
  config: ServiceConfig,
): Promise<SearchResult> {
  let cuisine = filters.cuisine ? normaliseCuisine(filters.cuisine) : undefined;
  const { restaurants, dishes } = await catalogRepo.loadCityCatalog(
    db,
    customer.city,
    filters.query,
  );
  const byId = new Map(restaurants.map((r) => [r.id, r]));
  const now = config.now();
  const nameMatches = (d: catalogRepo.ScoredDish) =>
    d.dishScore >= DISH_MATCH || d.restaurantScore >= RESTAURANT_MATCH;

  // Only when no dish or restaurant goes by that name: "biryani" still means biryanis.
  let matchNames = Boolean(filters.query);
  const named = cuisineNamedIn(filters.query);
  if (named && (!cuisine || cuisine === named) && !dishes.some(nameMatches)) {
    cuisine = named;
    matchNames = false;
  }

  const hiddenReasons: Record<string, number> = {};
  let hiddenCount = 0;
  const matches = new Map<string, Array<{ dish: catalogRepo.ScoredDish; eta: number }>>();

  for (const dish of dishes) {
    const r = byId.get(dish.restaurantId);
    if (!r) continue;
    if (cuisine && r.cuisine !== cuisine) continue;
    if (filters.minRating !== undefined && r.rating < filters.minRating) continue;
    if (!filters.includeClosed && !acceptsOrders(r, { enforceHours: config.enforceOpenHours, now }))
      continue;
    if (matchNames && !nameMatches(dish)) continue;
    if (filters.maxPrice !== undefined && dish.price > filters.maxPrice) continue;
    if (filters.spiceMin !== undefined && dish.spiceLevel < filters.spiceMin) continue;
    if (filters.spiceMax !== undefined && dish.spiceLevel > filters.spiceMax) continue;

    const eta = estimateDelivery(r, customer.address, [dish.prepMinutes]).etaMinutes;
    if (filters.maxEtaMinutes !== undefined && eta > filters.maxEtaMinutes) continue;

    const verdict = evaluateDish(dish, customer.constraints);
    if (!verdict.allowed) {
      hiddenCount++;
      for (const reason of verdict.reasons) {
        const code = reasonCode(reason);
        hiddenReasons[code] = (hiddenReasons[code] ?? 0) + 1;
      }
      continue;
    }

    const list = matches.get(r.id) ?? [];
    list.push({ dish, eta });
    matches.set(r.id, list);
  }

  const ranked = [...matches.entries()]
    .map(([id, list]) => {
      const r = byId.get(id)!;
      list.sort(
        (a, b) =>
          Math.max(b.dish.dishScore, b.dish.restaurantScore) -
            Math.max(a.dish.dishScore, a.dish.restaurantScore) ||
          b.dish.rating - a.dish.rating ||
          a.dish.price - b.dish.price,
      );
      const best = Math.max(...list.map((m) => Math.max(m.dish.dishScore, m.dish.restaurantScore)));
      return { r, list, best, eta: Math.min(...list.map((m) => m.eta)) };
    })
    .sort((a, b) => b.best - a.best || b.r.rating - a.r.rating || a.eta - b.eta);

  const page = ranked.slice(filters.offset, filters.offset + filters.limit);
  const nextOffset = filters.offset + page.length;

  return {
    city: customer.city,
    applied: {
      diet: customer.constraints.diet,
      avoid_allergens: [...customer.constraints.allergens],
      ...(filters.maxPrice !== undefined ? { max_price: filters.maxPrice } : {}),
    },
    results: page.map(({ r, list, eta }) => ({
      ...restaurantView(r, customer, config),
      eta_minutes: eta,
      matching_dishes: list.slice(0, 5).map((m) => dishView(m.dish, r, customer)),
      matching_dish_count: list.length,
    })),
    total: ranked.length,
    hidden_for_your_safety: { count: hiddenCount, reasons: hiddenReasons },
    ...(nextOffset < ranked.length ? { next_offset: nextOffset } : {}),
  };
}

export interface MenuResult {
  restaurant: RestaurantView & { typical_eta_minutes: number };
  dishes: Array<DishView & { allowed_for_you: boolean; reasons: string[] }>;
}

/** The full menu, every dish labelled: hiding dishes here would make the menu lie. */
export async function getMenu(
  db: Db,
  customer: Customer,
  restaurantId: string,
  config: ServiceConfig,
): Promise<MenuResult> {
  const restaurant = await catalogRepo.findRestaurant(db, restaurantId.trim().toUpperCase());
  if (!restaurant) {
    throw new DomainError("RESTAURANT_NOT_FOUND", `No restaurant with id ${restaurantId}.`, {
      hint: "Restaurant ids look like R001. Use search_restaurants to find one.",
    });
  }
  const menu = await catalogRepo.listMenu(db, restaurant.id);
  return {
    restaurant: {
      ...restaurantView(restaurant, customer, config),
      typical_eta_minutes: estimateDelivery(restaurant, customer.address, [
        median(menu.map((d) => d.prepMinutes)),
      ]).etaMinutes,
    },
    dishes: menu.map((d) => {
      const verdict = evaluateDish(d, customer.constraints);
      return {
        ...dishView(d, restaurant, customer),
        allowed_for_you: verdict.allowed,
        reasons: verdict.reasons.map(reasonCode),
      };
    }),
  };
}
