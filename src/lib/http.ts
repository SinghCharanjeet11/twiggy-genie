import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { DomainError, isDomainError } from "@/core/errors";
import { env } from "./env";
import { logger } from "./logger";
import { SESSION_COOKIE, verifySession } from "./session";

/** Error body shape shared by every route: { error: { code, message, hint?, details? } }. */
export function errorResponse(err: unknown): NextResponse {
  if (isDomainError(err)) {
    return NextResponse.json({ error: err.toJSON() }, { status: err.httpStatus });
  }
  if (err instanceof z.ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_FAILED",
          message: "Some fields are missing or invalid.",
          details: {
            issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
          },
        },
      },
      { status: 400 },
    );
  }
  logger.error("unhandled route error", { err });
  return NextResponse.json(
    { error: { code: "INTERNAL", message: "Something went wrong on our side." } },
    { status: 500 },
  );
}

export async function readJson<S extends z.ZodType>(req: Request, schema: S): Promise<z.output<S>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new DomainError("VALIDATION_FAILED", "Request body must be valid JSON.");
  }
  return schema.parse(body);
}

/**
 * Cookie-authenticated routes that change state also check Origin. SameSite=Lax
 * already blocks most cross-site posts; this closes the remaining gaps cheaply.
 */
export function assertSameOrigin(req: NextRequest): void {
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin && origin !== env().APP_URL) {
    throw new DomainError("FORBIDDEN", "Cross-origin request blocked.");
  }
}

export async function sessionUserId(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  return token ? verifySession(token, env().SESSION_SECRET) : null;
}

export async function requireSessionUser(req: NextRequest): Promise<string> {
  const userId = await sessionUserId(req);
  if (!userId) throw new DomainError("UNAUTHORIZED", "Please log in.");
  return userId;
}
