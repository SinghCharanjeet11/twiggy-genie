import { NextResponse, type NextRequest } from "next/server";
import { DomainError } from "@/core/errors";
import { enforce, RATE_RULES } from "@/core/services/rate-limit";
import { getDb } from "@/db/client";
import { env } from "@/lib/env";
import { apiError, requireCaller } from "@/lib/http";
import { transcribe } from "@/lib/sarvam";

/** About 30 s of compressed speech, which is also the provider's limit. */
const MAX_BYTES = 2_000_000;

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const { userId } = await requireCaller(req, db);
    await enforce(db, RATE_RULES.voice, userId);
    const file = (await req.formData().catch(() => null))?.get("audio");
    if (!(file instanceof Blob) || file.size === 0 || file.size > MAX_BYTES) {
      throw new DomainError("VALIDATION_FAILED", "Send up to 30 seconds of audio.");
    }
    return NextResponse.json({ text: await transcribe(env().SARVAM_API_KEY, file) });
  } catch (err) {
    return apiError(err);
  }
}
