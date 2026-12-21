import type { GeoPoint } from "./types";

/**
 * Delivery ETA = prep time + travel time (dataset README). Travel is straight-line
 * distance at an average city riding speed plus a fixed pickup allowance. The two
 * constants are the only tuning knobs; they live here so tests and docs agree.
 */
export const ETA_CONFIG = {
  averageSpeedKmph: 25,
  pickupMinutes: 3,
} as const;

const EARTH_RADIUS_KM = 6371;

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function travelMinutes(from: GeoPoint, to: GeoPoint): number {
  const km = haversineKm(from, to);
  return Math.ceil((km / ETA_CONFIG.averageSpeedKmph) * 60) + ETA_CONFIG.pickupMinutes;
}

export interface DeliveryEstimate {
  distanceKm: number;
  prepMinutes: number;
  travelMinutes: number;
  etaMinutes: number;
}

/** A cart is ready when its slowest dish is ready, so prep is the max, not the sum. */
export function estimateDelivery(
  restaurant: GeoPoint,
  address: GeoPoint,
  prepMinutesOfItems: readonly number[],
): DeliveryEstimate {
  const prepMinutes = prepMinutesOfItems.length ? Math.max(...prepMinutesOfItems) : 0;
  const travel = travelMinutes(restaurant, address);
  return {
    distanceKm: Math.round(haversineKm(restaurant, address) * 10) / 10,
    prepMinutes,
    travelMinutes: travel,
    etaMinutes: prepMinutes + travel,
  };
}

export function median(values: readonly number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}
