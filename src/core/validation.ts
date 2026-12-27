import { z } from "zod";
import { parseAllergens } from "./domain/allergens";
import { normaliseCity } from "./domain/cities";
import { DIETS } from "./domain/types";

/**
 * Input schemas shared by REST routes, MCP tools and the agent. Free text is
 * normalised here (city names, allergen words) so everything downstream only ever
 * sees canonical values.
 */

export const cityField = z
  .string()
  .trim()
  .min(1)
  .transform((value, ctx) => {
    const city = normaliseCity(value);
    if (!city) {
      ctx.addIssue({
        code: "custom",
        message: "Twiggy delivers in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune.",
      });
      return z.NEVER;
    }
    return city;
  });

const allergenTerms = z.array(z.string().trim().max(40)).max(20);

/** Accepts dataset codes or everyday words ("peanuts", "prawns"); unknown words are kept aside, not dropped silently. */
export const allergensField = allergenTerms.default([]).transform((terms) => parseAllergens(terms));

export const dietField = z.enum(DIETS);

export const budgetField = z.number().int().positive().max(100_000);

export const emailField = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const passwordField = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(128, "Use at most 128 characters.");

export const profileInput = z.object({
  diet: dietField,
  allergens: allergensField,
  city: cityField,
  addressLine: z.string().trim().min(3).max(200).optional(),
  defaultBudget: budgetField.nullable().optional(),
});
export type ProfileInput = z.output<typeof profileInput>;

/**
 * Partial update: only the fields sent are changed. A field left out keeps its value;
 * `defaultBudget: null` clears the budget explicitly.
 */
export const profileUpdateInput = z
  .object({
    diet: dietField.optional(),
    allergens: allergenTerms.transform((terms) => parseAllergens(terms)).optional(),
    city: cityField.optional(),
    addressLine: z.string().trim().min(3).max(200).optional(),
    defaultBudget: budgetField.nullable().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: "Send at least one field to change.",
  });

export const signupInput = z.object({
  name: z.string().trim().min(1).max(80),
  email: emailField,
  password: passwordField,
  profile: profileInput,
});

export const loginInput = z.object({
  email: emailField,
  password: z.string().min(1).max(128),
});

export const deleteAccountInput = z.object({ password: z.string().min(1).max(128) });

/** Contract from the brief: POST /api/eval/token. Field names must not change. */
export const evalTokenInput = z.object({
  diet: dietField,
  allergens: allergensField,
  city: cityField,
  budget: budgetField.optional(),
});
