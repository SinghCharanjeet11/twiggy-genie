import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { Wordmark } from "@/components/ui";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <main className="mx-auto w-full max-w-lg px-5 py-8 sm:py-14">
      <Link href="/">
        <Wordmark />
      </Link>
      <h1 className="mt-10 mb-6 text-3xl font-bold tracking-tight">Welcome back</h1>
      <AuthForm mode="login" />
    </main>
  );
}
