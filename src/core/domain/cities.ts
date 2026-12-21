import { CITIES, type City, type GeoPoint } from "./types";

/**
 * Default delivery point per city: the mean of that city's restaurant coordinates
 * in the dataset (a test recomputes and checks these). Users created through
 * /api/eval/token only give a city, so this becomes their address.
 */
export const CITY_CENTRES: Record<City, GeoPoint> = {
  Bengaluru: { lat: 12.968, lng: 77.5871 },
  Chennai: { lat: 13.0689, lng: 80.2747 },
  Delhi: { lat: 28.6225, lng: 77.2146 },
  Hyderabad: { lat: 17.3892, lng: 78.4804 },
  Mumbai: { lat: 19.059, lng: 72.8782 },
  Pune: { lat: 18.5116, lng: 73.8745 },
};

/** Case-insensitive, and accepts the old names people still type. */
const ALIASES: Record<string, City> = {
  bangalore: "Bengaluru",
  bombay: "Mumbai",
  madras: "Chennai",
  "new delhi": "Delhi",
  poona: "Pune",
};

export function normaliseCity(input: string): City | null {
  const key = input.trim().toLowerCase();
  const direct = CITIES.find((c) => c.toLowerCase() === key);
  return direct ?? ALIASES[key] ?? null;
}
