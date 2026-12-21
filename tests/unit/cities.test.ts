import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CITY_CENTRES, normaliseCity } from "@/core/domain/cities";
import { CITIES } from "@/core/domain/types";

const restaurants: Array<{ city: string; lat: number; lng: number }> = JSON.parse(
  readFileSync(join(process.cwd(), "data/twiggy_genie_v1/restaurants.json"), "utf8"),
);

describe("CITY_CENTRES", () => {
  it.each(CITIES)("%s matches the mean of its restaurants' coordinates", (city) => {
    const rs = restaurants.filter((r) => r.city === city);
    const lat = rs.reduce((s, r) => s + r.lat, 0) / rs.length;
    const lng = rs.reduce((s, r) => s + r.lng, 0) / rs.length;
    expect(CITY_CENTRES[city].lat).toBeCloseTo(lat, 3);
    expect(CITY_CENTRES[city].lng).toBeCloseTo(lng, 3);
  });
});

describe("normaliseCity", () => {
  it("accepts canonical names in any case and the old names", () => {
    expect(normaliseCity("pune")).toBe("Pune");
    expect(normaliseCity(" Bangalore ")).toBe("Bengaluru");
    expect(normaliseCity("Bombay")).toBe("Mumbai");
    expect(normaliseCity("Kolkata")).toBeNull();
  });
});
