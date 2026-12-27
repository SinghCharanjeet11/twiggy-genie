import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ProfileNav } from "@/components/profile-nav";
import { buttonClass, Wordmark } from "@/components/ui";

export default function ProfileLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-5xl px-5 pt-3 pb-16">
      <header className="flex items-center justify-between gap-3">
        <Link href="/chat">
          <Wordmark />
        </Link>
        <Link href="/chat" className={buttonClass("secondary")}>
          Back to Genie
        </Link>
      </header>
      <div className="mt-6 grid grid-cols-1 gap-8 md:mt-10 md:grid-cols-[12rem_minmax(0,1fr)] md:gap-14">
        <ProfileNav />
        <main className="max-w-2xl">
          <Suspense
            fallback={
              <p role="status" className="animate-pulse text-muted">
                Loading…
              </p>
            }
          >
            {children}
          </Suspense>
        </main>
      </div>
    </div>
  );
}
