import type { NextRequest } from "next/server";
import { loadCustomer } from "@/core/services/context";
import { watchOrder } from "@/core/services/order-events";
import { trackOrder } from "@/core/services/orders";
import { getDb } from "@/db/client";
import { serviceConfig } from "@/lib/config";
import { apiError, requireCaller } from "@/lib/http";
import { logger } from "@/lib/logger";

export const maxDuration = 300;
/** Close before the platform does. EventSource reconnects by itself, and no event is lost
 *  because status is computed from the clock, not from what was sent earlier. */
const CLOSE_AFTER_MS = 280_000;

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const db = getDb();
    const { userId } = await requireCaller(req, db);
    const config = serviceConfig();
    const customer = await loadCustomer(db, userId);
    await trackOrder(db, customer, id, config); // a wrong id is a 404, not an empty stream

    const stop = AbortSignal.any([req.signal, AbortSignal.timeout(CLOSE_AFTER_MS)]);
    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, ms);
        stop.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
      });

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (text: string) => controller.enqueue(encoder.encode(text));
        try {
          send("retry: 2000\n\n");
          for await (const order of watchOrder(db, customer, id, config, sleep)) {
            if (stop.aborted) break;
            send(`event: order\ndata: ${JSON.stringify(order)}\n\n`);
          }
        } catch (err) {
          if (!stop.aborted) logger.warn("order stream ended early", { err });
        }
        try {
          controller.close();
        } catch {
          // The client already went away.
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
