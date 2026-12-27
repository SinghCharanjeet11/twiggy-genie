"use client";

import { Copy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { Button, Notice } from "./ui";

export interface TokenInfo {
  id: string;
  label: string;
  created_at: string;
  last_used_at: string | null;
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });

export function TokenManager({ initial, mcpUrl }: { initial: TokenInfo[]; mcpUrl: string }) {
  const [tokens, setTokens] = useState(initial);
  const [fresh, setFresh] = useState("");
  const [copied, setCopied] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function attempt(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
      setTokens((await api<{ tokens: TokenInfo[] }>("/api/tokens")).tokens);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copy(what: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
    } catch {
      setError("Copying was blocked. Select the text and copy it yourself.");
    }
  }

  // The header goes through `env` because Claude Desktop and Cursor on Windows break
  // arguments that contain a space (see the mcp-remote README).
  const config = JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          command: "npx",
          args: ["-y", "mcp-remote", mcpUrl, "--header", "Authorization:${TWIGGY_AUTH}"],
          env: { TWIGGY_AUTH: `Bearer ${fresh}` },
        },
      },
    },
    null,
    2,
  );

  return (
    <div className="grid grid-cols-1 gap-4">
      <div>
        <p className="mb-1.5 font-medium">Twiggy&rsquo;s address</p>
        <CopyRow
          text={mcpUrl}
          copied={copied === "address"}
          onCopy={() => copy("address", mcpUrl)}
        />
      </div>
      <p className="font-medium">Your tokens</p>
      {tokens.length === 0 && (
        <p className="-mt-3 text-muted">None yet. A token lets one assistant order as you.</p>
      )}
      {tokens.length > 0 && (
        <ul className="divide-y divide-line">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-4 py-2">
              <span>
                <span className="font-medium">{t.label}</span>{" "}
                <span className="text-muted">
                  created {day(t.created_at)},{" "}
                  {t.last_used_at ? `last used ${day(t.last_used_at)}` : "never used"}
                </span>
              </span>
              <Button
                kind="danger"
                disabled={busy}
                aria-label={`Revoke ${t.label}, created ${day(t.created_at)}`}
                onClick={() =>
                  attempt(async () => {
                    await api(`/api/tokens/${t.id}`, { method: "DELETE" });
                    setFresh("");
                  })
                }
              >
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      )}
      {fresh && (
        <div className="grid grid-cols-1 gap-3">
          <Notice tone="warning">Copy this now. For your safety it is never shown again.</Notice>
          <CopyRow text={fresh} copied={copied === "token"} onCopy={() => copy("token", fresh)} />
          <p>
            In Claude, add a custom connector with the address above, choose{" "}
            <strong className="font-medium">API key</strong> as the sign-in method and paste this
            token.{" "}
            <Link href="/guide" className="text-leaf underline underline-offset-4" target="_blank">
              See every step
            </Link>
          </p>
          <details>
            <summary className="min-h-11 cursor-pointer py-2.5 font-medium">
              Using a config file instead
            </summary>
            <p className="mb-3 text-muted">
              For apps that only read <code>mcpServers</code>, such as{" "}
              <code>claude_desktop_config.json</code>. Needs Node.js.
            </p>
            <pre className="whitespace-pre-wrap wrap-anywhere rounded-lg bg-sunken p-3 text-sm">
              {config}
            </pre>
            <Button kind="secondary" className="mt-3" onClick={() => copy("config", config)}>
              <Copy className="size-4" /> {copied === "config" ? "Copied" : "Copy config"}
            </Button>
          </details>
        </div>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      <Button
        kind="secondary"
        className="justify-self-start"
        disabled={busy}
        onClick={() =>
          attempt(async () => {
            const { token } = await api<{ token: string }>("/api/tokens", {
              method: "POST",
              body: { label: "MCP client" },
            });
            setFresh(token);
            setCopied("");
          })
        }
      >
        Create a token
      </Button>
    </div>
  );
}

function CopyRow({ text, copied, onCopy }: { text: string; copied: boolean; onCopy: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-sunken p-3 whitespace-nowrap">
        {text}
      </code>
      <Button kind="secondary" onClick={onCopy}>
        <Copy className="size-4" /> {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}
