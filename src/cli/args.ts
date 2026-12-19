import { parseArgs, type ParseArgsOptionsConfig } from "node:util";
import { loadCandles } from "../data/binance.ts";
import { randomWalk } from "../data/synthetic.ts";
import type { Candle } from "../types.ts";

export const DATA_OPTIONS = {
  symbol: { type: "string", default: "BTCUSDT" },
  interval: { type: "string", default: "1h" },
  days: { type: "string", default: "180" },
  synthetic: { type: "boolean", default: false },
  seed: { type: "string", default: "1" },
} satisfies ParseArgsOptionsConfig;

export function parse(options: ParseArgsOptionsConfig): Record<string, string | boolean | undefined> {
  const { values } = parseArgs({ options: { ...DATA_OPTIONS, ...options }, allowPositionals: false });
  return values as Record<string, string | boolean | undefined>;
}

export function num(v: unknown, name: string): number {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`--${name} must be a number`);
  return n;
}

/** Real public candles, or with --synthetic a random walk with no edge (works offline). */
export async function candlesFrom(values: Record<string, unknown>): Promise<{ candles: Candle[]; label: string }> {
  const days = num(values.days, "days");
  if (values.synthetic) {
    const bars = Math.round(days * 24);
    return { candles: randomWalk({ seed: num(values.seed, "seed"), bars }), label: `synthetic random walk, ${bars} hourly bars` };
  }
  const symbol = String(values.symbol).toUpperCase();
  const interval = String(values.interval);
  const candles = await loadCandles(symbol, interval, days);
  return { candles, label: `${symbol} ${interval}, last ${days} days (${candles.length} bars)` };
}
