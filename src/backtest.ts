import { PaperLedger } from "./ledger.ts";
import { signalAt, type Settings } from "./strategy.ts";
import type { Candle, Costs, Side, Trade } from "./types.ts";

export interface Stats {
  startingCash: number;
  finalEquity: number;
  returnPct: number;
  /** Largest fall from a high point, as a positive percentage. */
  maxDrawdownPct: number;
  tradeCount: number;
  winRatePct: number;
  liquidations: number;
  feesPaid: number;
  /** Average net PnL per trade, in account currency. */
  expectancy: number;
  /** True if the account fell below 1% of its start and stopped trading. */
  blownUp: boolean;
}

export interface BacktestResult {
  stats: Stats;
  trades: Trade[];
  equityCurve: number[];
}

const BLOWN_UP_FRACTION = 0.01;

export function maxDrawdownPct(curve: readonly number[]): number {
  let peak = -Infinity;
  let worst = 0;
  for (const v of curve) {
    if (v > peak) peak = v;
    if (peak > 0) worst = Math.max(worst, (peak - v) / peak);
  }
  return worst * 100;
}

function statsFor(trades: Trade[], curve: number[], startingCash: number, blownUp: boolean): Stats {
  const finalEquity = curve.length ? curve[curve.length - 1]! : startingCash;
  const wins = trades.filter((t) => t.netPnl > 0).length;
  const net = trades.reduce((sum, t) => sum + t.netPnl, 0);
  return {
    startingCash,
    finalEquity,
    returnPct: (finalEquity / startingCash - 1) * 100,
    maxDrawdownPct: maxDrawdownPct([startingCash, ...curve]),
    tradeCount: trades.length,
    winRatePct: trades.length ? (wins / trades.length) * 100 : 0,
    liquidations: trades.filter((t) => t.exitReason === "liquidation").length,
    feesPaid: trades.reduce((sum, t) => sum + t.fees, 0),
    expectancy: trades.length ? net / trades.length : 0,
    blownUp,
  };
}

/**
 * Runs the rules over the candles with fake money. Signals are read at a bar's
 * close and acted on at the next bar's open. Any open position is closed at the
 * last close, so every result is in cash.
 */
export function runBacktest(
  candles: readonly Candle[],
  settings: Settings,
  costs: Costs,
  startingCash = 1000,
): BacktestResult {
  const ledger = new PaperLedger(startingCash, costs);
  const curve: number[] = [];
  let pending: Side | null = null;
  let entryIndex = -1;
  let cooldownUntil = -1;
  let blownUp = false;

  const afterClose = (trade: Trade | null, i: number) => {
    if (trade && trade.netPnl < 0) cooldownUntil = i + settings.cooldownBars;
  };

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i]!;

    if (pending && !ledger.position && !blownUp) {
      const opened = ledger.open({
        side: pending,
        price: c.open,
        time: c.time,
        equityFraction: settings.equityFraction,
        leverage: settings.leverage,
        stopPct: settings.stopPct,
        takeProfitPct: settings.takeProfitPct,
      });
      if (opened) entryIndex = i;
    }
    pending = null;

    if (ledger.position) {
      let trade = ledger.checkBar(c);
      if (!trade && i - entryIndex + 1 >= settings.maxHoldBars) trade = ledger.close(c.close, c.time, "time");
      afterClose(trade, i);
    }

    if (ledger.equity(c.close) < startingCash * BLOWN_UP_FRACTION && !ledger.position) blownUp = true;

    if (!ledger.position && !blownUp && i >= cooldownUntil && i < candles.length - 1) {
      pending = signalAt(candles, i, settings);
    }
    curve.push(ledger.equity(c.close));
  }

  const last = candles[candles.length - 1];
  if (ledger.position && last) {
    ledger.close(last.close, last.time, "end_of_data");
    curve[curve.length - 1] = ledger.cash;
  }

  return { stats: statsFor(ledger.trades, curve, startingCash, blownUp), trades: [...ledger.trades], equityCurve: curve };
}

/** Buys at the first open and holds to the last close, no leverage, paying the same costs. */
export function buyAndHold(candles: readonly Candle[], costs: Costs, startingCash = 1000): BacktestResult {
  const first = candles[0];
  if (!first) return { stats: statsFor([], [], startingCash, false), trades: [], equityCurve: [] };
  const entry = first.open * (1 + costs.slippage);
  const qty = startingCash / (1 + costs.feeRate) / entry;
  const curve = candles.map((c) => qty * c.close);
  const exit = candles[candles.length - 1]!.close * (1 - costs.slippage);
  curve[curve.length - 1] = qty * exit * (1 - costs.feeRate);
  return { stats: statsFor([], curve, startingCash, false), trades: [], equityCurve: curve };
}
