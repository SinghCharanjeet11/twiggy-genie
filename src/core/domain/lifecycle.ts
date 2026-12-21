import type { OrderStatus } from "./types";

/**
 * Order lifecycle: PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED.
 *
 * Status is computed from the clock, not advanced by a worker. When an order is
 * placed we fix its schedule; any later read derives the status from (schedule, now).
 * Only cancellation is stored. This keeps the simulator deterministic, testable with
 * a pinned clock, and correct after any serverless cold start.
 */

export interface OrderSchedule {
  placedAt: string;
  acceptedAt: string;
  preparingAt: string;
  outForDeliveryAt: string;
  deliveredAt: string;
}

const MINUTE_MS = 60_000;

/** Restaurant accepts 1 minute after placing and starts cooking 1 minute after that. */
export const LIFECYCLE_CONFIG = {
  acceptAfterMinutes: 1,
  startPreparingAfterMinutes: 2,
} as const;

/**
 * Delivery lands exactly at the promised ETA (prep + travel) so the number the user
 * saw at preview time is the number tracking counts down to. `simSpeed` > 1
 * compresses every stage for demos.
 */
export function buildSchedule(
  placedAt: Date,
  prepMinutes: number,
  travelMinutes: number,
  simSpeed = 1,
): OrderSchedule {
  const speed = simSpeed > 0 ? simSpeed : 1;
  const at = (minutes: number) => new Date(placedAt.getTime() + (minutes * MINUTE_MS) / speed);
  const prep = Math.max(prepMinutes, LIFECYCLE_CONFIG.startPreparingAfterMinutes + 1);

  return {
    placedAt: placedAt.toISOString(),
    acceptedAt: at(LIFECYCLE_CONFIG.acceptAfterMinutes).toISOString(),
    preparingAt: at(LIFECYCLE_CONFIG.startPreparingAfterMinutes).toISOString(),
    outForDeliveryAt: at(prep).toISOString(),
    deliveredAt: at(prep + travelMinutes).toISOString(),
  };
}

export function statusAt(
  schedule: OrderSchedule,
  now: Date,
  cancelledAt: Date | null = null,
): OrderStatus {
  if (cancelledAt) return "CANCELLED";
  const t = now.getTime();
  if (t >= Date.parse(schedule.deliveredAt)) return "DELIVERED";
  if (t >= Date.parse(schedule.outForDeliveryAt)) return "OUT_FOR_DELIVERY";
  if (t >= Date.parse(schedule.preparingAt)) return "PREPARING";
  if (t >= Date.parse(schedule.acceptedAt)) return "ACCEPTED";
  return "PLACED";
}

/** D5: cancellable until the kitchen starts cooking, i.e. while PLACED or ACCEPTED. */
export function canCancel(status: OrderStatus): boolean {
  return status === "PLACED" || status === "ACCEPTED";
}

export interface TimelineEntry {
  status: Exclude<OrderStatus, "CANCELLED">;
  at: string;
  reached: boolean;
}

export function timeline(schedule: OrderSchedule, now: Date): TimelineEntry[] {
  const steps: Array<[TimelineEntry["status"], string]> = [
    ["PLACED", schedule.placedAt],
    ["ACCEPTED", schedule.acceptedAt],
    ["PREPARING", schedule.preparingAt],
    ["OUT_FOR_DELIVERY", schedule.outForDeliveryAt],
    ["DELIVERED", schedule.deliveredAt],
  ];
  return steps.map(([status, at]) => ({ status, at, reached: now.getTime() >= Date.parse(at) }));
}

export function minutesUntilDelivery(schedule: OrderSchedule, now: Date): number {
  return Math.max(0, Math.ceil((Date.parse(schedule.deliveredAt) - now.getTime()) / MINUTE_MS));
}
