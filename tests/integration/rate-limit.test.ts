import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DomainError } from "@/core/errors";
import { enforce, hit } from "@/core/services/rate-limit";
import type { Db } from "@/db/client";
import { createTestDb } from "../helpers/test-db";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await createTestDb({ seed: false }));
}, 60_000);
afterAll(() => close());

const rule = { name: "test", limit: 3, windowSeconds: 60 };
const t0 = new Date("2026-12-23T10:00:05Z");

describe("rate limiting", () => {
  it("allows up to the limit in a window, then refuses with a retry time", async () => {
    for (let i = 0; i < 3; i++) expect((await hit(db, rule, "ip-a", t0)).allowed).toBe(true);
    const over = await hit(db, rule, "ip-a", t0);
    expect(over).toMatchObject({ allowed: false, remaining: 0, retryAfterSeconds: 55 });

    const err = await enforce(db, rule, "ip-a", t0).catch((e: DomainError) => e);
    expect((err as DomainError).code).toBe("RATE_LIMITED");
  });

  it("counts each caller separately and starts fresh in the next window", async () => {
    expect((await hit(db, rule, "ip-b", t0)).allowed).toBe(true);
    const next = new Date(t0.getTime() + 60_000);
    expect(await hit(db, rule, "ip-a", next)).toMatchObject({ allowed: true, remaining: 2 });
  });
});
