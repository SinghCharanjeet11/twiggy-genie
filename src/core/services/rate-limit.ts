import { sql } from "drizzle-orm";
import { queryRows, type Conn } from "@/db/client";
import { DomainError } from "../errors";

export interface RateRule {
  /** What is being limited, e.g. "eval-token"; combined with the caller's key. */
  name: string;
  limit: number;
  windowSeconds: number;
}

export const RATE_RULES = {
  // Generous: hidden tests create a fresh user per task, possibly from one IP.
  evalToken: { name: "eval-token", limit: 60, windowSeconds: 600 },
  signup: { name: "signup", limit: 10, windowSeconds: 600 },
  login: { name: "login", limit: 10, windowSeconds: 300 },
  deleteAccount: { name: "delete-account", limit: 5, windowSeconds: 300 },
  mcp: { name: "mcp", limit: 240, windowSeconds: 60 },
  // Two limits on chat: per user, and per IP because anyone can mint new eval users.
  chatUser: { name: "chat-user", limit: 30, windowSeconds: 300 },
  chatIp: { name: "chat-ip", limit: 300, windowSeconds: 600 },
  voice: { name: "voice", limit: 30, windowSeconds: 300 },
  tokens: { name: "tokens", limit: 10, windowSeconds: 3600 },
} as const satisfies Record<string, RateRule>;

/**
 * Fixed-window counter in one atomic statement: the row is reset when a new window
 * starts and incremented otherwise. Postgres-backed because serverless instances
 * share no memory.
 */
export async function hit(
  db: Conn,
  rule: RateRule,
  key: string,
  now = new Date(),
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  const windowMs = rule.windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const [row] = await queryRows<{ count: number }>(
    db,
    sql`insert into rate_limits (key, window_start, count)
        values (${`${rule.name}:${key}`}, ${windowStart.toISOString()}, 1)
        on conflict (key) do update set
          count = case when rate_limits.window_start = excluded.window_start
                       then rate_limits.count + 1 else 1 end,
          window_start = excluded.window_start
        returning count`,
  );
  const count = Number(row?.count ?? 1);
  const retryAfterSeconds = Math.ceil((windowStart.getTime() + windowMs - now.getTime()) / 1000);
  return {
    allowed: count <= rule.limit,
    remaining: Math.max(0, rule.limit - count),
    retryAfterSeconds,
  };
}

export async function enforce(db: Conn, rule: RateRule, key: string, now = new Date()) {
  const result = await hit(db, rule, key, now);
  if (!result.allowed) {
    throw new DomainError("RATE_LIMITED", "Too many requests. Slow down and try again shortly.", {
      hint: `Retry after ${result.retryAfterSeconds} seconds.`,
      details: { retry_after_seconds: result.retryAfterSeconds },
    });
  }
}
