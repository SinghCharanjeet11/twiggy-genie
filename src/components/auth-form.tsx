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
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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

  async function submit(credentials: { email: string; password: string }) {
    setBusy(true);
    setError("");
    try {
      await api(`/api/auth/${mode}`, {
        method: "POST",
        body: signup ? { name, ...credentials, profile: toProfileBody(profile) } : credentials,
      });
      // A full load, so nothing rendered for the previous visitor is reused.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full load on purpose
      window.location.assign("/chat");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit({ email, password });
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
      {signup && (
        <Field
          label="Name"
          required
          autoComplete="name"
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      )}
      <Field
        label="Email"
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <PasswordField
        label="Password"
        required
        minLength={signup ? 8 : 1}
        maxLength={128}
        autoComplete={signup ? "new-password" : "current-password"}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        hint={signup ? "At least 8 characters." : undefined}
      />
      {signup && (
        <>
          <h2 className="mt-3 border-t border-line pt-7 text-xl font-semibold">Your food</h2>
          <ProfileFields value={profile} onChange={setProfile} />
        </>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" disabled={busy}>
        {busy ? "One moment…" : signup ? "Create account" : "Log in"}
      </Button>
      {!signup && (
        <div className="grid gap-2 border-t border-line pt-5">
          <p className="font-medium">Just looking? Use a demo account</p>
          {DEMOS.map((d) => (
            <Button
              key={d.email}
              kind="secondary"
              disabled={busy}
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
