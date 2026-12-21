import { DomainError } from "../errors";
import { HIGH_VALUE_THRESHOLD } from "./pricing";

/**
 * The confirmation id rule, as a pure function.
 *
 * preview_order stores a single-use record tied to one user and one exact cart
 * version. place_order calls this before anything is written. A prompt can be
 * ignored or injected over; a row that has to match the cart the user saw can't.
 * External MCP clients never see our prompt, so this check is the only guarantee
 * that holds for them.
 */

export const PREVIEW_TTL_MINUTES = 10;

export interface StoredPreview {
  id: string;
  userId: string;
  cartVersion: number;
  total: number;
  highValue: boolean;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface PlaceAttempt {
  userId: string;
  currentCartVersion: number;
  confirmHighValue: boolean;
  now: Date;
}

export function previewExpiry(createdAt: Date): Date {
  return new Date(createdAt.getTime() + PREVIEW_TTL_MINUTES * 60_000);
}

/** Throws the first failing rule; returns nothing when the order may be placed. */
export function assertPreviewUsable(preview: StoredPreview | null, attempt: PlaceAttempt): void {
  // Another user's preview is reported as missing, so ids can't be probed across accounts.
  if (!preview || preview.userId !== attempt.userId) {
    throw new DomainError(
      "CONFIRMATION_NOT_FOUND",
      "No order preview matches that confirmation id.",
      {
        hint: "Call preview_order, show the user the preview, and use the confirmation_id it returns.",
      },
    );
  }

  if (preview.usedAt) {
    throw new DomainError(
      "CONFIRMATION_ALREADY_USED",
      "This confirmation id has already been used.",
      {
        hint: "Each preview places at most one order. Call preview_order again for a new order.",
      },
    );
  }

  if (attempt.now.getTime() >= preview.expiresAt.getTime()) {
    throw new DomainError("CONFIRMATION_EXPIRED", "This confirmation id has expired.", {
      hint: `Previews last ${PREVIEW_TTL_MINUTES} minutes. Call preview_order again and re-confirm with the user.`,
      details: { expired_at: preview.expiresAt.toISOString() },
    });
  }

  if (preview.cartVersion !== attempt.currentCartVersion) {
    throw new DomainError(
      "CART_CHANGED_SINCE_PREVIEW",
      "The cart changed after this preview was created.",
      { hint: "Call preview_order again so the user confirms the cart as it is now." },
    );
  }

  if (preview.highValue && !attempt.confirmHighValue) {
    throw new DomainError(
      "HIGH_VALUE_CONFIRMATION_REQUIRED",
      `This order is ₹${preview.total}, above ₹${HIGH_VALUE_THRESHOLD.toLocaleString("en-IN")}, and needs a second confirmation.`,
      {
        hint: "Ask the user to confirm the amount again, then call place_order with confirm_high_value: true.",
        details: { total: preview.total },
      },
    );
  }
}
