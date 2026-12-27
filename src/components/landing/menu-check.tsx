"use client";

import { useState } from "react";
import { describeReason, evaluateDish } from "@/core/domain/policy";
import type { Allergen, Diet } from "@/core/domain/types";
import { inr } from "@/lib/api-client";
import { MUMBAI_MENU } from "./menu-data";

const DIETS: Array<[Diet, string]> = [
  ["nonveg", "Everything"],
  ["eggetarian", "Veg and egg"],
  ["veg", "Vegetarian"],
  ["jain", "Jain"],
];
const AVOID: Array<[Allergen, string]> = [
  ["peanut", "Peanuts"],
  ["dairy", "Dairy"],
  ["gluten", "Gluten"],
  ["soy", "Soy"],
  ["tree_nut", "Tree nuts"],
  ["egg", "Egg"],
  ["shellfish", "Shellfish"],
];

const chip =
  "flex min-h-11 cursor-pointer items-center rounded-lg bg-surface px-4 transition-[background-color,color,scale] duration-150 hover:bg-sunken active:scale-95 has-checked:bg-leaf has-checked:text-on-leaf has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-leaf";

/** Runs the server's own dish check in the browser, so this is the real rule and not a mock-up. */
export function MenuCheck() {
  const [diet, setDiet] = useState<Diet>("nonveg");
  const [allergens, setAllergens] = useState<Allergen[]>(["peanut"]);
  const rows = MUMBAI_MENU.map((dish) => ({
    dish,
    reasons: evaluateDish(dish, { diet, allergens }).reasons,
  }));
  const left = rows.filter((r) => !r.reasons.length).length;

  return (
    <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
      <div className="grid content-start gap-7 lg:col-span-4">
        <fieldset>
          <legend className="mb-3 text-lg font-semibold">I eat</legend>
          <div className="flex flex-wrap gap-2">
            {DIETS.map(([value, label]) => (
              <label key={value} className={chip}>
                <input
                  type="radio"
                  name="demo-diet"
                  className="sr-only"
                  checked={diet === value}
                  onChange={() => setDiet(value)}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-3 text-lg font-semibold">I can&rsquo;t have</legend>
          <div className="flex flex-wrap gap-2">
            {AVOID.map(([value, label]) => (
              <label key={value} className={chip}>
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={allergens.includes(value)}
                  onChange={(e) =>
                    setAllergens((all) =>
                      e.target.checked ? [...all, value] : all.filter((a) => a !== value),
                    )
                  }
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <p role="status" className="text-lg">
          <strong>
            {left} of {rows.length} dishes
          </strong>{" "}
          {left === 1 ? "is" : "are"} right for you.
        </p>
      </div>
      <ul
        aria-label="Dishes in Mumbai"
        className="grid content-start gap-2 sm:grid-cols-2 lg:col-span-8"
      >
        {rows.map(({ dish, reasons }) => {
          const out = reasons.length > 0;
          return (
            <li
              key={dish.id}
              data-allowed={!out}
              className={`bite-row flex min-h-20 items-center justify-between gap-4 rounded-xl px-5 py-3 ${out ? "bg-sunken text-muted" : "bg-surface"}`}
            >
              <span>
                <span className={`block text-lg font-semibold ${out ? "line-through" : ""}`}>
                  {dish.name}
                </span>
                <span className={out ? "text-danger" : "text-muted"}>
                  {out ? reasons.map(describeReason).join(", ") : dish.restaurant}
                </span>
              </span>
              {!out && <span className="text-lg tabular-nums">{inr(dish.price)}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
