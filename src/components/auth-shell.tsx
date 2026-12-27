import Link from "next/link";
import type { ReactNode } from "react";
import { Diner } from "./diner";
import { Wordmark } from "./ui";

/** Sign up and log in. Wide screens keep the landing page's diner beside the form. */
export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh w-full lg:grid-cols-[1fr_minmax(0,42%)]">
      <main className="mx-auto w-full max-w-lg px-5 py-8 sm:py-14">
        <Link href="/" className="inline-block">
          <Wordmark />
        </Link>
        <h1 className="mt-10 mb-6 text-3xl font-bold tracking-tight">{title}</h1>
        {children}
      </main>
      <div className="hidden bg-field lg:block">
        <div className="sticky top-0 flex h-dvh items-center overflow-hidden">
          <Diner className="mx-auto w-[82%] max-w-[34rem]" sizes="(min-width: 1024px) 36vw, 1px" />
        </div>
      </div>
    </div>
  );
}
