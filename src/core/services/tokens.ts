import type { Db } from "@/db/client";
import { API_TOKEN_PREFIX, newApiToken, sha256Hex } from "@/lib/crypto";
import { DomainError } from "../errors";
import * as tokensRepo from "../repositories/tokens";

/**
 * API tokens are opaque and stored only as SHA-256 hashes. A database leak exposes
 * no usable token, and a token can be revoked without touching the user's password.
 * (SHA-256 is enough here because the token is 256 random bits, not a guessable password.)
 */

/** Returns the raw token. This is the only time it exists outside the client. */
export async function issueApiToken(db: Db, userId: string, label: string): Promise<string> {
  const token = newApiToken();
  try {
    await tokensRepo.insertToken(db, { userId, tokenHash: sha256Hex(token), label });
  } catch (err) {
    // Foreign key violation: the account was deleted while a session for it was still open.
    const { code, cause } = err as { code?: string; cause?: { code?: string } };
    if ((code ?? cause?.code) === "23503") throw new DomainError("UNAUTHORIZED", "Please log in.");
    throw err;
  }
  return token;
}

/** Skip the last_used_at write if it was updated recently, so hot clients don't write on every call. */
const TOUCH_INTERVAL_MS = 5 * 60_000;

export async function resolveApiToken(
  db: Db,
  rawToken: string,
  now = new Date(),
): Promise<{ userId: string; tokenId: string } | null> {
  if (!rawToken.startsWith(API_TOKEN_PREFIX) || rawToken.length > 200) return null;
  const row = await tokensRepo.findActiveTokenByHash(db, sha256Hex(rawToken));
  if (!row) return null;
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
    await tokensRepo.touchToken(db, row.id, now);
  }
  return { userId: row.userId, tokenId: row.id };
}

export const listApiTokens = tokensRepo.listTokens;
export const revokeApiToken = tokensRepo.revokeToken;
