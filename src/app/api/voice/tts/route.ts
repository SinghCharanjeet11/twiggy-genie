import type { NextRequest } from "next/server";
import { z } from "zod";
import { enforce, RATE_RULES } from "@/core/services/rate-limit";
import { getDb } from "@/db/client";
import { env } from "@/lib/env";
import { apiError, readJson, requireCaller } from "@/lib/http";
import { speak } from "@/lib/sarvam";

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const { userId } = await requireCaller(req, db);
    await enforce(db, RATE_RULES.voice, userId);
    const { text } = await readJson(req, z.object({ text: z.string().trim().min(1).max(800) }));
    const audio = await speak(env().SARVAM_API_KEY, text);
    return new Response(new Uint8Array(audio), { headers: { "Content-Type": "audio/wav" } });
  } catch (err) {
    return apiError(err);
  }
}
