import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // Integration tests boot an in-process Postgres (PGlite); give them room on a cold start.
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
