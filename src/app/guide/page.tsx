import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClass, Wordmark } from "@/components/ui";

export const metadata: Metadata = {
  title: "Connect Twiggy to Claude",
  description: "Order food from Claude, Cursor or any MCP app, step by step.",
};

const MCP_URL = "https://twiggy-genie-five-delta.vercel.app/mcp";
const link = "text-leaf underline underline-offset-4";
const h2 = "mt-14 mb-4 text-2xl font-bold tracking-tight";
const code = "whitespace-pre-wrap wrap-anywhere rounded-lg bg-sunken p-4 text-sm";

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-3">
      <span
        aria-hidden
        className="grid size-9 place-items-center rounded-full bg-leaf font-bold text-on-leaf"
      >
        {n}
      </span>
      <div className="pt-1">
        <h3 className="text-lg font-semibold">{title}</h3>
        <div className="mt-1 grid gap-2 text-muted [&_strong]:font-medium [&_strong]:text-ink">
          {children}
        </div>
      </div>
    </li>
  );
}

const PROBLEMS: [string, ReactNode][] = [
  [
    "Claude says it can't connect or isn't authorised",
    <>
      The token was cut short, or it was revoked. Create a new one, remove the connector in Claude
      and add it again. Check that the address ends in <code>/mcp</code>.
    </>,
  ],
  [
    "Claude connects but doesn't use Twiggy",
    <>
      In the chat, open <strong>+</strong>, then <strong>Connectors</strong>, and check that Twiggy
      is switched on. Mention Twiggy by name in your message.
    </>,
  ],
  [
    "I lost my token",
    <>It can&rsquo;t be shown again. Revoke the old one under Assistants and create another.</>,
  ],
  [
    "Twiggy won't add a dish",
    <>
      It clashes with your diet or allergies, or the restaurant is closed or in another city. The
      same rules apply here as in Twiggy&rsquo;s own chat.
    </>,
  ],
];

export default function GuidePage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 pt-3 pb-20">
      <header className="flex items-center justify-between gap-3">
        <Link href="/">
          <Wordmark />
        </Link>
        <Link href="/profile/assistants" className={buttonClass("secondary")}>
          Get a token
        </Link>
      </header>
      <main>
        <h1 className="mt-10 text-4xl font-bold tracking-tight">Order food from Claude</h1>
        <p className="mt-2 mb-6 max-w-[60ch] text-lg text-muted">
          Connect Twiggy once, then ask for food in any Claude chat. There is nothing to install.
        </p>
        <video
          controls
          preload="none"
          poster="/connect-claude.jpg"
          className="aspect-video w-full rounded-xl bg-sunken"
        >
          <source src="/connect-claude.mp4" type="video/mp4" />
          <track kind="captions" src="/connect-claude.vtt" srcLang="en" label="English" />
        </video>

        <h2 className={h2}>In Claude, step by step</h2>
        <ol className="grid gap-8">
          <Step n={1} title="Get your token">
            <p>
              Log in to Twiggy, open{" "}
              <Link href="/profile/assistants" className={link}>
                Profile, then Assistants
              </Link>
              , and choose <strong>Create a token</strong>. Copy it and keep the tab open: it is
              shown only once.
            </p>
          </Step>
          <Step n={2} title="Add a connector in Claude">
            <p>
              Open{" "}
              <a href="https://claude.ai/customize/connectors" className={link}>
                Claude&rsquo;s connectors page
              </a>
              . Choose <strong>+ Add</strong>, then <strong>Add custom connector</strong>.
            </p>
          </Step>
          <Step n={3} title="Paste Twiggy's address">
            <pre className={`${code} text-ink`}>{MCP_URL}</pre>
            <p>
              Choose <strong>Continue</strong> and name it Twiggy.
            </p>
          </Step>
          <Step n={4} title="Paste your token">
            <p>
              Set <strong>Sign-in method</strong> to <strong>API key</strong> and paste the token.
              Set <strong>Send as</strong> to <strong>Authorization: Bearer</strong>, then choose{" "}
              <strong>Add</strong>.
            </p>
          </Step>
          <Step n={5} title="Ask for food">
            <p>
              Start a new chat. If Twiggy is off, switch it on under <strong>+</strong>, then{" "}
              <strong>Connectors</strong>. Then try:
            </p>
            <p className="rounded-lg bg-sunken p-4 text-ink">
              Use Twiggy to find me something spicy under ₹300 and show me a preview.
            </p>
            <p>
              Claude may ask to use Twiggy&rsquo;s tools. Nothing is ordered until you have seen the
              preview and said yes. You can cancel until the kitchen starts cooking.
            </p>
          </Step>
        </ol>
        <p className="mt-6 text-muted">
          Claude&rsquo;s free plan allows one custom connector. On a Team or Enterprise plan, an
          owner may need to add it.
        </p>

        <h2 className={h2}>In another app</h2>
        <h3 className="mb-2 text-lg font-semibold">Claude Code</h3>
        <pre className={code}>{`claude mcp add --transport http twiggy ${MCP_URL} \\
  --header "Authorization: Bearer YOUR_TOKEN"`}</pre>
        <h3 className="mt-6 mb-2 text-lg font-semibold">
          Cursor, in <code>~/.cursor/mcp.json</code>
        </h3>
        <pre className={code}>{`{
  "mcpServers": {
    "twiggy": {
      "url": "${MCP_URL}",
      "headers": { "Authorization": "Bearer YOUR_TOKEN" }
    }
  }
}`}</pre>
        <p className="mt-4 text-muted">
          If an app only runs local servers, the Assistants page gives you a config file to copy
          after you create a token. That one needs Node.js.
        </p>

        <h2 className={h2}>If something goes wrong</h2>
        <dl className="grid gap-5">
          {PROBLEMS.map(([q, a]) => (
            <div key={q}>
              <dt className="font-semibold">{q}</dt>
              <dd className="mt-1 text-muted [&_strong]:font-medium [&_strong]:text-ink">{a}</dd>
            </div>
          ))}
        </dl>

        <h2 className={h2}>Keep your token safe</h2>
        <p className="max-w-[60ch] text-muted">
          Anyone with your token can order as you, so treat it like a password. To disconnect an
          assistant, choose Revoke under Assistants. Access stops straight away.
        </p>
      </main>
    </div>
  );
}
