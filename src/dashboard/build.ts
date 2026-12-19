import { RandomReviewer } from "../agent/reviewer.ts";
import { buyAndHold, runBacktest, type Stats } from "../backtest.ts";
import { evolve, NOTHING_TO_JUDGE, type EvolveOptions, type EvolveResult, type Step } from "../evolve.ts";
import { DEFAULT_SETTINGS, TWEET_SETTINGS, type Settings } from "../strategy.ts";
import { chanceOfAtLeast, percentileAgainst, quantile, spread, type Spread } from "../sweep.ts";
import { DEFAULT_COSTS, type Candle } from "../types.ts";

/** The log written by npm run sweep. */
export interface SweepLog {
  startedAt?: string;
  dataEnd?: string;
  mustSuggest?: boolean;
  interval?: string;
  days?: number;
  model: string | null;
  opts: EvolveOptions;
  spentUsd: number;
  markets: { symbol: string; control: number[]; start: Stats; buyAndHold: Stats; claude: { result: EvolveResult; failedReplies: number }[] }[];
}

export interface Tally {
  kept: number;
  rejected: number;
  passed: number;
}

export interface CoinView {
  coin: string;
  control: number[];
  random: Spread;
  start: number;
  hold: number;
  claude: { ret: number; kept: number; beats: number }[];
  curve: { time: number[]; low: number[]; high: number[]; hold: number[]; claude: number[] | null };
}

export interface DashboardData {
  headline: string;
  summary: string;
  ranOn: string;
  /** Length of the whole data set, in days. */
  days: number;
  model: string | null;
  spentUsd: number;
  reviews: number;
  mustSuggest: boolean;
  coins: CoinView[];
  tallies: { random: Tally; claude: Tally };
  suggestions: { coin: string; run: number; week: number; text: string; verdict: string; kept: boolean }[];
  tweet: { name: string; end: number; note: string }[];
}

const POINT_EVERY = 6;
const thin = (xs: readonly number[]) => xs.filter((_, i) => i % POINT_EVERY === 0 || i === xs.length - 1);
const cents = (n: number) => Math.round(n * 100) / 100;

export function tally(steps: readonly Step[]): Tally {
  const kept = steps.filter((s) => s.accepted).length;
  const passed = steps.filter((s) => s.verdict === NOTHING_TO_JUDGE).length;
  return { kept, passed, rejected: steps.length - kept - passed };
}

/** The finding in words, worked out from the numbers so it can't drift from them. */
export function finding(coins: readonly CoinView[], t: Tally): { headline: string; summary: string } {
  const reviews = t.kept + t.rejected + t.passed;
  if (!reviews) return { headline: "Blind luck sets the bar", summary: "Only the random reviewer has run so far. Claude has to land near the top of this spread, run after run." };
  const made = t.kept + t.rejected;
  if (t.kept === 0) {
    return {
      headline: "Claude changed nothing",
      summary: `It suggested ${made} ${made === 1 ? "change" : "changes"} in ${reviews} reviews and the judge kept none, so its scores are simply the starting rules. This run can't say whether Claude's ideas are any good.`,
    };
  }
  // The rule is fixed in docs/adr/0002: five in a hundred, whichever way it falls.
  const won = coins.filter((c) => c.claude.length && quantile(c.claude.map((r) => r.ret), 0.5) > c.random.median).length;
  const reading =
    chanceOfAtLeast(won, coins.length) <= 0.05
      ? "That is more than luck would usually manage."
      : chanceOfAtLeast(coins.length - won, coins.length) <= 0.05
        ? "That is worse than luck would usually do."
        : "Luck alone could easily do that.";
  return {
    headline: `Claude beat typical luck on ${won} of ${coins.length} coins`,
    summary: `${reading} The judge kept ${t.kept} of Claude's ${made} suggestions. Typical luck means the middle one of the random runs on each coin.`,
  };
}

/**
 * Rebuilds every number from the candles and checks it against the log, so the
 * dashboard can't show a chart that doesn't belong to the run.
 */
export async function buildDashboard(log: SweepLog, ranOn: string, candlesFor: (symbol: string) => Promise<Candle[]>): Promise<DashboardData> {
  const coins: CoinView[] = [];
  const randomSteps: Step[] = [];
  const claudeSteps: Step[] = [];
  const suggestions: DashboardData["suggestions"] = [];

  for (const m of log.markets) {
    const coin = m.symbol.replace(/USDT$/, "");
    const candles = await candlesFor(m.symbol);
    const holdout = candles.slice(Math.floor(candles.length * (1 - log.opts.holdoutFraction)));
    const curveOf = (s: Settings) => runBacktest(holdout, s, DEFAULT_COSTS).equityCurve;

    const curves: number[][] = [];
    for (let i = 0; i < m.control.length; i++) {
      const r = await evolve(candles, DEFAULT_SETTINGS, new RandomReviewer(i + 1), DEFAULT_COSTS, log.opts);
      check(`${coin} random run ${i + 1}`, r.holdout.evolved.returnPct, m.control[i]!);
      randomSteps.push(...r.steps);
      curves.push(thin(curveOf(r.finalSettings)));
    }
    const hold = buyAndHold(holdout, DEFAULT_COSTS);
    check(`${coin} buy and hold`, hold.stats.returnPct, m.buyAndHold.returnPct);

    m.claude.forEach(({ result }, run) => {
      check(`${coin} Claude run ${run + 1}`, (curveOf(result.finalSettings).at(-1)! / 1000 - 1) * 100, result.holdout.evolved.returnPct);
      claudeSteps.push(...result.steps);
      for (const s of result.steps) {
        if (s.verdict !== NOTHING_TO_JUDGE) {
          suggestions.push({ coin, run: run + 1, week: s.window + 1, text: s.proposal, verdict: s.verdict, kept: s.accepted });
        }
      }
    });
    const byReturn = [...m.claude].sort((a, b) => a.result.holdout.evolved.returnPct - b.result.holdout.evolved.returnPct);
    const middle = byReturn[Math.floor((byReturn.length - 1) / 2)];
    const points = curves[0]?.length ?? 0;
    const across = (q: number) => Array.from({ length: points }, (_, i) => cents(quantile(curves.map((c) => c[i]!), q)));

    coins.push({
      coin,
      control: m.control.map(cents),
      random: spread(m.control),
      start: m.start.returnPct,
      hold: m.buyAndHold.returnPct,
      claude: m.claude.map(({ result }) => ({
        ret: result.holdout.evolved.returnPct,
        kept: tally(result.steps).kept,
        beats: percentileAgainst(m.control, result.holdout.evolved.returnPct),
      })),
      curve: {
        time: thin(holdout.map((c) => c.time)),
        low: across(0.25),
        high: across(0.75),
        hold: thin(hold.equityCurve).map(cents),
        claude: middle ? thin(curveOf(middle.result.finalSettings)).map(cents) : null,
      },
    });
  }

  const first = await candlesFor(log.markets[0]!.symbol);
  const tweet = runBacktest(first, TWEET_SETTINGS, DEFAULT_COSTS).stats;
  const sensible = runBacktest(first, DEFAULT_SETTINGS, DEFAULT_COSTS).stats;
  const tallies = { random: tally(randomSteps), claude: tally(claudeSteps) };
  return {
    ...finding(coins, tallies.claude),
    ranOn,
    days: Math.round((first.at(-1)!.time - first[0]!.time) / 86_400_000),
    model: log.model,
    spentUsd: log.spentUsd,
    reviews: claudeSteps.length,
    mustSuggest: log.mustSuggest ?? false,
    coins,
    tallies,
    suggestions,
    tweet: [
      { name: "The tweet's setup", end: tweet.finalEquity, note: `12x leverage, whole account each trade, $${tweet.feesPaid.toFixed(0)} in fees` },
      { name: "Buy and hold", end: buyAndHold(first, DEFAULT_COSTS).stats.finalEquity, note: "No leverage, one purchase" },
      { name: "Our starting rules", end: sensible.finalEquity, note: `3x leverage, a fifth of the account each trade, $${sensible.feesPaid.toFixed(0)} in fees` },
    ],
  };
}

function check(what: string, rebuilt: number, logged: number): void {
  if (Math.abs(rebuilt - logged) > 1e-6) {
    throw new Error(`${what} rebuilds to ${rebuilt.toFixed(4)}% but the log says ${logged.toFixed(4)}%. The data or the code has changed since that run.`);
  }
}

/** Puts the data into the page. "<" is escaped so no text in it can close the script tag. */
export function render(template: string, data: DashboardData): string {
  const slot = "/*DATA*/null";
  if (!template.includes(slot)) throw new Error("The template has no data slot");
  return template.replace(slot, () => JSON.stringify(data).replace(/</g, "\\u003c"));
}
