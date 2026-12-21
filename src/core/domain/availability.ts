import type { Restaurant } from "./types";

/**
 * D1: only `is_open` decides whether a restaurant takes orders. Opening hours are
 * displayed but not enforced by default, because enforcing them would close 108
 * of 120 restaurants to anyone testing after 11 PM IST. `enforceHours` exists so
 * the rule can be switched on later without touching callers.
 */

const IST_OFFSET_MINUTES = 5 * 60 + 30;

export interface OpeningWindow {
  opensAtMinute: number;
  closesAtMinute: number;
}

/** "10:00-23:00" → { 600, 1380 }. "18:00-02:00" crosses midnight: closesAt < opensAt. */
export function parseOpenHours(value: string): OpeningWindow | null {
  const match = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [, oh, om, ch, cm] = match.map(Number) as [number, number, number, number, number];
  if (oh > 24 || ch > 24 || om > 59 || cm > 59) return null;
  return { opensAtMinute: oh * 60 + om, closesAtMinute: ch * 60 + cm };
}

export function minuteOfDayIST(now: Date): number {
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  return (utcMinutes + IST_OFFSET_MINUTES) % (24 * 60);
}

export function withinOpeningHours(openHours: string, now: Date): boolean {
  const window = parseOpenHours(openHours);
  if (!window) return true; // unparseable hours never block an order on their own
  const minute = minuteOfDayIST(now);
  const { opensAtMinute: open, closesAtMinute: close } = window;
  return open <= close ? minute >= open && minute < close : minute >= open || minute < close;
}

export interface AvailabilityOptions {
  enforceHours?: boolean;
  now?: Date;
}

export function acceptsOrders(
  restaurant: Pick<Restaurant, "isOpen" | "openHours">,
  { enforceHours = false, now = new Date() }: AvailabilityOptions = {},
): boolean {
  if (!restaurant.isOpen) return false;
  return enforceHours ? withinOpeningHours(restaurant.openHours, now) : true;
}

/** "18:00-02:00" → "6 PM to 2 AM" for display. */
export function formatOpenHours(value: string): string {
  const window = parseOpenHours(value);
  if (!window) return value;
  const fmt = (minute: number) => {
    const h24 = Math.floor(minute / 60) % 24;
    const m = minute % 60;
    const suffix = h24 < 12 ? "AM" : "PM";
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return m ? `${h12}:${String(m).padStart(2, "0")} ${suffix}` : `${h12} ${suffix}`;
  };
  return `${fmt(window.opensAtMinute)} to ${fmt(window.closesAtMinute)}`;
}
