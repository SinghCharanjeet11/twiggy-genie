import { and, eq, lt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { profiles, users } from "@/db/schema";
import type { Allergen, Diet } from "../domain/types";

export type UserRow = typeof users.$inferSelect;
export type ProfileRow = typeof profiles.$inferSelect;

export interface NewProfile {
  diet: Diet;
  allergens: Allergen[];
  city: string;
  addressLine: string;
  lat: number;
  lng: number;
  defaultBudget: number | null;
}

export async function findUserByEmail(db: Db, email: string): Promise<UserRow | undefined> {
  const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return row;
}

export async function findUserById(db: Db, userId: string): Promise<UserRow | undefined> {
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return row;
}

/** User and profile are created together or not at all. */
export async function insertUserWithProfile(
  db: Db,
  user: { email: string; name: string; passwordHash: string | null; isEval: boolean },
  profile: NewProfile,
): Promise<UserRow> {
  return db.transaction(async (tx) => {
    const [created] = await tx.insert(users).values(user).returning();
    if (!created) throw new Error("user insert returned no row");
    await tx.insert(profiles).values({ userId: created.id, ...profile });
    return created;
  });
}

export async function getProfile(db: Db, userId: string): Promise<ProfileRow | undefined> {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  return row;
}

export async function updateProfile(
  db: Db,
  userId: string,
  changes: Partial<NewProfile>,
): Promise<ProfileRow | undefined> {
  const [row] = await db
    .update(profiles)
    .set({ ...changes, updatedAt: new Date() })
    .where(eq(profiles.userId, userId))
    .returning();
  return row;
}

/** Carts, orders, tokens and conversations go with the user (ON DELETE CASCADE). */
export async function deleteUser(db: Db, userId: string): Promise<void> {
  await db.delete(users).where(eq(users.id, userId));
}

export async function deleteEvalUsersBefore(db: Db, cutoff: Date): Promise<number> {
  const rows = await db
    .delete(users)
    .where(and(eq(users.isEval, true), lt(users.createdAt, cutoff)))
    .returning({ id: users.id });
  return rows.length;
}
