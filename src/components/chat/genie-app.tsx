"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  ArrowUp,
  Mic,
  ShoppingBag,
  Square,
  SquarePen,
  UserRound,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { GenieMessage } from "@/agent/turn";
import { Diner } from "@/components/diner";
import type { CartView } from "@/core/services/cart";
import { api, inr } from "@/lib/api-client";
import { takeCraving } from "@/lib/craving";
import { Button, buttonClass, Notice, Wordmark } from "../ui";
import { CartPanel } from "./cart-panel";
import { MessageList, textOf } from "./message-list";
import { useVoice } from "./use-voice";

export interface GenieAppProps {
  name: string;
  profileLine: string;
  conversationId: string;
  initialMessages: GenieMessage[];
  initialCart: CartView;
  suggestions: string[];
  cloudVoice: boolean;
}

/** The server keeps history and state, so a turn sends only the new text. */
const transport = new DefaultChatTransport<GenieMessage>({
  api: "/api/chat",
  prepareSendMessagesRequest: ({ id, messages }) => ({
    body: { conversation_id: id, text: textOf(messages.at(-1)!) },
  }),
});

function readableError(error: Error): string {
  try {
    const { error: e } = JSON.parse(error.message);
    if (e.code === "UNAUTHORIZED") return "You've been logged out. Log in again to carry on.";
    return [e.message, e.code === "RATE_LIMITED" ? e.hint : ""].filter(Boolean).join(" ");
  } catch {
    return "The connection dropped. Nothing is ordered without your yes. Please try again.";
  }
}

export function GenieApp(props: GenieAppProps) {
  const [conversationId, setConversationId] = useState(props.conversationId);
  const [cart, setCart] = useState(props.initialCart);
  const [voiceOn, setVoiceOn] = useState(false);
  const [draft, setDraft] = useState("");
  const cartDialog = useRef<HTMLDialogElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const voice = useVoice(props.cloudVoice, (text) => {
    setDraft((d) => (d ? `${d} ${text}` : text));
    input.current?.focus();
  });

  const { messages, sendMessage, status, error, clearError } = useChat<GenieMessage>({
    id: conversationId,
    messages: conversationId === props.conversationId ? props.initialMessages : [],
    transport,
    onData: (part) => {
      if (part.type === "data-cart") setCart(part.data);
    },
    onFinish: ({ message }) => {
      if (voiceOn) void voice.speak(textOf(message));
    },
  });
  const busy = status === "submitted" || status === "streaming";

  // Also when Genie finishes, because that is when the confirm buttons appear.
  useEffect(() => {
    if (messages.length) bottom.current?.scrollIntoView({ block: "end" });
  }, [messages, busy]);

  // Typed on the landing page. It waits in the box: sending it is the user's call.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const craving = takeCraving();
      if (!craving) return;
      setDraft(craving);
      input.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // The same cart can change from an MCP client, so refresh it when the tab comes back.
  useEffect(() => {
    if (busy) return;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      api<{ cart: CartView }>("/api/cart").then(
        (r) => setCart(r.cart),
        () => undefined,
      );
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [busy]);

  function send(text: string) {
    const clean = text.trim();
    if (!clean || busy) return;
    voice.hush();
    clearError();
    cartDialog.current?.close();
    setDraft("");
    void sendMessage({ text: clean });
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(draft);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(draft);
    }
  };

  const panel = (
    <CartPanel
      cart={cart}
      busy={busy}
      onCart={setCart}
      onReview={() => send("Show me the order preview for my cart")}
    />
  );

  const icon = buttonClass("quiet", "px-3");

  return (
    <div className="grid h-dvh grid-cols-1 lg:grid-cols-[1fr_22rem]">
      <div className="flex min-h-0 min-w-0 flex-col">
        <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2">
          <Wordmark compact />
          <nav className="flex items-center">
            <button
              type="button"
              className={icon}
              aria-pressed={voiceOn}
              aria-label="Read replies aloud"
              title="Read replies aloud"
              onClick={() => {
                if (voiceOn) voice.hush();
                setVoiceOn(!voiceOn);
              }}
            >
              {voiceOn ? <Volume2 className="size-5 text-leaf" /> : <VolumeX className="size-5" />}
            </button>
            <button
              type="button"
              className={icon}
              aria-label="New chat"
              title="New chat"
              disabled={busy || !messages.length}
              onClick={() => setConversationId(crypto.randomUUID())}
            >
              <SquarePen className="size-5" />
            </button>
            <Link href="/profile" className={icon} aria-label="Profile" title="Profile">
              <UserRound className="size-5" />
            </Link>
            <button
              type="button"
              className={buttonClass(cart.item_count ? "primary" : "quiet", "ml-1 px-3 lg:hidden")}
              aria-label={`Cart, ${cart.item_count} items`}
              onClick={() => cartDialog.current?.showModal()}
            >
              <ShoppingBag className="size-5" />
              {cart.item_count > 0 && <span className="tabular-nums">{inr(cart.total)}</span>}
            </button>
          </nav>
        </header>

        <main className="flex min-h-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1 overflow-x-clip overflow-y-auto overscroll-contain px-4">
            <div className="mx-auto w-full max-w-3xl py-6 text-lg leading-snug">
              {messages.length > 0 && <h1 className="sr-only">Chat with Genie</h1>}
              {messages.length ? (
                <MessageList
                  messages={messages}
                  busy={busy}
                  cart={cart}
                  onCart={setCart}
                  onAnswer={send}
                />
              ) : (
                <div className="grid gap-x-10 gap-y-6 md:grid-cols-[1fr_17rem] md:items-center md:pt-[8vh]">
                  <Diner
                    className="w-44 justify-self-end md:col-start-2 md:row-span-2 md:row-start-1 md:w-full"
                    sizes="(min-width: 768px) 17rem, 11rem"
                  />
                  <div className="md:col-start-1 md:row-start-1 md:self-end">
                    <h1 className="text-3xl font-bold tracking-tight text-balance">
                      Hi {props.name}, what are you hungry for?
                    </h1>
                    <p className="mt-2 text-muted">
                      {props.profileLine}{" "}
                      <Link href="/profile" className="text-leaf underline underline-offset-4">
                        Change
                      </Link>
                    </p>
                  </div>
                  <ul className="flex flex-wrap gap-2 md:col-start-1 md:row-start-2 md:self-start">
                    {props.suggestions.map((s) => (
                      <li key={s}>
                        <Button kind="secondary" className="text-left" onClick={() => send(s)}>
                          {s}
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {error && (
                <div className="mt-6">
                  <Notice tone="error">{readableError(error)}</Notice>
                </div>
              )}
              <div ref={bottom} className="h-px scroll-mb-6" />
            </div>
          </div>

          <form onSubmit={onSubmit} className="border-t border-line px-4 py-3">
            <div className="mx-auto grid w-full max-w-3xl gap-2">
              {voice.problem && (
                <p role="status" className="text-muted">
                  {voice.problem}
                </p>
              )}
              <div className="flex items-end gap-1 rounded-xl border border-line bg-surface p-1.5 focus-within:border-leaf">
                <textarea
                  ref={input}
                  value={draft}
                  rows={1}
                  maxLength={1000}
                  aria-label="Message Genie"
                  placeholder={
                    voice.status === "listening"
                      ? "Listening. Tap the square when you're done."
                      : voice.status === "transcribing"
                        ? "Writing that down…"
                        : "Kuch spicy, ₹300 ke andar…"
                  }
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={onKeyDown}
                  className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-2.5 py-2.5 text-lg leading-snug outline-none placeholder:text-muted"
                />
                <button
                  type="button"
                  className={icon}
                  disabled={voice.status === "transcribing"}
                  aria-label={voice.status === "listening" ? "Stop listening" : "Speak your order"}
                  onClick={voice.toggle}
                >
                  {voice.status === "listening" ? (
                    <Square className="size-5 animate-pulse fill-current text-danger" />
                  ) : (
                    <Mic className="size-5" />
                  )}
                </button>
                <Button
                  type="submit"
                  className="px-3"
                  aria-label="Send"
                  disabled={busy || !draft.trim()}
                >
                  <ArrowUp className="size-5" />
                </Button>
              </div>
            </div>
          </form>
        </main>
      </div>

      <aside
        aria-label="Cart"
        className="hidden overflow-y-auto border-l border-line bg-surface p-5 lg:block"
      >
        {panel}
      </aside>
      <dialog
        ref={cartDialog}
        aria-label="Cart"
        className="sheet m-0 mt-auto max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-surface p-5 text-ink lg:hidden"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <button
          type="button"
          className={buttonClass("quiet", "absolute top-3 right-3 px-3")}
          aria-label="Close cart"
          onClick={() => cartDialog.current?.close()}
        >
          <X className="size-5" />
        </button>
        {panel}
      </dialog>
    </div>
  );
}
