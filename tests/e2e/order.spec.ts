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
  await page.getByLabel("Password", { exact: true }).fill("a-long-enough-password");
  await page.getByText("Vegetarian", { exact: true }).click();
  await page.getByText("peanut", { exact: true }).click();
  await page.getByLabel("City").selectOption("Bengaluru");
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
  await expect(place).toBeInViewport({ ratio: 1 });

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

  await page.getByRole("link", { name: "Assistants" }).click();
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

test("a microphone that hears nothing is explained", async ({ signedIn: page }) => {
  await page.addInitScript(() => {
    class SilentRecognition {
      onerror: (e: unknown) => void = () => undefined;
      onend: () => void = () => undefined;
      start() {
        setTimeout(() => {
          this.onerror({ error: "no-speech" });
          this.onend();
        }, 50);
      }
      stop() {}
    }
    Object.assign(window, { SpeechRecognition: SilentRecognition });
  });
  await page.route("**/api/voice/**", (r) => r.fulfill({ status: 503, body: "{}" }));
  await page.reload();
  const mic = page.getByRole("button", { name: "Speak your order" });
  await mic.click();
  if (await page.getByText(/Tap the mic/).isVisible()) await mic.click();
  await expect(page.getByText(/couldn't hear anything/)).toBeVisible();
  await expect(mic).toBeEnabled();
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

test("the landing page checks dishes and carries a craving through log in", async ({ page }) => {
  await page.goto("/");
  // Small screens keep the section links behind a menu button.
  const menu = page.getByRole("button", { name: "Open menu" });
  if (await menu.isVisible()) await menu.click();
  const how = page.getByRole("link", { name: "How it works" }).first();
  await how.click();
  await expect(page.locator("header a[aria-current]").first()).toHaveText("How it works");

  const row = page
    .getByRole("list", { name: "Dishes in Mumbai" })
    .getByRole("listitem")
    .filter({ hasText: "Vada Pav" });
  await expect(row).toContainText("contains peanut");
  await page.getByText("Peanuts", { exact: true }).click();
  await expect(row).not.toContainText("contains peanut");
  await page.getByText("Jain", { exact: true }).click();
  await expect(row).toContainText("not Jain-friendly");

  await page.getByLabel("What do you feel like eating?").first().fill("ek masala dosa");
  await page.getByRole("button", { name: "Ask Genie" }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(/Your message is waiting/)).toContainText("ek masala dosa");
  await page.getByRole("button", { name: /^Asha/ }).click();
  await expect(page.getByLabel("Message Genie")).toHaveValue("ek masala dosa");
});

test("passing the diner a dish changes the price and suggests what to ask", async ({ page }) => {
  await page.goto("/");
  const hero = page.getByRole("region", { name: "Order by chat" });
  const box = hero.getByLabel("What do you feel like eating?");
  // Real clicks: her picture once covered these buttons on small phones.
  const pass = (value: string) => hero.locator(`label:has([value=${value}])`).click();

  await pass("gulab");
  const picture = hero.getByRole("img", { name: /about to eat gulab jamun/ });
  await expect(picture).toBeVisible();
  // A picture that failed to load still counts as visible.
  await expect(picture).not.toHaveJSProperty("naturalWidth", 0);
  await expect(hero.getByText("₹187")).toBeVisible();
  await expect(box).toHaveValue("something sweet, gulab jamun?");

  await box.fill("kuch aur");
  await pass("pani");
  await expect(hero.getByRole("img", { name: /about to eat pani puri/ })).toBeVisible();
  await expect(box).toHaveValue("kuch aur");
});

test("a suggested dish goes into the cart with one tap", async ({ signedIn: page }) => {
  await say(page, "show me a few dishes I can eat");
  const add = page.getByRole("button", { name: /^Add .+ from .+, ₹/ }).first();
  await expect(add).toBeEnabled();
  const dish = /^Add (.+) from /.exec((await add.getAttribute("aria-label"))!)![1]!;
  await add.click();
  await expect(page.getByText("1 in cart", { exact: true })).toBeVisible();
  await openCart(page);
  await expect(
    page.getByRole("button", { name: `One more ${dish}` }).filter({ visible: true }),
  ).toBeVisible();
});

test("the guide plays its video with captions, signed out", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/guide");
  await expect(page.getByRole("heading", { name: "Order food from Claude" })).toBeVisible();
  const played = await page.locator("video").evaluate(async (v: HTMLVideoElement) => {
    v.muted = true;
    v.textTracks[0]!.mode = "showing";
    await v.play();
    await new Promise((done) => setTimeout(done, 1500));
    return { time: v.currentTime, length: v.duration, cues: v.textTracks[0]!.cues?.length ?? 0 };
  });
  expect(played.time).toBeGreaterThan(0.5);
  expect(played.length).toBeGreaterThan(60);
  expect(played.cues).toBeGreaterThan(10);
  expect(errors).toEqual([]);
});

test("signing up needs a diet and a city, with neither chosen in advance", async ({ page }) => {
  await page.goto("/signup");
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(page.getByLabel("City")).toHaveValue("");

  await page.getByLabel("Name", { exact: true }).fill("Test Diner");
  await page.getByLabel("Email").fill(`e2e-${randomUUID()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill("a-long-enough-password");
  const create = page.getByRole("button", { name: "Create account" });
  const missing = page.locator("input:invalid, select:invalid");

  await create.click();
  await expect(missing).toHaveCount(5); // four diet choices and the city
  await page.getByText("Vegetarian", { exact: true }).click();
  await create.click();
  await expect(missing).toHaveCount(1);
  await expect(page).toHaveURL(/\/signup$/);
});

test("an account can be deleted with its password, a demo account can't", async ({ page }) => {
  const account = { email: `e2e-${randomUUID()}@example.com`, password: "a-long-enough-password" };
  const res = await page.request.post("/api/auth/signup", {
    data: {
      name: "Test Diner",
      ...account,
      profile: { diet: "veg", allergens: [], city: "Pune" },
    },
  });
  expect(res.status(), await res.text()).toBe(201);

  await page.goto("/profile/account");
  await page.getByRole("button", { name: "Delete my account" }).click();
  const password = page.getByLabel("Enter your password to confirm");
  await password.fill("not-my-password");
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText("That password is incorrect.");
  await password.fill(account.password);
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect((await page.request.post("/api/auth/login", { data: account })).status()).toBe(401);

  await page.goto("/login");
  await page.getByRole("button", { name: /^Asha/ }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await page.goto("/profile/account");
  await expect(page.getByText(/shared demo account/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete my account" })).toHaveCount(0);
});

test("text typed before the page has finished loading is kept", async ({ page }) => {
  await page.route("**/*.js*", async (route) => {
    await new Promise((done) => setTimeout(done, 2000));
    await route.continue();
  });
  await page.goto("/login", { waitUntil: "commit" });
  const submit = page.getByRole("button", { name: "Log in" });
  await page.getByLabel("Email").fill("nobody@example.com");
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await expect(submit).toBeDisabled();
  await submit.click();
  await expect(page.locator("form").getByRole("alert")).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue("nobody@example.com");
});

test("signed-out visitors are sent to log in, and wrong passwords are explained", async ({
  page,
}) => {
  await page.goto("/chat");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email").fill("nobody@example.com");
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator("form").getByRole("alert")).toBeVisible();

  // The eye button shows what was typed and keeps it.
  const password = page.getByLabel("Password", { exact: true });
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue("wrong-password");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");
});
