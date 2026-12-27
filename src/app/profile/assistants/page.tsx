import type { Metadata } from "next";
import Link from "next/link";
import { TokenManager } from "@/components/token-manager";
import { listApiTokens } from "@/core/services/tokens";
import { getDb } from "@/db/client";
import { requirePageUser } from "@/lib/current-user";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Assistants" };

export default async function AssistantsPage() {
  const user = await requirePageUser();
  const tokens = await listApiTokens(getDb(), user.id);
  const mcpUrl = `${env().APP_URL.replace(/\/$/, "")}/mcp`;

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Order from another assistant</h1>
      <p className="mt-1 mb-8 max-w-[60ch] text-muted">
        Order from Claude, Cursor or any MCP app, with the same diet and allergy rules. It needs
        Twiggy&rsquo;s address and a token.{" "}
        <Link href="/guide" className="text-leaf underline underline-offset-4">
          Watch the guide
        </Link>
      </p>
      <TokenManager
        mcpUrl={mcpUrl}
        initial={tokens
          .filter((t) => !t.revokedAt)
          .map((t) => ({
            id: t.id,
            label: t.label,
            created_at: t.createdAt.toISOString(),
            last_used_at: t.lastUsedAt?.toISOString() ?? null,
          }))}
      />
    </>
  );
}
