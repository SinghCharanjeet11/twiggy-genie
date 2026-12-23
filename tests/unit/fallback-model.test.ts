import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { cooldownFor, Cooldowns, createFallbackModel } from "@/agent/fallback-model";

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

it("an exhausted daily quota cools down for much longer than a blip", () => {
  const daily = {
    statusCode: 429,
    responseBody: '{"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}',
  };
  expect(cooldownFor(daily)).toBeGreaterThan(cooldownFor({ statusCode: 429 }));
  expect(cooldownFor({ statusCode: 400 })).toBe(0);
});
