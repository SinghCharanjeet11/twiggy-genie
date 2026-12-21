/**
 * Structured JSON logs (one line per event) so Vercel's log search can filter on
 * fields. Keys that commonly carry secrets are redacted before anything is written.
 */

type Level = "debug" | "info" | "warn" | "error";

const REDACT = /pass(word)?|token|secret|authorization|cookie|api[-_]?key/i;

/**
 * Drizzle's query errors embed the bound parameters in the message and stack
 * ("params: email,$argon2id$..."). Those can be emails, password hashes or tokens,
 * so everything after "params:" is dropped up to the first stack frame.
 */
function redactQueryParams(text: string | undefined): string | undefined {
  return text?.replace(/params: [\s\S]*?(?=\n\s+at |$)/, "params: [redacted]");
}

/** Only name, message, code and stack survive: driver errors carry row values in fields like `detail`. */
function scrubError(err: Error, depth: number): Record<string, unknown> {
  const code = (err as { code?: unknown }).code;
  return {
    name: err.name,
    message: redactQueryParams(err.message),
    ...(typeof code === "string" ? { code } : {}),
    stack: redactQueryParams(err.stack),
    ...(err.cause instanceof Error && depth < 3 ? { cause: scrubError(err.cause, depth + 1) } : {}),
  };
}

function scrub(value: unknown, depth = 0): unknown {
  if (value instanceof Error) return scrubError(value, 0);
  if (depth > 4 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, REDACT.test(k) ? "[redacted]" : scrub(v, depth + 1)]),
  );
}

function write(level: Level, msg: string, fields: Record<string, unknown> = {}) {
  if (level === "debug" && process.env.NODE_ENV === "production") return;
  const line = JSON.stringify({
    level,
    time: new Date().toISOString(),
    msg,
    ...(scrub(fields) as object),
  });
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
}

export const logger = {
  debug: (msg: string, fields?: Record<string, unknown>) => write("debug", msg, fields),
  info: (msg: string, fields?: Record<string, unknown>) => write("info", msg, fields),
  warn: (msg: string, fields?: Record<string, unknown>) => write("warn", msg, fields),
  error: (msg: string, fields?: Record<string, unknown>) => write("error", msg, fields),
};
