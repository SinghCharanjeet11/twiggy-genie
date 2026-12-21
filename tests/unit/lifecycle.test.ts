import { describe, expect, it } from "vitest";
import {
  buildSchedule,
  canCancel,
  minutesUntilDelivery,
  statusAt,
  timeline,
} from "@/core/domain/lifecycle";

const placed = new Date("2026-12-23T12:00:00.000Z");
const after = (minutes: number) => new Date(placed.getTime() + minutes * 60_000);

// 15 min prep, 12 min travel → delivered at +27 min.
const schedule = buildSchedule(placed, 15, 12);

describe("buildSchedule", () => {
  it("fixes every stage at placing time", () => {
    expect(schedule).toEqual({
      placedAt: "2026-12-23T12:00:00.000Z",
      acceptedAt: "2026-12-23T12:01:00.000Z",
      preparingAt: "2026-12-23T12:02:00.000Z",
      outForDeliveryAt: "2026-12-23T12:15:00.000Z",
      deliveredAt: "2026-12-23T12:27:00.000Z",
    });
  });

  it("compresses the whole timeline with simSpeed", () => {
    const fast = buildSchedule(placed, 15, 12, 60);
    expect(fast.deliveredAt).toBe("2026-12-23T12:00:27.000Z");
  });
});

describe("statusAt", () => {
  it.each([
    [0, "PLACED"],
    [0.5, "PLACED"],
    [1, "ACCEPTED"],
    [2, "PREPARING"],
    [14.9, "PREPARING"],
    [15, "OUT_FOR_DELIVERY"],
    [26.9, "OUT_FOR_DELIVERY"],
    [27, "DELIVERED"],
    [500, "DELIVERED"],
  ] as const)("at +%s min the order is %s", (minutes, expected) => {
    expect(statusAt(schedule, after(minutes))).toBe(expected);
  });

  it("a cancelled order stays cancelled whatever the clock says", () => {
    expect(statusAt(schedule, after(100), after(0.5))).toBe("CANCELLED");
  });
});

describe("canCancel (D5)", () => {
  it("allows cancelling before the kitchen starts", () => {
    expect(canCancel("PLACED")).toBe(true);
    expect(canCancel("ACCEPTED")).toBe(true);
  });

  it("refuses once preparing has started", () => {
    expect(canCancel("PREPARING")).toBe(false);
    expect(canCancel("OUT_FOR_DELIVERY")).toBe(false);
    expect(canCancel("DELIVERED")).toBe(false);
    expect(canCancel("CANCELLED")).toBe(false);
  });
});

describe("timeline and countdown", () => {
  it("marks reached stages", () => {
    const steps = timeline(schedule, after(5));
    expect(steps.map((s) => [s.status, s.reached])).toEqual([
      ["PLACED", true],
      ["ACCEPTED", true],
      ["PREPARING", true],
      ["OUT_FOR_DELIVERY", false],
      ["DELIVERED", false],
    ]);
  });

  it("counts down to the promised delivery time and stops at zero", () => {
    expect(minutesUntilDelivery(schedule, after(0))).toBe(27);
    expect(minutesUntilDelivery(schedule, after(20))).toBe(7);
    expect(minutesUntilDelivery(schedule, after(40))).toBe(0);
  });
});
