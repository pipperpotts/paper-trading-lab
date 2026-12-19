import { test } from "node:test";
import assert from "node:assert/strict";
import { buyAndHold, maxDrawdownPct, runBacktest } from "./backtest.ts";
import { DEFAULT_SETTINGS, signalAt, type Settings } from "./strategy.ts";
import { randomWalk } from "./data/synthetic.ts";
import type { Candle, Costs } from "./types.ts";

const FREE: Costs = { feeRate: 0, slippage: 0, maintenanceMargin: 0 };
const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`);
const series = (closes: number[]): Candle[] =>
  closes.map((c, i) => ({ time: i, open: i ? closes[i - 1]! : c, high: c * 1.0001, low: c * 0.9999, close: c, volume: 1 }));

test("flat prices: no trades, money unchanged", () => {
  const r = runBacktest(series(Array(100).fill(100)), DEFAULT_SETTINGS, FREE);
  assert.equal(r.stats.tradeCount, 0);
  close(r.stats.finalEquity, 1000);
  assert.equal(r.equityCurve.length, 100);
});

test("no look-ahead: a signal at bar i's close enters at bar i+1's open", () => {
  const closes = Array(30).fill(100);
  closes[20] = 105;
  for (let i = 21; i < 30; i++) closes[i] = 106;
  const candles = series(closes);
  const s: Settings = { ...DEFAULT_SETTINGS, lookbackBars: 2, entryThresholdPct: 0.01 };
  assert.equal(signalAt(candles, 19, s), null);
  assert.equal(signalAt(candles, 20, s), "long");
  const r = runBacktest(candles, s, FREE);
  assert.equal(r.trades[0]!.entryTime, 21);
  close(r.trades[0]!.entryPrice, candles[21]!.open);
});

test("an open position is closed at the end so results are in cash", () => {
  const closes = Array.from({ length: 40 }, (_, i) => 100 + i);
  const r = runBacktest(series(closes), { ...DEFAULT_SETTINGS, lookbackBars: 2, maxHoldBars: 1000, takeProfitPct: null }, FREE);
  assert.equal(r.trades.at(-1)!.exitReason, "end_of_data");
  close(r.stats.finalEquity, 1000 + r.trades.reduce((s, t) => s + t.netPnl, 0), 1e-6);
});

test("buy and hold: 100 to 150 with no costs is +50%", () => {
  const r = buyAndHold(series([100, 120, 150]), FREE);
  close(r.stats.finalEquity, 1500);
  close(r.stats.returnPct, 50);
});

test("buy and hold pays fees and slippage both ways", () => {
  const costs: Costs = { feeRate: 0.001, slippage: 0.001, maintenanceMargin: 0 };
  const r = buyAndHold(series([100, 100]), costs);
  close(r.stats.finalEquity, (1000 / 1.001 / 100.1) * 99.9 * 0.999);
});

test("max drawdown is the biggest fall from a high", () => {
  close(maxDrawdownPct([100, 120, 90, 130, 117]), 25);
  close(maxDrawdownPct([1, 2, 3]), 0);
});

test("same data and settings always give the same result", () => {
  const c = randomWalk({ seed: 7, bars: 2000 });
  assert.deepEqual(runBacktest(c, DEFAULT_SETTINGS, FREE).stats, runBacktest(c, DEFAULT_SETTINGS, FREE).stats);
});
