import { NextResponse, type NextRequest } from "next/server";
import { callTool } from "@/agent/tools";
import { ERROR_CODES } from "@/core/errors";
import { getDb } from "@/db/client";
import { serviceConfig } from "@/lib/config";
import { apiError, requireCaller } from "@/lib/http";

/** Cancels the order: the button in the app, through the same cancel_order tool. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const db = getDb();
    const { userId } = await requireCaller(req, db);
    const result = await callTool(
      "cancel_order",
      { order_id: id },
      { db, userId, config: serviceConfig(), source: "genie" },
    );
    if (result.ok) return NextResponse.json({ order: result.data });
    const { code } = result.error;
    const status = code === "INTERNAL_ERROR" ? 500 : ERROR_CODES[code];
    return NextResponse.json({ error: result.error }, { status });
  } catch (err) {
    return apiError(err);
  }
}
