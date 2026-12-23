import type { ConversationState } from "./state";
import { isBareQuantityEdit, readReply } from "./replies";

/** What happens this turn. Everything except "model" is handled by code alone. */
export type TurnPlan =
  | { kind: "place" }
  | { kind: "ask-again" }
  | { kind: "decline" }
  | { kind: "clarify-empty-cart" }
  | { kind: "model" };

/**
 * Decides who answers. An order is placed only from here: there is a preview the user
 * has seen, and this message is a plain yes. The model has no place_order tool, so no
 * prompt, injected text or model mistake can reach it.
 */
export function planTurn(input: {
  text: string;
  state: ConversationState;
  cartIsEmpty: boolean;
}): TurnPlan {
  const { text, state, cartIsEmpty } = input;

  if (state.preview) {
    const reply = readReply(text);
    if (reply === "yes") {
      const needsSecondYes = state.preview.highValue && !state.preview.acknowledged;
      return { kind: needsSecondYes ? "ask-again" : "place" };
    }
    if (reply === "no") return { kind: "decline" };
  }

  if (cartIsEmpty && !state.seen.length && isBareQuantityEdit(text)) {
    return { kind: "clarify-empty-cart" };
  }
  return { kind: "model" };
}
