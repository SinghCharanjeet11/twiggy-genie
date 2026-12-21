import type { z } from "zod";
import { logger } from "@/lib/logger";
import { DomainError, type ErrorCode } from "../errors";
import { insertToolCall } from "../repositories/audit";
import { loadCustomer } from "../services/context";
import type { ToolContext, ToolDefinition } from "./definitions";

export interface ToolError {
  code: ErrorCode | "INTERNAL_ERROR";
  message: string;
  hint?: string;
  details?: Record<string, unknown>;
}

export type ToolResult<T = unknown> =
  { ok: true; data: T; latencyMs: number } | { ok: false; error: ToolError; latencyMs: number };

function toToolError(err: unknown): ToolError {
  if (err instanceof DomainError) {
    return {
      code: err.code,
      message: err.message,
      ...(err.hint ? { hint: err.hint } : {}),
      ...(err.details ? { details: err.details } : {}),
    };
  }
  // Unexpected failures are logged in full but never shown: they can carry SQL or internals.
  return {
    code: "INTERNAL_ERROR",
    message: "Something went wrong on our side. Try again in a moment.",
  };
}

function validationError(issues: z.core.$ZodIssue[]): ToolError {
  return {
    code: "VALIDATION_FAILED",
    message: "Invalid arguments.",
    hint: issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "),
  };
}

/**
 * Runs one tool for one user. Both adapters (MCP and the Genie agent) go through
 * here, so validation, the guardrails, error shapes and the audit log are identical
 * whichever client is calling.
 */
export async function executeTool<I extends z.ZodObject, O extends z.ZodType>(
  tool: ToolDefinition<I, O>,
  rawInput: unknown,
  ctx: ToolContext,
): Promise<ToolResult<z.output<O>>> {
  const started = performance.now();
  let result: ToolResult<z.output<O>>;

  const parsed = tool.input.safeParse(rawInput ?? {});
  if (!parsed.success) {
    result = { ok: false, error: validationError(parsed.error.issues), latencyMs: 0 };
  } else {
    try {
      const customer = await loadCustomer(ctx.db, ctx.userId, ctx.constraints);
      const output = await tool.run(customer, parsed.data, ctx);
      result = { ok: true, data: tool.output.parse(output), latencyMs: 0 };
    } catch (err) {
      if (!(err instanceof DomainError)) logger.error("tool failed", { tool: tool.name, err });
      result = { ok: false, error: toToolError(err), latencyMs: 0 };
    }
  }

  result.latencyMs = Math.round(performance.now() - started);
  await audit(tool.name, rawInput, result, ctx);
  return result;
}

/** A failed audit write must never fail the user's order, so it is logged and swallowed. */
async function audit(tool: string, input: unknown, result: ToolResult, ctx: ToolContext) {
  try {
    await insertToolCall(ctx.db, {
      userId: ctx.userId,
      conversationId: ctx.conversationId ?? null,
      source: ctx.source,
      tool,
      input: input ?? {},
      resultCode: result.ok ? "OK" : result.error.code,
      latencyMs: result.latencyMs,
    });
  } catch (err) {
    logger.error("audit write failed", { tool, err });
  }
}
