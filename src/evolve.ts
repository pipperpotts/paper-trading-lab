import { buyAndHold, runBacktest, type Stats } from "./backtest.ts";
import { judgeChange, DEFAULT_RULES, type JudgeRules } from "./judge.ts";
import type { Settings } from "./strategy.ts";
import type { MarketSummary, PastSuggestion, Reviewer } from "./agent/reviewer.ts";
import type { Candle, Costs } from "./types.ts";

export interface EvolveOptions {
  /** Bars per review window (e.g. 24 one-hour bars = a daily review). */
  windowBars: number;
  /** Share of the data kept back, untouched, for the final score. */
  holdoutFraction: number;
  rules?: JudgeRules;
}

export interface Step {
  window: number;
  /** Bar indexes the reviewer was shown, [from, to). */
  reviewed: [number, number];
  /** Bar indexes the judge scored the change on, [from, to). Always before the holdout. */
  judged: [number, number];
  proposal: string;
  accepted: boolean;
  verdict: string;
}

export interface EvolveResult {
  reviewer: string;
  steps: Step[];
  startSettings: Settings;
  finalSettings: Settings;
  holdoutStart: number;
  /** The honest scores: all on the holdout, which no decision ever saw. */
  holdout: { start: Stats; evolved: Stats; buyAndHold: Stats };
}

export const NOTHING_TO_JUDGE = "Nothing to judge";

export function summariseMarket(window: readonly Candle[]): MarketSummary {
  const first = window[0]!;
  const last = window[window.length - 1]!;
  const moves = window.map((c) => Math.abs(c.close / c.open - 1));
  return {
    change: last.close / first.open - 1,
    averageBarMove: moves.reduce((a, b) => a + b, 0) / moves.length,
    barMs: window.length > 1 ? window[1]!.time - first.time : 1,
  };
}

/**
 * The self-improvement loop, done honestly. The data is split into a development
 * part and a holdout. In development, after each window the reviewer proposes a
 * change based on that window, and the judge tests it on the NEXT window. At the
 * end, the starting rules, the evolved rules and buy-and-hold are all scored on
 * the holdout.
 */
export async function evolve(
  candles: readonly Candle[],
  start: Settings,
  reviewer: Reviewer,
  costs: Costs,
  opts: EvolveOptions,
): Promise<EvolveResult> {
  const rules = opts.rules ?? DEFAULT_RULES;
  if (!(opts.windowBars >= 2)) throw new Error("windowBars must be at least 2");
  if (!(opts.holdoutFraction > 0 && opts.holdoutFraction < 1)) throw new Error("holdoutFraction must be between 0 and 1");
  const holdoutStart = Math.floor(candles.length * (1 - opts.holdoutFraction));
  const windows = Math.floor(holdoutStart / opts.windowBars);
  if (windows < 2) throw new Error("Not enough development data for two review windows");

  let current = start;
  const steps: Step[] = [];
  const history: PastSuggestion[] = [];
  for (let w = 0; w < windows - 1; w++) {
    const reviewed: [number, number] = [w * opts.windowBars, (w + 1) * opts.windowBars];
    const judged: [number, number] = [reviewed[1], Math.min(reviewed[1] + opts.windowBars, holdoutStart)];
    const seen = runBacktest(candles.slice(...reviewed), current, costs);
    const proposal = await reviewer.propose({
      settings: current,
      stats: seen.stats,
      trades: seen.trades,
      market: summariseMarket(candles.slice(...reviewed)),
      history: [...history],
    });
    if (!proposal.settings) {
      steps.push({ window: w, reviewed, judged, proposal: proposal.reason, accepted: false, verdict: NOTHING_TO_JUDGE });
      continue;
    }
    const verdict = judgeChange(current, proposal.settings, candles.slice(...judged), costs, rules);
    if (verdict.accepted) current = proposal.settings;
    history.push({ suggestion: proposal.reason, kept: verdict.accepted, verdict: verdict.reason });
    steps.push({ window: w, reviewed, judged, proposal: proposal.reason, accepted: verdict.accepted, verdict: verdict.reason });
  }

  const holdout = candles.slice(holdoutStart);
  return {
    reviewer: reviewer.name,
    steps,
    startSettings: start,
    finalSettings: current,
    holdoutStart,
    holdout: {
      start: runBacktest(holdout, start, costs).stats,
      evolved: runBacktest(holdout, current, costs).stats,
      buyAndHold: buyAndHold(holdout, costs).stats,
    },
  };
}
