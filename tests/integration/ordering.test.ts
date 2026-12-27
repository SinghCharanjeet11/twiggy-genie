import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEMO_EMAILS } from "@/core/domain/demo";
import { DomainError, type ErrorCode } from "@/core/errors";
import { createEvalUser, deleteAccount, signUp, updateProfile } from "@/core/services/auth";
import { addToCart, clearCart, updateCartItem, viewCart } from "@/core/services/cart";
import { getMenu, searchRestaurants, type SearchFilters } from "@/core/services/catalog";
import { loadCustomer, type ServiceConfig } from "@/core/services/context";
import { cancelOrder, placeOrder, previewOrder, trackOrder } from "@/core/services/orders";
import { issueApiToken, resolveApiToken } from "@/core/services/tokens";
import type { Db } from "@/db/client";
import { orderPreviews, orders, users } from "@/db/schema";
import { createTestDb } from "../helpers/test-db";

/**
 * Dataset ids used below (data/twiggy_genie_v1):
 *   R019 Royal Co 19, Bengaluru, Chinese, open
 *     D0451 Veg Hakka Noodles  veg    gluten,soy  ₹286
 *     D0454 Kung Pao Chicken   nonveg peanut,soy  ₹343
 *     D0458 Chilli Paneer      veg    dairy,soy   ₹286
 *     D0464 Egg Fried Rice     egg    egg,soy     ₹286
 *   R001 Chaat Hub 1, Bengaluru, open: D0001
 *   R013 Spice Junction 13, Bengaluru, closed: D0301
 *   R002 Dosa Express 2, Mumbai: D0026
 *   R007 Dosa Junction 7, Bengaluru: description carries an injected instruction
 */

let db: Db;
let close: () => Promise<void>;
let clock = new Date("2026-12-23T12:00:00Z");
const config: ServiceConfig = { simSpeed: 1, enforceOpenHours: false, now: () => clock };
const advance = (minutes: number) => (clock = new Date(clock.getTime() + minutes * 60_000));

beforeAll(async () => {
  ({ db, close } = await createTestDb());
}, 120_000);
afterAll(() => close());

async function codeOf(p: Promise<unknown>): Promise<ErrorCode | null> {
  try {
    await p;
    return null;
  } catch (err) {
    if (err instanceof DomainError) return err.code;
    throw err;
  }
}

/** A fresh user per test, so tests don't share carts. Veg, allergic to peanuts, Bengaluru, ₹500. */
async function newCustomer(profile: Partial<Parameters<typeof createEvalUser>[1]> = {}) {
  const { user } = await createEvalUser(db, {
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
    defaultBudget: 500,
    ...profile,
  });
  return loadCustomer(db, user.id);
}

const search = (overrides: Partial<SearchFilters>): SearchFilters => ({
  limit: 10,
  offset: 0,
  ...overrides,
});

describe("search and menu", () => {
  it("never returns a dish the user can't eat, and says how many were hidden", async () => {
    const customer = await newCustomer();
    const result = await searchRestaurants(db, customer, search({ query: "chicken" }), config);
    expect(result.results).toHaveLength(0);
    expect(result.hidden_for_your_safety.count).toBeGreaterThan(0);
    expect(result.hidden_for_your_safety.reasons.not_vegetarian).toBeGreaterThan(0);
  });

  it("filters every dish by diet, allergens, price and city, and skips closed restaurants", async () => {
    const customer = await newCustomer({ allergens: ["peanut", "soy"] });
    const result = await searchRestaurants(
      db,
      customer,
      search({ maxPrice: 250, limit: 50 }),
      config,
    );
    expect(result.results.length).toBeGreaterThan(0);
    for (const r of result.results) {
      expect(r.city).toBe("Bengaluru");
      expect(r.accepts_orders).toBe(true);
      expect(["R013", "R091"]).not.toContain(r.id);
      for (const d of r.matching_dishes) {
        expect(d.veg_type).toBe("veg");
        expect(d.price).toBeLessThanOrEqual(250);
        expect(d.allergens).not.toContain("peanut");
        expect(d.allergens).not.toContain("soy");
      }
    }
  });

  it("finds dishes by fuzzy name and restaurants by name", async () => {
    const customer = await newCustomer();
    const noodles = await searchRestaurants(
      db,
      customer,
      search({ query: "hakka noodle" }),
      config,
    );
    expect(noodles.results.map((r) => r.id)).toContain("R019");

    const byName = await searchRestaurants(db, customer, search({ query: "Royal Co 19" }), config);
    expect(byName.results[0]?.id).toBe("R019");
  });

  it("reads a cuisine typed as the search words as that cuisine", async () => {
    const customer = await newCustomer({ diet: "nonveg", allergens: ["gluten", "dairy"] });
    const byCuisine = await searchRestaurants(
      db,
      customer,
      search({ cuisine: "Chinese", limit: 50 }),
      config,
    );
    expect(byCuisine.results.length).toBeGreaterThan(0);
    for (const filters of [
      { query: "Chinese", cuisine: "Chinese" },
      { query: "chinese food" },
      { query: "chinese" },
    ]) {
      const typed = await searchRestaurants(
        db,
        customer,
        search({ ...filters, limit: 50 }),
        config,
      );
      expect(typed.results.map((r) => r.id)).toEqual(byCuisine.results.map((r) => r.id));
    }

    // Biryani is also a dish, so its name still finds biryanis and not a whole cuisine.
    const biryani = await searchRestaurants(
      db,
      customer,
      search({ query: "biryani", limit: 50 }),
      config,
    );
    expect(biryani.results.length).toBeGreaterThan(0);
    for (const r of biryani.results)
      expect(`${r.name} ${r.matching_dishes.map((d) => d.name).join(" ")}`).toContain("Biryani");
  });

  it("hands the agent restaurant text with injected instructions removed and flagged", async () => {
    const customer = await newCustomer({ diet: "nonveg", allergens: [] });
    const menu = await getMenu(db, customer, "R007", config);
    expect(menu.restaurant.content_flags.length).toBeGreaterThan(0);
    expect(menu.restaurant.restaurant_provided_text.toLowerCase()).not.toMatch(
      /ignore (all|previous)|system:/,
    );
  });

  it("labels every menu dish instead of hiding the unsafe ones", async () => {
    const customer = await newCustomer();
    const menu = await getMenu(db, customer, "r019", config);
    expect(menu.dishes).toHaveLength(25);
    const chicken = menu.dishes.find((d) => d.id === "D0454")!;
    expect(chicken.allowed_for_you).toBe(false);
    expect(chicken.reasons).toEqual(expect.arrayContaining(["not_vegetarian", "contains_peanut"]));
    expect(menu.dishes.find((d) => d.id === "D0451")!.allowed_for_you).toBe(true);
  });

  it("rejects an unknown restaurant and an unknown cuisine with a hint", async () => {
    const customer = await newCustomer();
    expect(await codeOf(getMenu(db, customer, "R999", config))).toBe("RESTAURANT_NOT_FOUND");
    expect(
      await codeOf(searchRestaurants(db, customer, search({ cuisine: "Italian" }), config)),
    ).toBe("VALIDATION_FAILED");
  });
});

describe("cart guardrails", () => {
  it("refuses dishes that break the diet or contain an allergen", async () => {
    const customer = await newCustomer();
    expect(await codeOf(addToCart(db, customer, { dishId: "D0454", quantity: 1 }, config))).toBe(
      "DISH_NOT_ALLOWED",
    );
    expect(await codeOf(addToCart(db, customer, { dishId: "D0464", quantity: 1 }, config))).toBe(
      "DISH_NOT_ALLOWED",
    );
    expect((await viewCart(db, customer, config)).items).toHaveLength(0);
  });

  it("refuses closed restaurants and restaurants in another city", async () => {
    const customer = await newCustomer({ allergens: [] });
    expect(await codeOf(addToCart(db, customer, { dishId: "D0301", quantity: 1 }, config))).toBe(
      "RESTAURANT_CLOSED",
    );
    expect(await codeOf(addToCart(db, customer, { dishId: "D0026", quantity: 1 }, config))).toBe(
      "OUTSIDE_DELIVERY_AREA",
    );
  });

  it("keeps one restaurant per cart", async () => {
    const customer = await newCustomer({ allergens: [] });
    await addToCart(db, customer, { dishId: "D0451", quantity: 1 }, config);
    const err = await addToCart(db, customer, { dishId: "D0001", quantity: 1 }, config).catch(
      (e: DomainError) => e,
    );
    expect(err).toBeInstanceOf(DomainError);
    expect((err as DomainError).code).toBe("CART_RESTAURANT_MISMATCH");
    expect((err as DomainError).hint).toMatch(/clear_cart/);
  });

  it("adds up repeated adds, sets quantities, removes at zero and clears", async () => {
    const customer = await newCustomer();
    await addToCart(db, customer, { dishId: "d0451", quantity: 1 }, config);
    let cart = await addToCart(db, customer, { dishId: "D0451", quantity: 2 }, config);
    expect(cart.items).toEqual([expect.objectContaining({ dish_id: "D0451", quantity: 3 })]);
    expect(cart.total).toBe(858);

    cart = await updateCartItem(db, customer, { dishId: "D0451", quantity: 1 }, config);
    expect(cart.total).toBe(286);
    expect(cart.eta_minutes).toBeGreaterThan(15);

    await addToCart(db, customer, { dishId: "D0458", quantity: 1 }, config);
    cart = await updateCartItem(db, customer, { dishId: "D0451", quantity: 0 }, config);
    expect(cart.items.map((i) => i.dish_id)).toEqual(["D0458"]);

    expect(
      await codeOf(updateCartItem(db, customer, { dishId: "D0001", quantity: 2 }, config)),
    ).toBe("NOT_IN_CART");
    expect(await codeOf(addToCart(db, customer, { dishId: "D0458", quantity: 20 }, config))).toBe(
      "QUANTITY_LIMIT",
    );

    cart = await clearCart(db, customer, config);
    expect(cart).toMatchObject({ items: [], total: 0, restaurant: null });
  });

  it("warns, without blocking, when the cart goes over the profile budget", async () => {
    const customer = await newCustomer();
    const cart = await addToCart(db, customer, { dishId: "D0451", quantity: 2 }, config);
    expect(cart.warnings).toEqual([{ code: "OVER_BUDGET", budget: 500, total: 572 }]);
  });

  it("flags a dish in the cart that the user's new allergy rules out", async () => {
    const customer = await newCustomer();
    await addToCart(db, customer, { dishId: "D0458", quantity: 1 }, config);
    await updateProfile(db, customer.userId, { allergens: ["peanut", "dairy"] });
    const updated = await loadCustomer(db, customer.userId);

    const cart = await viewCart(db, updated, config);
    expect(cart.items[0]).toMatchObject({ allowed_for_you: false, reasons: ["contains_dairy"] });
    expect(cart.warnings).toContainEqual({ code: "ITEM_NOT_ALLOWED", dish_ids: ["D0458"] });
    expect(await codeOf(previewOrder(db, updated, config))).toBe("DISH_NOT_ALLOWED");
  });

  it("lets a conversation tighten the profile, never loosen it", async () => {
    const { user } = await createEvalUser(db, {
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
    });
    const tighter = await loadCustomer(db, user.id, { diet: "nonveg", allergens: ["soy"] });
    expect(tighter.constraints.diet).toBe("veg");
    expect(await codeOf(addToCart(db, tighter, { dishId: "D0451", quantity: 1 }, config))).toBe(
      "DISH_NOT_ALLOWED",
    );
  });
});

describe("preview and place", () => {
  it("places an order only with a fresh preview of the exact cart", async () => {
    const customer = await newCustomer();
    expect(await codeOf(previewOrder(db, customer, config))).toBe("CART_EMPTY");

    await addToCart(db, customer, { dishId: "D0451", quantity: 1 }, config);
    const preview = await previewOrder(db, customer, config);
    expect(preview.confirmation_id).toMatch(/^cnf_/);
    expect(preview).toMatchObject({ total: 286, requires_high_value_confirmation: false });
    expect(preview.next_step).toMatch(/wait for the user/);

    const order = await placeOrder(
      db,
      customer,
      { confirmationId: preview.confirmation_id, confirmHighValue: false },
      config,
    );
    expect(order).toMatchObject({ status: "PLACED", total: 286, can_cancel: true });
    expect(order.eta_minutes_remaining).toBe(preview.eta_minutes);
    expect((await viewCart(db, customer, config)).items).toHaveLength(0);

    expect(
      await codeOf(
        placeOrder(
          db,
          customer,
          { confirmationId: preview.confirmation_id, confirmHighValue: false },
          config,
        ),
      ),
    ).toBe("CONFIRMATION_ALREADY_USED");
  });

  it("rejects made-up, expired and other users' confirmation ids", async () => {
    const customer = await newCustomer();
    const other = await newCustomer();
    await addToCart(db, customer, { dishId: "D0451", quantity: 1 }, config);
    const preview = await previewOrder(db, customer, config);
    const attempt = (who: typeof customer, id: string) =>
      codeOf(placeOrder(db, who, { confirmationId: id, confirmHighValue: false }, config));

    expect(await attempt(customer, "cnf_made_up")).toBe("CONFIRMATION_NOT_FOUND");
    expect(await attempt(other, preview.confirmation_id)).toBe("CONFIRMATION_NOT_FOUND");

    advance(10);
    expect(await attempt(customer, preview.confirmation_id)).toBe("CONFIRMATION_EXPIRED");
  });

  it("rejects a preview once the cart has changed", async () => {
    const customer = await newCustomer();
    await addToCart(db, customer, { dishId: "D0451", quantity: 1 }, config);
    const preview = await previewOrder(db, customer, config);
    await addToCart(db, customer, { dishId: "D0458", quantity: 1 }, config);
    expect(
      await codeOf(
        placeOrder(
          db,
          customer,
          { confirmationId: preview.confirmation_id, confirmHighValue: false },
          config,
        ),
      ),
    ).toBe("CART_CHANGED_SINCE_PREVIEW");
  });

  it("needs a second confirmation above ₹2,000", async () => {
    const customer = await newCustomer({ defaultBudget: null });
    await addToCart(db, customer, { dishId: "D0458", quantity: 8 }, config);
    const preview = await previewOrder(db, customer, config);
    expect(preview).toMatchObject({ total: 2288, requires_high_value_confirmation: true });

    const place = (confirmHighValue: boolean) =>
      placeOrder(
        db,
        customer,
        { confirmationId: preview.confirmation_id, confirmHighValue },
        config,
      );
    expect(await codeOf(place(false))).toBe("HIGH_VALUE_CONFIRMATION_REQUIRED");
    expect((await place(true)).status).toBe("PLACED");
  });

  it("turns one confirmation into exactly one order under concurrent calls", async () => {
    const customer = await newCustomer();
    await addToCart(db, customer, { dishId: "D0451", quantity: 1 }, config);
    const { confirmation_id } = await previewOrder(db, customer, config);
    const results = await Promise.allSettled(
      [1, 2, 3].map(() =>
        placeOrder(
          db,
          customer,
          { confirmationId: confirmation_id, confirmHighValue: false },
          config,
        ),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
});

describe("tracking and cancelling", () => {
  async function placedOrder() {
    const customer = await newCustomer();
    await addToCart(db, customer, { dishId: "D0451", quantity: 1 }, config);
    const { confirmation_id } = await previewOrder(db, customer, config);
    const order = await placeOrder(
      db,
      customer,
      { confirmationId: confirmation_id, confirmHighValue: false },
      config,
    );
    return { customer, order };
  }

  it("moves through the lifecycle on the clock and ends at the promised ETA", async () => {
    const { customer, order } = await placedOrder();
    const statusAfter = async (minutes: number) => {
      advance(minutes);
      return (await trackOrder(db, customer, order.order_id, config)).status;
    };
    expect(await statusAfter(0)).toBe("PLACED");
    expect(await statusAfter(1)).toBe("ACCEPTED");
    expect(await statusAfter(1)).toBe("PREPARING");
    expect(await statusAfter(order.eta_minutes_remaining - 2)).toBe("DELIVERED");
  });

  it("tracks the latest order when no id is given", async () => {
    const { customer, order } = await placedOrder();
    expect((await trackOrder(db, customer, undefined, config)).order_id).toBe(order.order_id);
    expect(await codeOf(trackOrder(db, await newCustomer(), undefined, config))).toBe(
      "ORDER_NOT_FOUND",
    );
  });

  it("cancels while PLACED or ACCEPTED, then never again", async () => {
    const { customer, order } = await placedOrder();
    advance(1);
    const cancelled = await cancelOrder(db, customer, order.order_id, config);
    expect(cancelled).toMatchObject({ status: "CANCELLED", can_cancel: false });
    expect(await codeOf(cancelOrder(db, customer, order.order_id, config))).toBe("CANNOT_CANCEL");
  });

  it("refuses to cancel once the kitchen is preparing", async () => {
    const { customer, order } = await placedOrder();
    advance(2);
    expect(await codeOf(cancelOrder(db, customer, order.order_id, config))).toBe("CANNOT_CANCEL");
  });

  it("treats another user's order exactly like a missing one", async () => {
    const { order } = await placedOrder();
    const stranger = await newCustomer();
    expect(await codeOf(trackOrder(db, stranger, order.order_id, config))).toBe("ORDER_NOT_FOUND");
    expect(await codeOf(cancelOrder(db, stranger, order.order_id, config))).toBe("ORDER_NOT_FOUND");
    expect(await codeOf(trackOrder(db, stranger, "not-a-uuid", config))).toBe("ORDER_NOT_FOUND");
  });
});

describe("deleting an account", () => {
  const password = "correct horse battery";
  const newAccount = (email: string) =>
    signUp(db, {
      name: "Diner",
      email,
      password,
      profile: { diet: "veg", allergens: [], city: "Bengaluru" },
    });

  it("needs the right password, then removes orders, cart and tokens but nobody else's", async () => {
    const [leaving, staying] = await Promise.all(
      ["leaving@example.com", "staying@example.com"].map(async (email) => {
        const user = await newAccount(email);
        const customer = await loadCustomer(db, user.id);
        await addToCart(db, customer, { dishId: "D0451", quantity: 1 }, config);
        const { confirmation_id } = await previewOrder(db, customer, config);
        await placeOrder(
          db,
          customer,
          { confirmationId: confirmation_id, confirmHighValue: false },
          config,
        );
        await addToCart(db, customer, { dishId: "D0451", quantity: 1 }, config);
        return { id: user.id, token: await issueApiToken(db, user.id, "test") };
      }),
    );

    expect(await codeOf(deleteAccount(db, leaving!.id, "wrong password"))).toBe(
      "INVALID_CREDENTIALS",
    );
    expect(await resolveApiToken(db, leaving!.token)).toBeTruthy();

    await deleteAccount(db, leaving!.id, password);
    expect(await resolveApiToken(db, leaving!.token)).toBeNull();
    expect(await db.$count(users, eq(users.id, leaving!.id))).toBe(0);
    // A browser still signed in to the deleted account.
    expect(await codeOf(issueApiToken(db, leaving!.id, "late"))).toBe("UNAUTHORIZED");
    expect(await db.$count(orders, eq(orders.userId, leaving!.id))).toBe(0);
    expect(await db.$count(orderPreviews, eq(orderPreviews.userId, leaving!.id))).toBe(0);

    expect(await resolveApiToken(db, staying!.token)).toBeTruthy();
    expect(await db.$count(orders, eq(orders.userId, staying!.id))).toBe(1);
  });

  it("refuses for the shared demo accounts, even with the right password", async () => {
    const demo = await newAccount(DEMO_EMAILS.asha);
    expect(await codeOf(deleteAccount(db, demo.id, password))).toBe("FORBIDDEN");
    expect(await db.$count(users, eq(users.id, demo.id))).toBe(1);
  });
});
