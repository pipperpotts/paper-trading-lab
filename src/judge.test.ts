import { test } from "node:test";
import assert from "node:assert/strict";
import { judgeChange } from "./judge.ts";
import { DEFAULT_SETTINGS, validateSettings, type Settings } from "./strategy.ts";
import type { Candle, Costs } from "./types.ts";

const FREE: Costs = { feeRate: 0, slippage: 0, maintenanceMargin: 0 };
const uptrend: Candle[] = Array.from({ length: 200 }, (_, i) => {
  const c = 100 * 1.005 ** i;
  return { time: i, open: c / 1.005, high: c * 1.002, low: (c / 1.005) * 0.999, close: c, volume: 1 };
});
const idle: Settings = { ...DEFAULT_SETTINGS, entryThresholdPct: 0.1 };
const eager: Settings = {
  ...DEFAULT_SETTINGS,
  lookbackBars: 2,
  entryThresholdPct: 0.001,
  takeProfitPct: 0.01,
  stopPct: 0.05,
  maxHoldBars: 3,
  cooldownBars: 0,
};

test("settings outside the hard limits are rejected with a reason", () => {
  assert.deepEqual(validateSettings(DEFAULT_SETTINGS), []);
  const errors = validateSettings({ ...DEFAULT_SETTINGS, leverage: 50, lookbackBars: 2.5 });
  assert.equal(errors.length, 2);
  const v = judgeChange(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, leverage: 50 }, uptrend, FREE);
  assert.equal(v.accepted, false);
  assert.match(v.reason, /leverage/);
});

test("a change that clearly does better on unseen data is accepted", () => {
  const v = judgeChange(idle, eager, uptrend, FREE);
  assert.equal(v.accepted, true, v.reason);
  assert.ok(v.candidate!.tradeCount >= 5);
});

test("a change that does worse is rejected", () => {
  assert.equal(judgeChange(eager, idle, uptrend, FREE).accepted, false);
});

test("a change with too few trades can't win, however good it looks", () => {
  const v = judgeChange(idle, eager, uptrend, FREE, { minImprovementPct: 0, maxExtraDrawdownPct: 100, minTrades: 1000 });
  assert.equal(v.accepted, false);
  assert.match(v.reason, /Too few trades/);
});

test("a change that deepens the drawdown beyond the allowance is rejected", () => {
  const v = judgeChange(idle, eager, uptrend, FREE, { minImprovementPct: 0, maxExtraDrawdownPct: -1, minTrades: 1 });
  assert.equal(v.accepted, false);
  assert.match(v.reason, /Drawdown/);
});
