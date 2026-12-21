import { NextResponse, type NextRequest } from "next/server";
import { logIn } from "@/core/services/auth";
import { loginInput } from "@/core/validation";
import { getDb } from "@/db/client";
import { env } from "@/lib/env";
import { isDomainError } from "@/core/errors";
import { enforce, RATE_RULES } from "@/core/services/rate-limit";
import {
  assertSameOrigin,
  clientIp,
  errorResponse,
  rateLimitedResponse,
  readJson,
} from "@/lib/http";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "@/lib/session";

export async function POST(req: NextRequest) {
  try {
    // Read config first: a misconfigured deploy must fail before anything is written.
    const { SESSION_SECRET } = env();
    assertSameOrigin(req);
    await enforce(getDb(), RATE_RULES.login, clientIp(req));
    const input = await readJson(req, loginInput);
    const user = await logIn(getDb(), input);

    const res = NextResponse.json({ user });
    res.cookies.set(
      SESSION_COOKIE,
      await signSession(user.id, SESSION_SECRET),
      sessionCookieOptions(req.nextUrl.protocol === "https:"),
    );
    return res;
  } catch (err) {
    if (isDomainError(err) && err.code === "RATE_LIMITED") return rateLimitedResponse(err);
    return errorResponse(err);
  }
}
