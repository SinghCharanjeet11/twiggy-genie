import type { Db } from "@/db/client";
import type { Customer, ServiceConfig } from "./context";
import { trackOrder, type OrderView } from "./orders";

/** Re-read at least this often, to notice a cancellation made elsewhere. */
const MAX_WAIT_MS = 15_000;

/**
 * How long to sleep before the order can look different: until the next step on its
 * schedule. Polling every second would also keep a scale-to-zero database awake.
 */
export function msUntilNextChange(order: OrderView, now: Date): number {
  const next = order.timeline.find((step) => !step.reached);
  if (!next) return MAX_WAIT_MS;
  return Math.min(MAX_WAIT_MS, Math.max(250, Date.parse(next.at) - now.getTime() + 50));
}

export const isFinal = (order: OrderView) =>
  order.status === "DELIVERED" || order.status === "CANCELLED";

/** Yields the order now and again whenever its status or minutes left change. */
export async function* watchOrder(
  db: Db,
  customer: Customer,
  orderId: string,
  config: ServiceConfig,
  sleep: (ms: number) => Promise<void>,
): AsyncGenerator<OrderView> {
  let last = "";
  for (;;) {
    const order = await trackOrder(db, customer, orderId, config);
    const key = `${order.status}:${order.eta_minutes_remaining}`;
    if (key !== last) {
      last = key;
      yield order;
    }
    if (isFinal(order)) return;
    await sleep(msUntilNextChange(order, config.now()));
  }
}
