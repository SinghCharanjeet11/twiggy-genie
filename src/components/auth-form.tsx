"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { DEMO_EMAILS } from "@/core/domain/demo";
import { api } from "@/lib/api-client";
import { peekCraving } from "@/lib/craving";
import { PasswordField } from "./password-field";
import { ProfileFields, toProfileBody, type ProfileValues } from "./profile-fields";
import { Button, Field, Notice } from "./ui";

/** Published in the README too: shared accounts for anyone trying the app. */
const DEMO_PASSWORD = "twiggy-demo-2026";
const DEMOS = [
  { email: DEMO_EMAILS.asha, label: "Asha: vegetarian, no peanuts, Bengaluru" },
  { email: DEMO_EMAILS.kabir, label: "Kabir: eats everything, no shellfish, Mumbai" },
];

const never = () => () => undefined;

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const [profile, setProfile] = useState<ProfileValues>({
    diet: "",
    allergens: [],
    city: "",
    addressLine: "",
    budget: "",
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";
  const craving = useSyncExternalStore(never, peekCraving, () => "");
  // Until the scripts have loaded, a press would only reload the page.
  const ready = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

  async function submit(credentials: { name?: string; email: string; password: string }) {
    setBusy(true);
    setError("");
    try {
      await api(`/api/auth/${mode}`, {
        method: "POST",
        body: signup ? { ...credentials, profile: toProfileBody(profile) } : credentials,
      });
      // A full load, so nothing rendered for the previous visitor is reused.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full load on purpose
      window.location.assign("/chat");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  // Read from the form, not from state, so text typed before the scripts loaded isn't lost.
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const typed = new FormData(e.currentTarget);
    const text = (field: string) => String(typed.get(field) ?? "");
    void submit({
      ...(signup && { name: text("name") }),
      email: text("email"),
      password: text("password"),
    });
  };

  return (
    <form onSubmit={onSubmit} className="grid gap-5">
      {craving && (
        <Notice tone="ok">
          Your message is waiting: &ldquo;{craving}&rdquo;. {signup ? "Sign up" : "Log in"} and
          it&rsquo;s ready to send.
        </Notice>
      )}
      {signup && <h2 className="text-xl font-semibold">Your account</h2>}
      {signup && <Field label="Name" name="name" required autoComplete="name" maxLength={80} />}
      <Field label="Email" name="email" type="email" required autoComplete="email" />
      <PasswordField
        label="Password"
        name="password"
        required
        minLength={signup ? 8 : 1}
        maxLength={128}
        autoComplete={signup ? "new-password" : "current-password"}
        hint={signup ? "At least 8 characters." : undefined}
      />
      {signup && (
        <>
          <h2 className="mt-3 border-t border-line pt-7 text-xl font-semibold">Your food</h2>
          <ProfileFields value={profile} onChange={setProfile} />
        </>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" disabled={busy || !ready}>
        {busy ? "One moment…" : signup ? "Create account" : "Log in"}
      </Button>
      {!signup && (
        <div className="grid gap-2 border-t border-line pt-5">
          <p className="font-medium">Just looking? Use a demo account</p>
          {DEMOS.map((d) => (
            <Button
              key={d.email}
              kind="secondary"
              disabled={busy || !ready}
              className="justify-start text-left"
              onClick={() => submit({ email: d.email, password: DEMO_PASSWORD })}
            >
              {d.label}
            </Button>
          ))}
        </div>
      )}
      <p className="text-muted">
        {signup ? "Already have an account? " : "New here? "}
        <Link
          className="font-medium text-leaf underline underline-offset-4"
          href={signup ? "/login" : "/signup"}
        >
          {signup ? "Log in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
