import { useId } from "react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { LogoLeaf, LogoWordmark } from "./logo";

const BUTTON = {
  primary: "bg-leaf text-on-leaf hover:bg-leaf-strong",
  secondary: "border border-line bg-surface text-ink hover:bg-sunken",
  quiet: "text-muted hover:bg-sunken hover:text-ink",
  danger: "text-danger hover:bg-sunken",
} as const;

export function buttonClass(kind: keyof typeof BUTTON = "primary", extra = "") {
  return `inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-55 ${BUTTON[kind]} ${extra}`;
}

export function Button({
  kind = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: keyof typeof BUTTON }) {
  return <button type="button" {...props} className={buttonClass(kind, className)} />;
}

export const inputClass =
  "min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-ink placeholder:text-muted";

export function Field({
  label,
  hint,
  trailing,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  /** A control laid over the right end of the input. */
  trailing?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="grid content-start gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          {...props}
          id={id}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={trailing ? `${inputClass} pr-12` : inputClass}
        />
        {trailing}
      </div>
      {hint && (
        <span id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </span>
      )}
    </div>
  );
}

export function Notice({
  tone,
  children,
}: {
  tone: "error" | "warning" | "ok";
  children: ReactNode;
}) {
  const style = {
    error: "bg-sunken text-danger",
    warning: "bg-amber-soft text-amber-ink",
    ok: "bg-sunken text-leaf",
  }[tone];
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`rounded-lg px-3 py-2 ${style}`}>
      {children}
    </p>
  );
}

/** `compact` shows only the leaf on phones, where the chat header needs the room. */
export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center text-leaf">
      {compact && <LogoLeaf className="size-7 sm:hidden" />}
      <LogoWordmark className={compact ? "hidden h-8 w-auto sm:block" : "h-9 w-auto"} />
      <span className="sr-only">Twiggy Genie</span>
    </span>
  );
}
