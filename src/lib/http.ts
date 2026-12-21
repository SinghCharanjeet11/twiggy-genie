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

/**
 * The caller's IP, for rate limiting. On Vercel `x-real-ip` is set by the platform;
 * the first `x-forwarded-for` hop is the fallback for local runs.
 */
export function clientIp(req: Request): string {
  return (
    req.headers.get("x-real-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

export function rateLimitedResponse(err: DomainError): NextResponse {
  const res = errorResponse(err);
  const retry = err.details?.retry_after_seconds;
  if (typeof retry === "number") res.headers.set("Retry-After", String(retry));
  return res;
}
