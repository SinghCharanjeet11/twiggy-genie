import { eq, inArray, sql } from "drizzle-orm";
import type { Conn } from "@/db/client";
import { dishes, restaurants } from "@/db/schema";
import type { Allergen, City, Dish, Restaurant, VegType } from "../domain/types";

type RestaurantRow = typeof restaurants.$inferSelect;
type DishRow = typeof dishes.$inferSelect;

export function toRestaurant(row: RestaurantRow): Restaurant {
  return { ...row, city: row.city as City };
}

export function toDish(row: DishRow): Dish {
  return { ...row, vegType: row.vegType as VegType, allergens: row.allergens as Allergen[] };
}

export interface ScoredDish extends Dish {
  /** 0..1 trigram match of the search text against the dish name. 0 when there is no query. */
  dishScore: number;
  /** 0..1 trigram match against the restaurant name, so "Spice House" finds its whole menu. */
  restaurantScore: number;
}

/**
 * A city has 20 restaurants and about 500 dishes, so search loads the city's
 * catalogue in one query and lets the domain layer filter it. Fuzzy matching stays
 * in Postgres (pg_trgm); every safety rule stays in TypeScript, where it is tested.
 */
export async function loadCityCatalog(
  db: Conn,
  city: City,
  query?: string,
): Promise<{ restaurants: Restaurant[]; dishes: ScoredDish[] }> {
  const q = query?.trim() ?? "";
  const dishScore = q ? sql<number>`word_similarity(${q}, ${dishes.name})` : sql<number>`0`;
  const restaurantScore = q
    ? sql<number>`word_similarity(${q}, ${restaurants.name})`
    : sql<number>`0`;

  const [restaurantRows, dishRows] = await Promise.all([
    db.select().from(restaurants).where(eq(restaurants.city, city)),
    db
      .select({ dish: dishes, dishScore, restaurantScore })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(restaurants.city, city)),
  ]);

  return {
    restaurants: restaurantRows.map(toRestaurant),
    dishes: dishRows.map((r) => ({
      ...toDish(r.dish),
      dishScore: Number(r.dishScore),
      restaurantScore: Number(r.restaurantScore),
    })),
  };
}

export async function findRestaurant(db: Conn, id: string): Promise<Restaurant | undefined> {
  const [row] = await db.select().from(restaurants).where(eq(restaurants.id, id)).limit(1);
  return row && toRestaurant(row);
}

export async function listMenu(db: Conn, restaurantId: string): Promise<Dish[]> {
  const rows = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurantId))
    .orderBy(dishes.id);
  return rows.map(toDish);
}

export async function findDishWithRestaurant(
  db: Conn,
  dishId: string,
): Promise<{ dish: Dish; restaurant: Restaurant } | undefined> {
  const [row] = await db
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(dishes.id, dishId))
    .limit(1);
  return row && { dish: toDish(row.dish), restaurant: toRestaurant(row.restaurant) };
}

export async function findDishes(db: Conn, ids: readonly string[]): Promise<Dish[]> {
  if (!ids.length) return [];
  const rows = await db
    .select()
    .from(dishes)
    .where(inArray(dishes.id, [...ids]));
  return rows.map(toDish);
}
