# Paper Trading Lab

Can an AI agent improve a trading strategy by reviewing its own losing trades? Social media says yes, overnight. This lab tests the idea honestly, with fake money.

- **Real prices, fake money.** Hourly Bitcoin candles from Binance's public data (no account, no key). A paper ledger charges fees and slippage, handles leverage and liquidation, and always assumes the worst order of events inside a bar.
- **The AI only proposes.** A plain rule engine trades. After each review window, a reviewer suggests one change to the settings. It never writes code or places orders.
- **An honest judge.** A change survives only if it does better on the *next* window, which the reviewer hasn't seen, over enough trades, without a deeper drawdown.
- **A holdout nobody touches.** The last 30% of the data is used once, at the end, to score the starting rules, the evolved rules and buy-and-hold.
- **A control.** A random reviewer that nudges settings blindly. An AI reviewer has to beat it to show it adds anything.

## First results (19 Dec 2026, BTCUSDT hourly, last 180 days, $1,000 start)

| Rules | End | Notes |
|---|---|---|
| Default (3x leverage, 20% per trade) | $867 | 158 trades, $77 in fees |
| The viral tweet's setup (12x, whole account, 0.26% stop) | $10 | Account blown; $479 in fees |
| Buy and hold | $722 | Bitcoin fell over the period |

With daily reviews the judge rejected all 125 proposed changes, because no window had enough trades to tell skill from luck. With weekly reviews, blind random nudges "improved" the holdout result by about 9% on one seed and changed nothing on another. Lucky runs look like learning.

### How far luck alone gets you

200 runs per coin of the random reviewer, weekly reviews, scored on the holdout (about the last 54 days):

| Coin | Worst | Middle run | Best | Starting rules | Buy and hold |
|---|---|---|---|---|---|
| BTC | -17.6% | +1.5% | +21.6% | +0.8% | -43.0% |
| ETH | -19.6% | -9.4% | +8.9% | -10.9% | -35.0% |
| SOL | -19.3% | -1.2% | +19.8% | +1.6% | -43.1% |

Pick the best run and blind luck looks like a 22% win. That spread is the bar an AI reviewer has to clear. Prices fell hard in this period and the rules can bet on falls, so beating buy-and-hold here says little.

### First Claude run (19 Dec 2026, Haiku 5.5, 5 runs on 3 coins, $0.09)

Claude passed on 253 of 255 reviews. It made two suggestions and the judge turned both down, so every Claude score is just the starting rules: better than 33% of random runs on BTC, 36% on ETH and 67% on SOL.

This doesn't show whether Claude's ideas are any good. The prompt told it to pass when evidence was thin, while the random reviewer must suggest something every week. The next test has to make both play by the same rule. This run also didn't log Claude's reasons for passing; later runs do.

### Like-for-like Claude run (19 Dec 2026, Haiku 5.5, 5 runs on 10 coins, $0.56)

Both reviewers had to suggest a change every week, on an older period, with the pass mark fixed first ([ADR 0002](docs/adr/0002-like-for-like-test.md)). Claude's middle run beat the middle random run on **7 of 10 coins. The pass mark was 9, so this can't be told from luck.**

| Coin | Claude, middle run | Random, middle run | Ahead |
|---|---|---|---|
| BTC | +3.8% | +3.7% | Claude |
| ETH | -1.9% | -3.0% | Claude |
| SOL | -1.2% | +0.7% | Random |
| BNB | +3.2% | +4.6% | Random |
| XRP | -3.3% | -2.6% | Random |
| ADA | +5.2% | -6.6% | Claude |
| DOGE | -8.1% | -13.5% | Claude |
| AVAX | -11.6% | -13.4% | Claude |
| LINK | +1.1% | -4.7% | Claude |
| LTC | -1.5% | -5.9% | Claude |

Final test: 29 April to 21 June 2026. Claude still lost money on 6 of the 10, so beating random is not the same as making a profit.

## Run it

Needs Node 24 or later.

```bash
npm install
npm run backtest                       # default vs tweet vs buy-and-hold
npm run backtest -- --interval 15m --days 60
npm run evolve -- --seed 1             # review loop with the random reviewer
npm run sweep                          # 200 random runs per coin (free)
npm run sweep -- --claude-runs 5 --estimate      # price a Claude run (free)
npm run sweep -- --claude-runs 5 --max-cost 1    # PAID, with a hard cap in US dollars
npm run dashboard                      # results page from the latest sweep: runs/dashboard.html
npm run backtest -- --synthetic        # offline, on a random walk with no edge
```

Runs are logged to `runs/`; downloaded candles are cached in `data/`.

## Checks

```bash
npm run typecheck && npm run lint && npm test
```

Fake money only. Nothing here connects to an exchange account, and nothing here is financial advice.

## About this repo's history

This is a copy of a private repo. Personal planning notes were removed from its earlier commits before it was made public, so commit ids differ from the original. The code, the order of the commits and their dates are unchanged.

Built with Claude Code.
