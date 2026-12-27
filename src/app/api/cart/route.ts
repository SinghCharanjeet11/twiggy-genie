import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { callTool } from "@/agent/tools";
import type { ToolContext } from "@/core/tools/definitions";
import { ERROR_CODES } from "@/core/errors";
import { getDb } from "@/db/client";
import { serviceConfig } from "@/lib/config";
import { apiError, readJson, requireCaller } from "@/lib/http";

/** The cart panel. Same tools as MCP and Genie, so the panel can't bend a rule either. */
async function respond(req: NextRequest, tool: string, input: unknown) {
  const db = getDb();
  const { userId } = await requireCaller(req, db);
  const ctx: ToolContext = { db, userId, config: serviceConfig(), source: "genie" };
  const result = await callTool(tool, input, ctx);
  if (result.ok) return NextResponse.json({ cart: result.data });
  const { code } = result.error;
  const status = code === "INTERNAL_ERROR" ? 500 : ERROR_CODES[code];
  return NextResponse.json({ error: result.error }, { status });
}

export async function GET(req: NextRequest) {
  try {
    return await respond(req, "view_cart", {});
  } catch (err) {
    return apiError(err);
  }
}

const add = z.object({ dish_id: z.string(), quantity: z.number().int().min(1).max(20) });

export async function POST(req: NextRequest) {
  try {
    return await respond(req, "add_to_cart", await readJson(req, add));
  } catch (err) {
    return apiError(err);
  }
}

const change = z.object({ dish_id: z.string(), quantity: z.number().int().min(0).max(20) });

export async function PATCH(req: NextRequest) {
  try {
    return await respond(req, "update_cart_item", await readJson(req, change));
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    return await respond(req, "clear_cart", {});
  } catch (err) {
    return apiError(err);
  }
}
