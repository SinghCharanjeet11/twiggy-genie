import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider";
import { logger } from "@/lib/logger";

export interface Candidate {
  model: LanguageModelV4;
  /**
   * Give up and try the next model if nothing useful has arrived by then. Once the answer
   * has started, a silence this long ends it, so the user isn't left waiting.
   */
  firstContentMs: number;
}

/** Remembers which models failed recently, so each request doesn't rediscover it. */
export class Cooldowns {
  private until = new Map<string, number>();
  constructor(private now: () => number = Date.now) {}
  isCooling(id: string) {
    return (this.until.get(id) ?? 0) > this.now();
  }
  start(id: string, ms: number) {
    this.until.set(id, this.now() + ms);
  }
}

const MINUTE = 60_000;

class NoContentInTime extends Error {}

interface ApiError {
  statusCode?: number;
  responseHeaders?: Record<string, string>;
  responseBody?: string;
}

const bodyOf = (err: unknown) => (err as ApiError | null)?.responseBody ?? "";

/** Google names the exhausted quota, e.g. "GenerateRequestsPerDayPerProjectPerModel-FreeTier". */
export function quotaOf(err: unknown): string | undefined {
  return bodyOf(err).match(/"quotaId":\s*"([^"]+)"/)?.[1];
}

const isDailyQuota = (err: unknown) => /PerDay|per day/i.test(bodyOf(err));

/**
 * When a rate-limited provider says it will answer again: Groq in a `retry-after`
 * header, Google as "retryDelay" in the body. Undefined if it didn't say, or if the
 * quota that ran out is a daily one.
 */
export function retryAfterMs(err: unknown): number | undefined {
  const e = err as ApiError | null;
  if (e?.statusCode !== 429 || isDailyQuota(err)) return undefined;
  const seconds = Number(
    e.responseHeaders?.["retry-after"] ?? bodyOf(err).match(/"retryDelay":\s*"([\d.]+)s"/)?.[1],
  );
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds * 1000) : undefined;
}

/** How long to leave a model alone: long for an empty daily quota, short for a blip. */
export function cooldownFor(err: unknown): number {
  if (err instanceof NoContentInTime) return 3 * MINUTE;
  const status = (err as ApiError | null)?.statusCode;
  if (status === 429) return isDailyQuota(err) ? 60 * MINUTE : (retryAfterMs(err) ?? MINUTE);
  if (status === 401 || status === 403 || status === 404) return 60 * MINUTE;
  if (status !== undefined && status >= 500) return MINUTE;
  return 0;
}

/** Resolves after `ms`, or rejects as soon as the caller aborts. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Parts that mean the model is really answering, as opposed to stream bookkeeping. */
function isContent(part: LanguageModelV4StreamPart): boolean {
  switch (part.type) {
    case "text-delta":
    case "reasoning-delta":
      return part.delta.length > 0;
    case "tool-input-start":
    case "tool-call":
      return true;
    default:
      return false;
  }
}

/**
 * One LanguageModel made of several. Each call goes to the first healthy model and
 * moves on if it errors or stays silent *before its first content*. After that the
 * user is already reading the answer, so an error or a long silence ends it instead.
 *
 * If every model is busy but one says it will be free within `maxWaitMs`, the call waits
 * for that one and tries it once more. A short wait beats asking the user to start over.
 */
export function createFallbackModel(
  candidates: readonly Candidate[],
  options: {
    cooldowns: Cooldowns;
    onServed?: (modelId: string) => void;
    maxWaitMs?: number;
  },
): LanguageModelV4 {
  const { cooldowns, onServed, maxWaitMs = 0 } = options;
  if (!candidates.length) throw new Error("No LLM provider is configured.");

  /** Healthy models first; cooling ones stay as a last resort rather than failing outright. */
  const ordered = () => [
    ...candidates.filter((c) => !cooldowns.isCooling(c.model.modelId)),
    ...candidates.filter((c) => cooldowns.isCooling(c.model.modelId)),
  ];

  async function firstSuccess<T>(
    callOptions: LanguageModelV4CallOptions,
    attempt: (c: Candidate, signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    let lastError: unknown;
    let soonest: { candidate: Candidate; at: number } | undefined;
    const queue = ordered();
    let waited = false;

    for (;;) {
      let candidate = queue.shift();
      if (!candidate) {
        const ms = soonest ? Math.max(0, soonest.at - Date.now()) : Infinity;
        if (waited || !soonest || ms > maxWaitMs) break;
        waited = true;
        candidate = soonest.candidate;
        logger.info("every model is busy, waiting", { model: candidate.model.modelId, ms });
        await pause(ms, callOptions.abortSignal);
      }
      const controller = new AbortController();
      const forwardAbort = () => controller.abort(callOptions.abortSignal?.reason);
      callOptions.abortSignal?.throwIfAborted();
      callOptions.abortSignal?.addEventListener("abort", forwardAbort, { once: true });

      let timer: NodeJS.Timeout | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new NoContentInTime(`no content in ${candidate.firstContentMs} ms`)),
          candidate.firstContentMs,
        );
      });

      try {
        const result = await Promise.race([attempt(candidate, controller.signal), timeout]);
        onServed?.(candidate.model.modelId);
        return result;
      } catch (err) {
        controller.abort();
        callOptions.abortSignal?.removeEventListener("abort", forwardAbort);
        callOptions.abortSignal?.throwIfAborted();
        lastError = err;
        const retryMs = retryAfterMs(err);
        if (retryMs !== undefined && (!soonest || Date.now() + retryMs < soonest.at)) {
          soonest = { candidate, at: Date.now() + retryMs };
        }
        const ms = cooldownFor(err);
        if (ms) cooldowns.start(candidate.model.modelId, ms);
        logger.warn("llm call failed, trying the next model", {
          model: candidate.model.modelId,
          status: (err as ApiError | null)?.statusCode,
          quota: quotaOf(err),
          reason: err instanceof Error ? err.message.slice(0, 200) : "unknown",
        });
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError;
  }

  return {
    specificationVersion: "v4",
    provider: "twiggy-fallback",
    modelId: candidates.map((c) => c.model.modelId).join(" > "),
    supportedUrls: {},

    doGenerate: (callOptions) =>
      firstSuccess(callOptions, async (c, abortSignal) =>
        c.model.doGenerate({ ...callOptions, abortSignal }),
      ),

    doStream: (callOptions) =>
      firstSuccess(callOptions, async (c, abortSignal) => {
        const result = await c.model.doStream({ ...callOptions, abortSignal });
        const reader = result.stream.getReader();
        const buffered: LanguageModelV4StreamPart[] = [];

        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value.type === "error") throw value.error;
          buffered.push(value);
          if (isContent(value)) break;
          if (value.type === "finish") throw new Error("the model returned an empty answer");
        }
        if (!buffered.some(isContent)) throw new Error("the model returned an empty answer");

        return {
          ...result,
          stream: new ReadableStream<LanguageModelV4StreamPart>({
            start(controller) {
              for (const part of buffered) controller.enqueue(part);
            },
            async pull(controller) {
              let timer: NodeJS.Timeout | undefined;
              const silence = new Promise<"silent">((resolve) => {
                timer = setTimeout(() => resolve("silent"), c.firstContentMs);
              });
              const next = await Promise.race([reader.read(), silence]);
              clearTimeout(timer);
              if (next === "silent") {
                const error = new NoContentInTime(`went silent for ${c.firstContentMs} ms`);
                cooldowns.start(c.model.modelId, cooldownFor(error));
                logger.warn("llm reply stalled partway", { model: c.model.modelId });
                controller.enqueue({ type: "error", error });
                controller.close();
                reader.cancel(error).catch(() => {});
              } else if (next.done) controller.close();
              else controller.enqueue(next.value);
            },
            cancel: (reason) => reader.cancel(reason),
          }),
        };
      }),
  };
}
