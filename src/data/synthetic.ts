import { seededRandom } from "../rng.ts";
import type { Candle } from "../types.ts";

/**
 * A random-walk price series with no edge in it, for tests and offline runs.
 * Any strategy that "wins" here is winning by luck, which makes it a useful control.
 */
export function randomWalk(opts: {
  seed: number;
  bars: number;
  startPrice?: number;
  /** Typical move per bar, as a fraction. */
  volatility?: number;
  /** Average move per bar, as a fraction. */
  drift?: number;
  startTime?: number;
  barMs?: number;
}): Candle[] {
  const rand = seededRandom(opts.seed);
  const vol = opts.volatility ?? 0.004;
  const drift = opts.drift ?? 0;
  const barMs = opts.barMs ?? 3_600_000;
  let price = opts.startPrice ?? 100;
  let time = opts.startTime ?? Date.UTC(2026, 0, 1);
  const out: Candle[] = [];
  for (let i = 0; i < opts.bars; i++) {
    const open = price;
    // Sum of uniforms: roughly normal, fat enough for tests.
    const shock = (rand() + rand() + rand() - 1.5) * 2 * vol;
    const close = open * (1 + drift + shock);
    const wick = Math.abs(shock) * 0.5 + vol * rand();
    const high = Math.max(open, close) * (1 + wick * rand());
    const low = Math.min(open, close) * (1 - wick * rand());
    out.push({ time, open, high, low, close, volume: 1 });
    price = close;
    time += barMs;
  }
  return out;
}
