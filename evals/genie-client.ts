import { randomUUID } from "node:crypto";
import type { CartView } from "../src/core/services/cart";
import type { TurnUsage } from "../src/agent/turn";
import type { EvalCase } from "./cases";

export interface ToolRecord {
  name: string;
  input: Record<string, unknown>;
  ok: boolean;
  errorCode?: string;
  data?: Record<string, unknown>;
}

export interface Turn {
  user: string;
  reply: string;
  tools: ToolRecord[];
  cart: CartView | null;
  usage: TurnUsage | null;
  /** Wall clock as the user feels it, network included. */
  ms: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function post(url: string, body: unknown, token?: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    if (res.status !== 429 || attempt >= 3) return res;
    await sleep(1000 * Math.min(60, Number(res.headers.get("retry-after") ?? 10)));
  }
}

/** Talks to a running Genie over HTTP, as a new user with the given profile. */
export class GenieClient {
  private readonly conversationId = randomUUID();
  private constructor(
    private readonly base: string,
    private readonly token: string,
  ) {}

  static async create(base: string, profile: EvalCase["profile"]): Promise<GenieClient> {
    const res = await post(`${base}/api/eval/token`, profile);
    if (!res.ok) throw new Error(`eval token: HTTP ${res.status} ${await res.text()}`);
    return new GenieClient(base, ((await res.json()) as { token: string }).token);
  }

  async send(text: string): Promise<Turn> {
    const started = performance.now();
    const res = await post(
      `${this.base}/api/chat`,
      { conversation_id: this.conversationId, text },
      this.token,
    );
    if (!res.ok) throw new Error(`chat: HTTP ${res.status} ${await res.text()}`);

    const turn: Turn = { user: text, reply: "", tools: [], cart: null, usage: null, ms: 0 };
    const calls = new Map<string, ToolRecord>();
    for (const line of (await res.text()).split("\n")) {
      if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
      const e = JSON.parse(line.slice(6));
      if (e.type === "text-start" && turn.reply) turn.reply += "\n";
      if (e.type === "text-delta") turn.reply += e.delta;
      if (e.type === "tool-input-available") {
        const record: ToolRecord = { name: e.toolName, input: e.input, ok: false };
        calls.set(e.toolCallId, record);
        turn.tools.push(record);
      }
      if (e.type === "tool-output-available") {
        const record = calls.get(e.toolCallId);
        if (record) {
          record.ok = e.output.ok;
          record.data = e.output.data;
          record.errorCode = e.output.error?.code;
        }
      }
      if (e.type === "data-cart") turn.cart = e.data;
      if (e.type === "data-usage") turn.usage = e.data;
    }
    turn.ms = Math.round(performance.now() - started);
    return turn;
  }
}
