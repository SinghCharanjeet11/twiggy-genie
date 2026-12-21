import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "@/lib/logger";

afterEach(() => vi.restoreAllMocks());

function captureError(fn: () => void): string {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  fn();
  return spy.mock.calls.map((c) => String(c[0])).join("\n");
}

/** Same shape as drizzle-orm's DrizzleQueryError: the params end up in message and stack. */
function drizzleLikeError() {
  const cause = Object.assign(new Error("duplicate key value violates unique constraint"), {
    code: "23505",
    detail: "Key (email)=(asha@example.com) already exists.",
  });
  const err = new Error(
    'Failed query: insert into "users" ("email", "password_hash") values ($1, $2)\nparams: asha@example.com,$argon2id$v=19$m=19456$secrethash',
  );
  err.cause = cause;
  return err;
}

describe("logger redaction", () => {
  it("drops query parameters from database errors and their stack traces", () => {
    const out = captureError(() => logger.error("signup failed", { err: drizzleLikeError() }));
    expect(out).not.toContain("argon2id");
    expect(out).not.toContain("asha@example.com");
    expect(out).toContain("params: [redacted]");
    expect(out).toContain('"code":"23505"');
  });

  it("redacts secret-looking keys anywhere in the fields", () => {
    const out = captureError(() =>
      logger.error("auth", { headers: { authorization: "Bearer tg_live_abc" }, password: "pw" }),
    );
    expect(out).not.toContain("tg_live_abc");
    expect(out).not.toContain('"pw"');
  });
});
