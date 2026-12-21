import { sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db/client";

/**
 * Shallow by default so uptime pings never wake the database: Neon's free compute
 * sleeps after 5 idle minutes, and a ping that queried it would keep it awake around
 * the clock (≈186 CU-hours a month against a 100 CU-hour allowance).
 * `?deep=1` also checks the database, for manual use.
 */
export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get("deep") !== "1") {
    return NextResponse.json({ status: "ok" });
  }
  const started = Date.now();
  try {
    await getDb().execute(sql`select 1`);
    return NextResponse.json({ status: "ok", database: "ok", latency_ms: Date.now() - started });
  } catch {
    return NextResponse.json({ status: "degraded", database: "unreachable" }, { status: 503 });
  }
}
