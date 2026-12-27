"use client";

import { useEffect, useState } from "react";
import type { OrderView, PreviewView } from "@/core/services/orders";
import { api, inr } from "@/lib/api-client";
import { Button, Notice } from "../ui";

function Lines({ items }: { items: PreviewView["items"] }) {
  return (
    <ul className="grid gap-1">
      {items.map((i) => (
        <li key={i.dish_id} className="flex justify-between gap-4">
          <span>
            {i.quantity} × {i.name}
          </span>
          <span className="tabular-nums">{inr(i.line_total)}</span>
        </li>
      ))}
    </ul>
  );
}

const card = "grid gap-3 rounded-xl border border-line bg-surface p-4";

export function PreviewCard({ preview }: { preview: PreviewView }) {
  const over = preview.warnings.find((w) => w.code === "OVER_BUDGET");
  return (
    <section aria-label="Order preview" className={card}>
      <h2 className="text-lg font-semibold">{preview.restaurant.name}</h2>
      <Lines items={preview.items} />
      <div className="flex justify-between border-t border-line pt-3 text-lg font-semibold">
        <span>Total</span>
        <span className="tabular-nums">{inr(preview.total)}</span>
      </div>
      <p className="text-muted">
        About {preview.eta_minutes} minutes to {preview.delivery_address.line}
      </p>
      {over?.code === "OVER_BUDGET" && (
        <Notice tone="warning">
          {inr(over.total - over.budget)} over your {inr(over.budget)} budget.
        </Notice>
      )}
    </section>
  );
}

export function ConfirmButtons({
  total,
  second,
  disabled,
  onAnswer,
}: {
  total: number;
  second: boolean;
  disabled: boolean;
  onAnswer: (text: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button disabled={disabled} onClick={() => onAnswer("Yes, place the order")}>
        {second ? `Yes, order for ${inr(total)}` : `Place order, ${inr(total)}`}
      </Button>
      <Button kind="secondary" disabled={disabled} onClick={() => onAnswer("Not now")}>
        Not now
      </Button>
    </div>
  );
}

const STEPS = {
  PLACED: "Order placed",
  ACCEPTED: "Restaurant accepted",
  PREPARING: "Being cooked",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
} as const;

const isFinal = (o: OrderView) => o.status === "DELIVERED" || o.status === "CANCELLED";

/** The latest card for an order follows it over SSE; earlier cards stay as they were. */
export function OrderCard({ initial, live }: { initial: OrderView; live: boolean }) {
  const [order, setOrder] = useState(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { order_id: id } = initial;
  const following = live && !isFinal(order);

  useEffect(() => {
    if (!following) return;
    const events = new EventSource(`/api/orders/${id}/events`);
    events.addEventListener("order", (e) => setOrder(JSON.parse((e as MessageEvent).data)));
    return () => events.close();
  }, [id, following]);

  async function cancel() {
    setBusy(true);
    setError("");
    try {
      setOrder((await api<{ order: OrderView }>(`/api/orders/${id}`, { method: "DELETE" })).order);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const heading =
    order.status === "CANCELLED"
      ? "Order cancelled"
      : order.status === "DELIVERED"
        ? "Delivered. Enjoy!"
        : `Arriving in about ${order.eta_minutes_remaining} min`;

  return (
    <section aria-label={`Order from ${order.restaurant.name}`} className={card}>
      <div>
        <h2 className="text-lg font-semibold" aria-live={live ? "polite" : undefined}>
          {heading}
        </h2>
        <p className="text-muted">{order.restaurant.name}</p>
      </div>
      {order.status !== "CANCELLED" && (
        <ol className="grid gap-1.5">
          {order.timeline.map((s) => {
            const current = s.status === order.status;
            return (
              <li
                key={s.status}
                aria-current={current ? "step" : undefined}
                className={`relative flex items-center gap-2.5 transition-colors not-last:before:absolute not-last:before:top-1/2 not-last:before:left-[4px] not-last:before:h-[calc(100%+0.375rem)] not-last:before:w-0.5 not-last:before:bg-line duration-200 ${s.reached ? "text-ink" : "text-muted"} ${current ? "font-semibold" : ""}`}
              >
                <span
                  aria-hidden
                  className={`relative size-2.5 rounded-full border-2 transition-colors duration-200 ${s.reached ? "border-leaf bg-leaf" : "border-muted bg-surface"}`}
                />
                {STEPS[s.status]}
                {s.reached && (
                  <time dateTime={s.at} className="ml-auto text-muted tabular-nums">
                    {new Date(s.at).toLocaleTimeString("en-IN", {
                      hour: "numeric",
                      minute: "2-digit",
                      timeZone: "Asia/Kolkata",
                    })}
                  </time>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <div className="border-t border-line pt-3">
        <Lines items={order.items} />
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {live && order.can_cancel && (
        <Button kind="danger" className="-ml-4 justify-self-start" disabled={busy} onClick={cancel}>
          {busy ? "Cancelling…" : "Cancel order"}
        </Button>
      )}
    </section>
  );
}
