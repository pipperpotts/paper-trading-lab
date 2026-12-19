# Plan: Paper Trading Lab

Start here. Last updated 19 Dec 2026.

## Goal

A local, fake-money trading lab where an AI agent reviews its own trades and proposes rule changes, tested honestly against held-out data, a random control and buy-and-hold. Portfolio piece.

## Done (19 Dec 2026)

The lab itself:

- Scaffold, checks (typecheck, lint, 32 tests), CLAUDE.md, README, ADR 0001.
- Public candle loader with cache; seeded random walk for offline runs.
- Paper ledger: fees, slippage, isolated margin, liquidation, gap fills, worst-case bar order.
- Rule engine with hard limits; default and "tweet" presets.
- Backtester with buy-and-hold baseline and stats.
- Judge (unseen next window, minimum trades, drawdown allowance) and the evolve loop with a holdout.
- Random reviewer as the control. First real results are in the README.

The Claude reviewer and the eval:

- Claude reviewer (Haiku 5.5): one settings change per review, same six settings as random, never told the coin, dates or prices.
- Spending cap checked before every call; models without a listed price are refused.
- `npm run sweep`: the eval. Random spread run (200 seeds, 3 coins); results in the README.
- First paid run: $0.09, 255 reviews, 2 suggestions, 0 kept. Inconclusive: the prompt let Claude pass, random can't. See the README.
- `npm run dashboard`: one self-contained results page built from a sweep log.

## Next

Claude's list:

| Task | Model | Depends on |
|---|---|---|
| Run the like-for-like eval (ADR 0002, built and priced, not run): likely $0.30 to $1.20, cap $2, about 9 minutes | Opus (easy to fool yourself) | Cost OK |
| Live paper mode on a real-time public feed (still fake money) | Sonnet (routine build) | Everything above |

Owner's list:

| Task | Depends on |
|---|---|
| Approve the like-for-like eval | Blocks the next Claude result |
| Decide whether the repo goes public as a portfolio piece | Best after the like-for-like eval |

Command for the like-for-like eval (PAID, ask first):

```bash
npm run sweep -- --must-suggest --end 2026-06-21 --claude-runs 5 --max-cost 2 \
  --symbols BTCUSDT,ETHUSDT,SOLUSDT,BNBUSDT,XRPUSDT,ADAUSDT,DOGEUSDT,AVAXUSDT,LINKUSDT,LTCUSDT
```

## Decisions

- Fake money only; AI proposes settings only (ADR 0001).
- The like-for-like test's coins, period and win rule were fixed before any result (ADR 0002).
- Weekly review windows by default: daily windows on hourly data never have enough trades for the judge.
