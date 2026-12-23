import { consumeStream, createUIMessageStreamResponse } from "ai";
import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { candidates, genieModel } from "@/agent/models";
import { runTurn } from "@/agent/turn";
import { DomainError } from "@/core/errors";
import { enforce, RATE_RULES } from "@/core/services/rate-limit";
import { getDb } from "@/db/client";
import { serviceConfig } from "@/lib/config";
import { env } from "@/lib/env";
import { apiError, clientIp, readJson, requireCaller } from "@/lib/http";

export const maxDuration = 120;

const body = z.object({
  conversation_id: z.uuid(),
  text: z.string().trim().min(1).max(1000),
});

/**
 * One Genie turn. Only the new message comes from the client; history, state and any
 * preview are read from the database, so a client can't forge an earlier "yes".
 */
export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const caller = await requireCaller(req, db);
    await enforce(db, RATE_RULES.chatIp, clientIp(req));
    await enforce(db, RATE_RULES.chatUser, caller.userId);
    const input = await readJson(req, body);
    const e = env();
    if (!candidates(e).length) {
      throw new DomainError("AGENT_UNAVAILABLE", "Genie has no language model configured.");
    }

    const stream = await runTurn({
      db,
      config: serviceConfig(),
      userId: caller.userId,
      source: caller.via === "token" ? "eval" : "genie",
      conversationId: input.conversation_id,
      text: input.text,
      model: (onServed) => genieModel(e, onServed),
    });

    return createUIMessageStreamResponse({
      stream,
      // Finish and save the turn even if the user closes the tab halfway.
      consumeSseStream: ({ stream: copy }) => after(consumeStream({ stream: copy })),
    });
  } catch (err) {
    return apiError(err);
  }
}
