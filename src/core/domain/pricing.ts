/**
 * The total is the sum of line prices. There are no delivery fees or taxes, so
 * "under ₹300" compares directly against what the user pays.
 */

export interface PricedLine {
  unitPrice: number;
  quantity: number;
}

export const CART_LIMITS = {
  minQuantity: 1,
  maxQuantity: 20,
} as const;

/** Orders strictly above this need a second, explicit confirmation (brief, M5). */
export const HIGH_VALUE_THRESHOLD = 2000;

export function cartTotal(lines: readonly PricedLine[]): number {
  return lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
}

export function isHighValue(total: number): boolean {
  return total > HIGH_VALUE_THRESHOLD;
}

export type PriceWarning =
  | { code: "OVER_BUDGET"; budget: number; total: number }
  | { code: "HIGH_VALUE"; threshold: number; total: number };

/**
 * The profile budget is a soft limit: a warning the agent must raise and the user
 * may accept. The ₹2,000 line is hard and enforced at place_order.
 */
export function priceWarnings(total: number, budget: number | null): PriceWarning[] {
  const warnings: PriceWarning[] = [];
  if (budget !== null && budget > 0 && total > budget) {
    warnings.push({ code: "OVER_BUDGET", budget, total });
  }
  if (isHighValue(total)) {
    warnings.push({ code: "HIGH_VALUE", threshold: HIGH_VALUE_THRESHOLD, total });
  }
  return warnings;
}
