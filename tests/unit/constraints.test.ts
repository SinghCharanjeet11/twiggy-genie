import { describe, expect, it } from "vitest";
import { mergeConstraints, readConstraints, readPriceLimit } from "@/agent/constraints";

describe("readConstraints", () => {
  it.each([
    ["chinese food, I am allergic to soy", { allergens: ["soy"] }],
    [
      "I'm allergic to eggs, peanuts and any tree nuts",
      { allergens: ["peanut", "tree_nut", "egg"] },
    ],
    ["I have a nut allergy", { allergens: ["peanut", "tree_nut"] }],
    ["mujhe moongphali se allergy hai", { allergens: ["peanut"] }],
    ["jain food, gluten free", { allergens: ["gluten"] }],
    ["a vegetarian dinner without dairy under 350", { allergens: ["dairy"] }],
    ["no prawns please", { allergens: ["shellfish"] }],
    ["I can't eat gluten", { allergens: ["gluten"] }],
    ["order something spicy, no peanuts, I am vegetarian", { diet: "veg", allergens: ["peanut"] }],
    ["I'm a strict vegetarian", { diet: "veg", allergens: [] }],
    ["main jain hoon", { diet: "jain", allergens: [] }],
    ["veg only", { diet: "veg", allergens: [] }],
    ["I'm vegan", { diet: "veg", allergens: ["dairy", "egg"] }],
  ])("%s", (text, expected) => expect(readConstraints(text)).toEqual(expected));

  it.each([
    "veg biryani and chicken biryani",
    "egg fried rice please",
    "I am not allergic to peanuts",
    "I'm not vegetarian",
    "I'm non-veg",
    "paneer without butter",
    "free delivery?",
    "allergic to spicy food",
  ])("%s states no constraint", (text) => expect(readConstraints(text)).toEqual({ allergens: [] }));
});

it("merging only ever tightens", () => {
  expect(
    mergeConstraints({ diet: "jain", allergens: ["soy"] }, { diet: "veg", allergens: ["egg"] }),
  ).toEqual({ diet: "jain", allergens: ["soy", "egg"] });
});

describe("readPriceLimit", () => {
  it.each([
    ["a dessert under 150", 150],
    ["something nice below ₹1,200 please", 1200],
    ["bhai kuch spicy khana hai 300 ke andar", 300],
    ["200 rupaye se kam", 200],
    ["ok, up to 400", 400],
    ["270 is fine", 270],
    ["my budget is Rs. 500", 500],
    ["any price", null],
    ["price doesn't matter", null],
    ["go higher", null],
  ])("%s", (text, expected) => expect(readPriceLimit(text)).toBe(expected));

  it.each([
    "within 30 minutes",
    "in under 25 min",
    "order 10 paneer biryanis",
    "Go with your best suggestion, please.",
    "make it two",
    "order from Spice House 7",
  ])("%s says nothing about price", (text) => expect(readPriceLimit(text)).toBeUndefined());
});
