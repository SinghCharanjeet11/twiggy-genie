import { randomUUID } from "node:crypto";
import { expect, test as base, type BrowserContextOptions, type Page } from "@playwright/test";

type StorageState = Exclude<BrowserContextOptions["storageState"], string | undefined>;

/**
 * One account per worker, made through the API: sign up is limited per IP, and a
 * test run shouldn't need that limit raised.
 */
const test = base.extend<{ signedIn: Page }, { account: StorageState }>({
  account: [
    async ({ playwright }, provide, info) => {
      const request = await playwright.request.newContext({
        baseURL: info.project.use.baseURL,
      });
      const res = await request.post("/api/auth/signup", {
        data: {
          name: "Test Diner",
          email: `e2e-${randomUUID()}@example.com`,
          password: "a-long-enough-password",
          profile: { diet: "veg", allergens: ["peanut"], city: "Bengaluru" },
        },
      });
      expect(res.status(), await res.text()).toBe(201);
      await provide(await request.storageState());
      await request.dispose();
    },
    { scope: "worker" },
  ],
  signedIn: async ({ browser, account, contextOptions }, provide) => {
    const context = await browser.newContext({ ...contextOptions, storageState: account });
    const page = await context.newPage();
    await page.goto("/chat");
    await provide(page);
    await context.close();
  },
});

async function signUp(page: Page) {
  await page.goto("/signup");
  await page.getByLabel("Name", { exact: true }).fill("Test Diner");
  await page.getByLabel("Email").fill(`e2e-${randomUUID()}@example.com`);
  await page.getByLabel("Password").fill("a-long-enough-password");
  await page.getByText("Vegetarian", { exact: true }).click();
  await page.getByText("peanut", { exact: true }).click();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: /what are you hungry for/ })).toBeVisible();
}

const say = async (page: Page, text: string) => {
  await page.getByLabel("Message Genie").fill(text);
  await page.getByLabel("Message Genie").press("Enter");
};

/** On phones the cart sits behind a button. */
async function openCart(page: Page) {
  const button = page.getByRole("button", { name: /^Cart, / });
  if (await button.isVisible()) await button.click();
}

test("order, edit the cart by hand, confirm and cancel", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await signUp(page);
  await say(page, "order one mysore masala dosa, whichever is cheapest");
  const place = page.getByRole("button", { name: /^Place order/ });
  await expect(place).toBeVisible();

  // Changing the cart must withdraw the old preview, not order something unseen.
  await openCart(page);
  await page.getByRole("button", { name: /^One more/ }).click();
  await expect(page.getByText(/Your cart changed since this preview/)).toBeAttached();
  await expect(place).toHaveCount(0);

  await page.getByRole("button", { name: "Review order" }).click();
  await expect(place).toBeVisible();
  await place.click();
  await expect(page.getByRole("heading", { name: /Arriving in about/ })).toBeVisible();
  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByRole("heading", { name: "Order cancelled" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Order cancelled" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("profile edits and MCP tokens", async ({ signedIn: page, request }) => {
  await page.getByRole("link", { name: "Profile" }).click();
  await page.getByText("Jain", { exact: true }).click();
  await page.getByLabel("City").selectOption("Delhi");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText(/^Saved/)).toBeVisible();
  await expect(page.getByLabel("Delivery address")).toHaveValue(/Delhi/);

  await page.getByRole("button", { name: "Create a token" }).click();
  const token = await page.locator("code", { hasText: /^tg_live_/ }).innerText();
  const callProfile = () =>
    request.post("/mcp", {
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json, text/event-stream",
      },
      data: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "get_profile", arguments: {} },
      },
    });
  const before = await callProfile();
  expect(before.status()).toBe(200);
  expect(await before.text()).toContain("jain");

  // A long token must scroll inside its box, not stretch the page.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);

  await page.getByRole("button", { name: /^Revoke/ }).click();
  await expect(page.getByRole("button", { name: /^Revoke/ })).toHaveCount(0);
  expect((await callProfile()).status()).toBe(401);
});

test("speech falls back to the browser and fills the message box", async ({ signedIn: page }) => {
  await page.addInitScript(() => {
    class FakeRecognition {
      onresult: (e: unknown) => void = () => undefined;
      onend: () => void = () => undefined;
      start() {
        setTimeout(() => {
          this.onresult({ results: [[{ transcript: "ek masala dosa" }]] });
          this.onend();
        }, 50);
      }
      stop() {}
    }
    Object.assign(window, { SpeechRecognition: FakeRecognition });
  });
  // Whatever the server has configured, a failing speech service must not block the user.
  await page.route("**/api/voice/**", (r) => r.fulfill({ status: 503, body: "{}" }));
  await page.reload();
  const mic = page.getByRole("button", { name: "Speak your order" });
  await mic.click();
  if (await page.getByText(/Tap the mic/).isVisible()) await mic.click();
  await expect(page.getByLabel("Message Genie")).toHaveValue("ek masala dosa");
});

test("pages carry the security headers and load without breaking them", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (m) => /Content Security Policy/i.test(m.text()) && blocked.push(m.text()));
  const res = await page.goto("/");
  const headers = res!.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  expect(blocked).toEqual([]);
});

test("signed-out visitors are sent to log in, and wrong passwords are explained", async ({
  page,
}) => {
  await page.goto("/chat");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email").fill("nobody@example.com");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator("form").getByRole("alert")).toBeVisible();
});
