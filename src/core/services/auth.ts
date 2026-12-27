import { hash, verify } from "@node-rs/argon2";
import type { Db } from "@/db/client";
import { randomId } from "@/lib/crypto";
import { CITY_CENTRES } from "../domain/cities";
import { isDemoEmail } from "../domain/demo";
import type { Allergen, City, Diet } from "../domain/types";
import { DomainError } from "../errors";
import * as usersRepo from "../repositories/users";
import { issueApiToken } from "./tokens";

/** OWASP's current Argon2id baseline: 19 MiB memory, 2 iterations, 1 lane. */
const ARGON2_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

/**
 * Verified against when the email doesn't exist, so a login for an unknown user
 * takes as long as a login with a wrong password. Computed once, lazily.
 */
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hash(randomId(), ARGON2_OPTIONS));

export interface ProfileFields {
  diet: Diet;
  allergens: Allergen[];
  city: City;
  addressLine?: string;
  defaultBudget?: number | null;
}

function profileRow(p: ProfileFields): usersRepo.NewProfile {
  const centre = CITY_CENTRES[p.city];
  return {
    diet: p.diet,
    allergens: p.allergens,
    city: p.city,
    addressLine: p.addressLine ?? `${p.city} city centre`,
    // Until geocoding exists, every address in a city resolves to its centre point.
    lat: centre.lat,
    lng: centre.lng,
    defaultBudget: p.defaultBudget ?? null,
  };
}

/** Postgres unique_violation, whether raw or wrapped by Drizzle in `cause`. */
function isUniqueViolation(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "23505" || e?.cause?.code === "23505";
}

export interface PublicUser {
  id: string;
  email: string;
  name: string;
}

const toPublic = (u: usersRepo.UserRow): PublicUser => ({ id: u.id, email: u.email, name: u.name });

export async function signUp(
  db: Db,
  input: { name: string; email: string; password: string; profile: ProfileFields },
): Promise<PublicUser> {
  if (await usersRepo.findUserByEmail(db, input.email)) {
    throw new DomainError("EMAIL_TAKEN", "An account with this email already exists.", {
      hint: "Log in instead, or use a different email.",
    });
  }
  const passwordHash = await hash(input.password, ARGON2_OPTIONS);
  try {
    const user = await usersRepo.insertUserWithProfile(
      db,
      { email: input.email, name: input.name, passwordHash, isEval: false },
      profileRow(input.profile),
    );
    return toPublic(user);
  } catch (err) {
    // Two signups racing on the same email: the unique index decides.
    if (isUniqueViolation(err)) {
      throw new DomainError("EMAIL_TAKEN", "An account with this email already exists.");
    }
    throw err;
  }
}

export async function logIn(
  db: Db,
  input: { email: string; password: string },
): Promise<PublicUser> {
  const user = await usersRepo.findUserByEmail(db, input.email);
  let ok = false;
  if (user?.passwordHash) {
    ok = await verify(user.passwordHash, input.password);
  } else {
    await verify(await getDummyHash(), input.password); // equalise timing, result ignored
  }

  if (!user || !ok) {
    throw new DomainError("INVALID_CREDENTIALS", "Email or password is incorrect.");
  }
  return toPublic(user);
}

/** Final: everything stored for the user goes too. The password is asked for again. */
export async function deleteAccount(db: Db, userId: string, password: string): Promise<void> {
  const user = await usersRepo.findUserById(db, userId);
  if (!user) throw new DomainError("UNAUTHORIZED", "Please log in.");
  if (isDemoEmail(user.email)) {
    throw new DomainError("FORBIDDEN", "This demo account is shared, so it can't be deleted.");
  }
  if (!user.passwordHash || !(await verify(user.passwordHash, password))) {
    throw new DomainError("INVALID_CREDENTIALS", "That password is incorrect.");
  }
  await usersRepo.deleteUser(db, userId);
}

/**
 * POST /api/eval/token: a fresh user with the given profile and an MCP bearer token.
 * Each call creates a new user, so parallel test runs never share a cart.
 */
export async function createEvalUser(
  db: Db,
  profile: ProfileFields,
): Promise<{ user: PublicUser; token: string }> {
  const handle = randomId(9)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "x");
  const user = await usersRepo.insertUserWithProfile(
    db,
    {
      email: `eval-${handle}@eval.twiggy.local`,
      name: "Eval user",
      passwordHash: null,
      isEval: true,
    },
    profileRow(profile),
  );
  const token = await issueApiToken(db, user.id, "eval");
  return { user: toPublic(user), token };
}

const EVAL_USER_DAYS = 7;

/** Eval users are throwaway. Nothing schedules this: new eval tokens clean up after old ones. */
export function pruneEvalUsers(db: Db, now = new Date()): Promise<number> {
  return usersRepo.deleteEvalUsersBefore(
    db,
    new Date(now.getTime() - EVAL_USER_DAYS * 24 * 60 * 60_000),
  );
}

export interface ProfileChanges {
  diet?: Diet;
  allergens?: Allergen[];
  city?: City;
  addressLine?: string;
  defaultBudget?: number | null;
}

/**
 * Changes only what is passed. Moving city re-points the delivery location, and the
 * address resets to the new city's centre unless a new address comes with it.
 */
export async function updateProfile(db: Db, userId: string, changes: ProfileChanges) {
  const current = await usersRepo.getProfile(db, userId);
  if (!current) throw new DomainError("UNAUTHORIZED", "No profile for this account.");

  const next: Partial<usersRepo.NewProfile> = {};
  if (changes.diet !== undefined) next.diet = changes.diet;
  if (changes.allergens !== undefined) next.allergens = changes.allergens;
  if (changes.defaultBudget !== undefined) next.defaultBudget = changes.defaultBudget;
  if (changes.addressLine !== undefined) next.addressLine = changes.addressLine;

  if (changes.city !== undefined && changes.city !== current.city) {
    const centre = CITY_CENTRES[changes.city];
    next.city = changes.city;
    next.lat = centre.lat;
    next.lng = centre.lng;
    next.addressLine = changes.addressLine ?? `${changes.city} city centre`;
  }

  const row = await usersRepo.updateProfile(db, userId, next);
  if (!row) throw new DomainError("UNAUTHORIZED", "No profile for this account.");
  return row;
}
