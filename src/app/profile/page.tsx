import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LogOutButton, ProfileForm } from "@/components/profile-form";
import { TokenManager } from "@/components/token-manager";
import { buttonClass, Wordmark } from "@/components/ui";
import type { Allergen, Diet } from "@/core/domain/types";
import { getProfile } from "@/core/repositories/users";
import { listApiTokens } from "@/core/services/tokens";
import { getDb } from "@/db/client";
import { requirePageUser } from "@/lib/current-user";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-5 pt-3 pb-16">
      <div className="flex items-center justify-between">
        <Link href="/chat">
          <Wordmark />
        </Link>
        <LogOutButton />
      </div>
      <Suspense
        fallback={
          <p role="status" className="mt-10 animate-pulse text-muted">
            Loading your profile…
          </p>
        }
      >
        <Profile />
      </Suspense>
    </main>
  );
}

async function Profile() {
  const user = await requirePageUser();
  const db = getDb();
  const [profile, tokens] = await Promise.all([
    getProfile(db, user.id),
    listApiTokens(db, user.id),
  ]);
  if (!profile) return null;
  const mcpUrl = `${env().APP_URL.replace(/\/$/, "")}/mcp`;

  return (
    <>
      <h1 className="mt-8 text-3xl font-bold tracking-tight">Your profile</h1>
      <p className="mt-1 mb-8 text-muted">
        {user.name}, {user.email}
      </p>
      <ProfileForm
        initial={{
          diet: profile.diet as Diet,
          allergens: profile.allergens as Allergen[],
          city: profile.city,
          addressLine: profile.addressLine,
          budget: profile.defaultBudget?.toString() ?? "",
        }}
      />
      <section className="mt-14 border-t border-line pt-8">
        <h2 className="text-2xl font-bold tracking-tight">Order from another assistant</h2>
        <p className="mt-1 mb-5 max-w-[60ch] text-muted">
          Any MCP client can order for you with the same rules. Connect it to{" "}
          <code className="text-ink">{mcpUrl}</code> with a token as the bearer header.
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
      </section>
      <Link href="/chat" className={buttonClass("primary", "mt-12")}>
        Back to Genie
      </Link>
    </>
  );
}
