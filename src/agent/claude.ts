import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { LIMITS } from "../strategy.ts";
import { Budget, costUsd } from "./budget.ts";
import { TUNABLE, type Proposal, type ReviewInput, type Reviewer } from "./reviewer.ts";

export const DEFAULT_MODEL = "claude-haiku-5-5";
/** Covers thinking plus the short answer. Also sets the worst-case cost of a call. */
export const MAX_TOKENS = 8000;

const Answer = z.object({
  setting: z.enum([...TUNABLE, "no_change"]),
  value: z.number().nullable(),
  reason: z.string(),
});
/** The like-for-like version: a change every time, as the random reviewer has to make. */
const MustAnswer = Answer.extend({ setting: z.enum(TUNABLE) });

const system = (mustSuggest: boolean) => `You review a simple momentum trading strategy that runs on simulated money, and suggest ${mustSuggest ? "exactly" : "at most"} one settings change per review.

How the strategy works: at each bar's close it measures the price move over the last lookbackBars. If the move is bigger than entryThresholdPct it enters in the same direction at the next bar's open. It leaves at the stop (stopPct), at the take-profit (takeProfitPct), or after maxHoldBars. After a losing trade it waits cooldownBars. Every entry and exit pays a fee and slippage, about 0.13% of position value per round trip.

How your suggestion is judged: it is tested against the current settings on the next window of data, which you cannot see. It is kept only if it returns at least 0.5 percentage points more, has at least 5 trades, and does not deepen the drawdown by more than 2 points. The final score comes from a later period nobody has looked at, so a change that only fits this window's noise will hurt.

All settings ending in Pct, and all limits, are fractions: 0.01 means 1%. The value must be inside the limits. Use null only to remove the take-profit. ${
  mustSuggest
    ? "You must suggest a change to one setting every time, even when the evidence is thin: pick the one most likely to help in later periods."
    : "If the evidence is too thin to support a change, answer no_change with a null value."
} Keep the reason to one or two sentences.`;

const pct = (n: number) => Number((n * 100).toFixed(3));

/** What Claude sees. No coin, dates or prices, so it can't lean on remembered market history. */
export function buildPrompt(input: ReviewInput): string {
  const { settings, stats, trades, market, history } = input;
  return JSON.stringify({
    current_settings: Object.fromEntries(TUNABLE.map((k) => [k, settings[k]])),
    fixed_settings: { leverage: settings.leverage, equityFraction: settings.equityFraction, allowShort: settings.allowShort },
    limits: Object.fromEntries(TUNABLE.map((k) => [k, LIMITS[k]])),
    this_window: {
      market_change_percent: pct(market.change),
      average_bar_move_percent: pct(market.averageBarMove),
      return_percent: Number(stats.returnPct.toFixed(2)),
      max_drawdown_percent: Number(stats.maxDrawdownPct.toFixed(2)),
      win_rate_percent: Number(stats.winRatePct.toFixed(1)),
      trades: trades.map((t) => ({
        side: t.side,
        bars_held: Math.round((t.exitTime - t.entryTime) / market.barMs) + 1,
        price_move_percent: pct(t.exitPrice / t.entryPrice - 1),
        net_result_percent_of_margin: pct(t.netPnl / t.margin),
        exit: t.exitReason,
      })),
    },
    earlier_suggestions: history,
  });
}

/** The request, shared by the real call and the free token count used for estimates. */
export function buildRequest(model: string, input: ReviewInput, mustSuggest = false) {
  return {
    model,
    system: system(mustSuggest),
    messages: [{ role: "user" as const, content: buildPrompt(input) }],
    output_config: { effort: "medium" as const, format: zodOutputFormat(mustSuggest ? MustAnswer : Answer) },
  };
}

export class ClaudeReviewer implements Reviewer {
  readonly name: string;
  /** Replies that were refused, cut off or unreadable. Reported, never hidden. */
  failedReplies = 0;
  private readonly client: Pick<Anthropic, "messages">;
  private readonly model: string;
  private readonly budget: Budget;
  private readonly mustSuggest: boolean;

  constructor(client: Pick<Anthropic, "messages">, budget: Budget, model = DEFAULT_MODEL, mustSuggest = false) {
    costUsd(model, 0, 0); // Refuse unpriced models before anything is spent.
    this.client = client;
    this.budget = budget;
    this.model = model;
    this.name = model;
    this.mustSuggest = mustSuggest;
  }

  async propose(input: ReviewInput): Promise<Proposal> {
    const request = buildRequest(this.model, input, this.mustSuggest);
    // One token per character is far more than any real prompt uses, so this is a true ceiling.
    const promptChars = JSON.stringify(request).length;
    const worst = costUsd(this.model, promptChars, MAX_TOKENS);
    this.budget.reserve(worst);

    let actual = worst; // If the call fails we can't see the usage, so count the worst case.
    let response: Anthropic.Message;
    try {
      response = await this.client.messages.create({ ...request, max_tokens: MAX_TOKENS });
      actual = costUsd(this.model, response.usage.input_tokens, response.usage.output_tokens);
    } finally {
      this.budget.settle(worst, actual);
    }

    const answer = response.stop_reason === "end_turn" ? readAnswer(response, this.mustSuggest) : null;
    if (!answer) {
      this.failedReplies += 1;
      return { settings: null, reason: `No usable reply (${response.stop_reason})` };
    }
    if (answer.setting === "no_change") return { settings: null, reason: `No change: ${answer.reason}` };
    // The judge checks the limits (including null where it isn't allowed) and rejects bad values.
    return {
      settings: { ...input.settings, [answer.setting]: answer.value },
      reason: `${answer.setting} ${input.settings[answer.setting]} -> ${answer.value}: ${answer.reason}`,
    };
  }
}

function readAnswer(response: Anthropic.Message, mustSuggest: boolean): z.infer<typeof Answer> | null {
  const text = response.content.find((b) => b.type === "text")?.text;
  if (!text) return null;
  try {
    return (mustSuggest ? MustAnswer : Answer).safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}
