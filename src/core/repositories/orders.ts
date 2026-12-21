import { and, desc, eq, isNull } from "drizzle-orm";
import type { Conn, Tx } from "@/db/client";
import { orderItems, orderPreviews, orders } from "@/db/schema";

export type PreviewRow = typeof orderPreviews.$inferSelect;
export type NewPreview = typeof orderPreviews.$inferInsert;
export type OrderRow = typeof orders.$inferSelect;
export type OrderItemRow = typeof orderItems.$inferSelect;

export async function insertPreview(db: Conn, preview: NewPreview): Promise<PreviewRow> {
  const [row] = await db.insert(orderPreviews).values(preview).returning();
  return row!;
}

/** Locks the preview for the rest of the transaction so it can be spent only once. */
export async function lockPreview(tx: Tx, id: string): Promise<PreviewRow | undefined> {
  const [row] = await tx.select().from(orderPreviews).where(eq(orderPreviews.id, id)).for("update");
  return row;
}

/** Returns false if someone else spent it first. */
export async function markPreviewUsed(tx: Tx, id: string, at: Date): Promise<boolean> {
  const rows = await tx
    .update(orderPreviews)
    .set({ usedAt: at })
    .where(and(eq(orderPreviews.id, id), isNull(orderPreviews.usedAt)))
    .returning({ id: orderPreviews.id });
  return rows.length === 1;
}

export async function insertOrder(
  tx: Tx,
  order: typeof orders.$inferInsert,
  items: Omit<OrderItemRow, "orderId">[],
): Promise<OrderRow> {
  const [row] = await tx.insert(orders).values(order).returning();
  await tx.insert(orderItems).values(items.map((i) => ({ ...i, orderId: row!.id })));
  return row!;
}

/** Scoped by user: another user's order id behaves exactly like a missing one. */
export async function findOrder(db: Conn, userId: string, orderId: string) {
  const [row] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);
  return row;
}

export async function lockOrder(tx: Tx, userId: string, orderId: string) {
  const [row] = await tx
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .for("update");
  return row;
}

export async function latestOrder(db: Conn, userId: string) {
  const [row] = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt))
    .limit(1);
  return row;
}

export async function listOrders(db: Conn, userId: string, limit: number) {
  return db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt))
    .limit(limit);
}

export async function listOrderItems(db: Conn, orderId: string) {
  return db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId))
    .orderBy(orderItems.dishId);
}

export async function setCancelled(tx: Tx, orderId: string, at: Date) {
  await tx.update(orders).set({ cancelledAt: at }).where(eq(orders.id, orderId));
}
