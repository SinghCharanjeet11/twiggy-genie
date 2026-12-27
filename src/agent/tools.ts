import { tool, type ToolSet } from "ai";
import { DomainError } from "@/core/errors";
import { TOOLS, type ToolContext, type ToolDefinition } from "@/core/tools/definitions";
import { executeTool, type ToolError } from "@/core/tools/run";
import type { MenuResult, SearchResult } from "@/core/services/catalog";
import type { PreviewView } from "@/core/services/orders";
import { mentionsCancel } from "./replies";
import type { ConversationState, SeenDish } from "./state";

/** What the browser and the evals receive for each call: the data, or why it was refused. */
export type GenieToolOutput = { ok: true; data: unknown } | { ok: false; error: ToolError };

const registry: readonly ToolDefinition[] = TOOLS;

/** place_order is deliberately not offered to the model. See guard.ts. */
export const MODEL_TOOLS = registry.filter((t) => t.name !== "place_order");

/** Runs any registry tool, including place_order, on behalf of our own code. */
export async function callTool(
  name: string,
  input: unknown,
  ctx: ToolContext,
): Promise<GenieToolOutput> {
  const def = registry.find((t) => t.name === name);
  if (!def) throw new Error(`Unknown tool ${name}`);
  const result = await executeTool(def, input, ctx);
  return result.ok ? { ok: true, data: result.data } : { ok: false, error: result.error };
}

const MAX_SEEN = 25;

/** Keeps conversation state in step with what the tools just did. */
export function applyToolResult(
  state: ConversationState,
  name: string,
  output: GenieToolOutput,
): void {
  if (!output.ok) return;
  switch (name) {
    case "search_restaurants": {
      const found = (output.data as SearchResult).results.flatMap((r) =>
        r.matching_dishes.map((d) => seen(d, r)),
      );
      if (found.length) state.seen = found.slice(0, MAX_SEEN);
      return;
    }
    case "get_menu": {
      const { restaurant, dishes } = output.data as MenuResult;
      state.seen = dishes
        .filter((d) => d.allowed_for_you)
        .map((d) => seen(d, restaurant))
        .slice(0, MAX_SEEN);
      return;
    }
    case "add_to_cart":
    case "update_cart_item":
    case "clear_cart":
      // The preview on screen no longer matches the cart, so a "yes" must not count.
      state.preview = null;
      state.clarified = false;
      return;
    case "preview_order": {
      const p = output.data as PreviewView;
      state.preview = {
        confirmationId: p.confirmation_id,
        total: p.total,
        highValue: p.requires_high_value_confirmation,
        acknowledged: false,
      };
      state.clarified = false;
      return;
    }
  }
}

function seen(
  d: { id: string; name: string; price: number; spice_level: number; eta_minutes: number },
  r: { id: string; name: string },
): SeenDish {
  return {
    id: d.id,
    name: d.name,
    price: d.price,
    spice: d.spice_level,
    eta: d.eta_minutes,
    restaurantId: r.id,
    restaurant: r.name,
  };
}

/**
 * What the model reads back. Smaller than what the browser gets: no confirmation id
 * (it has no use for one), no dishes it isn't allowed to offer, and one delivery time
 * per dish.
 */
export function forModel(name: string, output: GenieToolOutput): unknown {
  if (!output.ok) return { error: output.error };
  switch (name) {
    case "search_restaurants": {
      const { results, ...rest } = output.data as SearchResult;
      return {
        ...rest,
        // The restaurant's own figure is its fastest matching dish, and a model quotes it
        // for slower ones. Each dish carries the time that applies to it.
        results: results.map(({ eta_minutes: _eta, matching_dishes, ...r }) => ({
          ...r,
          matching_dishes: matching_dishes.map(({ prep_minutes: _p, ...d }) => d),
        })),
      };
    }
    case "get_menu": {
      const { restaurant, dishes } = output.data as MenuResult;
      const allowed = dishes.filter((d) => d.allowed_for_you);
      const hidden: Record<string, number> = {};
      for (const d of dishes) for (const r of d.reasons) hidden[r] = (hidden[r] ?? 0) + 1;
      return {
        restaurant,
        dishes: allowed.map(({ allowed_for_you: _a, reasons: _r, prep_minutes: _p, ...d }) => d),
        hidden_for_your_safety: { count: dishes.length - allowed.length, reasons: hidden },
      };
    }
    case "preview_order": {
      const { confirmation_id: _id, next_step: _next, ...rest } = output.data as PreviewView;
      return {
        ...rest,
        next_step:
          "The preview is on the user's screen. Ask them to say yes to place it. You can't place it yourself.",
      };
    }
    default:
      return output.data;
  }
}

/** A model that forgets "under 150" two turns later still only finds dishes within it. */
function withPriceLimit(name: string, input: unknown, { priceLimit }: ConversationState): unknown {
  if (name !== "search_restaurants" || priceLimit === null) return input;
  const { max_price } = input as { max_price?: number };
  return { ...(input as object), max_price: Math.min(max_price ?? priceLimit, priceLimit) };
}

/** The registry as AI SDK tools, bound to one user and one conversation. */
export function genieTools(ctx: ToolContext, state: ConversationState, userText: string): ToolSet {
  const guarded = async (name: string, input: unknown): Promise<GenieToolOutput> => {
    if (name === "cancel_order" && !mentionsCancel(userText)) {
      const err = new DomainError("CONFIRMATION_REQUIRED", "The user hasn't asked to cancel.", {
        hint: "Ask the user whether they want to cancel this order.",
      });
      return { ok: false, error: { code: err.code, message: err.message, hint: err.hint } };
    }
    const output = await callTool(name, withPriceLimit(name, input, state), ctx);
    applyToolResult(state, name, output);
    return output;
  };

  // Models often request add_to_cart and preview_order together, and the SDK runs a
  // step's calls in parallel, so the preview could see an empty cart. One at a time, in order.
  let queue: Promise<unknown> = Promise.resolve();
  const inOrder = (name: string, input: unknown): Promise<GenieToolOutput> => {
    const run = queue.then(() => guarded(name, input));
    queue = run.catch(() => undefined);
    return run;
  };

  return Object.fromEntries(
    MODEL_TOOLS.map((def) => [
      def.name,
      tool({
        description: def.description,
        inputSchema: def.input,
        execute: (input: unknown) => inOrder(def.name, input),
        toModelOutput: ({ output }) => ({
          type: "text",
          value: JSON.stringify(forModel(def.name, output as GenieToolOutput)),
        }),
      }),
    ]),
  );
}
