import { NextResponse, type NextRequest } from "next/server";
import { formatProfile } from "@/core/services/profile";
import { updateProfile } from "@/core/services/auth";
import { DomainError } from "@/core/errors";
import { findUserById, getProfile } from "@/core/repositories/users";
import { profileUpdateInput } from "@/core/validation";
import { getDb } from "@/db/client";
import { assertSameOrigin, errorResponse, readJson, requireSessionUser } from "@/lib/http";

export async function GET(req: NextRequest) {
  try {
    const userId = await requireSessionUser(req);
    const db = getDb();
    const [user, profile] = await Promise.all([findUserById(db, userId), getProfile(db, userId)]);
    if (!user || !profile) throw new DomainError("UNAUTHORIZED", "Please log in.");
    return NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name },
      profile: formatProfile(profile),
    });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const userId = await requireSessionUser(req);
    const input = await readJson(req, profileUpdateInput);
    const profile = await updateProfile(getDb(), userId, {
      ...input,
      allergens: input.allergens?.allergens,
    });
    return NextResponse.json({
      profile: formatProfile(profile),
      ...(input.allergens?.unknown.length
        ? { unrecognised_allergens: input.allergens.unknown }
        : {}),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
