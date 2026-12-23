import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests against a running app with a real model, so they are run by hand
 * (`npm run e2e`) and not in CI. Point them elsewhere with E2E_URL.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 45_000 },
  workers: 2,
  fullyParallel: true,
  use: {
    baseURL: process.env.E2E_URL ?? "http://localhost:3000",
    channel: "chrome",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1360, height: 860 } } },
    { name: "phone", use: { ...devices["Pixel 7"], channel: "chrome" } },
  ],
});
