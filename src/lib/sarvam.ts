import { DomainError } from "@/core/errors";
import { logger } from "./logger";

/**
 * Sarvam speech APIs (docs.sarvam.ai). Every failure, including no key or no credit
 * left, becomes VOICE_UNAVAILABLE, which tells the browser to use its own speech engine.
 */
const BASE = "https://api.sarvam.ai";
const TIMEOUT_MS = 15_000;

function unavailable(reason: string): DomainError {
  return new DomainError("VOICE_UNAVAILABLE", "Cloud voice isn't available right now.", {
    hint: "Fall back to the browser's speech engine.",
    details: { reason },
  });
}

async function call(path: string, key: string | undefined, init: RequestInit): Promise<unknown> {
  if (!key) throw unavailable("not_configured");
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...init,
      method: "POST",
      headers: { ...init.headers, "api-subscription-key": key },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    logger.warn("sarvam unreachable", { path, err });
    throw unavailable("unreachable");
  }
  if (!res.ok) {
    logger.warn("sarvam refused", { path, status: res.status });
    throw unavailable(`http_${res.status}`);
  }
  return res.json();
}

/** `translit` writes Hindi in Roman letters, which is how people type Hinglish. */
export async function transcribe(key: string | undefined, audio: Blob): Promise<string> {
  const form = new FormData();
  form.append("file", audio, "speech.webm");
  form.append("model", "saaras:v4");
  form.append("mode", "translit");
  form.append("language_code", "unknown");
  const data = (await call("/speech-to-text", key, { body: form })) as { transcript?: string };
  return data.transcript?.trim() ?? "";
}

/** Returns WAV bytes. Hindi voice settings also read English and Hinglish well. */
export async function speak(key: string | undefined, text: string): Promise<Buffer> {
  const hindi = /[\u0900-\u097F]/.test(text);
  const data = (await call("/text-to-speech", key, {
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      text,
      model: "bulbul:v3",
      speaker: "priya",
      language_code: hindi ? "hi-IN" : "en-IN",
    }),
  })) as { audios?: string[] };
  const audio = data.audios?.[0];
  if (!audio) throw unavailable("empty_audio");
  return Buffer.from(audio, "base64");
}
