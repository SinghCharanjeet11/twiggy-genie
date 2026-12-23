import { after, NextResponse, type NextRequest } from "next/server";
import { isDomainError } from "@/core/errors";
import { createEvalUser, pruneEvalUsers } from "@/core/services/auth";
import { enforce, RATE_RULES } from "@/core/services/rate-limit";
import { evalTokenInput } from "@/core/validation";
import { getDb } from "@/db/client";
import { clientIp, errorResponse, rateLimitedResponse, readJson } from "@/lib/http";
import { logger } from "@/lib/logger";

/**
 * Evaluation contract: creates a fresh user with the given profile and returns a
 * bearer token for /mcp. No session, no cookie: graders call this from scripts.
 */
export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    await enforce(db, RATE_RULES.evalToken, clientIp(req));
    const input = await readJson(req, evalTokenInput);
    if (input.allergens.unknown.length) {
      logger.warn("eval token: unrecognised allergens", { unknown: input.allergens.unknown });
    }
    const { token } = await createEvalUser(db, {
      diet: input.diet,
      allergens: input.allergens.allergens,
      city: input.city,
      defaultBudget: input.budget ?? null,
    });
    // After the response: a slow or failed clean-up must never cost a grader their token.
    after(() =>
      pruneEvalUsers(db).catch((err: unknown) => logger.warn("eval prune failed", { err })),
    );
    return NextResponse.json({ token });
  } catch (err) {
    if (isDomainError(err) && err.code === "RATE_LIMITED") return rateLimitedResponse(err);
    return errorResponse(err);
  }
}
