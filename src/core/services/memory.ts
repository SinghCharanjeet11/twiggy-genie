import type { Db } from "@/db/client";
import { acceptsOrders } from "../domain/availability";
import { evaluateDish } from "../domain/policy";
import { favouriteDishes } from "../repositories/orders";
import type { Customer, ServiceConfig } from "./context";

export interface Usual {
  dish_id: string;
  name: string;
  price: number;
  restaurant_id: string;
  restaurant: string;
  times_ordered: number;
}

/**
 * "Your usual": the dishes this user has ordered most. A favourite is offered only if
 * it can be ordered today, so a new allergy or a closed restaurant removes it.
 */
export async function getUsuals(
  db: Db,
  customer: Customer,
  config: ServiceConfig,
  limit = 3,
): Promise<Usual[]> {
  const rows = await favouriteDishes(db, customer.userId, 20);
  return rows
    .filter(
      ({ dish, restaurant }) =>
        restaurant.city === customer.city &&
        acceptsOrders(restaurant, { enforceHours: config.enforceOpenHours, now: config.now() }) &&
        evaluateDish(dish, customer.constraints).allowed,
    )
    .slice(0, limit)
    .map(({ dish, restaurant, times }) => ({
      dish_id: dish.id,
      name: dish.name,
      price: dish.price,
      restaurant_id: restaurant.id,
      restaurant: restaurant.name,
      times_ordered: times,
    }));
}
