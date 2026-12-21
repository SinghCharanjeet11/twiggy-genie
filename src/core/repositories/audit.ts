import type { Conn } from "@/db/client";
import { toolCalls } from "@/db/schema";

export type ToolCallRecord = typeof toolCalls.$inferInsert;

export async function insertToolCall(db: Conn, record: ToolCallRecord): Promise<void> {
  await db.insert(toolCalls).values(record);
}
