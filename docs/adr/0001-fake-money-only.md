# 0001 Fake money only, and the AI only proposes settings

Date: 19 Dec 2026. Status: accepted.

## Context

The lab was prompted by a viral post claiming an AI agent loop turned $94 into $5,180 overnight trading crypto at 12x leverage, rewriting its own code every hour. The point of the project is to learn how such a loop works and to test the claim honestly, not to trade.

## Decision

1. **No real money, ever.** No exchange account, trading key, wallet or order placement. Prices come from Binance's public read-only market-data mirror. UK retail customers are also barred from crypto derivatives by the FCA (Financial Conduct Authority) since January 2021.
2. **The AI never writes code or trades.** It returns a new copy of one settings object. Settings outside hard limits are rejected, not clamped, so bad proposals are visible.
3. **Changes are judged on unseen data**, over a minimum number of trades, and the final score uses a holdout no decision has seen.
4. **A random reviewer is the control.** An AI reviewer is only worth its cost if it beats random across many seeds on the holdout.

## Consequences

The results are slower and duller than the tweet's, and honest. Adding a live-money mode would need a new ADR and the owner's explicit decision.
