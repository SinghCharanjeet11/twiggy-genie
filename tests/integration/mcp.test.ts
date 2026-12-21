import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEvalUser } from "@/core/services/auth";
import type { ServiceConfig } from "@/core/services/context";
import { queryRows, type Db } from "@/db/client";
import { createTwiggyMcpHandler } from "@/mcp/handler";
import { createTestDb } from "../helpers/test-db";

/**
 * The real MCP client talking to the real handler, in-process: same auth, same
 * per-request server, same JSON-RPC as production, just without a socket.
 */

let db: Db;
let close: () => Promise<void>;
const config: ServiceConfig = { simSpeed: 1, enforceOpenHours: false, now: () => new Date() };
let handle: (req: Request) => Promise<Response>;
const URL_ = new URL("http://twiggy.test/mcp");
const open: Client[] = [];

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  handle = createTwiggyMcpHandler({ db: () => db, config: () => config });
}, 120_000);
afterAll(async () => {
  await Promise.all(open.map((c) => c.close()));
  await close();
});

async function connect(token: string) {
  const client = new Client({ name: "twiggy-test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(URL_, {
      fetch: (url, init) => handle(new Request(url, init)),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  open.push(client);
  return client;
}

async function evalToken(profile: Partial<Parameters<typeof createEvalUser>[1]> = {}) {
  const { token, user } = await createEvalUser(db, {
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
    defaultBudget: 500,
    ...profile,
  });
  return { token, userId: user.id };
}

type Structured = Record<string, unknown>;

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const res = await client.callTool({ name, arguments: args });
  const text = (res.content as Array<{ type: string; text: string }>)[0]?.text ?? "";
  return { isError: res.isError === true, data: res.structuredContent as Structured, text };
}

const errorCode = (text: string) => (JSON.parse(text) as { error: { code: string } }).error.code;

describe("auth", () => {
  const rpc = (headers: Record<string, string>) =>
    handle(
      new Request(URL_, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...headers,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    );

  it("rejects a request without a token, with a Bearer challenge", async () => {
    const res = await rpc({});
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toMatch(/^Bearer/);
  });

  it("rejects an unknown token", async () => {
    const res = await rpc({ authorization: "Bearer tg_live_not_a_real_token" });
    expect(res.status).toBe(401);
  });
});

describe("tools over MCP", () => {
  it("lists every tool with input and output schemas", async () => {
    const client = await connect((await evalToken()).token);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual([
      "get_profile",
      "search_restaurants",
      "get_menu",
      "add_to_cart",
      "update_cart_item",
      "clear_cart",
      "view_cart",
      "preview_order",
      "place_order",
      "track_order",
      "cancel_order",
    ]);
    for (const tool of tools) {
      expect(tool.description?.length).toBeGreaterThan(30);
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.outputSchema?.type).toBe("object");
    }
    expect(client.getInstructions()).toMatch(/explicit yes/);
  });

  it("runs a whole order: search, add, preview, place, track", async () => {
    const client = await connect((await evalToken()).token);

    const profile = await call(client, "get_profile");
    expect(profile.data).toMatchObject({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" });

    const found = await call(client, "search_restaurants", { query: "hakka noodles", limit: 3 });
    expect(found.isError).toBe(false);
    expect(JSON.parse(found.text)).toEqual(found.data);
    const results = found.data.results as Array<{ matching_dishes: Array<{ id: string }> }>;
    const dishId = results[0]!.matching_dishes[0]!.id;

    const cart = await call(client, "add_to_cart", { dish_id: dishId, quantity: 1 });
    expect(cart.data.item_count).toBe(1);

    const preview = await call(client, "preview_order");
    expect(preview.data.confirmation_id).toMatch(/^cnf_/);

    const order = await call(client, "place_order", {
      confirmation_id: preview.data.confirmation_id,
    });
    expect(order.isError).toBe(false);
    expect(order.data.status).toBe("PLACED");

    const tracked = await call(client, "track_order");
    expect(tracked.data.order_id).toBe(order.data.order_id);
  });

  it("returns guardrail refusals as readable tool errors with a code and a hint", async () => {
    const client = await connect((await evalToken()).token);
    const res = await call(client, "add_to_cart", { dish_id: "D0454" });
    expect(res.isError).toBe(true);
    const body = JSON.parse(res.text) as { error: { code: string; hint: string } };
    expect(body.error.code).toBe("DISH_NOT_ALLOWED");
    expect(body.error.hint).toBeTruthy();

    const placed = await call(client, "place_order", { confirmation_id: "cnf_guessed" });
    expect(placed.isError).toBe(true);
    expect(errorCode(placed.text)).toBe("CONFIRMATION_NOT_FOUND");
  });

  it("rejects invalid arguments before any tool code runs", async () => {
    const client = await connect((await evalToken()).token);
    const res = await call(client, "add_to_cart", { dish_id: "D0451", quantity: 0 });
    expect(res.isError).toBe(true);
    const unknownArg = await call(client, "view_cart", { sneaky: true });
    expect(unknownArg.isError).toBe(true);
  });

  it("keeps each token's data to its own user", async () => {
    const alice = await connect((await evalToken()).token);
    const bob = await connect((await evalToken()).token);

    await call(alice, "add_to_cart", { dish_id: "D0451" });
    const preview = await call(alice, "preview_order");
    const order = await call(alice, "place_order", {
      confirmation_id: preview.data.confirmation_id,
    });

    expect((await call(bob, "view_cart")).data.item_count).toBe(0);
    const peek = await call(bob, "track_order", { order_id: order.data.order_id });
    expect(errorCode(peek.text)).toBe("ORDER_NOT_FOUND");
    const cancel = await call(bob, "cancel_order", { order_id: order.data.order_id });
    expect(errorCode(cancel.text)).toBe("ORDER_NOT_FOUND");
  });

  it("records every call in the audit log", async () => {
    const { token, userId } = await evalToken();
    const client = await connect(token);
    await call(client, "view_cart");
    await call(client, "add_to_cart", { dish_id: "D0454" });

    const rows = await queryRows<{ tool: string; result_code: string; source: string }>(
      db,
      sql`select tool, result_code, source from tool_calls where user_id = ${userId} order by created_at`,
    );
    expect(rows).toEqual([
      { tool: "view_cart", result_code: "OK", source: "mcp" },
      { tool: "add_to_cart", result_code: "DISH_NOT_ALLOWED", source: "mcp" },
    ]);
  });
});
