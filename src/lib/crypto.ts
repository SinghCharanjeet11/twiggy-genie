import { createHash, randomBytes } from "node:crypto";

/** URL-safe random string with the given number of random bytes (16 bytes = 128 bits). */
export function randomId(bytes = 16): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** API tokens look like `tg_live_<43 chars>`. The prefix makes leaked tokens easy to spot in logs and scanners. */
export const API_TOKEN_PREFIX = "tg_live_";

export function newApiToken(): string {
  return `${API_TOKEN_PREFIX}${randomId(32)}`;
}

export function newConfirmationId(): string {
  return `cnf_${randomId(16)}`;
}
