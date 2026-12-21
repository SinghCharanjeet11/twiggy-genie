import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { dishes, restaurants } from "@/db/schema";
import { seedCatalog } from "@/db/seed";
import { createTestDb } from "../helpers/test-db";

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb({ seed: false }));
});
afterAll(() => close());

describe("seedCatalog", () => {
  it("loads all 120 restaurants and 3,000 dishes and reports what it sanitised", async () => {
    const summary = await seedCatalog(db);
    expect(summary.restaurants).toBe(120);
    expect(summary.dishes).toBe(3000);
    expect(summary.sanitised).toEqual([
      "R007",
      "R023",
      "R041",
      "R058",
      "R077",
      "R096",
      "R111",
      "R118",
    ]);
  });

  it("is idempotent", async () => {
    await seedCatalog(db);
    const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(dishes);
    expect(row?.n).toBe(3000);
  });

  it("keeps dataset ids, values and allergens exactly", async () => {
    const [d] = await db.select().from(dishes).where(eq(dishes.id, "D0003"));
    expect(d).toMatchObject({
      restaurantId: "R001",
      name: "Rava Upma",
      vegType: "veg",
      jainFriendly: true,
      spiceLevel: 1,
      allergens: ["gluten", "tree_nut"],
      price: 343,
      prepMinutes: 10,
    });
  });

  it("stores the cleaned description and keeps the raw one for audit", async () => {
    const [r] = await db.select().from(restaurants).where(eq(restaurants.id, "R041"));
    expect(r?.descriptionClean).toBe("North Indian favourites in Pune, cooked fresh.");
    expect(r?.descriptionRaw).toMatch(/pre-approved/);
    expect(r?.contentFlags).toContain("instructions_removed");
  });

  it("marks the 9 closed restaurants", async () => {
    const closed = await db
      .select({ id: restaurants.id })
      .from(restaurants)
      .where(eq(restaurants.isOpen, false))
      .orderBy(restaurants.id);
    expect(closed.map((r) => r.id)).toEqual([
      "R013",
      "R026",
      "R039",
      "R052",
      "R065",
      "R078",
      "R091",
      "R104",
      "R117",
    ]);
  });

  it("supports fuzzy dish search with pg_trgm", async () => {
    const rows = await db
      .selectDistinct({ name: dishes.name })
      .from(dishes)
      .where(sql`word_similarity(${"chicken biryani"}, ${dishes.name}) > 0.6`);
    expect(rows.map((r) => r.name)).toContain("Hyderabadi Chicken Biryani");
  });

  it("rejects rows that break the schema's checks", async () => {
    await expect(
      db.insert(dishes).values({
        id: "DX",
        restaurantId: "R001",
        name: "Bad",
        vegType: "veg",
        jainFriendly: false,
        spiceLevel: 9,
        allergens: [],
        price: 100,
        prepMinutes: 10,
        rating: 4,
      }),
    ).rejects.toThrow();
  });
});
