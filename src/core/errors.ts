/**
 * Every failure a caller can act on has a stable code. MCP clients, the Genie agent
 * and the REST routes all branch on the code, never on the message text.
 */
export const ERROR_CODES = {
  VALIDATION_FAILED: 400,
  UNAUTHORIZED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  RESTAURANT_NOT_FOUND: 404,
  DISH_NOT_FOUND: 404,
  ORDER_NOT_FOUND: 404,
  CONFIRMATION_NOT_FOUND: 404,
  EMAIL_TAKEN: 409,
  RESTAURANT_CLOSED: 409,
  DISH_NOT_ALLOWED: 422,
  CART_RESTAURANT_MISMATCH: 409,
  CART_EMPTY: 409,
  OUTSIDE_DELIVERY_AREA: 422,
  QUANTITY_LIMIT: 422,
  NOT_IN_CART: 404,
  CONFIRMATION_REQUIRED: 409,
  CONFIRMATION_EXPIRED: 410,
  CONFIRMATION_ALREADY_USED: 409,
  CART_CHANGED_SINCE_PREVIEW: 409,
  HIGH_VALUE_CONFIRMATION_REQUIRED: 409,
  CANNOT_CANCEL: 409,
  RATE_LIMITED: 429,
  VOICE_UNAVAILABLE: 503,
  AGENT_UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export class DomainError extends Error {
  readonly code: ErrorCode;
  /** One sentence telling the caller (often an LLM) what to do next. */
  readonly hint?: string;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    options: { hint?: string; details?: Record<string, unknown> } = {},
  ) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.hint = options.hint;
    this.details = options.details;
  }

  get httpStatus(): number {
    return ERROR_CODES[this.code];
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      ...(this.hint ? { hint: this.hint } : {}),
      ...(this.details ? { details: this.details } : {}),
    };
  }
}

export function isDomainError(err: unknown): err is DomainError {
  return err instanceof DomainError;
}
