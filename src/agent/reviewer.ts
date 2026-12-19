import type { Stats } from "../backtest.ts";
import { LIMITS, type Settings } from "../strategy.ts";
import { seededRandom } from "../rng.ts";
import type { Trade } from "../types.ts";

/** What the reviewer is shown: the current rules and how they did on the last window. */
export interface ReviewInput {
  settings: Settings;
  stats: Stats;
  trades: Trade[];
  limits: typeof LIMITS;
}

export interface Proposal {
  settings: Settings;
  reason: string;
}

/**
 * Anything that can suggest a settings change. The random reviewer below is the
 * control; a Claude reviewer only earns its keep if it beats random on the holdout.
 */
export interface Reviewer {
  readonly name: string;
  propose(input: ReviewInput): Promise<Proposal>;
}

const TUNABLE = ["lookbackBars", "entryThresholdPct", "stopPct", "takeProfitPct", "cooldownBars", "maxHoldBars"] as const;

/** Nudges one setting by up to 30% either way, inside the limits. No intelligence at all. */
export class RandomReviewer implements Reviewer {
  readonly name = "random";
  private readonly rand: () => number;

  constructor(seed: number) {
    this.rand = seededRandom(seed);
  }

  async propose({ settings }: ReviewInput): Promise<Proposal> {
    const key = TUNABLE[Math.floor(this.rand() * TUNABLE.length)]!;
    const lim = LIMITS[key];
    const base = settings[key] ?? lim.min;
    let next = base * (0.7 + this.rand() * 0.6);
    next = Math.min(lim.max, Math.max(lim.min, next));
    if (lim.integer) next = Math.round(next);
    return {
      settings: { ...settings, [key]: next },
      reason: `Random nudge: ${key} ${base} -> ${Number(next.toPrecision(4))}`,
    };
  }
}
