import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Candle } from "../types.ts";

/**
 * Historical candles from Binance's public market-data mirror. Read-only, no
 * account and no key: it cannot place orders.
 */
const BASE = "https://data-api.binance.vision/api/v3/klines";
const PAGE = 1000;

export const INTERVAL_MS: Record<string, number> = {
  "1m": 60_000,
  "5m": 300_000,
  "15m": 900_000,
  "1h": 3_600_000,
  "4h": 14_400_000,
  "1d": 86_400_000,
};

/** Turns Binance's array rows into candles. Rows look like [openTime, "open", "high", "low", "close", "volume", ...]. */
export function parseKlines(rows: unknown): Candle[] {
  if (!Array.isArray(rows)) throw new Error("Expected an array of klines");
  return rows.map((r, i) => {
    if (!Array.isArray(r) || r.length < 6) throw new Error(`Bad kline row at ${i}`);
    const c: Candle = {
      time: Number(r[0]),
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
      volume: Number(r[5]),
    };
    if (![c.time, c.open, c.high, c.low, c.close, c.volume].every(Number.isFinite)) {
      throw new Error(`Non-numeric kline row at ${i}`);
    }
    return c;
  });
}

export async function fetchCandles(symbol: string, interval: string, startTime: number, endTime: number): Promise<Candle[]> {
  const step = INTERVAL_MS[interval];
  if (!step) throw new Error(`Unsupported interval ${interval}. Use one of ${Object.keys(INTERVAL_MS).join(", ")}`);
  if (!/^[A-Z0-9]{5,20}$/.test(symbol)) throw new Error(`Unexpected symbol ${symbol}`);
  const out: Candle[] = [];
  let from = startTime;
  while (from < endTime) {
    const url = `${BASE}?symbol=${symbol}&interval=${interval}&startTime=${from}&endTime=${endTime}&limit=${PAGE}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`Binance data returned ${res.status} for ${symbol} ${interval}`);
    const page = parseKlines(await res.json());
    if (page.length === 0) break;
    out.push(...page);
    from = page[page.length - 1]!.time + step;
    if (page.length < PAGE) break;
  }
  // Drop the bar that is still forming: it would leak a price that is not final.
  const lastClosedOpen = Math.floor(Date.now() / step) * step - step;
  return out.filter((c) => c.time <= lastClosedOpen);
}

/** Same as fetchCandles but cached under data/cache, so repeat runs use identical data. */
export async function loadCandles(symbol: string, interval: string, days: number, now = Date.now(), cacheDir = "data/cache"): Promise<Candle[]> {
  const step = INTERVAL_MS[interval];
  if (!step) throw new Error(`Unsupported interval ${interval}`);
  // Snap to whole days so the cache key is stable within a day.
  const end = Math.floor(now / 86_400_000) * 86_400_000;
  const start = end - days * 86_400_000;
  const file = join(cacheDir, `${symbol}-${interval}-${start}-${end}.json`);
  try {
    return parseKlines(JSON.parse(await readFile(file, "utf8")).map((c: Candle) => [c.time, c.open, c.high, c.low, c.close, c.volume]));
  } catch {
    const candles = await fetchCandles(symbol, interval, start, end - 1);
    await mkdir(cacheDir, { recursive: true });
    await writeFile(file, JSON.stringify(candles));
    return candles;
  }
}
