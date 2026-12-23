import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { Wordmark } from "@/components/ui";

export const metadata: Metadata = { title: "Create an account" };

export default function SignupPage() {
  return (
    <main className="mx-auto w-full max-w-lg px-5 py-8 sm:py-14">
      <Link href="/">
        <Wordmark />
      </Link>
      <h1 className="mt-10 mb-6 text-3xl font-bold tracking-tight">Tell Genie what you eat</h1>
      <AuthForm mode="signup" />
    </main>
  );
}
