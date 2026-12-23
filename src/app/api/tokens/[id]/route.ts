import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { revokeApiToken } from "@/core/services/tokens";
import { getDb } from "@/db/client";
import { apiError, assertSameOrigin, requireSessionUser } from "@/lib/http";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const userId = await requireSessionUser(req);
    const id = z.uuid().parse((await params).id);
    return NextResponse.json({ revoked: await revokeApiToken(getDb(), userId, id) });
  } catch (err) {
    return apiError(err);
  }
}
