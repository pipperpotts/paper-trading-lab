import { runBacktest, type Stats } from "./backtest.ts";
import { validateSettings, type Settings } from "./strategy.ts";
import type { Candle, Costs } from "./types.ts";

export interface JudgeRules {
  /** The candidate must beat the current return by at least this many percentage points. */
  minImprovementPct: number;
  /** ...without a drawdown more than this many points worse. */
  maxExtraDrawdownPct: number;
  /** ...and on at least this many trades, so one lucky trade can't win. */
  minTrades: number;
}

export const DEFAULT_RULES: JudgeRules = { minImprovementPct: 0.5, maxExtraDrawdownPct: 2, minTrades: 5 };

export interface Verdict {
  accepted: boolean;
  reason: string;
  current: Stats;
  candidate: Stats | null;
}

/**
 * Decides whether a proposed settings change survives, using only candles the
 * reviewer has not seen. Never pass it the holdout: that is for the final score.
 */
export function judgeChange(
  current: Settings,
  candidate: Settings,
  unseen: readonly Candle[],
  costs: Costs,
  rules: JudgeRules = DEFAULT_RULES,
): Verdict {
  const cur = runBacktest(unseen, current, costs).stats;
  const errors = validateSettings(candidate);
  if (errors.length) return { accepted: false, reason: `Invalid: ${errors.join("; ")}`, current: cur, candidate: null };

  const cand = runBacktest(unseen, candidate, costs).stats;
  const fmt = (n: number) => n.toFixed(2);
  if (cand.blownUp) return { accepted: false, reason: "Candidate blew up the account", current: cur, candidate: cand };
  if (cand.tradeCount < rules.minTrades) {
    return { accepted: false, reason: `Too few trades to judge (${cand.tradeCount} < ${rules.minTrades})`, current: cur, candidate: cand };
  }
  if (cand.returnPct - cur.returnPct < rules.minImprovementPct) {
    return {
      accepted: false,
      reason: `Not enough better: ${fmt(cand.returnPct)}% vs ${fmt(cur.returnPct)}%`,
      current: cur,
      candidate: cand,
    };
  }
  if (cand.maxDrawdownPct > cur.maxDrawdownPct + rules.maxExtraDrawdownPct) {
    return {
      accepted: false,
      reason: `Drawdown too deep: ${fmt(cand.maxDrawdownPct)}% vs ${fmt(cur.maxDrawdownPct)}%`,
      current: cur,
      candidate: cand,
    };
  }
  return {
    accepted: true,
    reason: `Better on unseen data: ${fmt(cand.returnPct)}% vs ${fmt(cur.returnPct)}%`,
    current: cur,
    candidate: cand,
  };
}
