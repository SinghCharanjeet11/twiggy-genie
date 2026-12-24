import Link from "next/link";
import { buttonClass, Wordmark } from "@/components/ui";

const EXCHANGE = [
  ["you", "something spicy under ₹300 in 30 minutes, no peanuts"],
  ["genie", "Mysore Masala Dosa from Sweet Corner 85: ₹272, about 20 minutes. Shall I place it?"],
  ["you", "make it two"],
  ["genie", "Two dosas, ₹544, still about 20 minutes. Say yes and they're on the way."],
] as const;

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5">
      <header className="flex items-center justify-between py-5">
        <Wordmark />
        <Link href="/login" className={buttonClass("quiet")}>
          Log in
        </Link>
      </header>
      <main className="grid flex-1 content-center gap-12 py-10 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <h1 className="max-w-[13ch] text-5xl leading-[1.02] font-bold tracking-tight text-balance sm:text-7xl">
            Just say you&rsquo;re hungry.
          </h1>
          <p className="mt-5 max-w-[46ch] text-xl text-muted">
            Tell Genie what you feel like eating. It finds a dish, checks it against your diet and
            allergies, and orders only after you say yes. Type or talk, in English or Hinglish.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className={buttonClass("primary", "px-6 text-lg")}>
              Start ordering
            </Link>
            <Link href="/login" className={buttonClass("secondary", "px-6 text-lg")}>
              Try a demo account
            </Link>
          </div>
        </div>
        <ol aria-label="Example conversation" className="grid gap-3 text-lg">
          {EXCHANGE.map(([who, text]) => (
            <li
              key={text}
              className={
                who === "you"
                  ? "max-w-[85%] justify-self-end rounded-2xl rounded-br-sm bg-leaf px-4 py-2.5 text-on-leaf"
                  : "max-w-[90%] rounded-2xl rounded-bl-sm bg-surface px-4 py-2.5"
              }
            >
              {text}
            </li>
          ))}
        </ol>
      </main>
      <footer className="border-t border-line py-6 text-muted">
        Prefer Claude Desktop, Cursor or another MCP client? Sign in and create a token under
        Profile, then connect to <code className="text-ink">/mcp</code>.
      </footer>
    </div>
  );
}
