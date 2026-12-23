import { and, asc, desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { conversations, messages } from "@/db/schema";

export type ConversationRow = typeof conversations.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;

/**
 * The client picks the id, so a reload mid-reply finds the same conversation. An id
 * that belongs to someone else comes back undefined, exactly like a missing one.
 */
export async function openConversation(
  db: Db,
  userId: string,
  id: string,
): Promise<ConversationRow | undefined> {
  await db.insert(conversations).values({ id, userId }).onConflictDoNothing();
  const [row] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId)))
    .limit(1);
  return row;
}

export async function latestConversation(
  db: Db,
  userId: string,
): Promise<ConversationRow | undefined> {
  const [row] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .orderBy(desc(conversations.updatedAt))
    .limit(1);
  return row;
}

export async function saveState(
  db: Db,
  userId: string,
  id: string,
  state: Record<string, unknown>,
): Promise<void> {
  await db
    .update(conversations)
    .set({ state, updatedAt: new Date() })
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
}

export async function insertMessage(
  db: Db,
  message: { conversationId: string; role: "user" | "assistant"; parts: unknown[] },
): Promise<void> {
  await db.insert(messages).values({ ...message, createdAt: new Date() });
}

/** The newest `limit` messages, oldest first. Callers must have opened the conversation as its owner. */
export async function recentMessages(
  db: Db,
  conversationId: string,
  limit: number,
): Promise<MessageRow[]> {
  const newest = db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt))
    .limit(limit)
    .as("newest");
  return db.select().from(newest).orderBy(asc(newest.createdAt));
}
