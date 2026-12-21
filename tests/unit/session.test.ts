import { describe, expect, it } from "vitest";
import { signSession, verifySession } from "@/lib/session";

const secret = "test-secret-that-is-at-least-32-characters-long";

describe("session tokens", () => {
  it("round-trips the user id", async () => {
    const token = await signSession("user-123", secret);
    expect(await verifySession(token, secret)).toBe("user-123");
  });

  it("rejects a token signed with another secret", async () => {
    const token = await signSession("user-123", secret);
    expect(await verifySession(token, "another-secret-that-is-also-32-chars-long")).toBeNull();
  });

  it("rejects a tampered token", async () => {
    const token = await signSession("user-123", secret);
    const [h, p, s] = token.split(".");
    const forged = `${h}.${Buffer.from(JSON.stringify({ sub: "admin" })).toString("base64url")}.${s}`;
    expect(p).toBeDefined();
    expect(await verifySession(forged, secret)).toBeNull();
  });

  it("rejects an expired token", async () => {
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    const token = await signSession("user-123", secret, eightDaysAgo);
    expect(await verifySession(token, secret)).toBeNull();
  });
});
