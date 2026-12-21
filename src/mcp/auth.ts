import {
  OAuthError,
  OAuthErrorCode,
  verifyBearerToken,
  type AuthInfo,
  type OAuthTokenVerifier,
} from "@modelcontextprotocol/server";
import { resolveApiToken } from "@/core/services/tokens";
import type { Db } from "@/db/client";

/** AuthInfo.extra carries our user id to the server factory. */
export interface TwiggyAuthInfo extends AuthInfo {
  extra: { userId: string; tokenId: string };
}

/**
 * Our tokens don't expire (revoking is the control), but the SDK rejects AuthInfo
 * without an expiry, so each verified request gets a short one.
 */
const VERIFIED_FOR_SECONDS = 3600;

function verifier(db: Db): OAuthTokenVerifier {
  return {
    async verifyAccessToken(token) {
      const resolved = await resolveApiToken(db, token);
      if (!resolved) {
        throw new OAuthError(OAuthErrorCode.InvalidToken, "Unknown or revoked token");
      }
      return {
        token,
        clientId: resolved.userId,
        scopes: [],
        expiresAt: Math.floor(Date.now() / 1000) + VERIFIED_FOR_SECONDS,
        extra: { userId: resolved.userId, tokenId: resolved.tokenId },
      } satisfies TwiggyAuthInfo;
    },
  };
}

/** Throws OAuthError on a missing, malformed or unknown token. */
export async function authenticate(db: Db, req: Request): Promise<TwiggyAuthInfo> {
  return (await verifyBearerToken(req.headers.get("authorization"), {
    verifier: verifier(db),
  })) as TwiggyAuthInfo;
}
