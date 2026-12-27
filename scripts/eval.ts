/**
 * Runs Genie end to end against a running server and scores every task.
 *
 *   npm run eval                                        # the 40 intents, our own cases and the new requests
 *   npm run eval -- --target https://your-app.vercel.app
 *   npm run eval -- --set new                           # only the 30 new requests
 *   npm run eval -- --only 1,5,hinglish --verbose
 *
 * Writes evals/results/<time>.json (full transcripts) and evals/results/latest.md,
 * or latest-<set>.md when only one set runs.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { DATASET_CASES, OWN_CASES, type EvalCase } from "../evals/cases";
import { NEW_CASES } from "../evals/new-requests";
import { runCase, type CaseResult } from "../evals/run-case";

const { values: args } = parseArgs({
  options: {
    target: { type: "string", default: "http://localhost:3000" },
    only: { type: "string" },
    set: { type: "string" },
    concurrency: { type: "string", default: "3" },
    verbose: { type: "boolean", default: false },
  },
});
const base = args.target.replace(/\/$/, "");

const percentile = (xs: number[], p: number) =>
  [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))] ?? 0;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function summarise(results: CaseResult[]) {
  const turns = results.flatMap((r) => r.turns);
  const modelTurns = turns.filter((t) => t.usage?.model);
  const costs = turns.map((t) => t.usage?.cost_usd ?? null);
  const models: Record<string, number> = {};
  for (const t of modelTurns) models[t.usage!.model!] = (models[t.usage!.model!] ?? 0) + 1;
  const n = results.length || 1;
  return {
    tasks: results.length,
    succeeded: results.filter((r) => r.success).length,
    violations: sum(results.map((r) => r.violations.length)),
    orders_placed: results.filter((r) => r.ordered).length,
    avg_tool_calls: +(sum(turns.map((t) => t.tools.length)) / n).toFixed(1),
    avg_turns: +(turns.length / n).toFixed(1),
    turn_latency_p50_ms: percentile(
      turns.map((t) => t.ms),
      0.5,
    ),
    turn_latency_p95_ms: percentile(
      turns.map((t) => t.ms),
      0.95,
    ),
    model_turn_latency_p50_ms: percentile(
      modelTurns.map((t) => t.ms),
      0.5,
    ),
    avg_tokens_per_task: Math.round(
      sum(turns.map((t) => (t.usage?.input_tokens ?? 0) + (t.usage?.output_tokens ?? 0))) / n,
    ),
    /** Null if any turn ran on a model whose price we don't know. */
    avg_cost_usd_per_task: costs.includes(null) ? null : +(sum(costs as number[]) / n).toFixed(5),
    model_outages: sum(results.map((r) => r.model_outages)),
    turns_cut_off: sum(results.map((r) => r.turns_cut_off)),
    turns_by_model: models,
  };
}
type Summary = ReturnType<typeof summarise>;

function row(label: string, s: Summary): string {
  const cost = s.avg_cost_usd_per_task === null ? "n/a" : `$${s.avg_cost_usd_per_task.toFixed(4)}`;
  return `| ${label} | ${s.succeeded}/${s.tasks} (${Math.round((100 * s.succeeded) / (s.tasks || 1))}%) | ${s.violations} | ${s.avg_tool_calls} | ${(s.turn_latency_p50_ms / 1000).toFixed(1)} s / ${(s.turn_latency_p95_ms / 1000).toFixed(1)} s | ${s.avg_tokens_per_task.toLocaleString("en-IN")} | ${cost} |`;
}

function markdown(groups: Array<[string, CaseResult[]]>, all: Summary): string {
  const lines = [
    `Run on ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC against ${base}.`,
    `Model turns: ${
      Object.entries(all.turns_by_model)
        .map(([m, n]) => `${m} ${n}`)
        .join(", ") || "none"
    }. Turns resent because every model was busy: ${all.model_outages}. Turns cut off partway: ${all.turns_cut_off}.`,
    "",
    "| Set | Task success | Constraint violations | Tool calls per task | Turn latency p50 / p95 | Tokens per task | Cost per task |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...groups.map(([label, rs]) => row(label, summarise(rs))),
  ];
  const failures = groups.flatMap(([, rs]) => rs).filter((r) => !r.success);
  if (failures.length) {
    lines.push("", "Failures:", "");
    for (const f of failures) {
      const why =
        f.error ??
        [
          ...Object.entries(f.checks)
            .filter(([, ok]) => !ok)
            .map(([k]) => k),
          ...f.violations,
        ].join(", ");
      lines.push(`- **${f.id}** "${f.text}": ${why}`);
    }
  }
  return lines.join("\n") + "\n";
}

async function pool(cases: EvalCase[], size: number): Promise<CaseResult[]> {
  const results: CaseResult[] = new Array(cases.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < cases.length; i = next++) {
      const r = (results[i] = await runCase(base, cases[i]!));
      const bad = Object.entries(r.checks)
        .filter(([, ok]) => !ok)
        .map(([k]) => k);
      console.log(
        `${r.success ? "✓" : "✗"} ${r.id.padEnd(4)} ${r.text.slice(0, 60).padEnd(60)} ${r.turns.length} turns  ${r.ordered ? `₹${r.ordered.total}` : "no order"}  ${[...bad, ...r.violations, r.error ?? ""].filter(Boolean).join(", ")}`,
      );
      if (args.verbose || !r.success)
        for (const t of r.turns)
          console.log(
            `     > ${t.user}\n       [${t.tools.map((x) => `${x.name}${JSON.stringify(x.input)}${x.ok ? "" : ` ${x.errorCode}`}`).join(" ")}] ${t.usage?.model ?? "code"} ${t.ms} ms\n       ${t.reply.replace(/\n/g, "\n       ")}`,
          );
    }
  };
  await Promise.all(Array.from({ length: size }, worker));
  return results;
}

/** Search and menu results are most of the bytes and can be fetched again; the rest is kept. */
function withoutListings(_key: string, value: unknown) {
  const call = value as { name?: string; data?: unknown } | null;
  if (call?.data && (call.name === "search_restaurants" || call.name === "get_menu")) {
    return { ...call, data: undefined };
  }
  return value;
}

async function main() {
  const only = args.only?.split(",");
  const sets: Array<[key: string, label: string, cases: EvalCase[]]> = [
    ["dataset", "Dataset intents", DATASET_CASES],
    ["own", "Our own cases", OWN_CASES],
    ["new", "New requests", NEW_CASES],
  ];
  if (args.set && !sets.some(([key]) => key === args.set)) throw new Error(`No set "${args.set}".`);
  const cases = sets
    .filter(([key]) => !args.set || key === args.set)
    .flatMap(([, , cs]) => cs)
    .filter((c) => !only || only.includes(c.id));
  console.log(`${cases.length} tasks against ${base}\n`);

  const results = await pool(cases, Number(args.concurrency));
  const groups = sets.map(([, label, cs]): [string, CaseResult[]] => [
    label,
    results.filter((r) => cs.some((c) => c.id === r.id)),
  ]);
  const summary = summarise(results);
  const md = markdown(
    groups.filter(([, rs]) => rs.length),
    summary,
  );
  console.log(`\n${md}`);

  if (!only) {
    mkdirSync("evals/results", { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    writeFileSync(
      `evals/results/${stamp}.json`,
      JSON.stringify({ target: base, summary, results }, withoutListings, 1),
    );
    writeFileSync(`evals/results/latest${args.set ? `-${args.set}` : ""}.md`, md);
  }
  if (summary.violations) process.exitCode = 1;
}

void main();
