import { describe, expect, it } from "vitest";
import {
  acceptsOrders,
  formatOpenHours,
  parseOpenHours,
  withinOpeningHours,
} from "@/core/domain/availability";
import { cartTotal, isHighValue, priceWarnings } from "@/core/domain/pricing";

describe("pricing", () => {
  it("sums price × quantity", () => {
    expect(
      cartTotal([
        { unitPrice: 286, quantity: 2 },
        { unitPrice: 92, quantity: 1 },
      ]),
    ).toBe(664);
  });

  it("treats exactly ₹2,000 as fine and anything above as high value", () => {
    expect(isHighValue(2000)).toBe(false);
    expect(isHighValue(2001)).toBe(true);
  });

  it("warns softly over the profile budget and separately above ₹2,000", () => {
    expect(priceWarnings(450, 500)).toEqual([]);
    expect(priceWarnings(640, 500)).toEqual([{ code: "OVER_BUDGET", budget: 500, total: 640 }]);
    expect(priceWarnings(2500, 400).map((w) => w.code)).toEqual(["OVER_BUDGET", "HIGH_VALUE"]);
    expect(priceWarnings(2500, null).map((w) => w.code)).toEqual(["HIGH_VALUE"]);
  });
});

describe("availability (D1: only is_open blocks orders)", () => {
  const lateNight = new Date("2026-12-23T21:30:00.000Z"); // 3:00 AM IST

  it("blocks a restaurant marked closed", () => {
    expect(acceptsOrders({ isOpen: false, openHours: "10:00-23:00" })).toBe(false);
  });

  it("does not enforce hours by default, even at 3 AM IST", () => {
    expect(acceptsOrders({ isOpen: true, openHours: "10:00-23:00" }, { now: lateNight })).toBe(
      true,
    );
  });

  it("enforces hours only when asked", () => {
    expect(
      acceptsOrders(
        { isOpen: true, openHours: "10:00-23:00" },
        { now: lateNight, enforceHours: true },
      ),
    ).toBe(false);
  });

  it("handles windows that cross midnight", () => {
    const istAt = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 23, h, m) - 330 * 60_000);
    expect(withinOpeningHours("18:00-02:00", istAt(23, 30))).toBe(true);
    expect(withinOpeningHours("18:00-02:00", istAt(1, 59))).toBe(true);
    expect(withinOpeningHours("18:00-02:00", istAt(2, 0))).toBe(false);
    expect(withinOpeningHours("18:00-02:00", istAt(12, 0))).toBe(false);
  });

  it("parses and formats the dataset's two formats", () => {
    expect(parseOpenHours("10:00-23:00")).toEqual({ opensAtMinute: 600, closesAtMinute: 1380 });
    expect(formatOpenHours("10:00-23:00")).toBe("10 AM to 11 PM");
    expect(formatOpenHours("18:00-02:00")).toBe("6 PM to 2 AM");
    expect(parseOpenHours("sometimes")).toBeNull();
  });
});
