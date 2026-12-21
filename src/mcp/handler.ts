import { bearerAuthChallengeResponse, createMcpHandler } from "@modelcontextprotocol/server";
import { isDomainError } from "@/core/errors";
import { enforce, RATE_RULES } from "@/core/services/rate-limit";
import type { ServiceConfig } from "@/core/services/context";
import type { Db } from "@/db/client";
import { logger } from "@/lib/logger";
import { authenticate, type TwiggyAuthInfo } from "./auth";
import { createTwiggyServer } from "./server";

/**
 * Bearer auth → per-user rate limit → a fresh McpServer bound to that user.
 * Stateless: every request stands alone, which is what serverless wants.
 */
export function createTwiggyMcpHandler(deps: { db: () => Db; config: () => ServiceConfig }) {
  const mcp = createMcpHandler(
    ({ authInfo }) => {
      const { userId } = (authInfo as TwiggyAuthInfo).extra;
      return createTwiggyServer({ db: deps.db(), userId, config: deps.config(), source: "mcp" });
    },
    // Default response mode: plain JSON, since our tools emit no mid-call notifications.
    { onerror: (err) => logger.warn("mcp request rejected", { err }) },
  );

  return async function handle(req: Request): Promise<Response> {
    const db = deps.db();
    let authInfo: TwiggyAuthInfo;
    try {
      authInfo = await authenticate(db, req);
    } catch (err) {
      return bearerAuthChallengeResponse(err);
    }

    try {
      await enforce(db, RATE_RULES.mcp, authInfo.extra.userId);
    } catch (err) {
      if (isDomainError(err)) {
        return Response.json(
          { error: err.toJSON() },
          {
            status: 429,
            headers: { "Retry-After": String(err.details?.retry_after_seconds ?? 60) },
          },
        );
      }
      throw err;
    }

    return mcp.fetch(req, { authInfo });
  };
}
