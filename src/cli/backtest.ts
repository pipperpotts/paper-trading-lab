// Compares the default rules, the tweet's rules and buy-and-hold on the same data.
// Usage: npm run backtest -- [--symbol BTCUSDT] [--interval 1h] [--days 180] [--synthetic]
import { buyAndHold, runBacktest } from "../backtest.ts";
import { statsTable } from "../report.ts";
import { DEFAULT_SETTINGS, TWEET_SETTINGS } from "../strategy.ts";
import { DEFAULT_COSTS } from "../types.ts";
import { candlesFrom, parse } from "./args.ts";

const values = parse({});
const { candles, label } = await candlesFrom(values);
if (candles.length < 50) throw new Error(`Only ${candles.length} bars: not enough to test`);

console.log(`Data: ${label}. Starting with $1,000 of fake money (prices are in USDT, a dollar stablecoin).\n`);
console.log(
  statsTable([
    ["Default rules (3x, 20% per trade)", runBacktest(candles, DEFAULT_SETTINGS, DEFAULT_COSTS).stats],
    ["Tweet rules (12x, whole account)", runBacktest(candles, TWEET_SETTINGS, DEFAULT_COSTS).stats],
    ["Buy and hold (no leverage)", buyAndHold(candles, DEFAULT_COSTS).stats],
  ]),
);
console.log("\nAll trades pay fees and slippage. Fake money only: nothing here touches an exchange account.");
