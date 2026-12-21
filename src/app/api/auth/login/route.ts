import { NextResponse, type NextRequest } from "next/server";
import { logIn } from "@/core/services/auth";
import { loginInput } from "@/core/validation";
import { getDb } from "@/db/client";
import { env } from "@/lib/env";
import { assertSameOrigin, errorResponse, readJson } from "@/lib/http";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "@/lib/session";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const input = await readJson(req, loginInput);
    const user = await logIn(getDb(), input);

    const res = NextResponse.json({ user });
    res.cookies.set(
      SESSION_COOKIE,
      await signSession(user.id, env().SESSION_SECRET),
      sessionCookieOptions(req.nextUrl.protocol === "https:"),
    );
    return res;
  } catch (err) {
    return errorResponse(err);
  }
}
