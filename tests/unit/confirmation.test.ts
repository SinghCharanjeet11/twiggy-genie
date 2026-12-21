import { describe, expect, it } from "vitest";
import { assertPreviewUsable, previewExpiry, type StoredPreview } from "@/core/domain/confirmation";
import { DomainError, type ErrorCode } from "@/core/errors";

const created = new Date("2026-12-23T12:00:00.000Z");

const preview = (overrides: Partial<StoredPreview> = {}): StoredPreview => ({
  id: "cnf_test",
  userId: "user-a",
  cartVersion: 4,
  total: 460,
  highValue: false,
  expiresAt: previewExpiry(created),
  usedAt: null,
  ...overrides,
});

const attempt = {
  userId: "user-a",
  currentCartVersion: 4,
  confirmHighValue: false,
  now: new Date("2026-12-23T12:03:00.000Z"),
};

function codeOf(fn: () => void): ErrorCode | null {
  try {
    fn();
    return null;
  } catch (err) {
    if (err instanceof DomainError) return err.code;
    throw err;
  }
}

describe("assertPreviewUsable", () => {
  it("passes for a fresh, unused preview of the current cart", () => {
    expect(codeOf(() => assertPreviewUsable(preview(), attempt))).toBeNull();
  });

  it("rejects a missing preview", () => {
    expect(codeOf(() => assertPreviewUsable(null, attempt))).toBe("CONFIRMATION_NOT_FOUND");
  });

  it("reports another user's preview as not found", () => {
    expect(codeOf(() => assertPreviewUsable(preview({ userId: "user-b" }), attempt))).toBe(
      "CONFIRMATION_NOT_FOUND",
    );
  });

  it("is single use", () => {
    expect(codeOf(() => assertPreviewUsable(preview({ usedAt: created }), attempt))).toBe(
      "CONFIRMATION_ALREADY_USED",
    );
  });

  it("expires after 10 minutes", () => {
    const at = (iso: string) => ({ ...attempt, now: new Date(iso) });
    expect(codeOf(() => assertPreviewUsable(preview(), at("2026-12-23T12:09:59.000Z")))).toBeNull();
    expect(codeOf(() => assertPreviewUsable(preview(), at("2026-12-23T12:10:00.000Z")))).toBe(
      "CONFIRMATION_EXPIRED",
    );
  });

  it("rejects when the cart changed after the preview", () => {
    expect(
      codeOf(() => assertPreviewUsable(preview(), { ...attempt, currentCartVersion: 5 })),
    ).toBe("CART_CHANGED_SINCE_PREVIEW");
  });

  it("needs the extra flag above ₹2,000", () => {
    const big = preview({ total: 2500, highValue: true });
    expect(codeOf(() => assertPreviewUsable(big, attempt))).toBe(
      "HIGH_VALUE_CONFIRMATION_REQUIRED",
    );
    expect(
      codeOf(() => assertPreviewUsable(big, { ...attempt, confirmHighValue: true })),
    ).toBeNull();
  });

  it("gives the caller a hint it can act on", () => {
    try {
      assertPreviewUsable(null, attempt);
    } catch (err) {
      expect((err as DomainError).hint).toMatch(/preview_order/);
    }
  });
});
