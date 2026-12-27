import type { GenieMessage } from "@/agent/turn";
import type { GenieToolOutput } from "@/agent/tools";
import type { CartView } from "@/core/services/cart";
import type { SearchResult } from "@/core/services/catalog";
import type { OrderView, PreviewView } from "@/core/services/orders";
import { dishInLine, optionsFrom, saysMore } from "@/lib/dish-lines";
import { DishRow } from "./dish-row";
import { ConfirmButtons, OrderCard, PreviewCard } from "./order-cards";
import { RichText } from "./rich-text";
import { ToolTrace, type TraceCall } from "./tool-trace";

export function textOf(message: GenieMessage): string {
  return message.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n\n");
}

function callsOf(message: GenieMessage): TraceCall[] {
  return message.parts.flatMap((p) => {
    if (!p.type.startsWith("tool-")) return [];
    const part = p as unknown as {
      type: string;
      toolCallId: string;
      state: string;
      input?: Record<string, unknown>;
      output?: GenieToolOutput;
    };
    return [
      {
        id: part.toolCallId,
        name: part.type.slice("tool-".length),
        input: part.input ?? {},
        output: part.state === "output-available" ? part.output : undefined,
      },
    ];
  });
}

const succeeded = (c: TraceCall, ...names: string[]) => names.includes(c.name) && c.output?.ok;
const dataOf = <T,>(c: TraceCall) => (c.output as { data: T }).data;

export function MessageList({
  messages,
  busy,
  cart,
  onCart,
  onAnswer,
}: {
  messages: GenieMessage[];
  busy: boolean;
  cart: CartView;
  onCart: (cart: CartView) => void;
  onAnswer: (text: string) => void;
}) {
  // Only the newest card of each order is live, so one order never opens two streams.
  const newestCard = new Map<string, string>();
  for (const m of messages)
    for (const c of callsOf(m))
      if (succeeded(c, "place_order", "track_order", "cancel_order"))
        newestCard.set(dataOf<OrderView>(c).order_id, c.id);

  // Genie may name a dish it found a few messages ago, so earlier results count too.
  const options = messages.flatMap((m) =>
    callsOf(m).flatMap((c) =>
      succeeded(c, "search_restaurants") ? optionsFrom(dataOf<SearchResult>(c).results) : [],
    ),
  );
  const dishRow = (line: string, key: number) => {
    const dish = dishInLine(line, options);
    return (
      dish && (
        <DishRow
          key={key}
          dish={dish}
          note={saysMore(line, dish) ? line.replaceAll("**", "") : undefined}
          quantity={cart.items.find((i) => i.dish_id === dish.id)?.quantity ?? 0}
          disabled={busy}
          onCart={onCart}
        />
      )
    );
  };

  return (
    <ol className="grid gap-6">
      {messages.map((m, index) => {
        const isLast = index === messages.length - 1;
        const text = textOf(m);
        if (m.role === "user") {
          return (
            <li
              key={m.id}
              className="max-w-[85%] justify-self-end rounded-2xl rounded-br-sm bg-leaf px-4 py-2.5 wrap-anywhere whitespace-pre-line text-on-leaf"
            >
              {text}
            </li>
          );
        }
        const calls = callsOf(m);
        const preview = calls.findLast((c) => succeeded(c, "preview_order"));
        const order = calls.findLast((c) =>
          succeeded(c, "place_order", "track_order", "cancel_order"),
        );
        const confirm = m.parts.find((p) => p.type === "data-confirm")?.data;
        const live = isLast && busy;
        return (
          <li key={m.id} className="grid max-w-[38rem] gap-3">
            <ToolTrace calls={calls} live={live} />
            {text && <RichText text={text} item={dishRow} />}
            {live && !text && !calls.length && <Thinking />}
            {preview && <PreviewCard preview={dataOf<PreviewView>(preview)} />}
            {order && (
              <OrderCard
                initial={dataOf<OrderView>(order)}
                live={newestCard.get(dataOf<OrderView>(order).order_id) === order.id}
              />
            )}
            {isLast &&
              !busy &&
              confirm &&
              (confirm.cart_version === cart.version ? (
                <div className="grid gap-2">
                  {!preview && !confirm.second && cart.restaurant && (
                    <p className="text-muted">
                      Your order from {cart.restaurant.name} is still waiting for your yes.
                    </p>
                  )}
                  <ConfirmButtons
                    total={confirm.total}
                    second={confirm.second}
                    disabled={busy}
                    onAnswer={onAnswer}
                  />
                </div>
              ) : (
                <p className="text-muted">
                  Your cart changed since this preview. Use “Review order” to see the new total.
                </p>
              ))}
          </li>
        );
      })}
      {busy && messages.at(-1)?.role === "user" && (
        <li>
          <Thinking />
        </li>
      )}
    </ol>
  );
}

function Thinking() {
  return (
    <p role="status" className="animate-pulse text-muted">
      Looking into it…
    </p>
  );
}
