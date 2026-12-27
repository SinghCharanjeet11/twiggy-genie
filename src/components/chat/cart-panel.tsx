"use client";

import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useState } from "react";
import type { CartView } from "@/core/services/cart";
import { api, inr } from "@/lib/api-client";
import { Button, Notice } from "../ui";

const step =
  "grid size-11 place-items-center rounded-lg transition-colors duration-150 hover:bg-sunken lg:size-9 disabled:cursor-not-allowed disabled:opacity-45";

export function CartPanel({
  cart,
  busy,
  onCart,
  onReview,
}: {
  cart: CartView;
  /** Genie is answering; edits wait so both don't change the cart at once. */
  busy: boolean;
  onCart: (cart: CartView) => void;
  onReview: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const locked = busy || saving;

  async function run(method: "PATCH" | "DELETE", body?: unknown) {
    setSaving(true);
    setError("");
    try {
      onCart((await api<{ cart: CartView }>("/api/cart", { method, body })).cart);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!cart.items.length) {
    return (
      <div className="grid justify-items-center gap-1 py-8 text-center lg:h-full lg:content-center">
        <ShoppingBag aria-hidden className="mb-2 size-10 stroke-[1.25] text-leaf" />
        <h2 className="text-xl font-semibold">Your cart</h2>
        <p className="max-w-[30ch] text-balance text-muted">
          Empty for now. Ask for a dish, a cuisine or a budget and Genie fills it in.
        </p>
      </div>
    );
  }

  const over = cart.warnings.find((w) => w.code === "OVER_BUDGET");
  const blocked = cart.warnings.some((w) => w.code === "ITEM_NOT_ALLOWED");
  const closed = cart.warnings.some((w) => w.code === "RESTAURANT_CLOSED");

  return (
    <div className="grid gap-4">
      <div>
        <h2 className="text-xl font-semibold">Your cart</h2>
        <p className="text-muted">{cart.restaurant?.name}</p>
      </div>
      <ul className="grid gap-4">
        {cart.items.map((i) => (
          <li key={i.dish_id} className="grid gap-1">
            <div className="flex justify-between gap-3">
              <span className="font-medium wrap-anywhere">{i.name}</span>
              <span className="tabular-nums">{inr(i.line_total)}</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="flex items-center rounded-lg border border-line">
                <button
                  type="button"
                  className={step}
                  disabled={locked}
                  aria-label={i.quantity === 1 ? `Remove ${i.name}` : `One less ${i.name}`}
                  onClick={() => run("PATCH", { dish_id: i.dish_id, quantity: i.quantity - 1 })}
                >
                  {i.quantity === 1 ? <Trash2 className="size-4" /> : <Minus className="size-4" />}
                </button>
                <span className="min-w-6 text-center font-medium tabular-nums">{i.quantity}</span>
                <button
                  type="button"
                  className={step}
                  disabled={locked || i.quantity >= 20}
                  aria-label={`One more ${i.name}`}
                  onClick={() => run("PATCH", { dish_id: i.dish_id, quantity: i.quantity + 1 })}
                >
                  <Plus className="size-4" />
                </button>
              </div>
              {!i.allowed_for_you && (
                <span className="ml-2 text-danger">Not safe for your profile</span>
              )}
            </div>
          </li>
        ))}
      </ul>
      <div className="grid gap-1 border-t border-line pt-4">
        <div className="flex justify-between text-lg font-semibold">
          <span>Total</span>
          <span className="tabular-nums" aria-live="polite">
            {inr(cart.total)}
          </span>
        </div>
        <p className="text-muted">About {cart.eta_minutes} minutes</p>
      </div>
      {over?.code === "OVER_BUDGET" && (
        <Notice tone="warning">
          {inr(over.total - over.budget)} over your {inr(over.budget)} budget.
        </Notice>
      )}
      {blocked && <Notice tone="error">Remove the unsafe dish before ordering.</Notice>}
      {closed && <Notice tone="error">This restaurant has stopped taking orders.</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="grid gap-1">
        <Button disabled={locked || blocked || closed} onClick={onReview}>
          Review order
        </Button>
        <Button kind="quiet" disabled={locked} onClick={() => run("DELETE")}>
          Clear cart
        </Button>
      </div>
    </div>
  );
}
