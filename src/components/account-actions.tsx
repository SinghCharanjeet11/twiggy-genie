"use client";

import { useState, type FormEvent } from "react";
import { api } from "@/lib/api-client";
import { PasswordField } from "./password-field";
import { Button, Notice } from "./ui";

// A full load, so nothing rendered for this user is reused.
// eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full load on purpose
const leave = () => window.location.assign("/");

export function LogOutButton() {
  return (
    <Button
      kind="secondary"
      onClick={async () => {
        await api("/api/auth/logout", { method: "POST" }).catch(() => null);
        leave();
      }}
    >
      Log out
    </Button>
  );
}

/** Asks for the password: deleting is final, and an unlocked phone shouldn't be enough. */
export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function remove(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/api/me", { method: "DELETE", body: { password } });
      leave();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button kind="danger" className="border border-line" onClick={() => setOpen(true)}>
        Delete my account
      </Button>
    );
  }
  return (
    <form onSubmit={remove} className="grid max-w-md gap-4">
      <PasswordField
        label="Enter your password to confirm"
        required
        autoFocus
        maxLength={128}
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" kind="danger" className="border border-danger" disabled={busy}>
          {busy ? "Deleting…" : "Delete for good"}
        </Button>
        <Button
          kind="quiet"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            setPassword("");
            setError("");
          }}
        >
          Keep my account
        </Button>
      </div>
    </form>
  );
}
