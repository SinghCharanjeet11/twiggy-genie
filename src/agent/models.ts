import { createGoogle } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import type { Env } from "@/lib/env";
import { Cooldowns, createFallbackModel, type Candidate } from "./fallback-model";

/** Shared by every request on this server instance. */
const cooldowns = new Cooldowns();

/** Each Gemini model has its own free quota, so these come before switching provider. */
const GEMINI_FALLBACKS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash"];

/** Groq limits tokens per minute per model, so a second one doubles what's available. */
const GROQ_FALLBACKS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];

/** Longest a user waits for a busy model before Genie apologises instead. */
const MAX_WAIT_MS = 20_000;

export function candidates(e: Env): Candidate[] {
  const list: Candidate[] = [];
  if (e.GEMINI_API_KEY) {
    const google = createGoogle({ apiKey: e.GEMINI_API_KEY });
    const ids = [...new Set([e.GEMINI_MODEL, ...GEMINI_FALLBACKS])];
    ids.forEach((id) => list.push({ model: google(id), firstContentMs: 8_000 }));
  }
  if (e.GROQ_API_KEY) {
    const groq = createGroq({ apiKey: e.GROQ_API_KEY });
    const ids = [...new Set([e.GROQ_MODEL, ...GROQ_FALLBACKS])];
    ids.forEach((id) => list.push({ model: groq(id), firstContentMs: 15_000 }));
  }
  if (e.OPENROUTER_API_KEY) {
    list.push({
      model: createOpenRouter({ apiKey: e.OPENROUTER_API_KEY }).chat(e.OPENROUTER_MODEL),
      firstContentMs: 20_000,
    });
  }
  return list;
}

export function genieModel(e: Env, onServed?: (modelId: string) => void): LanguageModelV4 {
  return createFallbackModel(candidates(e), { cooldowns, onServed, maxWaitMs: MAX_WAIT_MS });
}
