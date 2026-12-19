import type { Candle, Side } from "./types.ts";

/**
 * Every rule the engine follows lives in this one settings object. The reviewer
 * (random or Claude) may only propose a new copy of it: it never writes code and
 * never places trades.
 */
export interface Settings {
  /** Bars to look back when measuring momentum. */
  lookbackBars: number;
  /** Enter when price has moved more than this fraction over the lookback. */
  entryThresholdPct: number;
  /** Stop distance from entry, as a fraction. */
  stopPct: number;
  /** Take-profit distance from entry, or null for none. */
  takeProfitPct: number | null;
  leverage: number;
  /** Share of free cash put into each trade, 0 to 1. */
  equityFraction: number;
  /** Bars to sit out after a losing trade. */
  cooldownBars: number;
  /** Close the trade after this many bars whatever happens. */
  maxHoldBars: number;
  allowShort: boolean;
}

type NumericKey = Exclude<keyof Settings, "allowShort" | "takeProfitPct">;

/** Hard limits. A proposal outside them is rejected, not clamped, so the reviewer sees its mistake. */
export const LIMITS: Record<NumericKey | "takeProfitPct", { min: number; max: number; integer?: boolean }> = {
  lookbackBars: { min: 2, max: 200, integer: true },
  entryThresholdPct: { min: 0.0005, max: 0.1 },
  stopPct: { min: 0.001, max: 0.2 },
  takeProfitPct: { min: 0.001, max: 0.5 },
  leverage: { min: 1, max: 20 },
  equityFraction: { min: 0.01, max: 1 },
  cooldownBars: { min: 0, max: 500, integer: true },
  maxHoldBars: { min: 1, max: 1000, integer: true },
};

/** A sensible starting point: modest leverage, a fifth of the account per trade. */
export const DEFAULT_SETTINGS: Settings = {
  lookbackBars: 12,
  entryThresholdPct: 0.01,
  stopPct: 0.015,
  takeProfitPct: 0.03,
  leverage: 3,
  equityFraction: 0.2,
  cooldownBars: 6,
  maxHoldBars: 48,
  allowShort: true,
};

/** The setup described in the tweet: whole account, 12x leverage, 0.26% stop. For comparison only. */
export const TWEET_SETTINGS: Settings = {
  lookbackBars: 4,
  entryThresholdPct: 0.002,
  stopPct: 0.0026,
  takeProfitPct: 0.006,
  leverage: 12,
  equityFraction: 1,
  cooldownBars: 2,
  maxHoldBars: 12,
  allowShort: true,
};

export function validateSettings(s: Settings): string[] {
  const errors: string[] = [];
  for (const [key, lim] of Object.entries(LIMITS) as [keyof typeof LIMITS, (typeof LIMITS)[keyof typeof LIMITS]][]) {
    const v = s[key];
    if (key === "takeProfitPct" && v === null) continue;
    if (typeof v !== "number" || !Number.isFinite(v)) {
      errors.push(`${key} must be a number`);
    } else if (v < lim.min || v > lim.max) {
      errors.push(`${key} must be between ${lim.min} and ${lim.max} (got ${v})`);
    } else if (lim.integer && !Number.isInteger(v)) {
      errors.push(`${key} must be a whole number (got ${v})`);
    }
  }
  if (typeof s.allowShort !== "boolean") errors.push("allowShort must be true or false");
  return errors;
}

/**
 * Momentum signal at the close of bar i. Uses only bars 0..i, so there is no
 * look-ahead: the backtester acts on it at the open of bar i + 1.
 */
export function signalAt(candles: readonly Candle[], i: number, s: Settings): Side | null {
  if (i < s.lookbackBars) return null;
  const now = candles[i]!.close;
  const then = candles[i - s.lookbackBars]!.close;
  const move = now / then - 1;
  if (move > s.entryThresholdPct) return "long";
  if (move < -s.entryThresholdPct && s.allowShort) return "short";
  return null;
}
