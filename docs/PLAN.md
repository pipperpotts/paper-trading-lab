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

On branch `claude-reviewer` (uncommitted):

- Claude reviewer (Haiku 5.5): one settings change per review, same six settings as random, never told the coin, dates or prices. Tested with a stand-in only; no paid run yet.
- Spending cap checked before every call; models without a listed price are refused.
- `npm run sweep`: the eval. Random spread run (200 seeds, 3 coins); results in the README.
- Estimate for 5 Claude runs on 3 coins (255 calls): about $0.17 to $0.36, worst case $1.12, so cap at $1.

## Next

Claude's list:

| Task | Model | Depends on |
|---|---|---|
| Simple results page: equity curves vs buy-and-hold, change log per run | Sonnet (routine build) | Nothing |
| First Claude eval: 5 runs on 3 coins, against the random spread | Opus (easy to fool yourself) | Cost OK |
| Repeat on a different period: every look at the same holdout makes it a little less unseen | Opus (same reason) | First eval |
| Live paper mode on a real-time public feed (still fake money) | Sonnet (routine build) | Everything above |

Owner's list:

| Task | Depends on |
|---|---|
| Approve the first paid eval (cap $1) | Blocks the first Claude eval |
| Say whether it goes on GitHub (public portfolio piece?) | Blocks sharing it |

## Decisions

- Fake money only; AI proposes settings only (ADR 0001).
- Weekly review windows by default: daily windows on hourly data never have enough trades for the judge.
