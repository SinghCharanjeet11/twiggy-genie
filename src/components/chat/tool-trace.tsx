import { Check, ChevronRight, LoaderCircle, ShieldAlert } from "lucide-react";
import type { GenieToolOutput } from "@/agent/tools";

export interface TraceCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
  output?: GenieToolOutput;
}

const LABELS: Record<string, string> = {
  get_profile: "Checked your profile",
  search_restaurants: "Searched restaurants",
  get_menu: "Read the menu",
  add_to_cart: "Added to cart",
  update_cart_item: "Changed the cart",
  clear_cart: "Cleared the cart",
  view_cart: "Looked at your cart",
  preview_order: "Prepared a preview",
  place_order: "Placed the order",
  track_order: "Tracked the order",
  cancel_order: "Cancelled the order",
};

const HIDDEN = new Set(["limit", "offset", "confirmation_id", "confirm_high_value"]);

function describeInput(input: Record<string, unknown>) {
  return Object.entries(input ?? {})
    .filter(([k, v]) => !HIDDEN.has(k) && v !== undefined && v !== "")
    .map(([k, v]) => `${k.replaceAll("_", " ")}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
    .join(" · ");
}

function describeResult(call: TraceCall): string {
  if (!call.output) return "Working…";
  if (!call.output.ok) return `Refused: ${call.output.error.message}`;
  const d = call.output.data as Record<string, never> & {
    total?: number;
    item_count?: number;
    status?: string;
    hidden_for_your_safety?: { count: number };
  };
  if (call.name === "search_restaurants") {
    const hidden = d.hidden_for_your_safety?.count ?? 0;
    return `${d.total} restaurant${d.total === 1 ? "" : "s"} matched${hidden ? `, ${hidden} unsafe dishes hidden` : ""}`;
  }
  if (d.item_count !== undefined) return `${d.item_count} in cart, ₹${d.total}`;
  if (d.total !== undefined && call.name.endsWith("_order")) return `₹${d.total}`;
  return "";
}

/** What Genie actually did, one line per tool call. Open while it works, tucked away after. */
export function ToolTrace({ calls, live }: { calls: TraceCall[]; live: boolean }) {
  if (!calls.length) return null;
  return (
    <details className="group text-muted" open={live || undefined}>
      <summary className="flex min-h-8 w-fit list-none items-center gap-1.5 rounded-md hover:text-ink [&::-webkit-details-marker]:hidden">
        <ChevronRight
          className="size-4 transition-transform duration-150 group-open:rotate-90"
          aria-hidden
        />
        {live ? "Working on it…" : `${calls.length} step${calls.length === 1 ? "" : "s"}`}
      </summary>
      <ol className="mt-1 grid gap-2 pl-5.5">
        {calls.map((c) => {
          const Icon = !c.output ? LoaderCircle : c.output.ok ? Check : ShieldAlert;
          const input = describeInput(c.input);
          return (
            <li key={c.id} className="grid grid-cols-[auto_1fr] gap-x-2">
              <Icon
                className={`mt-0.5 size-4 ${!c.output ? "animate-spin" : c.output.ok ? "text-leaf" : "text-amber-ink"}`}
                aria-hidden
              />
              <div className="min-w-0">
                <span className="font-medium text-ink">
                  {c.output && !c.output.ok ? `Tried ${c.name}` : (LABELS[c.name] ?? c.name)}
                </span>
                {input && <span className="wrap-anywhere"> {input}</span>}
                <div className="wrap-anywhere">{describeResult(c)}</div>
              </div>
            </li>
          );
        })}
      </ol>
    </details>
  );
}
