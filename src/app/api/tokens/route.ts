import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { enforce, RATE_RULES } from "@/core/services/rate-limit";
import { issueApiToken, listApiTokens } from "@/core/services/tokens";
import { getDb } from "@/db/client";
import { apiError, assertSameOrigin, readJson, requireSessionUser } from "@/lib/http";

/** Tokens are managed from the browser only: a leaked token can't mint or revoke others. */
export async function GET(req: NextRequest) {
  try {
    const userId = await requireSessionUser(req);
    const tokens = await listApiTokens(getDb(), userId);
    return NextResponse.json({
      tokens: tokens
        .filter((t) => !t.revokedAt)
        .map((t) => ({
          id: t.id,
          label: t.label,
          created_at: t.createdAt,
          last_used_at: t.lastUsedAt,
        })),
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const userId = await requireSessionUser(req);
    await enforce(getDb(), RATE_RULES.tokens, userId);
    const { label } = await readJson(req, z.object({ label: z.string().trim().min(1).max(40) }));
    return NextResponse.json(
      { token: await issueApiToken(getDb(), userId, label) },
      { status: 201 },
    );
  } catch (err) {
    return apiError(err);
  }
}
