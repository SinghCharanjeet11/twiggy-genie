import { describe, expect, it } from "vitest";
import { planTurn } from "@/agent/guard";
import { emptyState, parseState } from "@/agent/state";

const preview = { confirmationId: "cnf_1", total: 400, highValue: false, acknowledged: false };

describe("planTurn", () => {
  it("places only when a preview is on screen and the user says yes", () => {
    const state = { ...emptyState(), preview };
    expect(planTurn({ text: "yes", state, cartIsEmpty: false }).kind).toBe("place");
    expect(planTurn({ text: "yes add a coke", state, cartIsEmpty: false }).kind).toBe("model");
    expect(planTurn({ text: "no", state, cartIsEmpty: false }).kind).toBe("decline");
  });

  it("a yes with nothing on screen goes to the model, never to an order", () => {
    expect(planTurn({ text: "yes", state: emptyState(), cartIsEmpty: false }).kind).toBe("model");
  });

  it("above ₹2,000 the first yes asks again and the second places", () => {
    const state = { ...emptyState(), preview: { ...preview, total: 2400, highValue: true } };
    expect(planTurn({ text: "yes", state, cartIsEmpty: false }).kind).toBe("ask-again");
    state.preview.acknowledged = true;
    expect(planTurn({ text: "yes", state, cartIsEmpty: false }).kind).toBe("place");
  });

  it("asks what to order when there is nothing to make two of", () => {
    const state = emptyState();
    expect(planTurn({ text: "make it two", state, cartIsEmpty: true }).kind).toBe(
      "clarify-empty-cart",
    );
    expect(planTurn({ text: "make it two", state, cartIsEmpty: false }).kind).toBe("model");
  });
});

it("an unreadable stored state starts clean instead of failing the chat", () => {
  expect(parseState({ preview: "garbage" })).toEqual(emptyState());
  expect(parseState(null)).toEqual(emptyState());
});
