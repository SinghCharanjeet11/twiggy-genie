/** Browser-side calls to our own API. Errors carry the server's message, written for people. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? "GET",
      ...(init.body === undefined
        ? {}
        : { headers: { "content-type": "application/json" }, body: JSON.stringify(init.body) }),
    });
  } catch {
    throw new ApiError("You seem to be offline. Check your connection and try again.", "OFFLINE");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const issue = data?.error?.details?.issues?.[0]?.message;
    const wait = data?.error?.code === "RATE_LIMITED" ? data.error.hint : undefined;
    throw new ApiError(
      issue ?? wait ?? data?.error?.message ?? "Something went wrong. Please try again.",
      data?.error?.code ?? "UNKNOWN",
    );
  }
  return data as T;
}

export const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
