import type { Stats } from "./backtest.ts";

/** A plain text table comparing runs, for the terminal. */
export function statsTable(rows: [string, Stats][]): string {
  const head = ["", "Final $", "Return %", "Max drawdown %", "Trades", "Win %", "Liquidations", "Fees $", "Blown up"];
  const body = rows.map(([name, s]) => [
    name,
    s.finalEquity.toFixed(2),
    s.returnPct.toFixed(2),
    s.maxDrawdownPct.toFixed(2),
    String(s.tradeCount),
    s.tradeCount ? s.winRatePct.toFixed(1) : "-",
    String(s.liquidations),
    s.feesPaid.toFixed(2),
    s.blownUp ? "YES" : "no",
  ]);
  const widths = head.map((h, i) => Math.max(h.length, ...body.map((r) => r[i]!.length)));
  const line = (r: string[]) => r.map((c, i) => (i === 0 ? c.padEnd(widths[i]!) : c.padStart(widths[i]!))).join("  ");
  return [line(head), widths.map((w) => "-".repeat(w)).join("  "), ...body.map(line)].join("\n");
}
