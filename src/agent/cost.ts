/**
 * Paid-tier list prices, USD per 1M tokens (input, output including thinking), read
 * from ai.google.dev/gemini-api/docs/pricing on 23 Dec 2026 and from the model pages on
 * console.groq.com/docs/models on 24 Dec 2026. We run on the free tier, so this is what a turn *would* cost, which is the useful number for planning.
 */
const PRICES: Record<string, { input: number; output: number }> = {
  "gemini-3.8-flash": { input: 0.75, output: 3.75 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "openai/gpt-oss-120b": { input: 0.33, output: 0.71 },
  "openai/gpt-oss-20b": { input: 0.17, output: 0.36 },
};

/** Null when the price isn't known: an honest gap beats an invented zero. */
export function costUsd(modelId: string, inputTokens: number, outputTokens: number): number | null {
  const price = PRICES[modelId];
  if (!price) return null;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}
