import { jwtVerify, SignJWT } from "jose";

/**
 * Browser sessions: a signed JWT in an httpOnly cookie. Stateless, so no session
 * table, at the cost of not being able to revoke a single session before expiry.
 * Acceptable for a 7-day cookie on a food app; MCP tokens are the revocable kind.
 */

export const SESSION_COOKIE = "tg_session";
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const ISSUER = "twiggy-genie";

const key = (secret: string) => new TextEncoder().encode(secret);

export async function signSession(
  userId: string,
  secret: string,
  now = new Date(),
): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setIssuedAt(iat)
    .setExpirationTime(iat + SESSION_TTL_SECONDS)
    .sign(key(secret));
}

/** Returns the user id, or null for anything invalid, expired or tampered with. */
export async function verifySession(token: string, secret: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      issuer: ISSUER,
      algorithms: ["HS256"],
    });
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

export function sessionCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}
