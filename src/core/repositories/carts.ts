import { and, eq, sql } from "drizzle-orm";
import type { Conn, Tx } from "@/db/client";
import { cartItems, carts } from "@/db/schema";

export type CartRow = typeof carts.$inferSelect;

/** Locks the user's cart row for the rest of the transaction, creating it on first use. */
export async function lockCart(tx: Tx, userId: string): Promise<CartRow> {
  await tx.insert(carts).values({ userId }).onConflictDoNothing({ target: carts.userId });
  const [cart] = await tx.select().from(carts).where(eq(carts.userId, userId)).for("update");
  if (!cart) throw new Error("cart row missing after upsert");
  return cart;
}

export async function findCart(db: Conn, userId: string): Promise<CartRow | undefined> {
  const [cart] = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  return cart;
}

export async function listItems(db: Conn, cartId: string) {
  return db
    .select({ dishId: cartItems.dishId, quantity: cartItems.quantity })
    .from(cartItems)
    .where(eq(cartItems.cartId, cartId))
    .orderBy(cartItems.dishId);
}

export async function setItemQuantity(tx: Tx, cartId: string, dishId: string, quantity: number) {
  await tx
    .insert(cartItems)
    .values({ cartId, dishId, quantity })
    .onConflictDoUpdate({ target: [cartItems.cartId, cartItems.dishId], set: { quantity } });
}

export async function deleteItem(tx: Tx, cartId: string, dishId: string) {
  await tx.delete(cartItems).where(and(eq(cartItems.cartId, cartId), eq(cartItems.dishId, dishId)));
}

export async function deleteAllItems(tx: Tx, cartId: string) {
  await tx.delete(cartItems).where(eq(cartItems.cartId, cartId));
}

/** Every change bumps the version, which invalidates any preview taken of the old cart. */
export async function touchCart(tx: Tx, cartId: string, restaurantId: string | null) {
  await tx
    .update(carts)
    .set({ restaurantId, version: sql`${carts.version} + 1`, updatedAt: new Date() })
    .where(eq(carts.id, cartId));
}
