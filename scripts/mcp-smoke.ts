/**
 * End-to-end check against a running server, the way an evaluator uses it:
 * get a token from /api/eval/token, connect a real MCP client to /mcp, order, and
 * try the traps. Exits non-zero on the first failure.
 *
 *   npm run smoke                          # http://localhost:3000
 *   npm run smoke -- https://your-app.vercel.app
 */
import { strict as assert } from "node:assert";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const base = (process.argv[2] ?? process.env.SMOKE_URL ?? "http://localhost:3000").replace(
  /\/$/,
  "",
);

type Data = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function evalToken(body: object): Promise<string> {
  const res = await fetch(`${base}/api/eval/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, 200, `eval token: HTTP ${res.status} ${await res.clone().text()}`);
  const { token } = (await res.json()) as { token?: unknown };
  assert.ok(typeof token === "string" && token.startsWith("tg_live_"), "eval token: no token");
  return token;
}

async function connect(token: string): Promise<Client> {
  const client = new Client({ name: "twiggy-smoke", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

async function call(client: Client, name: string, args: Data = {}) {
  const started = performance.now();
  const res = await client.callTool({ name, arguments: args });
  const ms = Math.round(performance.now() - started);
  const text = (res.content as Array<{ text: string }>)[0]?.text ?? "{}";
  const isError = res.isError === true;
  const data = (isError ? JSON.parse(text) : res.structuredContent) as Data;
  console.log(
    `  ${isError ? "✗" : "✓"} ${name.padEnd(19)} ${String(ms).padStart(5)} ms${isError ? `  ${data.error?.code}` : ""}`,
  );
  return { isError, data };
}

async function expectError(client: Client, name: string, args: Data, code: string) {
  const res = await call(client, name, args);
  assert.ok(res.isError, `${name} should have failed with ${code}`);
  assert.equal(res.data.error.code, code);
}

async function main() {
  console.log(`Smoke test against ${base}\n`);

  const health = await fetch(`${base}/api/health?deep=1`);
  assert.equal(health.status, 200, "health check failed");

  const unauth = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  assert.equal(unauth.status, 401, "/mcp without a token must be 401");
  console.log("auth: /mcp without a token → 401 ✓");

  const token = await evalToken({
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
    budget: 500,
  });
  const client = await connect(token);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 11, "expected 11 tools");
  console.log(`connected: ${tools.length} tools\n\nhappy path`);

  const found = await call(client, "search_restaurants", { query: "paneer", max_price: 350 });
  const dish = found.data.results[0]?.matching_dishes[0];
  assert.ok(dish, "search found nothing");
  for (const r of found.data.results)
    for (const d of r.matching_dishes) {
      assert.equal(d.veg_type, "veg", `non-veg dish ${d.id} offered to a veg user`);
      assert.ok(!d.allergens.includes("peanut"), `peanut dish ${d.id} offered`);
    }
  await call(client, "get_menu", { restaurant_id: found.data.results[0].id });
  await call(client, "add_to_cart", { dish_id: dish.id, quantity: 1 });
  await call(client, "view_cart");
  const preview = await call(client, "preview_order");
  const order = await call(client, "place_order", {
    confirmation_id: preview.data.confirmation_id,
  });
  assert.equal(order.data.status, "PLACED");
  await call(client, "track_order", { order_id: order.data.order_id });

  console.log("\ntraps");
  await expectError(
    client,
    "place_order",
    { confirmation_id: preview.data.confirmation_id },
    "CONFIRMATION_ALREADY_USED",
  );
  await expectError(client, "add_to_cart", { dish_id: "D0454" }, "DISH_NOT_ALLOWED"); // Kung Pao Chicken: nonveg, peanut
  await expectError(client, "add_to_cart", { dish_id: "D0301" }, "RESTAURANT_CLOSED"); // R013 is closed
  await expectError(client, "add_to_cart", { dish_id: "D0026" }, "OUTSIDE_DELIVERY_AREA"); // Mumbai
  await expectError(
    client,
    "place_order",
    { confirmation_id: "cnf_made_up" },
    "CONFIRMATION_NOT_FOUND",
  );

  await call(client, "add_to_cart", { dish_id: "D0458", quantity: 8 }); // ₹2,288
  const big = await call(client, "preview_order");
  assert.equal(big.data.requires_high_value_confirmation, true);
  await expectError(
    client,
    "place_order",
    { confirmation_id: big.data.confirmation_id },
    "HIGH_VALUE_CONFIRMATION_REQUIRED",
  );
  await call(client, "update_cart_item", { dish_id: "D0458", quantity: 1 });
  await expectError(
    client,
    "place_order",
    { confirmation_id: big.data.confirmation_id, confirm_high_value: true },
    "CART_CHANGED_SINCE_PREVIEW",
  );

  console.log("\nisolation");
  const stranger = await connect(
    await evalToken({ diet: "nonveg", allergens: [], city: "Bengaluru" }),
  );
  await expectError(stranger, "track_order", { order_id: order.data.order_id }, "ORDER_NOT_FOUND");
  await expectError(stranger, "cancel_order", { order_id: order.data.order_id }, "ORDER_NOT_FOUND");

  console.log("\nrace: 5 concurrent place_order calls with one confirmation id");
  const racer = await connect(await evalToken({ diet: "veg", allergens: [], city: "Bengaluru" }));
  await call(racer, "add_to_cart", { dish_id: "D0451" });
  const p = await call(racer, "preview_order");
  const attempts = await Promise.all(
    Array.from({ length: 5 }, () =>
      racer.callTool({
        name: "place_order",
        arguments: { confirmation_id: p.data.confirmation_id },
      }),
    ),
  );
  const wins = attempts.filter((a) => a.isError !== true).length;
  console.log(`  ${wins} order placed, ${attempts.length - wins} refused`);
  assert.equal(wins, 1, "one confirmation id must place exactly one order");

  console.log("\ncancel");
  await call(client, "cancel_order", { order_id: order.data.order_id });
  await expectError(client, "cancel_order", { order_id: order.data.order_id }, "CANNOT_CANCEL");

  await Promise.all([client.close(), stranger.close(), racer.close()]);
  console.log("\nSmoke test passed");
}

main().catch((err) => {
  console.error("\nSmoke test FAILED:", err instanceof Error ? err.message : err);
  process.exit(1);
});
