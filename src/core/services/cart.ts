import type { Conn, Db } from "@/db/client";
import { acceptsOrders } from "../domain/availability";
import { estimateDelivery } from "../domain/eta";
import { describeReason, evaluateDish, reasonCode } from "../domain/policy";
import { CART_LIMITS, cartTotal, priceWarnings, type PriceWarning } from "../domain/pricing";
import type { Dish, Restaurant } from "../domain/types";
import { DomainError } from "../errors";
import * as cartsRepo from "../repositories/carts";
import * as catalogRepo from "../repositories/catalog";
import type { Customer, ServiceConfig } from "./context";

export interface CartLine {
  dish_id: string;
  name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  allowed_for_you: boolean;
  reasons: string[];
}

export type CartWarning =
  | PriceWarning
  | { code: "ITEM_NOT_ALLOWED"; dish_ids: string[] }
  | { code: "RESTAURANT_CLOSED"; restaurant_id: string };

export interface CartView {
  restaurant: { id: string; name: string; accepts_orders: boolean } | null;
  items: CartLine[];
  item_count: number;
  total: number;
  eta_minutes: number | null;
  warnings: CartWarning[];
  version: number;
}

const EMPTY_CART: CartView = {
  restaurant: null,
  items: [],
  item_count: 0,
  total: 0,
  eta_minutes: null,
  warnings: [],
  version: 0,
};

/**
 * The guardrail for putting a dish in front of the kitchen. Throws a specific,
 * explainable error for each way an add can be wrong.
 */
export function assertOrderable(
  dish: Dish,
  restaurant: Restaurant,
  customer: Customer,
  config: ServiceConfig,
): void {
  if (restaurant.city !== customer.city) {
    throw new DomainError(
      "OUTSIDE_DELIVERY_AREA",
      `${restaurant.name} is in ${restaurant.city}; your delivery address is in ${customer.city}.`,
      { hint: "Search restaurants in the user's city with search_restaurants." },
    );
  }
  if (!acceptsOrders(restaurant, { enforceHours: config.enforceOpenHours, now: config.now() })) {
    throw new DomainError(
      "RESTAURANT_CLOSED",
      `${restaurant.name} isn't taking orders right now.`,
      {
        hint: "Suggest an open restaurant instead; search_restaurants only returns open ones.",
        details: { restaurant_id: restaurant.id },
      },
    );
  }
  const verdict = evaluateDish(dish, customer.constraints);
  if (!verdict.allowed) {
    throw new DomainError(
      "DISH_NOT_ALLOWED",
      `${dish.name} (${dish.id}) can't be added: ${verdict.reasons.map(describeReason).join(", ")}.`,
      {
        hint: "Tell the user why, and offer a dish that fits their diet and allergies instead.",
        details: { dish_id: dish.id, reasons: verdict.reasons.map(reasonCode) },
      },
    );
  }
}

async function loadDish(db: Conn, dishId: string) {
  const found = await catalogRepo.findDishWithRestaurant(db, dishId.trim().toUpperCase());
  if (!found) {
    throw new DomainError("DISH_NOT_FOUND", `No dish with id ${dishId}.`, {
      hint: "Dish ids look like D0001. Use get_menu or search_restaurants to find one.",
    });
  }
  return found;
}

function assertQuantity(quantity: number) {
  if (quantity > CART_LIMITS.maxQuantity) {
    throw new DomainError(
      "QUANTITY_LIMIT",
      `At most ${CART_LIMITS.maxQuantity} of one dish per order.`,
      { hint: "Ask the user to confirm a smaller quantity." },
    );
  }
}

export async function addToCart(
  db: Db,
  customer: Customer,
  input: { dishId: string; quantity: number },
  config: ServiceConfig,
): Promise<CartView> {
  const { dish, restaurant } = await loadDish(db, input.dishId);
  assertOrderable(dish, restaurant, customer, config);

  await db.transaction(async (tx) => {
    const cart = await cartsRepo.lockCart(tx, customer.userId);
    const items = await cartsRepo.listItems(tx, cart.id);

    if (items.length && cart.restaurantId && cart.restaurantId !== restaurant.id) {
      const current = await catalogRepo.findRestaurant(tx, cart.restaurantId);
      throw new DomainError(
        "CART_RESTAURANT_MISMATCH",
        `Your cart has items from ${current?.name ?? cart.restaurantId}. One order comes from one restaurant.`,
        {
          hint: "Ask the user whether to clear the cart (clear_cart) before adding from another restaurant.",
          details: { cart_restaurant_id: cart.restaurantId },
        },
      );
    }

    const existing = items.find((i) => i.dishId === dish.id)?.quantity ?? 0;
    const quantity = existing + input.quantity;
    assertQuantity(quantity);

    await cartsRepo.setItemQuantity(tx, cart.id, dish.id, quantity);
    await cartsRepo.touchCart(tx, cart.id, restaurant.id);
  });

  return viewCart(db, customer, config);
}

/** Sets an absolute quantity ("make it two"). Zero removes the line. */
export async function updateCartItem(
  db: Db,
  customer: Customer,
  input: { dishId: string; quantity: number },
  config: ServiceConfig,
): Promise<CartView> {
  const dishId = input.dishId.trim().toUpperCase();
  assertQuantity(input.quantity);

  await db.transaction(async (tx) => {
    const cart = await cartsRepo.lockCart(tx, customer.userId);
    const items = await cartsRepo.listItems(tx, cart.id);
    if (!items.some((i) => i.dishId === dishId)) {
      throw new DomainError("NOT_IN_CART", `${dishId} isn't in the cart.`, {
        hint: "Use view_cart to see what is in the cart, or add_to_cart to add it.",
      });
    }

    if (input.quantity === 0) {
      await cartsRepo.deleteItem(tx, cart.id, dishId);
      const remaining = items.length - 1;
      await cartsRepo.touchCart(tx, cart.id, remaining ? cart.restaurantId : null);
      return;
    }

    // Re-check on increase too: the profile may have changed since the dish was added.
    const { dish, restaurant } = await loadDish(tx, dishId);
    assertOrderable(dish, restaurant, customer, config);
    await cartsRepo.setItemQuantity(tx, cart.id, dishId, input.quantity);
    await cartsRepo.touchCart(tx, cart.id, cart.restaurantId);
  });

  return viewCart(db, customer, config);
}

export async function clearCart(
  db: Db,
  customer: Customer,
  config: ServiceConfig,
): Promise<CartView> {
  await db.transaction(async (tx) => {
    const cart = await cartsRepo.lockCart(tx, customer.userId);
    await cartsRepo.deleteAllItems(tx, cart.id);
    await cartsRepo.touchCart(tx, cart.id, null);
  });
  return viewCart(db, customer, config);
}

export interface LoadedCart {
  cartId: string;
  version: number;
  restaurant: Restaurant;
  lines: Array<{ dish: Dish; quantity: number }>;
}

/** The cart with its restaurant and dishes resolved, or null when there is nothing in it. */
export async function loadCart(db: Conn, userId: string): Promise<LoadedCart | null> {
  const cart = await cartsRepo.findCart(db, userId);
  if (!cart?.restaurantId) return null;
  const items = await cartsRepo.listItems(db, cart.id);
  if (!items.length) return null;

  const [restaurant, dishes] = await Promise.all([
    catalogRepo.findRestaurant(db, cart.restaurantId),
    catalogRepo.findDishes(
      db,
      items.map((i) => i.dishId),
    ),
  ]);
  if (!restaurant) return null;
  const dishById = new Map(dishes.map((d) => [d.id, d]));
  const lines = items.flatMap((i) => {
    const dish = dishById.get(i.dishId);
    return dish ? [{ dish, quantity: i.quantity }] : [];
  });
  return lines.length ? { cartId: cart.id, version: cart.version, restaurant, lines } : null;
}

/**
 * The cart as it would be ordered now. Every line is re-checked against the
 * current profile, so an allergy added after the dish went in still shows up.
 */
export async function viewCart(
  db: Conn,
  customer: Customer,
  config: ServiceConfig,
): Promise<CartView> {
  const loaded = await loadCart(db, customer.userId);
  if (!loaded) {
    const cart = await cartsRepo.findCart(db, customer.userId);
    return { ...EMPTY_CART, version: cart?.version ?? 0 };
  }
  const { restaurant } = loaded;

  const lines: CartLine[] = loaded.lines.map(({ dish, quantity }) => {
    const verdict = evaluateDish(dish, customer.constraints);
    return {
      dish_id: dish.id,
      name: dish.name,
      unit_price: dish.price,
      quantity,
      line_total: dish.price * quantity,
      allowed_for_you: verdict.allowed,
      reasons: verdict.reasons.map(reasonCode),
    };
  });

  const total = cartTotal(lines.map((l) => ({ unitPrice: l.unit_price, quantity: l.quantity })));
  const open = acceptsOrders(restaurant, {
    enforceHours: config.enforceOpenHours,
    now: config.now(),
  });
  const blocked = lines.filter((l) => !l.allowed_for_you).map((l) => l.dish_id);
  const warnings: CartWarning[] = [
    ...priceWarnings(total, customer.budget),
    ...(blocked.length ? [{ code: "ITEM_NOT_ALLOWED" as const, dish_ids: blocked }] : []),
    ...(open ? [] : [{ code: "RESTAURANT_CLOSED" as const, restaurant_id: restaurant.id }]),
  ];

  return {
    restaurant: { id: restaurant.id, name: restaurant.name, accepts_orders: open },
    items: lines,
    item_count: lines.reduce((n, l) => n + l.quantity, 0),
    total,
    eta_minutes: estimateDelivery(
      restaurant,
      customer.address,
      loaded.lines.map((l) => l.dish.prepMinutes),
    ).etaMinutes,
    warnings,
    version: loaded.version,
  };
}
