import { test } from "node:test";
import assert from "node:assert/strict";
import { evolve } from "./evolve.ts";
import { RandomReviewer, type Reviewer } from "./agent/reviewer.ts";
import { randomWalk } from "./data/synthetic.ts";
import { DEFAULT_SETTINGS, validateSettings } from "./strategy.ts";
import { DEFAULT_COSTS } from "./types.ts";

const candles = randomWalk({ seed: 3, bars: 3000 });
const opts = { windowBars: 100, holdoutFraction: 0.3 };

test("no decision ever looks at the holdout", async () => {
  const r = await evolve(candles, DEFAULT_SETTINGS, new RandomReviewer(1), DEFAULT_COSTS, opts);
  assert.equal(r.holdoutStart, 2100);
  assert.ok(r.steps.length > 0);
  for (const s of r.steps) {
    assert.ok(s.reviewed[1] <= r.holdoutStart && s.judged[1] <= r.holdoutStart);
    assert.equal(s.judged[0], s.reviewed[1], "the judge scores the window after the one reviewed");
  }
});

test("the random reviewer only proposes settings inside the limits", async () => {
  const reviewer = new RandomReviewer(5);
  let s = DEFAULT_SETTINGS;
  for (let i = 0; i < 200; i++) {
    s = (await reviewer.propose({ settings: s, stats: {} as never, trades: [], market: {} as never, history: [] }))!.settings;
    assert.deepEqual(validateSettings(s), []);
  }
});

test("same seed, same run", async () => {
  const a = await evolve(candles, DEFAULT_SETTINGS, new RandomReviewer(9), DEFAULT_COSTS, opts);
  const b = await evolve(candles, DEFAULT_SETTINGS, new RandomReviewer(9), DEFAULT_COSTS, opts);
  assert.deepEqual(a, b);
});

test("a reviewer that only breaks the rules changes nothing", async () => {
  const rogue: Reviewer = {
    name: "rogue",
    propose: async ({ settings }) => ({ settings: { ...settings, leverage: 100, equityFraction: 1 }, reason: "go big" }),
  };
  const r = await evolve(candles, DEFAULT_SETTINGS, rogue, DEFAULT_COSTS, opts);
  assert.ok(r.steps.every((s) => !s.accepted));
  assert.deepEqual(r.finalSettings, DEFAULT_SETTINGS);
});

test("refuses data too short for two review windows", async () => {
  await assert.rejects(() => evolve(candles.slice(0, 150), DEFAULT_SETTINGS, new RandomReviewer(1), DEFAULT_COSTS, opts));
});
