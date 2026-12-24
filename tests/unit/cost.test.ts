import { describe, expect, it } from "vitest";
import { costUsd } from "@/agent/cost";
import { candidates } from "@/agent/models";
import type { Env } from "@/lib/env";

describe("costUsd", () => {
  it("prices input and output tokens separately", () => {
    expect(costUsd("openai/gpt-oss-120b", 1_000_000, 1_000_000)).toBeCloseTo(1.04);
  });

  it("returns null for a model without a known price", () => {
    expect(costUsd("someone/new-model", 1_000, 1_000)).toBeNull();
  });

  // A fallback without a price turns the cost of a whole eval run into "n/a".
  it("knows the price of every Gemini and Groq model Genie can fall back to", () => {
    const env = {
      GEMINI_API_KEY: "test",
      GEMINI_MODEL: "gemini-3.5-flash-lite",
      GROQ_API_KEY: "test",
      GROQ_MODEL: "openai/gpt-oss-120b",
    } as Env;
    const ids = candidates(env).map((c) => c.model.modelId);
    expect(ids).toContain("openai/gpt-oss-20b");
    expect(ids.filter((id) => costUsd(id, 1, 1) === null)).toEqual([]);
  });
});
