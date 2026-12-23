import { z } from "zod";

/**
 * Environment, validated once on first use. A missing or malformed variable fails
 * fast with a message naming it, instead of surfacing later as an odd runtime error.
 */
const schema = z.object({
  DATABASE_URL: z.url(),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  APP_URL: z.url().default("http://localhost:3000"),
  SIM_SPEED: z.coerce.number().positive().max(600).default(1),
  ENFORCE_OPEN_HOURS: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-3.5-flash-lite"),
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: z.string().default("openai/gpt-oss-120b"),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_MODEL: z.string().default("z-ai/glm-5.3:free"),
  SARVAM_API_KEY: z.string().optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/**
 * Names of the variables that are missing or invalid, never their values. Safe to
 * expose in a health check, so a misconfigured deploy says what's wrong.
 */
export function envProblems(): string[] {
  const parsed = schema.safeParse(process.env);
  return parsed.success ? [] : [...new Set(parsed.error.issues.map((i) => i.path.join(".")))];
}

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${problems}`);
  }
  cached = parsed.data;
  return cached;
}
