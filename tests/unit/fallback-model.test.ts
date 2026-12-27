import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { cooldownFor, Cooldowns, createFallbackModel, retryAfterMs } from "@/agent/fallback-model";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};
const options = { prompt: [] } as unknown as LanguageModelV4CallOptions;

function streaming(parts: LanguageModelV4StreamPart[]) {
  return async () => ({
    stream: new ReadableStream<LanguageModelV4StreamPart>({
      start(c) {
        parts.forEach((p) => c.enqueue(p));
        c.close();
      },
    }),
  });
}
const hello: LanguageModelV4StreamPart[] = [
  { type: "stream-start", warnings: [] },
  { type: "text-start", id: "1" },
  { type: "text-delta", id: "1", delta: "hello" },
  { type: "text-end", id: "1" },
  { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage },
];
const good = () => new MockLanguageModelV4({ modelId: "good", doStream: streaming(hello) });
const failing = (statusCode: number) =>
  new MockLanguageModelV4({
    modelId: "bad",
    doStream: async () => {
      throw Object.assign(new Error("nope"), { statusCode });
    },
  });

async function collect(stream: ReadableStream<LanguageModelV4StreamPart>) {
  const out: LanguageModelV4StreamPart[] = [];
  const reader = stream.getReader();
  for (let r = await reader.read(); !r.done; r = await reader.read()) out.push(r.value);
  return out;
}

describe("createFallbackModel", () => {
  it.each([
    ["an HTTP error", failing(503)],
    [
      "an error part before any content",
      new MockLanguageModelV4({
        modelId: "bad",
        doStream: streaming([{ type: "error", error: new Error("overloaded") }]),
      }),
    ],
    [
      "an empty answer",
      new MockLanguageModelV4({ modelId: "bad", doStream: streaming([hello[0]!, hello[4]!]) }),
    ],
    ["silence", new MockLanguageModelV4({ modelId: "bad", doStream: () => new Promise(() => {}) })],
  ])("moves on after %s, without losing or repeating parts", async (_name, bad) => {
    const served: string[] = [];
    const model = createFallbackModel(
      [
        { model: bad, firstContentMs: 30 },
        { model: good(), firstContentMs: 1000 },
      ],
      { cooldowns: new Cooldowns(), onServed: (id) => served.push(id) },
    );
    const { stream } = await model.doStream(options);
    expect(await collect(stream)).toEqual(hello);
    expect(served).toEqual(["good"]);
  });

  it("ends a reply that goes silent partway, and rests that model", async () => {
    const cooldowns = new Cooldowns();
    let cancelled = false;
    const stalled = new MockLanguageModelV4({
      modelId: "stalled",
      doStream: async () => ({
        stream: new ReadableStream<LanguageModelV4StreamPart>({
          start: (c) => hello.slice(0, 3).forEach((p) => c.enqueue(p)),
          pull: () => new Promise(() => {}),
          cancel: () => {
            cancelled = true;
          },
        }),
      }),
    });
    const model = createFallbackModel([{ model: stalled, firstContentMs: 30 }], { cooldowns });
    const parts = await collect((await model.doStream(options)).stream);
    expect(parts.slice(0, 3)).toEqual(hello.slice(0, 3));
    expect(parts.slice(3).map((p) => p.type)).toEqual(["error"]);
    expect(cancelled).toBe(true);
    expect(cooldowns.isCooling("stalled")).toBe(true);
  }, 2000);

  it("skips a model that is cooling down, then returns to it", async () => {
    let now = 0;
    const bad = failing(503);
    const model = createFallbackModel(
      [
        { model: bad, firstContentMs: 1000 },
        { model: good(), firstContentMs: 1000 },
      ],
      { cooldowns: new Cooldowns(() => now) },
    );
    await model.doStream(options);
    await model.doStream(options);
    expect(bad.doStreamCalls).toHaveLength(1);
    now = 61_000;
    await model.doStream(options);
    expect(bad.doStreamCalls).toHaveLength(2);
  });

  it("fails with the last error when every model fails", async () => {
    const model = createFallbackModel([{ model: failing(500), firstContentMs: 1000 }], {
      cooldowns: new Cooldowns(),
    });
    await expect(model.doStream(options)).rejects.toThrow("nope");
  });

  it("stops trying once the caller aborts", async () => {
    const second = good();
    const controller = new AbortController();
    const model = createFallbackModel(
      [
        {
          model: new MockLanguageModelV4({
            modelId: "slow",
            doStream: async () => {
              controller.abort();
              throw new Error("aborted");
            },
          }),
          firstContentMs: 1000,
        },
        { model: second, firstContentMs: 1000 },
      ],
      { cooldowns: new Cooldowns() },
    );
    await expect(model.doStream({ ...options, abortSignal: controller.signal })).rejects.toThrow();
    expect(second.doStreamCalls).toHaveLength(0);
  });
});

describe("when every model is busy", () => {
  /** Rate limited on the first call, fine on the next. */
  const busyOnce = (retryAfter: string) => {
    let calls = 0;
    return new MockLanguageModelV4({
      modelId: "busy",
      doStream: async () => {
        if (calls++ > 0) return streaming(hello)();
        throw Object.assign(new Error("slow down"), {
          statusCode: 429,
          responseHeaders: { "retry-after": retryAfter },
        });
      },
    });
  };
  const build = (busy: MockLanguageModelV4) =>
    createFallbackModel(
      [
        { model: busy, firstContentMs: 1000 },
        { model: failing(503), firstContentMs: 1000 },
      ],
      { cooldowns: new Cooldowns(), maxWaitMs: 200 },
    );

  it("waits for one that will be free soon", async () => {
    const busy = busyOnce("0.05");
    const started = performance.now();
    const { stream } = await build(busy).doStream(options);
    expect(await collect(stream)).toEqual(hello);
    expect(performance.now() - started).toBeGreaterThanOrEqual(45);
    expect(busy.doStreamCalls).toHaveLength(2);
  });

  it("gives up at once when the wait would be too long", async () => {
    const busy = busyOnce("30");
    await expect(build(busy).doStream(options)).rejects.toThrow("nope");
    expect(busy.doStreamCalls).toHaveLength(1);
  });

  it("waits only once", async () => {
    const busy = new MockLanguageModelV4({
      modelId: "busy",
      doStream: async () => {
        throw Object.assign(new Error("slow down"), {
          statusCode: 429,
          responseHeaders: { "retry-after": "0.01" },
        });
      },
    });
    await expect(build(busy).doStream(options)).rejects.toThrow("slow down");
    expect(busy.doStreamCalls).toHaveLength(2);
  });

  it("stops waiting when the caller aborts", async () => {
    const controller = new AbortController();
    const busy = busyOnce("0.15");
    const call = build(busy).doStream({ ...options, abortSignal: controller.signal });
    setTimeout(() => controller.abort(new Error("gone")), 20);
    await expect(call).rejects.toThrow("gone");
    expect(busy.doStreamCalls).toHaveLength(1);
  });
});

it("reads how long to wait from either provider, but never for a daily quota", () => {
  const google = '{"quotaId": "GenerateRequestsPerMinute", "retryDelay": "12.5s"}';
  expect(retryAfterMs({ statusCode: 429, responseBody: google })).toBe(12_500);
  expect(retryAfterMs({ statusCode: 429, responseHeaders: { "retry-after": "7" } })).toBe(7_000);
  expect(retryAfterMs({ statusCode: 429 })).toBeUndefined();
  expect(retryAfterMs({ statusCode: 503, responseHeaders: { "retry-after": "7" } })).toBe(
    undefined,
  );
  const daily = '{"quotaId": "GenerateRequestsPerDay", "retryDelay": "3s"}';
  expect(retryAfterMs({ statusCode: 429, responseBody: daily })).toBeUndefined();
  const groqDaily = "Rate limit reached on tokens per day (TPD)";
  expect(
    retryAfterMs({
      statusCode: 429,
      responseBody: groqDaily,
      responseHeaders: { "retry-after": "3" },
    }),
  ).toBeUndefined();
});

it("an exhausted daily quota cools down for much longer than a blip", () => {
  const daily = {
    statusCode: 429,
    responseBody: '{"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}',
  };
  expect(cooldownFor(daily)).toBeGreaterThan(cooldownFor({ statusCode: 429 }));
  expect(cooldownFor({ statusCode: 400 })).toBe(0);
});
