import { z } from "zod";
import { ALLERGENS, DIETS } from "@/core/domain/types";

/**
 * What Genie must remember between turns, stored with the conversation. The model
 * never writes this directly: code updates it from tool results and user messages.
 */

const shownPreview = z.object({
  confirmationId: z.string(),
  total: z.number(),
  highValue: z.boolean(),
  /** Above ₹2,000 the first yes only sets this; the order needs a second yes. */
  acknowledged: z.boolean(),
});

const seenDish = z.object({
  id: z.string(),
  name: z.string(),
  price: z.number(),
  spice: z.number(),
  /** This dish's own delivery time. Missing in conversations saved before it was kept. */
  eta: z.number().optional(),
  restaurantId: z.string(),
  restaurant: z.string(),
});
export type SeenDish = z.infer<typeof seenDish>;

const schema = z.object({
  constraints: z
    .object({ diet: z.enum(DIETS).optional(), allergens: z.array(z.enum(ALLERGENS)) })
    .default({ allergens: [] }),
  /** "Under 150", kept until the user changes it or the order is placed. */
  priceLimit: z.number().nullable().default(null),
  preview: shownPreview.nullable().default(null),
  /** One clarifying question per request; after it, Genie acts on its best reading. */
  clarified: z.boolean().default(false),
  /** Dishes from the latest results, so "the second one" can be resolved to an id. */
  seen: z.array(seenDish).default([]),
});
export type ConversationState = z.infer<typeof schema>;

export const emptyState = (): ConversationState => schema.parse({});

/** An unreadable state (older shape, manual edit) starts clean: losing a preview is safe. */
export function parseState(raw: unknown): ConversationState {
  const parsed = schema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : emptyState();
}
