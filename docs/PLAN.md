# Plan: Paper Trading Lab

Start here. Last updated 19 Dec 2026.

## Goal

A local, fake-money trading lab where an AI agent reviews its own trades and proposes rule changes, tested honestly against held-out data, a random control and buy-and-hold. Portfolio piece.

## Done (19 Dec 2026, uncommitted)

- Scaffold, checks (typecheck, lint, 32 tests), CLAUDE.md, README, ADR 0001.
- Public candle loader with cache; seeded random walk for offline runs.
- Paper ledger: fees, slippage, isolated margin, liquidation, gap fills, worst-case bar order.
- Rule engine with hard limits; default and "tweet" presets.
- Backtester with buy-and-hold baseline and stats.
- Judge (unseen next window, minimum trades, drawdown allowance) and the evolve loop with a holdout.
- Random reviewer as the control. First real results are in the README.

## Next

Claude's list:

| Task | Model | Depends on |
|---|---|---|
| Seed sweep: run the random reviewer over 20+ seeds and report the spread on the holdout (the bar Claude must clear) | Sonnet (routine script) | Nothing |
| Simple results page: equity curves vs buy-and-hold, change log per run | Sonnet (routine build) | Nothing |
| Claude reviewer: prompt with recent trades and stats, structured settings reply, validation, cost log per run | Opus (agent design, prompt built from data) | Cost OK and API key |
| Eval: Claude reviewer vs random spread on the holdout, several symbols and periods | Opus (easy to fool yourself) | Claude reviewer, seed sweep |
| Live paper mode on a real-time public feed (still fake money) | Sonnet (routine build) | Everything above |

Owner's list:

| Task | Depends on |
|---|---|
| Approve the Claude reviewer cost estimate | Blocks the Claude reviewer |
| Paste ANTHROPIC_API_KEY into `.env` | Blocks the Claude reviewer |
| Say whether to commit, and whether it goes on GitHub (public portfolio piece?) | Blocks sharing it |

## Decisions

- Fake money only; AI proposes settings only (ADR 0001).
- Weekly review windows by default: daily windows on hourly data never have enough trades for the judge.
