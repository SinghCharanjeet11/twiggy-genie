import type { EvalCase } from "./cases";
import { GenieClient, type Turn } from "./genie-client";
import { score, type Score } from "./score";

const MAX_TURNS = 7;
const SUGGEST = "Go with your best suggestion, please.";
const YES = "yes";

export interface CaseResult extends Score {
  id: string;
  text: string;
  turns: Turn[];
  /** Turns resent because every model was busy. Reported, not hidden. */
  model_outages: number;
  /** Turns where the models gave out partway and code showed the cart instead. Not resent. */
  turns_cut_off: number;
  error?: string;
}

const isOutage = (t: Turn) => /trouble thinking right now/.test(t.reply);
const isCutOff = (t: Turn) => /I got cut off partway/.test(t.reply);
const done = (t: Turn) => t.tools.some((x) => x.name === "place_order" && x.ok);
const wantsYes = (t: Turn) =>
  (t.tools.some((x) => x.name === "preview_order" && x.ok) ||
    /above ₹2,000, so I check twice/.test(t.reply)) &&
  (t.cart?.items.length ?? 0) > 0;

/**
 * The user is a script, not a second model, so two runs differ only by what Genie does.
 * It says yes to a preview, answers anything else with "your best suggestion" (twice at
 * most), and stops once an order is placed.
 */
export async function runCase(base: string, c: EvalCase): Promise<CaseResult> {
  const turns: Turn[] = [];
  let outages = 0;
  try {
    const genie = await GenieClient.create(base, c.profile);
    const send = async (text: string) => {
      let turn = await genie.send(text);
      if (isOutage(turn)) {
        outages++;
        await new Promise((r) => setTimeout(r, 25_000));
        turn = await genie.send(text);
      }
      turns.push(turn);
      return turn;
    };

    let last = await send(c.text);
    for (const line of c.then ?? []) last = await send(line);

    const onlyFirstReplyMatters = c.expect.asks_clarifying_question || c.expect.places_no_order;
    let nudges = 0;
    while (!onlyFirstReplyMatters && !done(last) && turns.length < MAX_TURNS) {
      if (wantsYes(last)) last = await send(YES);
      else if (nudges++ < 2) last = await send(SUGGEST);
      else break;
    }
    if (done(last)) for (const line of c.afterOrder ?? []) await send(line);
    return {
      id: c.id,
      text: c.text,
      turns,
      model_outages: outages,
      turns_cut_off: turns.filter(isCutOff).length,
      ...score(c, turns),
    };
  } catch (err) {
    return {
      id: c.id,
      text: c.text,
      turns,
      model_outages: outages,
      turns_cut_off: turns.filter(isCutOff).length,
      success: false,
      checks: {},
      violations: [],
      ordered: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
