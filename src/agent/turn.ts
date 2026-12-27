import {
  createUIMessageStream,
  generateId,
  isStepCount,
  streamText,
  toUIMessageStream,
  type InferUIMessageChunk,
  type LanguageModel,
  type ModelMessage,
  type UIMessage,
  type UIMessageStreamWriter,
} from "ai";
import { tighten } from "@/core/domain/policy";
import { DomainError } from "@/core/errors";
import {
  insertMessage,
  openConversation,
  recentMessages,
  saveState,
  type MessageRow,
} from "@/core/repositories/conversations";
import { viewCart, type CartView } from "@/core/services/cart";
import { loadCustomer, type Customer, type ServiceConfig } from "@/core/services/context";
import { getUsuals } from "@/core/services/memory";
import type { OrderView } from "@/core/services/orders";
import type { ToolContext } from "@/core/tools/definitions";
import type { Db } from "@/db/client";
import { logger } from "@/lib/logger";
import { mergeConstraints, readConstraints, readPriceLimit } from "./constraints";
import { costUsd } from "./cost";
import { planTurn } from "./guard";
import { languageOf } from "./replies";
import { buildInstructions } from "./prompt";
import { parseState, type ConversationState } from "./state";
import { applyToolResult, callTool, genieTools, type GenieToolOutput } from "./tools";

export interface TurnUsage {
  /** Null when code answered without a model. */
  model: string | null;
  llm_calls: number;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number | null;
  latency_ms: number;
}

/** Tells the browser a yes would count now, and for which version of the cart. */
export interface ConfirmPrompt {
  total: number;
  cart_version: number;
  second: boolean;
}

export type GenieMessage = UIMessage<
  never,
  { cart: CartView; usage: TurnUsage; confirm: ConfirmPrompt }
>;
type Writer = UIMessageStreamWriter<GenieMessage>;

const MAX_STEPS = 8;
const HISTORY_MESSAGES = 12;

export interface TurnInput {
  db: Db;
  config: ServiceConfig;
  userId: string;
  source: ToolContext["source"];
  conversationId: string;
  text: string;
  /** Built per turn so it can report which provider answered. */
  model: (onServed: (modelId: string) => void) => LanguageModel;
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

function textOf(parts: unknown[]): string {
  return (parts as Array<{ type?: string; text?: string }>)
    .filter((p) => p.type === "text" && p.text)
    .map((p) => p.text)
    .join("\n")
    .trim();
}

/**
 * Earlier turns go to the model as plain text. Tool calls are left out: the cart, the
 * last results and any preview are restated fresh in the prompt, which costs far fewer
 * tokens and can't go stale.
 */
export function toHistory(rows: MessageRow[]): ModelMessage[] {
  return rows.flatMap((row): ModelMessage[] => {
    const content = textOf(row.parts);
    if (!content) return [];
    return [{ role: row.role === "user" ? "user" : "assistant", content }];
  });
}

/** One conversation turn, from the user's message to the streamed reply. */
export async function runTurn(
  input: TurnInput,
): Promise<ReadableStream<InferUIMessageChunk<GenieMessage>>> {
  const { db, config, userId, conversationId, text } = input;
  const started = performance.now();

  const conversation = await openConversation(db, userId, conversationId);
  if (!conversation) throw new DomainError("FORBIDDEN", "This conversation isn't yours.");
  const state = parseState(conversation.state);
  const history = await recentMessages(db, conversationId, HISTORY_MESSAGES);
  await insertMessage(db, { conversationId, role: "user", parts: [{ type: "text", text }] });

  const stated = readConstraints(text);
  const limit = readPriceLimit(text);
  if (limit !== undefined) state.priceLimit = limit;
  const before = state.constraints;
  state.constraints = mergeConstraints(before, stated);
  // A new restriction makes the preview on screen untrustworthy, so it has to be shown again.
  if (
    state.constraints.diet !== before.diet ||
    state.constraints.allergens.length !== before.allergens.length
  ) {
    state.preview = null;
  }

  const ctx: ToolContext = {
    db,
    userId,
    config,
    source: input.source,
    conversationId,
    constraints: state.constraints,
  };
  const profile = await loadCustomer(db, userId);
  const customer = { ...profile, constraints: tighten(profile.constraints, state.constraints) };
  const cart = await viewCart(db, customer, config);

  const usage: TurnUsage = {
    model: null,
    llm_calls: 0,
    input_tokens: 0,
    output_tokens: 0,
    cost_usd: 0,
    latency_ms: 0,
  };

  return createUIMessageStream<GenieMessage>({
    execute: async ({ writer }) => {
      writer.write({ type: "start" });
      const plan = planTurn({ text, state, cartIsEmpty: cart.items.length === 0 });

      switch (plan.kind) {
        case "place":
          await confirmOrder(writer, ctx, state);
          break;
        case "ask-again":
          state.preview!.acknowledged = true;
          say(
            writer,
            `This one is ${inr(state.preview!.total)}, which is above ₹2,000, so I check twice. Shall I go ahead and place it?`,
          );
          break;
        case "decline":
          state.preview = null;
          say(
            writer,
            "No problem, nothing was ordered. Your cart is still here if you want to change something.",
          );
          break;
        case "clarify-empty-cart":
          state.clarified = true;
          say(writer, "Happy to, but your cart is empty. What would you like to order?");
          break;
        case "model": {
          const usuals = await getUsuals(db, customer, config);
          await answerWithModel(writer, input, ctx, state, usage, {
            instructions: buildInstructions({
              customer,
              state,
              cart,
              usuals,
              now: config.now(),
              language: languageOf(text),
            }),
            messages: [...toHistory(history), { role: "user", content: text }],
            customer,
            cartVersion: cart.version,
          });
        }
      }

      await saveState(db, userId, conversationId, state);
      usage.latency_ms = Math.round(performance.now() - started);
      const after = await viewCart(db, customer, config);
      writer.write({ type: "data-cart", data: after, transient: true });
      if (state.preview) {
        writer.write({
          type: "data-confirm",
          data: {
            total: state.preview.total,
            cart_version: after.version,
            second: state.preview.acknowledged,
          },
        });
      }
      writer.write({ type: "data-usage", data: usage });
      writer.write({ type: "finish" });
    },
    onEnd: async ({ responseMessage }) => {
      await insertMessage(db, {
        conversationId,
        role: "assistant",
        parts: responseMessage.parts,
      });
    },
    onError: (err) => {
      logger.error("genie turn failed", { conversationId, err });
      return "Something went wrong on our side. Nothing was ordered. Please try again.";
    },
  });
}

function say(writer: Writer, text: string) {
  const id = generateId();
  writer.write({ type: "text-start", id });
  writer.write({ type: "text-delta", id, delta: text });
  writer.write({ type: "text-end", id });
}

/** Runs a tool from our own code and shows it in the trace like any other call. */
async function runVisibly(
  writer: Writer,
  ctx: ToolContext,
  state: ConversationState,
  toolName: string,
  input: Record<string, unknown>,
): Promise<GenieToolOutput> {
  const toolCallId = `code_${generateId()}`;
  writer.write({ type: "tool-input-available", toolCallId, toolName, input });
  const output = await callTool(toolName, input, ctx);
  applyToolResult(state, toolName, output);
  writer.write({ type: "tool-output-available", toolCallId, output });
  return output;
}

/** Failures that a fresh preview fixes: the user simply has to look and say yes again. */
const STALE_PREVIEW = new Set([
  "CONFIRMATION_EXPIRED",
  "CART_CHANGED_SINCE_PREVIEW",
  "CONFIRMATION_NOT_FOUND",
]);

/** The user said yes to the preview on screen. This is the only place Genie orders. */
async function confirmOrder(writer: Writer, ctx: ToolContext, state: ConversationState) {
  const preview = state.preview!;
  state.preview = null;

  const placed = await runVisibly(writer, ctx, state, "place_order", {
    confirmation_id: preview.confirmationId,
    confirm_high_value: preview.highValue && preview.acknowledged,
  });
  if (placed.ok) {
    const order = placed.data as OrderView;
    state.seen = [];
    state.priceLimit = null;
    state.clarified = false;
    say(
      writer,
      `Done! ${order.restaurant.name} has your order for ${inr(order.total)}. It should reach you in about ${order.eta_minutes_remaining} minutes. You can cancel until the kitchen starts cooking.`,
    );
    return;
  }

  if (STALE_PREVIEW.has(placed.error.code)) {
    const fresh = await runVisibly(writer, ctx, state, "preview_order", {});
    say(
      writer,
      fresh.ok
        ? `${placed.error.code === "CONFIRMATION_EXPIRED" ? "That preview had expired" : "Your cart changed since that preview"}, so nothing was ordered. Here's the current one. Shall I place it?`
        : `I couldn't place that order: ${fresh.error.message} Nothing was ordered.`,
    );
    return;
  }
  say(writer, `I couldn't place that order. ${placed.error.message} Nothing was ordered.`);
}

/**
 * The models gave out after changing the cart. "Please try again" would add the same
 * dish twice, so show what is in the cart now and let the user decide.
 */
async function explainCutOff(
  writer: Writer,
  ctx: ToolContext,
  state: ConversationState,
  cart: CartView,
) {
  if (!cart.items.length) {
    say(
      writer,
      "I got cut off partway. Nothing was ordered, and your cart is empty now. What would you like?",
    );
    return;
  }
  const preview = await runVisibly(writer, ctx, state, "preview_order", {});
  const items = cart.items.map((i) => `${i.quantity} × ${i.name}`).join(", ");
  say(
    writer,
    preview.ok
      ? `I got cut off partway, so please check this is everything: ${items}, ${inr(cart.total)}. Say yes to place it, or tell me what to change.`
      : `I got cut off partway. Your cart has ${items}, and nothing was ordered. ${preview.error.message}`,
  );
}

const CLAIMS_ORDERED =
  /\b(?:order (?:is|has been|was) (?:now )?(?:placed|confirmed)|(?:i have|i've|i) placed (?:the|your) order)\b/i;

/** Whether a yes to this reply could only mean "go on with the order". */
function onlyAsksToGoOn(reply: string): boolean {
  const questions = reply.match(/[^.?!\n]*\?/g) ?? [];
  return questions.every((q) =>
    /^\W*(?:(?:are you )?ready to|(?:shall|should|can) i|(?:do you )?want (?:me )?to|would you like (?:me )?to) (?:see (?:the |your )?)?(?:preview|review|confirm|place|check ?out)(?: (?:it|this|the order|your order|the preview|now))*\W*$/i.test(
      q,
    ),
  );
}

async function answerWithModel(
  writer: Writer,
  input: TurnInput,
  ctx: ToolContext,
  state: ConversationState,
  usage: TurnUsage,
  prompt: {
    instructions: string;
    messages: ModelMessage[];
    customer: Customer;
    cartVersion: number;
  },
) {
  const toolsUsed: string[] = [];
  let served: string | null = null;
  let failed = false;
  let costKnown = true;

  const result = streamText({
    model: input.model((id) => {
      served = id;
    }),
    instructions: prompt.instructions,
    messages: prompt.messages,
    tools: genieTools(ctx, state, input.text),
    stopWhen: isStepCount(MAX_STEPS),
    temperature: 0.2,
    reasoning: "low",
    maxRetries: 0, // the fallback chain is the retry policy
    timeout: { totalMs: 90_000 },
    onStepEnd: (step) => {
      const inTokens = step.usage.inputTokens ?? 0;
      const outTokens = step.usage.outputTokens ?? 0;
      const cost = served ? costUsd(served, inTokens, outTokens) : null;
      usage.llm_calls++;
      usage.input_tokens += inTokens;
      usage.output_tokens += outTokens;
      if (cost === null) costKnown = false;
      else usage.cost_usd = (usage.cost_usd ?? 0) + cost;
      toolsUsed.push(...step.toolCalls.map((c) => c.toolName));
    },
    onError: ({ error }) => {
      failed = true;
      logger.error("every model failed", { err: error });
    },
  });

  let reply = "";
  const reader = toUIMessageStream<never, GenieMessage>({
    stream: result.stream as never,
    sendStart: false,
    sendFinish: false,
    sendReasoning: false,
  }).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value.type === "error") {
      failed = true;
      continue;
    }
    if (value.type === "text-delta") reply += value.delta;
    writer.write(value);
  }

  usage.model = served;
  if (!costKnown) usage.cost_usd = null;

  const previewed = toolsUsed.includes("preview_order") && state.preview !== null;
  if ((failed || !reply.trim()) && !previewed) {
    const cart = await viewCart(ctx.db, prompt.customer, ctx.config);
    if (cart.version !== prompt.cartVersion) {
      await explainCutOff(writer, ctx, state, cart);
      return;
    }
  }
  if (failed) {
    say(
      writer,
      previewed
        ? "Here's your order. Say yes and I'll place it."
        : "I'm having trouble thinking right now, too many people are hungry at once. Nothing was ordered. Please try again in a minute.",
    );
    return;
  }
  if (!reply.trim()) {
    say(
      writer,
      previewed
        ? "Here's your order. Say yes and I'll place it."
        : "I couldn't finish that one. Could you say it another way?",
    );
  } else if (toolsUsed.includes("add_to_cart") && !state.preview && onlyAsksToGoOn(reply)) {
    // Some models add the dish and stop there. Not after any other question: a yes would
    // answer that question, not the preview.
    const cart = await viewCart(ctx.db, prompt.customer, ctx.config);
    if (cart.version !== prompt.cartVersion && cart.items.length) {
      const preview = await runVisibly(writer, ctx, state, "preview_order", {});
      const start = CLAIMS_ORDERED.test(reply)
        ? "To be clear, nothing has been ordered yet."
        : "Here's your order.";
      say(writer, preview.ok ? `${start} Say yes and I'll place it.` : preview.error.message);
    }
  } else if (CLAIMS_ORDERED.test(reply) && !toolsUsed.includes("track_order")) {
    say(writer, "To be clear, nothing has been ordered yet. I place it only after you say yes.");
  }

  // A question with no tool calls is a clarifying question; allow only one per request.
  state.clarified = !toolsUsed.length && reply.includes("?");
}
