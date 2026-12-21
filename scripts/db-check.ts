import "dotenv/config";
import { sql } from "drizzle-orm";
import { createDb, queryRows } from "../src/db/client";

/**
 * Sanity check for a deployed database: run after migrate + seed.
 * Exits non-zero if anything doesn't match the dataset.
 */
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const { db, close } = createDb(url);

  try {
    const one = async <T>(query: ReturnType<typeof sql>) => (await queryRows<T>(db, query))[0] as T;

    const counts = await one<{ r: number; d: number; closed: number; sanitised: number }>(sql`
      select (select count(*)::int from restaurants) as r,
             (select count(*)::int from dishes) as d,
             (select count(*)::int from restaurants where not is_open) as closed,
             (select count(*)::int from restaurants where cardinality(content_flags) > 0) as sanitised`);
    const trgm = await one<{ v: string } | undefined>(
      sql`select extversion as v from pg_extension where extname = 'pg_trgm'`,
    );
    const fuzzy = await one<{ n: number }>(sql`
      select count(distinct name)::int as n from dishes
      where word_similarity('chicken biryani', name) > 0.6`);

    const checks: Array<[string, boolean, unknown]> = [
      ["120 restaurants", counts.r === 120, counts.r],
      ["3000 dishes", counts.d === 3000, counts.d],
      ["9 closed restaurants", counts.closed === 9, counts.closed],
      ["8 sanitised descriptions", counts.sanitised === 8, counts.sanitised],
      ["pg_trgm installed", Boolean(trgm?.v), trgm?.v],
      ["fuzzy search finds biryanis", fuzzy.n > 0, fuzzy.n],
    ];

    for (const [name, ok, value] of checks)
      console.log(`${ok ? "ok  " : "FAIL"} ${name} (${value})`);
    if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
