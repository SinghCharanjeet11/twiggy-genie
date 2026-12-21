import type { Conn, Db } from "@/db/client";
import type { DeliveryAddress, PreviewLine } from "@/db/schema";
import { newConfirmationId } from "@/lib/crypto";
import { assertPreviewUsable, previewExpiry } from "../domain/confirmation";
import { estimateDelivery } from "../domain/eta";
import {
  buildSchedule,
  canCancel,
  minutesUntilDelivery,
  statusAt,
  timeline,
  type TimelineEntry,
} from "../domain/lifecycle";
import {
  cartTotal,
  HIGH_VALUE_THRESHOLD,
  isHighValue,
  priceWarnings,
  type PriceWarning,
} from "../domain/pricing";
import type { OrderStatus } from "../domain/types";
import { DomainError } from "../errors";
import * as cartsRepo from "../repositories/carts";
import * as catalogRepo from "../repositories/catalog";
import * as ordersRepo from "../repositories/orders";
import { assertOrderable, loadCart, type LoadedCart } from "./cart";
import type { Customer, ServiceConfig } from "./context";

interface LineView {
  dish_id: string;
  name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

function lineView(l: PreviewLine): LineView {
  return {
    dish_id: l.dishId,
    name: l.name,
    unit_price: l.unitPrice,
    quantity: l.quantity,
    line_total: l.unitPrice * l.quantity,
  };
}

function addressView(a: DeliveryAddress) {
  return { line: a.line, city: a.city };
}

/**
 * Everything that must be true before money moves, checked against the cart as it
 * is now: not empty, restaurant open and in the user's city, every dish still safe
 * for the current profile.
 */
function assertCartOrderable(cart: LoadedCart | null, customer: Customer, config: ServiceConfig) {
  if (!cart) {
    throw new DomainError("CART_EMPTY", "The cart is empty.", {
      hint: "Add dishes with add_to_cart first.",
    });
  }
  for (const { dish } of cart.lines) assertOrderable(dish, cart.restaurant, customer, config);
  return cart;
}

export interface PreviewView {
  confirmation_id: string;
  expires_at: string;
  restaurant: { id: string; name: string };
  items: LineView[];
  total: number;
  eta_minutes: number;
  delivery_address: { line: string; city: string };
  warnings: PriceWarning[];
  requires_high_value_confirmation: boolean;
  next_step: string;
}

/**
 * Freezes the cart into a single-use confirmation. Nothing is ordered here; the
 * agent must show this to the user and wait for an explicit yes.
 */
export async function previewOrder(
  db: Db,
  customer: Customer,
  config: ServiceConfig,
): Promise<PreviewView> {
  const cart = assertCartOrderable(await loadCart(db, customer.userId), customer, config);
  const now = config.now();
  const items: PreviewLine[] = cart.lines.map(({ dish, quantity }) => ({
    dishId: dish.id,
    name: dish.name,
    unitPrice: dish.price,
    quantity,
  }));
  const total = cartTotal(items);
  const estimate = estimateDelivery(
    cart.restaurant,
    customer.address,
    cart.lines.map((l) => l.dish.prepMinutes),
  );
  const highValue = isHighValue(total);

  const preview = await ordersRepo.insertPreview(db, {
    id: newConfirmationId(),
    userId: customer.userId,
    restaurantId: cart.restaurant.id,
    cartVersion: cart.version,
    items,
    total,
    prepMinutes: estimate.prepMinutes,
    travelMinutes: estimate.travelMinutes,
    etaMinutes: estimate.etaMinutes,
    address: customer.address,
    highValue,
    createdAt: now,
    expiresAt: previewExpiry(now),
  });

  return {
    confirmation_id: preview.id,
    expires_at: preview.expiresAt.toISOString(),
    restaurant: { id: cart.restaurant.id, name: cart.restaurant.name },
    items: items.map(lineView),
    total,
    eta_minutes: estimate.etaMinutes,
    delivery_address: addressView(customer.address),
    warnings: priceWarnings(total, customer.budget),
    requires_high_value_confirmation: highValue,
    next_step: highValue
      ? `Show this preview. The total is above ₹${HIGH_VALUE_THRESHOLD.toLocaleString("en-IN")}: get a yes, then ask the user to confirm the amount a second time before calling place_order with confirm_high_value: true.`
      : "Show this preview and wait for the user to say yes before calling place_order.",
  };
}

export interface OrderView {
  order_id: string;
  status: OrderStatus;
  restaurant: { id: string; name: string };
  items: LineView[];
  total: number;
  placed_at: string;
  eta_minutes_remaining: number;
  expected_delivery_at: string;
  timeline: TimelineEntry[];
  can_cancel: boolean;
  delivery_address: { line: string; city: string };
}

async function orderView(
  db: Conn,
  order: ordersRepo.OrderRow,
  config: ServiceConfig,
): Promise<OrderView> {
  const [items, restaurant] = await Promise.all([
    ordersRepo.listOrderItems(db, order.id),
    catalogRepo.findRestaurant(db, order.restaurantId),
  ]);
  const now = config.now();
  const status = statusAt(order.schedule, now, order.cancelledAt);
  return {
    order_id: order.id,
    status,
    restaurant: { id: order.restaurantId, name: restaurant?.name ?? order.restaurantId },
    items: items.map(lineView),
    total: order.total,
    placed_at: order.placedAt.toISOString(),
    eta_minutes_remaining: status === "CANCELLED" ? 0 : minutesUntilDelivery(order.schedule, now),
    expected_delivery_at: order.schedule.deliveredAt,
    timeline: timeline(order.schedule, now),
    can_cancel: canCancel(status),
    delivery_address: addressView(order.address),
  };
}

/**
 * Spends a confirmation id. The cart row and the preview row are both locked, so
 * two concurrent calls with the same id produce exactly one order; the unique
 * preview_id on orders is the last line of defence.
 */
export async function placeOrder(
  db: Db,
  customer: Customer,
  input: { confirmationId: string; confirmHighValue: boolean },
  config: ServiceConfig,
): Promise<OrderView> {
  const now = config.now();

  const order = await db.transaction(async (tx) => {
    const cartRow = await cartsRepo.lockCart(tx, customer.userId);
    const preview = (await ordersRepo.lockPreview(tx, input.confirmationId.trim())) ?? null;

    assertPreviewUsable(preview, {
      userId: customer.userId,
      currentCartVersion: cartRow.version,
      confirmHighValue: input.confirmHighValue,
      now,
    });

    // The profile or the restaurant may have changed since the preview; check again.
    const cart = assertCartOrderable(await loadCart(tx, customer.userId), customer, config);
    const p = preview!;
    if (!(await ordersRepo.markPreviewUsed(tx, p.id, now))) {
      throw new DomainError(
        "CONFIRMATION_ALREADY_USED",
        "This confirmation id has already been used.",
      );
    }

    const placed = await ordersRepo.insertOrder(
      tx,
      {
        userId: customer.userId,
        restaurantId: p.restaurantId,
        previewId: p.id,
        total: p.total,
        etaMinutes: p.etaMinutes,
        schedule: buildSchedule(now, p.prepMinutes, p.travelMinutes, config.simSpeed),
        address: p.address,
        placedAt: now,
      },
      p.items,
    );

    await cartsRepo.deleteAllItems(tx, cart.cartId);
    await cartsRepo.touchCart(tx, cart.cartId, null);
    return placed;
  });

  return orderView(db, order, config);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function orderNotFound(orderId?: string) {
  return new DomainError(
    "ORDER_NOT_FOUND",
    orderId ? `No order ${orderId} on this account.` : "This account has no orders yet.",
    { hint: "Call track_order without an order_id to see the most recent order." },
  );
}

/** Without an id, the most recent order: "where's my food?" rarely comes with a UUID. */
export async function trackOrder(
  db: Db,
  customer: Customer,
  orderId: string | undefined,
  config: ServiceConfig,
): Promise<OrderView> {
  const id = orderId?.trim();
  if (id && !UUID.test(id)) throw orderNotFound(id);
  const order = id
    ? await ordersRepo.findOrder(db, customer.userId, id)
    : await ordersRepo.latestOrder(db, customer.userId);
  if (!order) throw orderNotFound(id);
  return orderView(db, order, config);
}

export async function cancelOrder(
  db: Db,
  customer: Customer,
  orderId: string,
  config: ServiceConfig,
): Promise<OrderView> {
  const id = orderId.trim();
  if (!UUID.test(id)) throw orderNotFound(id);
  const now = config.now();

  const order = await db.transaction(async (tx) => {
    const row = await ordersRepo.lockOrder(tx, customer.userId, id);
    if (!row) throw orderNotFound(id);
    const status = statusAt(row.schedule, now, row.cancelledAt);
    if (!canCancel(status)) {
      throw new DomainError(
        "CANNOT_CANCEL",
        status === "CANCELLED"
          ? "This order is already cancelled."
          : `This order is ${status.replaceAll("_", " ").toLowerCase()} and can no longer be cancelled.`,
        {
          hint: "Orders can be cancelled only before the kitchen starts preparing (PLACED or ACCEPTED).",
          details: { status },
        },
      );
    }
    await ordersRepo.setCancelled(tx, id, now);
    return { ...row, cancelledAt: now };
  });

  return orderView(db, order, config);
}

export async function listRecentOrders(
  db: Db,
  customer: Customer,
  limit: number,
  config: ServiceConfig,
) {
  const rows = await ordersRepo.listOrders(db, customer.userId, limit);
  return Promise.all(rows.map((r) => orderView(db, r, config)));
}
