"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LogoWordmark } from "@/components/logo";
import { buttonClass } from "@/components/ui";

const LINKS = [
  ["try", "Try it"],
  ["how", "How it works"],
  ["connect", "Claude and Cursor"],
] as const;

const item =
  "inline-flex min-h-11 items-center rounded-lg px-4 whitespace-nowrap transition-colors duration-150 hover:bg-sunken aria-[current]:bg-sunken aria-[current]:font-semibold aria-[current]:text-leaf";

/** The landing page's bar. It floats over the page and marks the section being read. */
export function SiteNav() {
  const [current, setCurrent] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // A section is current while it crosses the middle of the screen.
    const seen = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          setCurrent((was) => (isIntersecting ? target.id : was === target.id ? null : was));
        }
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    for (const [id] of LINKS) {
      const section = document.getElementById(id);
      if (section) seen.observe(section);
    }
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    }
    function onPointer(e: PointerEvent) {
      if (!bar.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const links = LINKS.map(([id, label]) => (
    <li key={id}>
      <a
        href={`#${id}`}
        aria-current={current === id ? "location" : undefined}
        onClick={() => setOpen(false)}
        className={`${item} max-lg:w-full`}
      >
        {label}
      </a>
    </li>
  ));

  return (
    <>
      {/* The hero's green carries on behind the bar. */}
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-20 bg-field" />
      <header
        ref={bar}
        className="pointer-events-none sticky top-0 z-20 mx-auto w-full max-w-7xl px-3 pt-3 text-lg sm:px-8"
      >
        <div className="pointer-events-auto relative flex h-16 items-center justify-between gap-2 rounded-2xl bg-surface pr-2.5 pl-4 shadow-[0_6px_24px_-8px_rgb(10_20_14/0.45)] sm:pl-5 lg:grid lg:grid-cols-[1fr_auto_1fr]">
          <Link href="/" className="justify-self-start rounded-lg py-2 text-leaf">
            <LogoWordmark className="h-7 w-auto sm:h-8" />
            <span className="sr-only">Twiggy Genie</span>
          </Link>
          <nav aria-label="Main" className="max-lg:hidden">
            <ul className="flex gap-1">{links}</ul>
          </nav>
          <div className="flex items-center gap-1 justify-self-end">
            <Link href="/login" className={item}>
              Log in
            </Link>
            <Link href="/signup" className={buttonClass("primary", "px-5 max-sm:hidden")}>
              Start ordering
            </Link>
            <button
              ref={toggle}
              type="button"
              aria-expanded={open}
              aria-controls="site-menu"
              aria-label={open ? "Close menu" : "Open menu"}
              onClick={() => setOpen(!open)}
              className="grid size-11 place-items-center rounded-lg transition-colors duration-150 hover:bg-sunken lg:hidden"
            >
              {open ? <X className="size-6" /> : <Menu className="size-6" />}
            </button>
          </div>
          <nav
            id="site-menu"
            aria-label="Menu"
            hidden={!open}
            className="absolute inset-x-0 top-full mt-2 rounded-2xl bg-surface p-2.5 shadow-[0_16px_40px_-12px_rgb(10_20_14/0.5)] lg:hidden"
          >
            <ul className="grid gap-1">{links}</ul>
            <Link href="/signup" className={buttonClass("primary", "mt-2 w-full sm:hidden")}>
              Start ordering
            </Link>
          </nav>
        </div>
      </header>
    </>
  );
}
