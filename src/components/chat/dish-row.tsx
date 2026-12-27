"use client";

import { Check, Plus, Star } from "lucide-react";
import { useState } from "react";
import type { CartView } from "@/core/services/cart";
import { api, inr } from "@/lib/api-client";
import type { DishOption } from "@/lib/dish-lines";
import { Button } from "../ui";

const DIET_MARK: Record<string, { label: string; color: string }> = {
  veg: { label: "Vegetarian", color: "text-leaf" },
  egg: { label: "Contains egg", color: "text-amber-ink" },
  nonveg: { label: "Non-vegetarian", color: "text-danger" },
};

/** The square and dot printed on food packets in India. */
function DietMark({ type }: { type: string }) {
  const mark = DIET_MARK[type];
  if (!mark) return null;
  return (
    <svg
      viewBox="0 0 16 16"
      role="img"
      aria-label={mark.label}
      className={`mt-1 size-4 shrink-0 ${mark.color}`}
    >
      <rect x="1" y="1" width="14" height="14" rx="2" fill="none" stroke="currentColor" />
      <circle cx="8" cy="8" r="3.5" fill="currentColor" />
    </svg>
  );
}

/** One dish from Genie's list, ready to add. The server checks it again like any other add. */
export function DishRow({
  dish,
  note,
  quantity,
  disabled,
  onCart,
}: {
  dish: DishOption;
  /** Genie's own line, when it says more than the row does. */
  note?: string;
  /** How many are already in the cart. */
  quantity: number;
  disabled: boolean;
  onCart: (cart: CartView) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");

  async function add() {
    setAdding(true);
    setError("");
    try {
      const body = { dish_id: dish.id, quantity: 1 };
      onCart((await api<{ cart: CartView }>("/api/cart", { method: "POST", body })).cart);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAdding(false);
    }
  }

  return (
    <li className="p-3 sm:px-4">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 gap-2.5">
          <DietMark type={dish.vegType} />
          <div className="min-w-0">
            <p className="font-semibold wrap-anywhere">{dish.name}</p>
            <p className="text-base text-muted wrap-anywhere">{dish.restaurant}</p>
            <p className="flex flex-wrap items-center gap-x-3 text-base tabular-nums">
              <span className="font-medium">{inr(dish.price)}</span>
              <span className="text-muted">{dish.eta} min</span>
              <span className="inline-flex items-center gap-1 text-muted">
                <Star aria-hidden className="size-3.5 fill-current" />
                <span className="sr-only">Rated</span>
                {dish.rating.toFixed(1)}
              </span>
            </p>
          </div>
        </div>
        {quantity > 0 ? (
          <span className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-base font-medium text-leaf">
            <Check aria-hidden className="size-4" />
            {quantity} in cart
          </span>
        ) : (
          <Button
            kind="secondary"
            className="shrink-0 text-base text-leaf"
            disabled={disabled || adding}
            aria-label={`Add ${dish.name} from ${dish.restaurant}, ${inr(dish.price)}`}
            onClick={add}
          >
            <Plus aria-hidden className="size-4" />
            {adding ? "Adding…" : "Add"}
          </Button>
        )}
      </div>
      {note && <p className="mt-1.5 pl-6.5 text-base text-muted">{note}</p>}
      {error && (
        <p role="alert" className="mt-1.5 pl-6.5 text-base text-danger">
          {error}
        </p>
      )}
    </li>
  );
}
