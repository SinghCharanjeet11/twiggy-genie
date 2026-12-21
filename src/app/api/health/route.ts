import { sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { envProblems } from "@/lib/env";

/**
 * Shallow by default so uptime pings never wake the database: Neon's free compute
 * sleeps after 5 idle minutes, and a ping that queried it would keep it awake around
 * the clock (≈186 CU-hours a month against a 100 CU-hour allowance).
 * `?deep=1` also checks the database and the environment (variable names only).
 */
export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get("deep") !== "1") {
    return NextResponse.json({ status: "ok" });
  }
  const invalid = envProblems();
  const config = invalid.length
    ? { config: "invalid", invalid_variables: invalid }
    : { config: "ok" };
  const started = Date.now();
  try {
    await getDb().execute(sql`select 1`);
    return NextResponse.json(
      {
        status: invalid.length ? "degraded" : "ok",
        database: "ok",
        latency_ms: Date.now() - started,
        ...config,
      },
      { status: invalid.length ? 503 : 200 },
    );
  } catch {
    return NextResponse.json(
      { status: "degraded", database: "unreachable", ...config },
      { status: 503 },
    );
  }
}
