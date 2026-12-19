# Paper Trading Lab

A local learning lab: real public crypto prices, fake money, a rule engine, and a reviewer (random or Claude) that proposes rule changes which an out-of-sample judge accepts or rejects. Node 24 + TypeScript (run directly, no build). Portfolio piece. Started 19 Dec 2026.

## Before you change anything

- **Hard rules:** nothing live without asking, no spending without an OK, secrets stay out of chat, no deleting.
- **Fake money only, for good.** Never add an exchange account, trading API key, wallet or order placement. Market data comes from Binance's public read-only mirror (`data-api.binance.vision`). See `docs/adr/0001-fake-money-only.md`.
- **The AI only proposes settings.** It never writes code and never trades. Proposals outside `LIMITS` in `src/strategy.ts` are rejected, not clamped.
- **Never let a decision see the holdout.** `evolve.ts` keeps the last part of the data back for the final score; `evolve.test.ts` checks this.
- **`.env`:** `ANTHROPIC_API_KEY` and optional `REVIEW_MODEL`, used only by `npm run sweep`. Keys go in `.env`, never `.env.example` (that file is in git).
- **`npm run sweep -- --claude-runs N` spends real money.** Run `--estimate` first (free), then ask the owner, every time. `--max-cost` is a hard cap in US dollars.
- **Work on a branch.** GitHub: pipperpotts/paper-trading-lab. Merging to `main` deploys nothing; there is no hosting.

## Checks

Run before calling a change done, and judge each by its exit code.

```bash
npm run typecheck
npm run lint
npm test
```

No `build`: Node runs the TypeScript directly (type stripping), so there is nothing to build.

`npm run backtest`, `npm run evolve` and `npm run sweep` without `--claude-runs` are safe to run (fake money, free public data, cached in `data/`), but they are tools, not checks.

## Skills for this project

- Before building something new: `search-first`.
- The Claude reviewer: `claude-api` first (model ids, pricing, structured output), and `security-checklist`, because trade data goes into a prompt.
- Before a big merge: `review-and-tidy`. End of a session: `handover`.

## Where things live

| Path | What |
|---|---|
| `src/ledger.ts` | Fake-money account: fees, slippage, leverage, liquidation, worst-case fills |
| `src/strategy.ts` | Settings, hard limits, momentum signal, default and "tweet" presets |
| `src/backtest.ts` | Runs settings over candles; buy-and-hold baseline; stats |
| `src/judge.ts` | Accepts or rejects a change on unseen data |
| `src/evolve.ts` | The review loop and the holdout score |
| `src/agent/` | Reviewer interface, random reviewer (the control), Claude reviewer, spending cap |
| `src/sweep.ts` | Spread and percentile sums for the eval |
| `src/dashboard/` | Builds the results page from a sweep log; refuses a log its data can't reproduce |
| `src/data/` | Binance public candles (cached) and a seeded random walk |
| `src/cli/` | `backtest`, `evolve`, `sweep` (the eval) and `dashboard` commands |
| `docs/` | Plan and ADRs |

## Status

Start-here file: `docs/PLAN.md`.
