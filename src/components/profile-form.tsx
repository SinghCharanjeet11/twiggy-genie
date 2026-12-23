"use client";

import { useState, type FormEvent } from "react";
import { api } from "@/lib/api-client";
import { ProfileFields, toProfileBody, type ProfileValues } from "./profile-fields";
import { Button, Notice } from "./ui";

export function ProfileForm({ initial }: { initial: ProfileValues }) {
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [result, setResult] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const body = toProfileBody(value);
      // An untouched address belongs to the old city, so moving city resets it on the server.
      const moved = value.city !== saved.city && value.addressLine === saved.addressLine;
      const { profile } = await api<{ profile: { address_line: string } }>("/api/me", {
        method: "PATCH",
        body: moved ? { ...body, addressLine: undefined } : body,
      });
      const next = { ...value, addressLine: profile.address_line };
      setValue(next);
      setSaved(next);
      setResult({ tone: "ok", text: "Saved. Genie uses this from your next message." });
    } catch (err) {
      setResult({ tone: "error", text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-6">
      <ProfileFields value={value} onChange={setValue} />
      {result && <Notice tone={result.tone}>{result.text}</Notice>}
      <Button type="submit" className="justify-self-start" disabled={busy}>
        {busy ? "Saving…" : "Save profile"}
      </Button>
    </form>
  );
}

export function LogOutButton() {
  return (
    <Button
      kind="quiet"
      onClick={async () => {
        await api("/api/auth/logout", { method: "POST" }).catch(() => null);
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full load on purpose
        window.location.assign("/");
      }}
    >
      Log out
    </Button>
  );
}
