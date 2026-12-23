import { useId } from "react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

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
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="grid content-start gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <input
        {...props}
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={inputClass}
      />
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

/** `compact` drops the name on phones, where the chat header needs the room. */
export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-xl font-bold whitespace-nowrap tracking-tight">
      <svg viewBox="0 0 24 24" className="size-6 text-leaf" aria-hidden="true">
        <path d="M12 22V9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M12 12C12 6.5 15.5 3 21 3c0 5.500-3.500 9-9 9Z" fill="currentColor" />
        <path
          d="M12 17c0-3.600-2.600-6-7-6 0 3.600 2.600 6 7 6Z"
          fill="currentColor"
          opacity=".65"
        />
      </svg>
      <span className={compact ? "sr-only sm:not-sr-only" : ""}>Twiggy Genie</span>
    </span>
  );
}
