"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { saveCraving } from "@/lib/craving";

/** Takes the message to the chat. Signed-out visitors log in first, and it waits for them. */
export function CravingBox({
  placeholder = "something spicy",
  state,
}: {
  placeholder?: string;
  /** Pass this when something outside the box can fill it in. */
  state?: [string, (text: string) => void];
}) {
  const own = useState("");
  const [text, setText] = state ?? own;
  const router = useRouter();
  const id = useId();

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) saveCraving(text);
    router.push("/chat");
  };

  return (
    <form
      onSubmit={onSubmit}
      className="flex max-w-xl items-center gap-2 rounded-xl bg-on-field p-2 text-on-marigold focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-marigold"
    >
      <label htmlFor={id} className="sr-only">
        What do you feel like eating?
      </label>
      <input
        id={id}
        value={text}
        maxLength={300}
        autoComplete="off"
        enterKeyHint="go"
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        className="min-h-12 min-w-0 flex-1 bg-transparent px-3 text-lg outline-none placeholder:text-[#53625a]"
      />
      <button
        type="submit"
        className="group inline-flex min-h-12 shrink-0 items-center gap-2 rounded-lg bg-marigold px-5 text-lg font-semibold text-on-marigold transition-[background-color,scale] duration-150 hover:bg-[#ffcb5c] active:scale-95"
      >
        Ask Genie
        <ArrowRight
          className="size-5 transition-transform duration-200 ease-out group-hover:translate-x-1 max-sm:hidden"
          aria-hidden
        />
      </button>
    </form>
  );
}
