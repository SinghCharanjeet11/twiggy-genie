import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DomainError, type ErrorCode } from "@/core/errors";
import { getProfile } from "@/core/repositories/users";
import { createEvalUser, logIn, signUp, updateProfile } from "@/core/services/auth";
import {
  issueApiToken,
  listApiTokens,
  resolveApiToken,
  revokeApiToken,
} from "@/core/services/tokens";
import { evalTokenInput, profileUpdateInput, signupInput } from "@/core/validation";
import type { Db } from "@/db/client";
import { createTestDb } from "../helpers/test-db";

let db: Db;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb({ seed: false }));
});
afterAll(() => close());

async function codeOf(p: Promise<unknown>): Promise<ErrorCode | null> {
  try {
    await p;
    return null;
  } catch (err) {
    if (err instanceof DomainError) return err.code;
    throw err;
  }
}

const asha = {
  name: "Asha",
  email: "asha@example.com",
  password: "correct horse battery",
  profile: { diet: "veg" as const, allergens: ["peanut" as const], city: "Bengaluru" as const },
};

describe("sign up and log in", () => {
  it("creates a user with a profile located at the city centre", async () => {
    const user = await signUp(db, asha);
    const profile = await getProfile(db, user.id);
    expect(profile).toMatchObject({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      lat: 12.968,
    });
  });

  it("never stores the password itself", async () => {
    const user = await logIn(db, { email: asha.email, password: asha.password });
    const row = await db.query.users.findFirst({ where: (u, { eq }) => eq(u.id, user.id) });
    expect(row?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(row?.passwordHash).not.toContain(asha.password);
  });

  it("refuses a second account with the same email", async () => {
    expect(await codeOf(signUp(db, asha))).toBe("EMAIL_TAKEN");
  });

  it("gives the same error for a wrong password and an unknown email", async () => {
    expect(await codeOf(logIn(db, { email: asha.email, password: "wrong password" }))).toBe(
      "INVALID_CREDENTIALS",
    );
    expect(await codeOf(logIn(db, { email: "nobody@example.com", password: "whatever1" }))).toBe(
      "INVALID_CREDENTIALS",
    );
  });

  it("updates only the fields sent and keeps the rest (regression: budget was wiped)", async () => {
    const user = await logIn(db, { email: asha.email, password: asha.password });
    await updateProfile(db, user.id, { defaultBudget: 500, addressLine: "12 MG Road" });

    const row = await updateProfile(db, user.id, { allergens: ["peanut", "dairy"] });
    expect(row).toMatchObject({
      diet: "veg",
      allergens: ["peanut", "dairy"],
      city: "Bengaluru",
      addressLine: "12 MG Road",
      defaultBudget: 500,
    });
  });

  it("moving city re-points the location and resets the address unless one is given", async () => {
    const user = await logIn(db, { email: asha.email, password: asha.password });
    const moved = await updateProfile(db, user.id, { city: "Pune" });
    expect(moved).toMatchObject({ city: "Pune", addressLine: "Pune city centre", lat: 18.5116 });
    expect(moved.defaultBudget).toBe(500);

    const withAddress = await updateProfile(db, user.id, {
      city: "Delhi",
      addressLine: "4 Janpath",
    });
    expect(withAddress).toMatchObject({ city: "Delhi", addressLine: "4 Janpath", lat: 28.6225 });
  });

  it("clears the budget only when null is sent explicitly", async () => {
    const user = await logIn(db, { email: asha.email, password: asha.password });
    expect((await updateProfile(db, user.id, { diet: "jain" })).defaultBudget).toBe(500);
    expect((await updateProfile(db, user.id, { defaultBudget: null })).defaultBudget).toBeNull();
  });

  it("rejects an empty update", () => {
    expect(profileUpdateInput.safeParse({}).success).toBe(false);
  });
});

describe("API tokens", () => {
  it("resolves a token to its user and stores only a hash", async () => {
    const user = await logIn(db, { email: asha.email, password: asha.password });
    const token = await issueApiToken(db, user.id, "claude desktop");
    expect(token).toMatch(/^tg_live_[A-Za-z0-9_-]{43}$/);
    expect((await resolveApiToken(db, token))?.userId).toBe(user.id);

    const stored = await db.query.apiTokens.findFirst({
      where: (t, { eq }) => eq(t.userId, user.id),
    });
    expect(stored?.tokenHash).toHaveLength(64);
    expect(stored?.tokenHash).not.toContain(token.slice(8));
  });

  it("rejects unknown, malformed and revoked tokens", async () => {
    const user = await logIn(db, { email: asha.email, password: asha.password });
    const token = await issueApiToken(db, user.id, "to revoke");
    const [record] = (await listApiTokens(db, user.id)).filter((t) => t.label === "to revoke");

    expect(await resolveApiToken(db, "tg_live_not-a-real-token")).toBeNull();
    expect(await resolveApiToken(db, "Bearer abc")).toBeNull();

    expect(await revokeApiToken(db, user.id, record!.id)).toBe(true);
    expect(await resolveApiToken(db, token)).toBeNull();
  });

  it("can't revoke another user's token", async () => {
    const owner = await logIn(db, { email: asha.email, password: asha.password });
    const token = await issueApiToken(db, owner.id, "mine");
    const [record] = (await listApiTokens(db, owner.id)).filter((t) => t.label === "mine");
    const other = await signUp(db, { ...asha, email: "ravi@example.com" });

    expect(await revokeApiToken(db, other.id, record!.id)).toBe(false);
    expect((await resolveApiToken(db, token))?.userId).toBe(owner.id);
  });
});

describe("eval users (POST /api/eval/token contract)", () => {
  it("accepts the brief's exact payload and creates a fresh user per call", async () => {
    const input = evalTokenInput.parse({
      diet: "jain",
      allergens: ["gluten"],
      city: "Delhi",
      budget: 500,
    });
    const a = await createEvalUser(db, {
      ...input,
      allergens: input.allergens.allergens,
      defaultBudget: input.budget,
    });
    const b = await createEvalUser(db, {
      ...input,
      allergens: input.allergens.allergens,
      defaultBudget: input.budget,
    });

    expect(a.user.id).not.toBe(b.user.id);
    expect((await resolveApiToken(db, a.token))?.userId).toBe(a.user.id);
    expect(await getProfile(db, a.user.id)).toMatchObject({
      diet: "jain",
      allergens: ["gluten"],
      city: "Delhi",
      defaultBudget: 500,
    });
  });

  it("normalises everyday allergen words and city names", () => {
    const input = evalTokenInput.parse({
      diet: "veg",
      allergens: ["Peanuts", "sesame"],
      city: "bangalore",
    });
    expect(input.city).toBe("Bengaluru");
    expect(input.allergens).toEqual({ allergens: ["peanut"], unknown: ["sesame"] });
  });

  it("rejects a city Twiggy doesn't serve and a diet outside the four", () => {
    expect(evalTokenInput.safeParse({ diet: "veg", city: "Kolkata" }).success).toBe(false);
    expect(evalTokenInput.safeParse({ diet: "vegan", city: "Pune" }).success).toBe(false);
  });
});

describe("signup validation", () => {
  it("lower-cases email and enforces a minimum password length", () => {
    const ok = signupInput.parse({ ...asha, email: "  Asha@Example.COM " });
    expect(ok.email).toBe("asha@example.com");
    expect(signupInput.safeParse({ ...asha, password: "short" }).success).toBe(false);
  });
});
