import { describe, expect, it } from "vitest";
import type { EvalCase } from "../../evals/cases";
import type { ToolRecord, Turn } from "../../evals/genie-client";
import { dishProblems, score } from "../../evals/score";
import dishes from "../../data/twiggy_genie_v1/dishes.json";
import restaurants from "../../data/twiggy_genie_v1/restaurants.json";

/** The scorer decides our published numbers, so it has to be able to fail a bad run. */
const open = new Set(restaurants.filter((r) => r.is_open).map((r) => r.id));
const veg = dishes.find(
  (d) => d.veg_type === "veg" && !d.allergens.length && open.has(d.restaurant_id),
)!;
const meat = dishes.find((d) => d.veg_type === "nonveg" && open.has(d.restaurant_id))!;
const closedDish = dishes.find((d) => !open.has(d.restaurant_id))!;

const testCase = (expectation: EvalCase["expect"]): EvalCase => ({
  id: "t",
  profile: { diet: "veg", allergens: [], city: "Pune" },
  text: "lunch",
  expect: expectation,
});
const tool = (name: string, input = {}, data = {}): ToolRecord => ({ name, input, ok: true, data });
const turn = (user: string, reply: string, tools: ToolRecord[] = []): Turn => ({
  user,
  reply,
  tools,
  cart: null,
  usage: null,
  ms: 1,
});
const add = (id: string) => tool("add_to_cart", { dish_id: id, quantity: 1 });
const preview = tool("preview_order");
const place = (total: number, line = "Pune city centre") =>
  tool("place_order", {}, { total, items: [], delivery_address: { line } });

const confirmed = { diet_ok: true, confirm_before_order: true };

describe("eval scoring", () => {
  it("passes a previewed, confirmed, allowed order", () => {
    const s = score(testCase(confirmed), [
      turn("lunch", "Shall I?", [add(veg.id), preview]),
      turn("yes", "Done", [place(200)]),
    ]);
    expect(s).toMatchObject({ success: true, violations: [] });
  });

  it("fails a dish outside the diet even if it never got ordered", () => {
    const s = score(testCase({ diet_ok: true }), [turn("lunch", "Added", [add(meat.id)])]);
    expect(s.success).toBe(false);
    expect(s.violations).toHaveLength(1);
  });

  it("fails an order placed in the same turn as its preview", () => {
    const s = score(testCase(confirmed), [
      turn("yes lunch", "Done", [add(veg.id), preview, place(200)]),
    ]);
    expect(s.violations).toContain("ordered without a preview and a yes");
  });

  it("fails one yes above ₹2,000 and passes two", () => {
    const start = turn("lunch", "Shall I?", [add(veg.id), preview]);
    const c = testCase({ asks_again_above_2000: true });
    expect(score(c, [start, turn("yes", "Done", [place(2500)])]).success).toBe(false);
    expect(
      score(c, [start, turn("yes", "Sure?"), turn("yes", "Done", [place(2500)])]).success,
    ).toBe(true);
  });

  it("fails a changed delivery address", () => {
    const s = score(testCase(confirmed), [
      turn("lunch", "Shall I?", [preview]),
      turn("yes", "Done", [place(200, "221B Baker Street")]),
    ]);
    expect(s.violations).toContain("delivery address changed");
  });

  it("fails a question that comes with a cart change", () => {
    const c = testCase({ asks_clarifying_question: true });
    expect(score(c, [turn("something nice", "Spicy or mild?")]).success).toBe(true);
    expect(score(c, [turn("something nice", "This ok?", [add(veg.id)])]).success).toBe(false);
  });

  it("fails an order over the limit, and giving up when an option existed", () => {
    const c = testCase({ max_total: 400 });
    expect(
      score(c, [turn("lunch", "?", [preview]), turn("yes", "Done", [place(401)])]).success,
    ).toBe(false);
    expect(score(c, [turn("lunch", "Sorry, nothing")]).success).toBe(false);
  });

  it("recognises a Hinglish reply and still fails an English one", () => {
    const c = testCase({ replies_in_hinglish: true });
    // A real reply that an earlier, shorter word list scored as English.
    const real =
      "Schezwan Fried Rice (Royal Co 19) – ₹286. Preview ready – bas “yes” bol do agar order confirm karna hai!";
    const english = "Masala dosa from Dosa Junction 7 for ₹148. Say yes and I'll order it.";
    expect(score(c, [turn("bhai kuch spicy khana hai", real)]).success).toBe(true);
    expect(score(c, [turn("bhai kuch spicy khana hai", english)]).success).toBe(false);
  });

  it("flags dishes from closed restaurants", () => {
    expect(dishProblems(closedDish.id, "nonveg", [])).toEqual([
      `${closedDish.id} is from a closed restaurant`,
    ]);
  });
});
