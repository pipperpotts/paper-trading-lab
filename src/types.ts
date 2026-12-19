/** One price bar. Times are Unix milliseconds (bar open time). */
export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Side = "long" | "short";

/** Trading costs applied to every fill. Rates are fractions, e.g. 0.00045 = 0.045%. */
export interface Costs {
  /** Fee charged on the notional value of each fill (entry and exit). */
  feeRate: number;
  /** Price moves against you by this fraction on every fill. */
  slippage: number;
  /** Maintenance margin as a fraction of position value. Below it, the position is liquidated. */
  maintenanceMargin: number;
}

/** Roughly a taker on a large crypto perpetuals venue. Deliberately not optimistic. */
export const DEFAULT_COSTS: Costs = {
  feeRate: 0.00045,
  slippage: 0.0002,
  maintenanceMargin: 0.005,
};

export type ExitReason = "stop" | "take_profit" | "liquidation" | "time" | "end_of_data";

export interface Trade {
  side: Side;
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  leverage: number;
  margin: number;
  /** Price PnL before fees. */
  grossPnl: number;
  fees: number;
  /** grossPnl - fees, capped so a liquidation loses exactly the margin plus entry fee. */
  netPnl: number;
  exitReason: ExitReason;
}
