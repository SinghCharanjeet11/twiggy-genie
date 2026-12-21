import { afterEach, describe, expect, it, vi } from "vitest";
import { envProblems } from "@/lib/env";

afterEach(() => vi.unstubAllEnvs());

describe("envProblems", () => {
  it("names missing or invalid variables without revealing values", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:secret-password@host/db");
    vi.stubEnv("SESSION_SECRET", "too-short");
    vi.stubEnv("APP_URL", "twiggy.vercel.app");
    const problems = envProblems();
    expect(problems).toEqual(["SESSION_SECRET", "APP_URL"]);
    expect(JSON.stringify(problems)).not.toContain("secret-password");
  });

  it("is empty when the environment is valid", () => {
    vi.stubEnv("DATABASE_URL", "postgresql://u:p@host/db");
    vi.stubEnv("SESSION_SECRET", "x".repeat(43));
    vi.stubEnv("APP_URL", "https://twiggy.vercel.app");
    expect(envProblems()).toEqual([]);
  });
});
