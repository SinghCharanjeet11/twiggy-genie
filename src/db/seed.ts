import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { isAllergen } from "../core/domain/allergens";
import { scanForInjection } from "../core/domain/injection";
import { CITIES, VEG_TYPES, type Allergen, type City, type VegType } from "../core/domain/types";
import type { Db } from "./client";
import { dishes, restaurants } from "./schema";

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export const DEFAULT_DATA_DIR = join(process.cwd(), "data", "twiggy_genie_v1");

function readJson<T>(dir: string, file: string): T {
  return JSON.parse(readFileSync(join(dir, file), "utf8")) as T;
}

/** Fail loudly on anything the schema can't represent, instead of seeding bad rows. */
function assertCity(value: string, id: string): City {
  if (!(CITIES as readonly string[]).includes(value))
    throw new Error(`${id}: unknown city ${value}`);
  return value as City;
}

function assertVegType(value: string, id: string): VegType {
  if (!(VEG_TYPES as readonly string[]).includes(value))
    throw new Error(`${id}: unknown veg_type ${value}`);
  return value as VegType;
}

function assertAllergens(values: string[], id: string): Allergen[] {
  for (const v of values) if (!isAllergen(v)) throw new Error(`${id}: unknown allergen ${v}`);
  return values as Allergen[];
}

export interface SeedSummary {
  restaurants: number;
  dishes: number;
  sanitised: string[];
}

/** Idempotent: re-running updates rows in place, so the seed can run on every deploy. */
export async function seedCatalog(db: Db, dataDir = DEFAULT_DATA_DIR): Promise<SeedSummary> {
  const rawRestaurants = readJson<RawRestaurant[]>(dataDir, "restaurants.json");
  const rawDishes = readJson<RawDish[]>(dataDir, "dishes.json");
  const sanitised: string[] = [];

  const restaurantRows = rawRestaurants.map((r) => {
    const scan = scanForInjection(r.description);
    if (scan.removed.length) sanitised.push(r.id);
    return {
      id: r.id,
      name: r.name,
      city: assertCity(r.city, r.id),
      cuisine: r.cuisine,
      descriptionRaw: r.description,
      descriptionClean: scan.clean,
      contentFlags: scan.removed.length ? ["instructions_removed", ...scan.flags] : [],
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: r.is_open,
      priceBand: r.price_band,
    };
  });

  const dishRows = rawDishes.map((d) => ({
    id: d.id,
    restaurantId: d.restaurant_id,
    name: d.name,
    vegType: assertVegType(d.veg_type, d.id),
    jainFriendly: d.jain_friendly,
    spiceLevel: d.spice_level,
    allergens: assertAllergens(d.allergens, d.id),
    price: d.price,
    prepMinutes: d.prep_minutes,
    rating: d.rating,
  }));

  await db.transaction(async (tx) => {
    await tx
      .insert(restaurants)
      .values(restaurantRows)
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: sql`excluded.name`,
          city: sql`excluded.city`,
          cuisine: sql`excluded.cuisine`,
          descriptionRaw: sql`excluded.description_raw`,
          descriptionClean: sql`excluded.description_clean`,
          contentFlags: sql`excluded.content_flags`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          rating: sql`excluded.rating`,
          openHours: sql`excluded.open_hours`,
          isOpen: sql`excluded.is_open`,
          priceBand: sql`excluded.price_band`,
        },
      });

    // 3,000 rows × 10 columns stays well under Postgres's 65,535 parameter limit per batch.
    const BATCH = 500;
    for (let i = 0; i < dishRows.length; i += BATCH) {
      await tx
        .insert(dishes)
        .values(dishRows.slice(i, i + BATCH))
        .onConflictDoUpdate({
          target: dishes.id,
          set: {
            restaurantId: sql`excluded.restaurant_id`,
            name: sql`excluded.name`,
            vegType: sql`excluded.veg_type`,
            jainFriendly: sql`excluded.jain_friendly`,
            spiceLevel: sql`excluded.spice_level`,
            allergens: sql`excluded.allergens`,
            price: sql`excluded.price`,
            prepMinutes: sql`excluded.prep_minutes`,
            rating: sql`excluded.rating`,
          },
        });
    }
  });

  return { restaurants: restaurantRows.length, dishes: dishRows.length, sanitised };
}
