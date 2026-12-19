import { parseArgs, type ParseArgsOptionsConfig } from "node:util";
import { loadCandles } from "../data/binance.ts";
import { randomWalk } from "../data/synthetic.ts";
import type { Candle } from "../types.ts";

export const DATA_OPTIONS = {
  symbol: { type: "string", default: "BTCUSDT" },
  interval: { type: "string", default: "1h" },
  days: { type: "string", default: "180" },
  /** Last day to include, YYYY-MM-DD, for testing on an older period. */
  end: { type: "string" },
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

/** The moment the data stops: the end of the --end day, or now. */
export function endOf(end: unknown): number {
  if (end === undefined) return Date.now();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(end)) ? Date.parse(String(end)) : NaN;
  if (Number.isNaN(day) || day + 86_400_000 > Date.now()) throw new Error("--end must be a past day, written YYYY-MM-DD");
  return day + 86_400_000;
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
  const now = endOf(values.end);
  const candles = await loadCandles(symbol, interval, days, now);
  return { candles, label: `${symbol} ${interval}, ${days} days to ${new Date(now).toISOString().slice(0, 10)} (${candles.length} bars)` };
}
