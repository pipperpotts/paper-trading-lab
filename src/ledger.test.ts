import { test } from "node:test";
import assert from "node:assert/strict";
import { PaperLedger, liquidationPrice, type OpenOrder } from "./ledger.ts";
import type { Candle, Costs } from "./types.ts";

const FREE: Costs = { feeRate: 0, slippage: 0, maintenanceMargin: 0 };
const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`);
const bar = (open: number, high: number, low: number, closePrice: number, time = 1): Candle => ({
  time,
  open,
  high,
  low,
  close: closePrice,
  volume: 1,
});
const order = (o: Partial<OpenOrder>): OpenOrder => ({
  side: "long",
  price: 100,
  time: 0,
  equityFraction: 1,
  leverage: 2,
  stopPct: 0.1,
  takeProfitPct: null,
  ...o,
});

test("long with no costs: 2x on a 10% rise makes 20%", () => {
  const l = new PaperLedger(1000, FREE);
  assert.ok(l.open(order({})));
  close(l.position!.quantity, 20);
  const t = l.close(110, 1, "time")!;
  close(t.netPnl, 200);
  close(l.cash, 1200);
});

test("short with no costs: 1x on a 10% fall makes 10%", () => {
  const l = new PaperLedger(1000, FREE);
  l.open(order({ side: "short", leverage: 1 }));
  close(l.close(90, 1, "time")!.netPnl, 100);
  close(l.cash, 1100);
});

test("fees come out of committed cash on entry and from the proceeds on exit", () => {
  const l = new PaperLedger(1000, { feeRate: 0.001, slippage: 0, maintenanceMargin: 0 });
  l.open(order({}));
  const margin = 1000 / 1.002;
  close(l.position!.margin, margin);
  close(l.position!.entryFee, margin * 2 * 0.001);
  close(l.cash, 0);
  const t = l.close(100, 1, "time")!;
  close(t.fees, margin * 2 * 0.001 * 2);
  close(t.netPnl, -t.fees);
  close(l.cash, 1000 - t.fees);
});

test("slippage moves both fills against you", () => {
  const l = new PaperLedger(1000, { feeRate: 0, slippage: 0.01, maintenanceMargin: 0 });
  l.open(order({ leverage: 1 }));
  close(l.position!.entryPrice, 101);
  const t = l.close(101, 1, "time")!;
  close(t.exitPrice, 99.99);
  assert.ok(t.netPnl < 0);
});

test("at the liquidation price, margin left equals the maintenance requirement", () => {
  const p = liquidationPrice("long", 100, 20, 1000, 0.005);
  close(1000 + 20 * (p - 100), 20 * p * 0.005);
  const s = liquidationPrice("short", 100, 20, 1000, 0.005);
  close(1000 + 20 * (100 - s), 20 * s * 0.005);
});

test("a bar that opens past the stop fills at the open, not the stop", () => {
  const l = new PaperLedger(1000, FREE);
  l.open(order({ stopPct: 0.02 }));
  const t = l.checkBar(bar(95, 96, 94, 95))!;
  assert.equal(t.exitReason, "stop");
  close(t.exitPrice, 95);
  close(t.netPnl, 20 * -5);
});

test("a bar that touches both stop and take-profit counts as a stop", () => {
  const l = new PaperLedger(1000, FREE);
  l.open(order({ stopPct: 0.02, takeProfitPct: 0.02 }));
  const t = l.checkBar(bar(100, 103, 97, 100))!;
  assert.equal(t.exitReason, "stop");
  close(t.exitPrice, 98);
});

test("take-profit fills when only it is reached", () => {
  const l = new PaperLedger(1000, FREE);
  l.open(order({ stopPct: 0.02, takeProfitPct: 0.02 }));
  const t = l.checkBar(bar(100, 103, 99, 102))!;
  assert.equal(t.exitReason, "take_profit");
  close(t.exitPrice, 102);
});

test("a stop beyond the liquidation price means liquidation: the margin and entry fee are gone", () => {
  const l = new PaperLedger(1000, { feeRate: 0.0005, slippage: 0, maintenanceMargin: 0.005 });
  l.open(order({ leverage: 20, stopPct: 0.1 }));
  const p = l.position!;
  const t = l.checkBar(bar(100, 100, 80, 85))!;
  assert.equal(t.exitReason, "liquidation");
  close(t.netPnl, -(p.margin + p.entryFee));
  close(l.cash, 0);
});

test("isolated margin: a position can never lose more than its margin", () => {
  const l = new PaperLedger(1000, FREE);
  l.open(order({ equityFraction: 0.5, leverage: 5 }));
  l.close(1, 1, "time");
  close(l.cash, 500);
});

test("equity marks the open position at the given price", () => {
  const l = new PaperLedger(1000, FREE);
  l.open(order({ equityFraction: 0.5 }));
  close(l.equity(105), 500 + 500 + 10 * 5);
});

test("refuses a second position and bad orders", () => {
  const l = new PaperLedger(1000, FREE);
  assert.ok(l.open(order({})));
  assert.equal(l.open(order({})), false);
  const fresh = new PaperLedger(1000, FREE);
  assert.throws(() => fresh.open(order({ leverage: 0.5 })));
  assert.throws(() => fresh.open(order({ equityFraction: 1.5 })));
  assert.throws(() => fresh.open(order({ stopPct: 0 })));
});
