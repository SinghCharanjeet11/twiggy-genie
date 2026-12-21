import type { SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * The one database type the rest of the code sees. Production passes a node-postgres
 * instance (Neon); tests pass PGlite. Both are real Postgres, so repositories are
 * exercised against real SQL in tests, not a mock.
 */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/** A transaction handle. Repositories accept `Conn` so they work inside or outside one. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Conn = Db | Tx;

/**
 * Raw SQL rows. `Db` is driver-agnostic, so `execute()` has no typed result shape;
 * both drivers we use (node-postgres and PGlite) return `{ rows }`.
 */
export async function queryRows<T>(db: Conn, query: SQL): Promise<T[]> {
  const result = (await db.execute(query)) as unknown as { rows: T[] };
  return result.rows;
}

export function createDb(connectionString: string): { db: Db; close: () => Promise<void> } {
  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  return { db: drizzle(pool, { schema }), close: () => pool.end() };
}

let shared: Db | undefined;

/** Lazily created so importing a module never opens a connection by itself. */
export function getDb(): Db {
  if (!shared) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    shared = createDb(url).db;
  }
  return shared;
}

export { schema };
