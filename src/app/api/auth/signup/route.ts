import { NextResponse, type NextRequest } from "next/server";
import { signUp } from "@/core/services/auth";
import { signupInput } from "@/core/validation";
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
    await enforce(getDb(), RATE_RULES.signup, clientIp(req));
    const input = await readJson(req, signupInput);
    const user = await signUp(getDb(), {
      name: input.name,
      email: input.email,
      password: input.password,
      profile: { ...input.profile, allergens: input.profile.allergens.allergens },
    });

    const res = NextResponse.json(
      {
        user,
        ...(input.profile.allergens.unknown.length
          ? { unrecognised_allergens: input.profile.allergens.unknown }
          : {}),
      },
      { status: 201 },
    );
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
