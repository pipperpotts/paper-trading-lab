/** US dollars per million tokens, checked 19 Dec 2026. A model not listed here is refused: no price, no spending. */
export const PRICES: Record<string, { input: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
};

export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  const p = PRICES[model];
  if (!p) throw new Error(`No price listed for model "${model}". Add it to PRICES in src/agent/budget.ts first.`);
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}

/**
 * A hard spending cap shared by every call in a run. The worst case is reserved
 * before each call, so calls running side by side can't overshoot together.
 */
export class Budget {
  readonly capUsd: number;
  spentUsd = 0;
  calls = 0;
  private reservedUsd = 0;

  constructor(capUsd: number) {
    if (!(capUsd > 0)) throw new Error("The spending cap must be more than zero");
    this.capUsd = capUsd;
  }

  reserve(worstCaseUsd: number): void {
    if (this.spentUsd + this.reservedUsd + worstCaseUsd > this.capUsd) {
      throw new Error(`Stopped: the next call could pass the $${this.capUsd} cap ($${this.spentUsd.toFixed(4)} spent so far)`);
    }
    this.reservedUsd += worstCaseUsd;
  }

  settle(worstCaseUsd: number, actualUsd: number): void {
    this.reservedUsd -= worstCaseUsd;
    this.spentUsd += actualUsd;
    this.calls += 1;
  }
}
