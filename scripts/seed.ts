import "dotenv/config";
import { createDb } from "../src/db/client";
import { seedCatalog } from "../src/db/seed";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  const { db, close } = createDb(url);
  try {
    const summary = await seedCatalog(db);
    console.log(
      `seeded ${summary.restaurants} restaurants and ${summary.dishes} dishes; ` +
        `removed injected instructions from ${summary.sanitised.length}: ${summary.sanitised.join(", ")}`,
    );
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
