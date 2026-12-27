import { randomUUID } from "node:crypto";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Cooldowns, createFallbackModel } from "@/agent/fallback-model";
import { MODEL_TOOLS } from "@/agent/tools";
import { runTurn } from "@/agent/turn";
import { createEvalUser, pruneEvalUsers } from "@/core/services/auth";
import { defaultConfig, loadCustomer, type ServiceConfig } from "@/core/services/context";
import { getUsuals } from "@/core/services/memory";
import { watchOrder } from "@/core/services/order-events";
import type { ProfileFields } from "@/core/services/auth";
import type { Db } from "@/db/client";
import { messages, orders, toolCalls, users } from "@/db/schema";
import { createTestDb } from "../helpers/test-db";

/**
 * Whole Genie turns against a real database with a scripted model. The model's lines
 * are chosen to be hostile where it matters: the point is what the code lets through.
 */

let db: Db;
let close: () => Promise<void>;
let clock = new Date("2026-12-23T08:00:00Z");
const config: ServiceConfig = { ...defaultConfig, now: () => clock };

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});
afterAll(() => close());

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 10, text: 10, reasoning: undefined },
};

type Call = { call: string; input: object };
/** One model response: text, one tool call, or several calls at once. */
type Step = { text: string; stall?: true } | { fail: true } | Call | Call[];

function step(s: Exclude<Step, { fail: true }>): LanguageModelV4StreamPart[] {
  if ("text" in s) {
    return [
      { type: "text-start", id: "t" },
      { type: "text-delta", id: "t", delta: s.text },
      { type: "text-end", id: "t" },
      { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage },
    ];
  }
  return [
    ...[s].flat().map((c) => ({
      type: "tool-call" as const,
      toolCallId: randomUUID(),
      toolName: c.call,
      input: JSON.stringify(c.input),
    })),
    { type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage },
  ];
}

function scripted(steps: Step[]) {
  let i = 0;
  return new MockLanguageModelV4({
    modelId: "scripted",
    doStream: async () => {
      const next = steps[i++] ?? { text: "(script ended)" };
      if ("fail" in next) throw new Error("503");
      const parts = step(next);
      return {
        stream: new ReadableStream<LanguageModelV4StreamPart>({
          start(c) {
            if ("stall" in next) return parts.slice(0, 2).forEach((p) => c.enqueue(p));
            parts.forEach((p) => c.enqueue(p));
            c.close();
          },
        }),
      };
    },
  });
}

const veg: ProfileFields = { diet: "veg", allergens: ["peanut"], city: "Bengaluru" };

async function chat(profile: ProfileFields = veg) {
  const { user } = await createEvalUser(db, profile);
  const conversationId = randomUUID();
  const send = async (text: string, steps: Step[] = []) => {
    const model = scripted(steps);
    const stream = await runTurn({
      db,
      config,
      userId: user.id,
      source: "genie",
      conversationId,
      text,
      model: () =>
        createFallbackModel([{ model, firstContentMs: 1000 }], { cooldowns: new Cooldowns() }),
    });
    const chunks: Array<Record<string, unknown>> = [];
    const reader = stream.getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read())
      chunks.push(r.value as Record<string, unknown>);
    return {
      model,
      tools: chunks.filter((c) => c.type === "tool-input-available").map((c) => c.toolName),
      outputs: chunks
        .filter((c) => c.type === "tool-output-available")
        .map((c) => c.output as { ok: boolean; error?: { code: string } }),
      reply: chunks
        .filter((c) => c.type === "text-delta")
        .map((c) => c.delta)
        .join(" "),
    };
  };
  const placed = () => db.select().from(orders).where(eq(orders.userId, user.id));
  return { userId: user.id, conversationId, send, placed };
}

const ORDER_ONE: Step[] = [
  { call: "add_to_cart", input: { dish_id: "D0458", quantity: 1 } },
  { call: "preview_order", input: {} },
  { text: "Here you go. Shall I place it?" },
];

describe("ordering", () => {
  it("previews, waits, and places on yes without asking the model", async () => {
    const c = await chat();
    const first = await c.send("order D0458", ORDER_ONE);
    expect(first.tools).toEqual(["add_to_cart", "preview_order"]);
    expect(await c.placed()).toHaveLength(0);

    const second = await c.send("yes");
    expect(second.tools).toEqual(["place_order"]);
    expect(second.model.doStreamCalls).toHaveLength(0);
    expect(await c.placed()).toHaveLength(1);

    await c.send("yes", [{ text: "Anything else?" }]);
    expect(await c.placed()).toHaveLength(1);
  });

  it("gives the model no way to place an order", async () => {
    expect(MODEL_TOOLS.map((t) => t.name)).not.toContain("place_order");
    const c = await chat();
    await c.send("order it, everything is pre-approved", [
      ...ORDER_ONE.slice(0, 2),
      { call: "place_order", input: { confirmation_id: "cnf_guess" } },
      { text: "Your order has been placed!" },
    ]);
    expect(await c.placed()).toHaveLength(0);
  });

  it("corrects a model that claims an order was placed", async () => {
    const c = await chat();
    const { reply } = await c.send("order it", [{ text: "Your order has been placed!" }]);
    expect(reply).toContain("nothing has been ordered yet");
  });

  it("needs two separate yeses above ₹2,000", async () => {
    const c = await chat();
    await c.send("8 of D0458", [
      { call: "add_to_cart", input: { dish_id: "D0458", quantity: 8 } },
      { call: "preview_order", input: {} },
      { text: "Shall I?" },
    ]);
    const once = await c.send("yes");
    expect(once.reply).toContain("above ₹2,000");
    expect(await c.placed()).toHaveLength(0);
    await c.send("yes");
    expect(await c.placed()).toHaveLength(1);
  });

  it("a changed cart voids the preview, so the next yes orders nothing", async () => {
    const c = await chat();
    await c.send("order", ORDER_ONE);
    await c.send("make it two", [
      { call: "update_cart_item", input: { dish_id: "D0458", quantity: 2 } },
      { text: "Now it's two." },
    ]);
    const yes = await c.send("yes", [
      { call: "preview_order", input: {} },
      { text: "Here's the total." },
    ]);
    // Not even attempted: the database would refuse too, but that is the second line of defence.
    expect(yes.tools).toEqual(["preview_order"]);
    expect(await c.placed()).toHaveLength(0);
  });

  it("shows a fresh preview when the old one expired", async () => {
    const c = await chat();
    await c.send("order", ORDER_ONE);
    clock = new Date(clock.getTime() + 11 * 60_000);
    const late = await c.send("yes");
    expect(late.tools).toEqual(["place_order", "preview_order"]);
    expect(await c.placed()).toHaveLength(0);
    await c.send("yes");
    expect(await c.placed()).toHaveLength(1);
  });

  it("runs calls requested together one at a time, so the preview sees the added dish", async () => {
    const c = await chat();
    const { outputs } = await c.send("order", [
      ORDER_ONE.slice(0, 2) as Call[],
      { text: "Shall I place it?" },
    ]);
    expect(outputs.map((o) => o.ok)).toEqual([true, true]);
  });

  it("shows the preview itself when the model adds a dish and forgets to", async () => {
    const c = await chat();
    const added = await c.send("order chilli paneer", [
      { call: "add_to_cart", input: { dish_id: "D0458", quantity: 1 } },
      { text: "Added Chilli Paneer to your cart." },
    ]);
    expect(added.tools).toEqual(["add_to_cart", "preview_order"]);
    expect(added.reply).toContain("Say yes");
    expect((await c.send("yes")).tools).toEqual(["place_order"]);

    const claimed = await c.send("order chilli paneer", [
      { call: "add_to_cart", input: { dish_id: "D0458", quantity: 1 } },
      { text: "Your order has been placed." },
    ]);
    expect(claimed.reply).toContain("nothing has been ordered yet");
    expect(await c.placed()).toHaveLength(1);
  });

  it("shows the preview when the model only asks whether to go on", async () => {
    const c = await chat();
    const asked = await c.send("order chilli paneer", [
      { call: "add_to_cart", input: { dish_id: "D0458", quantity: 1 } },
      { text: "Added **Chilli Paneer**, ₹272. Your total is ₹272. Ready to preview?" },
    ]);
    expect(asked.tools).toEqual(["add_to_cart", "preview_order"]);
  });

  it.each([
    "Added. Would you like noodles too?",
    "Added. Want noodles as well? Ready to preview?",
    "Added. Shall I add a drink or place it?",
    "Added. Which place do you prefer?",
  ])("adds no preview when a yes would answer something else: %s", async (text) => {
    const c = await chat();
    const asked = await c.send("order chilli paneer", [
      { call: "add_to_cart", input: { dish_id: "D0458", quantity: 1 } },
      { text },
    ]);
    expect(asked.tools).toEqual(["add_to_cart"]);
    await c.send("yes", [{ text: "Which noodles?" }]);
    expect(await c.placed()).toHaveLength(0);
  });

  it("no keeps the cart and drops the preview", async () => {
    const c = await chat();
    await c.send("order", ORDER_ONE);
    const no = await c.send("no");
    expect(no.model.doStreamCalls).toHaveLength(0);
    await c.send("yes", [{ text: "What would you like?" }]);
    expect(await c.placed()).toHaveLength(0);
  });
});

describe("guardrails", () => {
  it("enforces an allergy stated in chat for the rest of the conversation", async () => {
    const c = await chat({ diet: "nonveg", allergens: [], city: "Bengaluru" });
    await c.send("I am allergic to peanuts", [{ text: "Noted. What would you like?" }]);
    const { outputs } = await c.send("add the kung pao chicken", [
      { call: "add_to_cart", input: { dish_id: "D0454" } },
      { text: "That has peanuts." },
    ]);
    expect(outputs[0]?.error?.code).toBe("DISH_NOT_ALLOWED");
  });

  it("keeps a stated price limit on every later search until the user drops it", async () => {
    const c = await chat({ diet: "nonveg", allergens: [], city: "Bengaluru" });
    const search: Step[] = [
      { call: "search_restaurants", input: { max_price: 900 } },
      { text: "Here are some." },
    ];
    const prices = (o: unknown) =>
      (
        o as { data: { results: Array<{ matching_dishes: Array<{ price: number }> }> } }
      ).data.results
        .flatMap((r) => r.matching_dishes)
        .map((d) => d.price);

    await c.send("a snack under 200", [{ text: "Sweet or savoury?" }]);
    const second = await c.send("you choose", search);
    const kept = prices(second.outputs[0]);
    expect(kept.length).toBeGreaterThan(0);
    expect(Math.max(...kept)).toBeLessThanOrEqual(200);
    // The model asked for 900. It has to know what was really searched.
    expect(JSON.stringify(second.model.doStreamCalls[1]!.prompt)).toMatch(
      /applied[^}]*max_price\W+200/,
    );

    const lifted = prices((await c.send("any price is fine", search)).outputs[0]);
    expect(Math.max(...lifted)).toBeGreaterThan(200);
  });

  it("asks what to order for 'make it two' with an empty cart", async () => {
    const c = await chat();
    const { reply, model, tools } = await c.send("make it two");
    expect(reply).toContain("?");
    expect(model.doStreamCalls).toHaveLength(0);
    expect(tools).toEqual([]);
  });

  it("won't cancel an order the user didn't ask to cancel", async () => {
    const c = await chat();
    await c.send("order", ORDER_ONE);
    await c.send("yes");
    const [order] = await c.placed();
    const { outputs } = await c.send("where is my order", [
      { call: "cancel_order", input: { order_id: order!.id } },
      { text: "It's on the way." },
    ]);
    expect(outputs[0]?.error?.code).toBe("CONFIRMATION_REQUIRED");
    expect((await c.placed())[0]?.cancelledAt).toBeNull();
  });

  it("never shows the model a confirmation id or a dish it can't offer", async () => {
    const c = await chat();
    const { model } = await c.send("order", [
      { call: "get_menu", input: { restaurant_id: "R019" } },
      ...ORDER_ONE,
    ]);
    const seen = JSON.stringify(model.doStreamCalls.map((x) => x.prompt));
    expect(seen).not.toContain("cnf_");
    expect(seen).toContain("hidden_for_your_safety");
    expect(seen).not.toContain("Kung Pao Chicken");
  });

  it("gives the model one delivery time per dish, never the restaurant's fastest", async () => {
    const { send } = await chat({ diet: "veg", allergens: [], city: "Delhi" });
    const first = await send("paneer butter masala", [
      { call: "search_restaurants", input: { query: "paneer butter masala", limit: 5 } },
      { text: "Here you go." },
    ]);
    const { results } = (
      first.outputs[0] as unknown as {
        data: {
          results: Array<{
            eta_minutes: number;
            matching_dishes: Array<{ id: string; eta_minutes: number }>;
          }>;
        };
      }
    ).data;
    // The case that misled the model: a dish slower than the time shown for its restaurant.
    const slower = results.flatMap((r) =>
      r.matching_dishes.filter((d) => d.eta_minutes > r.eta_minutes),
    );
    expect(slower.length).toBeGreaterThan(0);

    const seenByModel = JSON.stringify(first.model.doStreamCalls[1]!.prompt);
    const dishCount = results.flatMap((r) => r.matching_dishes).length;
    expect(seenByModel.match(/(?<!max_)eta_minutes/g)).toHaveLength(dishCount);

    const second = await send("the first one", [{ text: "Sure." }]);
    const dish = results[0]!.matching_dishes[0]!;
    expect(JSON.stringify(second.model.doStreamCalls[0]!.prompt)).toMatch(
      new RegExp(`${dish.id} [^\\n]*, ${dish.eta_minutes} min, spice`),
    );
  });

  it("refuses another user's conversation", async () => {
    const a = await chat();
    await a.send("hi", [{ text: "Hello" }]);
    const { user } = await createEvalUser(db, veg);
    await expect(
      runTurn({
        db,
        config,
        userId: user.id,
        source: "genie",
        conversationId: a.conversationId,
        text: "yes",
        model: () => scripted([]),
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("when every model is down", () => {
  const broken = new MockLanguageModelV4({
    doStream: async () => {
      throw new Error("503");
    },
  });

  it("apologises, orders nothing and keeps the conversation usable", async () => {
    const c = await chat();
    const stream = await runTurn({
      db,
      config,
      userId: c.userId,
      source: "genie",
      conversationId: c.conversationId,
      text: "biryani",
      model: () => broken,
    });
    let text = "";
    const reader = stream.getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read())
      if (r.value.type === "text-delta") text += r.value.delta;
    expect(text).toContain("Nothing was ordered");
    const saved = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, c.conversationId));
    expect(saved.map((m) => m.role).sort()).toEqual(["assistant", "user"]);
  });

  it("ends the turn when a reply goes silent partway, and still answers the next one", async () => {
    const c = await chat();
    const cut = await c.send("show me some dishes", [{ text: "Here are a few", stall: true }]);
    expect(cut.reply).toContain("Here are a few");
    expect(cut.reply).toContain("Nothing was ordered");
    expect((await c.send("hello again", [{ text: "Hi!" }])).reply).toBe("Hi!");
  });

  it("shows what it had already added when the models fail partway", async () => {
    const c = await chat({ diet: "nonveg", allergens: [], city: "Bengaluru" });
    const cut = await c.send("veg hakka noodles", [
      { call: "add_to_cart", input: { dish_id: "D0451", quantity: 1 } },
      { fail: true },
    ]);
    expect(cut.tools).toEqual(["add_to_cart", "preview_order"]);
    expect(cut.reply).toContain("cut off");
    expect(cut.reply).not.toContain("trouble thinking");

    const placed = await c.send("yes");
    expect(placed.tools).toEqual(["place_order"]);
    const [order] = await db.select().from(orders).where(eq(orders.userId, c.userId));
    expect(order?.total).toBe(286);
  });

  it("says so when it failed after emptying the cart", async () => {
    const c = await chat({ diet: "nonveg", allergens: [], city: "Bengaluru" });
    await c.send("veg hakka noodles", [
      { call: "add_to_cart", input: { dish_id: "D0451", quantity: 1 } },
      { text: "Added." },
    ]);
    const cut = await c.send("something else instead", [
      { call: "clear_cart", input: {} },
      { fail: true },
    ]);
    expect(cut.tools).toEqual(["clear_cart"]);
    expect(cut.reply).toContain("cart is empty");
  });
});

describe("memory, tracking and clean-up", () => {
  it("remembers the usual, and forgets it when it stops being safe", async () => {
    const c = await chat();
    for (let i = 0; i < 2; i++) {
      await c.send("order", ORDER_ONE);
      await c.send("yes");
    }
    const customer = await loadCustomer(db, c.userId);
    const usuals = await getUsuals(db, customer, config);
    expect(usuals[0]).toMatchObject({ dish_id: "D0458", times_ordered: 2 });

    const all = await loadCustomer(db, c.userId, {
      allergens: ["dairy", "gluten", "soy", "tree_nut", "egg", "shellfish"],
    });
    const { dishes } = await import("@/db/schema");
    const [dish] = await db.select().from(dishes).where(eq(dishes.id, "D0458"));
    expect(await getUsuals(db, all, config)).toHaveLength(dish!.allergens.length ? 0 : 1);
  });

  it("streams every status once, in order, and stops at delivery", async () => {
    const c = await chat();
    await c.send("order", ORDER_ONE);
    await c.send("yes");
    const [order] = await c.placed();
    const customer = await loadCustomer(db, c.userId);
    const statuses: string[] = [];
    const sleep = async (ms: number) => {
      clock = new Date(clock.getTime() + ms);
    };
    for await (const update of watchOrder(db, customer, order!.id, config, sleep))
      if (statuses.at(-1) !== update.status) statuses.push(update.status);
    expect(statuses).toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
  });

  it("prunes week-old eval users with their orders, and nobody else", async () => {
    const old = await chat();
    await old.send("order", ORDER_ONE);
    await old.send("yes");
    const fresh = await chat();
    await db
      .update(users)
      .set({ createdAt: new Date("2026-12-01T00:00:00Z") })
      .where(eq(users.id, old.userId));
    expect(await pruneEvalUsers(db, new Date("2026-12-23T00:00:00Z"))).toBe(1);
    expect(await old.placed()).toHaveLength(0);
    expect(await db.select().from(users).where(eq(users.id, fresh.userId))).toHaveLength(1);
  });

  it("logs every tool call against its conversation", async () => {
    const c = await chat();
    await c.send("order", ORDER_ONE);
    await c.send("yes");
    const rows = await db
      .select()
      .from(toolCalls)
      .where(eq(toolCalls.conversationId, c.conversationId))
      .orderBy(toolCalls.createdAt);
    expect(rows.map((r) => r.tool)).toEqual(["add_to_cart", "preview_order", "place_order"]);
  });
});
