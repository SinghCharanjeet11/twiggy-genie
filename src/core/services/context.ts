import type { Db } from "@/db/client";
import type { DeliveryAddress } from "@/db/schema";
import { tighten } from "../domain/policy";
import type { Allergen, City, DietaryConstraints, Diet } from "../domain/types";
import { DomainError } from "../errors";
import { getProfile } from "../repositories/users";

/** Runtime switches the services need. Read from env at the edge, never inside core. */
export interface ServiceConfig {
  simSpeed: number;
  enforceOpenHours: boolean;
  now: () => Date;
}

export const defaultConfig: ServiceConfig = {
  simSpeed: 1,
  enforceOpenHours: false,
  now: () => new Date(),
};

/** Extra constraints stated during a conversation ("no dairy today"). They can only tighten the profile. */
export interface RequestConstraints {
  diet?: Diet;
  allergens?: readonly Allergen[];
}

/** Everything a service needs to know about who is ordering. */
export interface Customer {
  userId: string;
  city: City;
  address: DeliveryAddress;
  budget: number | null;
  constraints: DietaryConstraints;
}

export async function loadCustomer(
  db: Db,
  userId: string,
  extra: RequestConstraints = {},
): Promise<Customer> {
  const profile = await getProfile(db, userId);
  if (!profile) throw new DomainError("UNAUTHORIZED", "No profile for this account.");
  return {
    userId,
    city: profile.city as City,
    address: { line: profile.addressLine, city: profile.city, lat: profile.lat, lng: profile.lng },
    budget: profile.defaultBudget,
    constraints: tighten(
      { diet: profile.diet as Diet, allergens: profile.allergens as Allergen[] },
      extra,
    ),
  };
}
