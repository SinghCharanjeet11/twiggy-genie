import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "@/db/client";
import * as schema from "@/db/schema";
import { seedCatalog } from "@/db/seed";

/**
 * A throwaway Postgres per test file, running the same migrations as production.
 * PGlite is real Postgres compiled to WASM, so constraints, enums, jsonb and
 * pg_trgm behave exactly as they do on Neon.
 */
export async function createTestDb(options: { seed?: boolean } = {}) {
  const client = new PGlite({ extensions: { pg_trgm } });
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  if (options.seed ?? true) await seedCatalog(db as unknown as Db);
  return { db: db as unknown as Db, close: () => client.close() };
}
