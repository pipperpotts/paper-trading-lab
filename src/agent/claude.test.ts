import { test } from "node:test";
import assert from "node:assert/strict";
import type Anthropic from "@anthropic-ai/sdk";
import { Budget, costUsd } from "./budget.ts";
import { buildPrompt, buildRequest, ClaudeReviewer } from "./claude.ts";
import type { ReviewInput } from "./reviewer.ts";
import { evolve } from "../evolve.ts";
import { runBacktest } from "../backtest.ts";
import { randomWalk } from "../data/synthetic.ts";
import { percentileAgainst, spread } from "../sweep.ts";
import { DEFAULT_SETTINGS, validateSettings } from "../strategy.ts";
import { DEFAULT_COSTS } from "../types.ts";

const candles = randomWalk({ seed: 4, bars: 400, startPrice: 54321 });
const seen = runBacktest(candles, DEFAULT_SETTINGS, DEFAULT_COSTS);
const input: ReviewInput = {
  settings: DEFAULT_SETTINGS,
  stats: seen.stats,
  trades: seen.trades,
  market: { change: 0.01, averageBarMove: 0.002, barMs: 3_600_000 },
  history: [],
};

/** A stand-in for the API: no network, no cost. */
function fakeClient(answer: unknown, stop_reason = "end_turn") {
  const state = { calls: 0 };
  const create = async () => {
    state.calls += 1;
    return {
      stop_reason,
      content: [
        { type: "thinking", thinking: "", signature: "x" },
        { type: "text", text: typeof answer === "string" ? answer : JSON.stringify(answer) },
      ],
      usage: { input_tokens: 1000, output_tokens: 400 },
    };
  };
  return { state, client: { messages: { create } } as unknown as Pick<Anthropic, "messages"> };
}

test("a suggestion changes one setting and its cost is recorded", async () => {
  const { client } = fakeClient({ setting: "stopPct", value: 0.02, reason: "Stops too tight." });
  const budget = new Budget(1);
  const p = await new ClaudeReviewer(client, budget).propose(input);
  assert.deepEqual(p.settings, { ...DEFAULT_SETTINGS, stopPct: 0.02 });
  assert.equal(budget.calls, 1);
  assert.ok(Math.abs(budget.spentUsd - (1000 * 0.1 + 400 * 0.5) / 1e6) < 1e-12);
});

test("no_change, refusals, cut-off and unreadable replies all leave the settings alone", async () => {
  const none = new ClaudeReviewer(fakeClient({ setting: "no_change", value: null, reason: "Thin." }).client, new Budget(1));
  assert.deepEqual(await none.propose(input), { settings: null, reason: "No change: Thin." });
  assert.equal(none.failedReplies, 0);
  const good = { setting: "stopPct", value: 0.02, reason: "x" };
  for (const fake of [fakeClient(good, "refusal"), fakeClient(good, "max_tokens"), fakeClient("not json"), fakeClient({ setting: "leverage", value: 20, reason: "x" })]) {
    const r = new ClaudeReviewer(fake.client, new Budget(1));
    assert.equal((await r.propose(input)).settings, null);
    assert.equal(r.failedReplies, 1);
  }
});

test("when a suggestion is required, the request offers no way to pass", async () => {
  const strict = JSON.stringify(buildRequest("claude-haiku-5-5", input, true));
  assert.ok(!strict.includes("no_change") && strict.includes("must suggest"));
  assert.ok(JSON.stringify(buildRequest("claude-haiku-5-5", input)).includes("no_change"));
  const r = new ClaudeReviewer(fakeClient({ setting: "no_change", value: null, reason: "x" }).client, new Budget(1), undefined, true);
  assert.equal((await r.propose(input)).settings, null);
  assert.equal(r.failedReplies, 1);
});

test("out-of-range and wrongly null values reach the judge and fail validation", async () => {
  for (const value of [5, null]) {
    const { client } = fakeClient({ setting: "stopPct", value, reason: "x" });
    const p = await new ClaudeReviewer(client, new Budget(1)).propose(input);
    assert.equal(validateSettings(p.settings!).length, 1);
  }
});

test("the cap stops the call before it is made", async () => {
  const { client, state } = fakeClient({ setting: "no_change", value: null, reason: "x" });
  await assert.rejects(() => new ClaudeReviewer(client, new Budget(0.001)).propose(input), /cap/);
  assert.equal(state.calls, 0);
});

test("calls running side by side can't overshoot the cap together", () => {
  const b = new Budget(1);
  b.reserve(0.6);
  assert.throws(() => b.reserve(0.6), /cap/);
  b.settle(0.6, 0.1);
  b.reserve(0.6);
});

test("a failed call counts as the worst case, not as free", async () => {
  const client = { messages: { create: async () => { throw new Error("network"); } } } as unknown as Pick<Anthropic, "messages">;
  const b = new Budget(1);
  await assert.rejects(() => new ClaudeReviewer(client, b).propose(input), /network/);
  assert.ok(b.spentUsd > 0.004);
});

test("a model with no listed price is refused", () => {
  assert.throws(() => costUsd("claude-mystery", 1, 1), /No price/);
  assert.throws(() => new ClaudeReviewer(fakeClient({}).client, new Budget(1), "claude-mystery"), /No price/);
});

test("the prompt gives away no prices or dates", () => {
  assert.ok(seen.trades.length > 0);
  const prompt = buildPrompt(input);
  for (const t of seen.trades) {
    assert.ok(!prompt.includes(String(Math.floor(t.entryPrice))));
    assert.ok(!prompt.includes(String(t.entryTime)));
  }
  assert.ok(!/BTC|USDT|2026/.test(prompt));
});

test("the loop passes earlier verdicts on and copes with no change", async () => {
  const lengths: number[] = [];
  const r = await evolve(
    randomWalk({ seed: 3, bars: 1000 }),
    DEFAULT_SETTINGS,
    {
      name: "alternating",
      propose: async (i) => {
        lengths.push(i.history.length);
        return lengths.length % 2 ? { settings: { ...i.settings, stopPct: 9 }, reason: "bad" } : { settings: null, reason: "pass" };
      },
    },
    DEFAULT_COSTS,
    { windowBars: 100, holdoutFraction: 0.3 },
  );
  assert.deepEqual(lengths, [0, 1, 1, 2, 2, 3]);
  assert.equal(r.steps.length, 6);
  assert.deepEqual(r.finalSettings, DEFAULT_SETTINGS);
});

test("spread and percentile", () => {
  assert.deepEqual(spread([4, 1, 3, 2, 5]), { runs: 5, min: 1, q1: 2, median: 3, q3: 4, max: 5 });
  assert.equal(percentileAgainst([1, 2, 3, 4], 3), 62.5);
  assert.equal(percentileAgainst([1, 1, 1, 1], 1), 50);
});
