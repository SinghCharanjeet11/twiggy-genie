import type { Metadata } from "next";
import { Suspense } from "react";
import type { GenieMessage } from "@/agent/turn";
import { suggestionsFor } from "@/agent/suggestions";
import { GenieApp } from "@/components/chat/genie-app";
import { latestConversation, recentMessages } from "@/core/repositories/conversations";
import { viewCart } from "@/core/services/cart";
import { loadCustomer } from "@/core/services/context";
import { getUsuals } from "@/core/services/memory";
import { getDb } from "@/db/client";
import { serviceConfig } from "@/lib/config";
import { requirePageUser } from "@/lib/current-user";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Order" };

/** Reopen the last chat for a while; after that, a fresh start with the usual on offer. */
const RESUME_WITHIN_MS = 3 * 60 * 60_000;

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="m-auto animate-pulse text-lg text-muted">
          Setting the table…
        </p>
      }
    >
      <Chat />
    </Suspense>
  );
}

const DIET = {
  veg: "Vegetarian",
  eggetarian: "Vegetarian + egg",
  jain: "Jain",
  nonveg: "All food",
};

async function Chat() {
  const user = await requirePageUser();
  const db = getDb();
  const config = serviceConfig();
  const customer = await loadCustomer(db, user.id);
  const [last, cart, usuals] = await Promise.all([
    latestConversation(db, user.id),
    viewCart(db, customer, config),
    getUsuals(db, customer, config),
  ]);
  const now = config.now();
  const resumed = last && now.getTime() - last.updatedAt.getTime() < RESUME_WITHIN_MS ? last : null;
  const rows = resumed ? await recentMessages(db, resumed.id, 40) : [];

  const { diet, allergens } = customer.constraints;
  const profileLine = [
    DIET[diet],
    ...allergens.map((a) => `no ${a.replace("_", " ")}`),
    customer.budget ? `₹${customer.budget} budget` : "",
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <GenieApp
      name={user.name.split(" ")[0]!}
      profileLine={`${profileLine}. Delivering to ${customer.address.line}.`}
      conversationId={resumed?.id ?? crypto.randomUUID()}
      initialMessages={rows.map((r) => ({
        id: r.id,
        role: r.role as "user" | "assistant",
        parts: r.parts as GenieMessage["parts"],
      }))}
      initialCart={cart}
      suggestions={suggestionsFor(usuals, now)}
      cloudVoice={!!env().SARVAM_API_KEY}
    />
  );
}
