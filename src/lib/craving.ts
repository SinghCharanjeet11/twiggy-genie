/**
 * What a visitor typed on the landing page, kept in this tab until the chat opens. It may
 * have to survive logging in or signing up on the way, so it can't live in React state.
 */
const KEY = "twiggy:craving";

export function saveCraving(text: string): void {
  try {
    sessionStorage.setItem(KEY, text.trim().slice(0, 1000));
  } catch {
    // Storage can be blocked. The visitor then types it again, which is only a nuisance.
  }
}

export function peekCraving(): string {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function takeCraving(): string {
  const text = peekCraving();
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was read either, so there is nothing to clear.
  }
  return text;
}
