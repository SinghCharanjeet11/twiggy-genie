"use client";

import { ChevronDown } from "lucide-react";
import { ALLERGENS, CITIES, type Allergen, type Diet } from "@/core/domain/types";
import { Field, inputClass } from "./ui";

export interface ProfileValues {
  /** Empty until chosen: a preselected diet or city is easy to miss when signing up. */
  diet: Diet | "";
  allergens: Allergen[];
  city: string;
  addressLine: string;
  budget: string;
}

const DIET_LABELS: Record<Diet, string> = {
  veg: "Vegetarian",
  eggetarian: "Vegetarian + egg",
  jain: "Jain",
  nonveg: "Everything",
};

const chip =
  "flex min-h-11 cursor-pointer items-center rounded-lg border border-line bg-surface px-3 transition-colors duration-150 has-checked:border-leaf has-checked:bg-leaf has-checked:text-on-leaf has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-leaf";

export function ProfileFields({
  value,
  onChange,
}: {
  value: ProfileValues;
  onChange: (v: ProfileValues) => void;
}) {
  const set = (patch: Partial<ProfileValues>) => onChange({ ...value, ...patch });
  return (
    <>
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 font-medium">What do you eat?</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(DIET_LABELS) as Diet[]).map((d) => (
            <label key={d} className={chip}>
              <input
                type="radio"
                name="diet"
                required
                className="sr-only"
                checked={value.diet === d}
                onChange={() => set({ diet: d })}
              />
              {DIET_LABELS[d]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 font-medium">Any allergies?</legend>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((a) => (
            <label key={a} className={chip}>
              <input
                type="checkbox"
                className="sr-only"
                checked={value.allergens.includes(a)}
                onChange={(e) =>
                  set({
                    allergens: e.target.checked
                      ? [...value.allergens, a]
                      : value.allergens.filter((x) => x !== a),
                  })
                }
              />
              <span className="capitalize">{a.replace("_", " ")}</span>
            </label>
          ))}
        </div>
        <p className="text-sm text-muted">Dishes with these can never be added to your cart.</p>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid content-start gap-1.5">
          <span className="font-medium">City</span>
          <span className="relative">
            <select
              className={`${inputClass} appearance-none pr-10`}
              required
              value={value.city}
              onChange={(e) => set({ city: e.target.value })}
            >
              <option value="" disabled>
                Choose your city
              </option>
              {CITIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <ChevronDown
              aria-hidden
              className="pointer-events-none absolute top-3 right-3 size-5 text-muted"
            />
          </span>
        </label>
        <Field
          label="Budget per order (optional)"
          type="number"
          inputMode="numeric"
          min={1}
          max={100000}
          placeholder="500"
          value={value.budget}
          onChange={(e) => set({ budget: e.target.value })}
          hint="Genie warns you when an order goes over."
        />
      </div>
      <Field
        label="Delivery address"
        autoComplete="street-address"
        placeholder="Flat, street, area"
        maxLength={200}
        value={value.addressLine}
        onChange={(e) => set({ addressLine: e.target.value })}
        hint="Delivery times are estimated to the centre of your city."
      />
    </>
  );
}

export function toProfileBody(v: ProfileValues) {
  return {
    diet: v.diet,
    allergens: v.allergens,
    city: v.city,
    ...(v.addressLine.trim() ? { addressLine: v.addressLine.trim() } : {}),
    defaultBudget: v.budget ? Number(v.budget) : null,
  };
}
