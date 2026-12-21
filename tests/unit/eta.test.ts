import { describe, expect, it } from "vitest";
import { estimateDelivery, haversineKm, median, travelMinutes } from "@/core/domain/eta";

describe("haversineKm", () => {
  it("matches the known Delhi to Mumbai great-circle distance (~1,150 km)", () => {
    const delhi = { lat: 28.6139, lng: 77.209 };
    const mumbai = { lat: 19.076, lng: 72.8777 };
    expect(haversineKm(delhi, mumbai)).toBeGreaterThan(1140);
    expect(haversineKm(delhi, mumbai)).toBeLessThan(1160);
  });

  it("is zero for the same point", () => {
    expect(haversineKm({ lat: 12.97, lng: 77.59 }, { lat: 12.97, lng: 77.59 })).toBe(0);
  });
});

describe("travelMinutes", () => {
  it("is just the pickup allowance for zero distance", () => {
    expect(travelMinutes({ lat: 12.97, lng: 77.59 }, { lat: 12.97, lng: 77.59 })).toBe(3);
  });

  it("covers ~10 km in 25 min of riding plus 3 min pickup", () => {
    // 0.09° of latitude ≈ 10.0 km → 24.02 min at 25 km/h → ceil 25, + 3 pickup
    expect(travelMinutes({ lat: 12.9, lng: 77.6 }, { lat: 12.99, lng: 77.6 })).toBe(28);
  });
});

describe("estimateDelivery", () => {
  it("uses the slowest dish, not the sum of prep times", () => {
    const here = { lat: 12.97, lng: 77.59 };
    const estimate = estimateDelivery(here, here, [10, 25, 18]);
    expect(estimate.prepMinutes).toBe(25);
    expect(estimate.etaMinutes).toBe(28);
  });
});

describe("median", () => {
  it("handles odd, even and empty lists", () => {
    expect(median([30, 10, 20])).toBe(20);
    expect(median([10, 20, 25, 30])).toBe(23);
    expect(median([])).toBe(0);
  });
});
