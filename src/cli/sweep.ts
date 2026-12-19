// The eval: does Claude beat blind luck on data nobody has looked at?
// Free:  npm run sweep                                    random reviewer only
// Free:  npm run sweep -- --claude-runs 5 --estimate      counts tokens, prints a cost, spends nothing
// PAID:  npm run sweep -- --claude-runs 5 --max-cost 1    stops before it can pass the cap (US dollars)
// Add --must-suggest for a like-for-like test, and --end YYYY-MM-DD for an older period.
import { mkdir, writeFile } from "node:fs/promises";
import Anthropic from "@anthropic-ai/sdk";
import { Budget, costUsd } from "../agent/budget.ts";
import { buildRequest, ClaudeReviewer, DEFAULT_MODEL, MAX_TOKENS } from "../agent/claude.ts";
import { RandomReviewer, type ReviewInput } from "../agent/reviewer.ts";
import { evolve, type EvolveResult } from "../evolve.ts";
import { DEFAULT_SETTINGS } from "../strategy.ts";
import { percentileAgainst, spread } from "../sweep.ts";
import { DEFAULT_COSTS, type Candle } from "../types.ts";
import { candlesFrom, endOf, num, parse } from "./args.ts";

const values = parse({
  symbols: { type: "string", default: "BTCUSDT,ETHUSDT,SOLUSDT" },
  seeds: { type: "string", default: "200" },
  "claude-runs": { type: "string", default: "0" },
  "max-cost": { type: "string" },
  estimate: { type: "boolean", default: false },
  "must-suggest": { type: "boolean", default: false },
});
const seeds = num(values.seeds, "seeds");
const claudeRuns = num(values["claude-runs"], "claude-runs");
const mustSuggest = values["must-suggest"] === true;
const model = process.env.REVIEW_MODEL || DEFAULT_MODEL;
const opts = { windowBars: 168, holdoutFraction: 0.3 };
const f = (n: number) => n.toFixed(2).padStart(8);

const startedAt = new Date().toISOString();
const dataEnd = new Date(endOf(values.end)).toISOString();
const markets: { symbol: string; candles: Candle[] }[] = [];
for (const symbol of String(values.symbols).split(",")) {
  markets.push({ symbol, candles: (await candlesFrom({ ...values, symbol })).candles });
}

if (values.estimate) {
  await estimate();
} else {
  if (claudeRuns > 0 && values["max-cost"] === undefined) {
    throw new Error("Claude runs cost money: set a cap with --max-cost (US dollars), or use --estimate");
  }
  await sweep();
}

async function estimate(): Promise<void> {
  const client = new Anthropic();
  let calls = 0;
  let inputTokens = 0;
  for (const { symbol, candles } of markets) {
    const inputs: ReviewInput[] = [];
    const random = new RandomReviewer(1);
    await evolve(candles, DEFAULT_SETTINGS, { name: "recorder", propose: (i) => (inputs.push(i), random.propose(i)) }, DEFAULT_COSTS, opts);
    // The last review carries the longest history, so using its size for every call errs high.
    // Claude's reasons are wordier than the random reviewer's, hence the extra allowance.
    const counted = await client.messages.countTokens(buildRequest(model, inputs.at(-1)!, mustSuggest));
    const input_tokens = counted.input_tokens + 1500;
    console.log(`${symbol}: ${inputs.length} reviews per run, up to about ${input_tokens} input tokens each`);
    calls += inputs.length * claudeRuns;
    inputTokens += input_tokens * inputs.length * claudeRuns;
  }
  console.log(`\n${calls} calls to ${model}, ${inputTokens} input tokens. Output is a guess until the first run:`);
  for (const out of [500, 2000, MAX_TOKENS]) {
    console.log(`  ${String(out).padStart(5)} output tokens per call: $${costUsd(model, inputTokens, calls * out).toFixed(3)}`);
  }
  console.log("\nCounting tokens is free. Nothing was spent.");
}

async function sweep(): Promise<void> {
  const budget = claudeRuns > 0 ? new Budget(num(values["max-cost"], "max-cost")) : null;
  const report: unknown[] = [];
  for (const { symbol, candles } of markets) {
    const random: EvolveResult[] = [];
    for (let s = 1; s <= seeds; s++) random.push(await evolve(candles, DEFAULT_SETTINGS, new RandomReviewer(s), DEFAULT_COSTS, opts));
    const control = random.map((r) => r.holdout.evolved.returnPct);
    const base = random[0]!.holdout;
    const sp = spread(control);
    console.log(`\n${symbol}: holdout return %, ${random[0]!.steps.length} weekly reviews per run`);
    console.log(`  Starting rules  ${f(base.start.returnPct)}`);
    console.log(`  Buy and hold    ${f(base.buyAndHold.returnPct)}`);
    console.log(`  Random x${sp.runs}: min ${f(sp.min)}  lower quarter ${f(sp.q1)}  median ${f(sp.median)}  upper quarter ${f(sp.q3)}  max ${f(sp.max)}`);

    const claude: { result: EvolveResult; failedReplies: number }[] = [];
    if (budget) {
      const client = new Anthropic();
      // allSettled, so one failed or capped run doesn't throw away results already paid for.
      const settled = await Promise.allSettled(
        Array.from({ length: claudeRuns }, async () => {
          const reviewer = new ClaudeReviewer(client, budget, model, mustSuggest);
          const result = await evolve(candles, DEFAULT_SETTINGS, reviewer, DEFAULT_COSTS, opts);
          return { result, failedReplies: reviewer.failedReplies };
        }),
      );
      for (const s of settled) {
        if (s.status === "fulfilled") claude.push(s.value);
        else {
          console.log(`  Claude run FAILED: ${s.reason instanceof Error ? s.reason.message : String(s.reason)}`);
          process.exitCode = 1;
        }
      }
      for (const { result, failedReplies } of claude) {
        const ret = result.holdout.evolved.returnPct;
        const kept = result.steps.filter((x) => x.accepted).length;
        console.log(`  Claude          ${f(ret)}  beats ${percentileAgainst(control, ret).toFixed(0)}% of random, ${kept} changes kept, ${failedReplies} failed replies`);
      }
    }
    report.push({ symbol, control, start: base.start, buyAndHold: base.buyAndHold, claude });
  }
  if (budget) console.log(`\nSpent $${budget.spentUsd.toFixed(4)} on ${budget.calls} calls (cap $${budget.capUsd}).`);
  await mkdir("runs", { recursive: true });
  const file = `runs/sweep-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  await writeFile(file, JSON.stringify({ startedAt, dataEnd, mustSuggest, interval: values.interval, days: num(values.days, "days"), model: budget ? model : null, opts, spentUsd: budget?.spentUsd ?? 0, markets: report }, null, 2));
  console.log(`\nFull log: ${file}`);
}
