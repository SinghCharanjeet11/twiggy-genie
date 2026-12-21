/**
 * Core vocabulary. Values mirror the dataset exactly (veg_type, allergen names)
 * so nothing gets translated between the seed files and the database.
 */

export const DIETS = ["veg", "eggetarian", "jain", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const VEG_TYPES = ["veg", "egg", "nonveg"] as const;
export type VegType = (typeof VEG_TYPES)[number];

export const ALLERGENS = [
  "dairy",
  "gluten",
  "soy",
  "peanut",
  "tree_nut",
  "egg",
  "shellfish",
] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export type City = (typeof CITIES)[number];

export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface Restaurant extends GeoPoint {
  id: string;
  name: string;
  city: City;
  cuisine: string;
  descriptionRaw: string;
  descriptionClean: string;
  contentFlags: string[];
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
}

export interface Dish {
  id: string;
  restaurantId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: Allergen[];
  price: number;
  prepMinutes: number;
  rating: number;
}

/** What a user can and can't eat. Profiles and in-chat requests both reduce to this. */
export interface DietaryConstraints {
  diet: Diet;
  allergens: readonly Allergen[];
}
