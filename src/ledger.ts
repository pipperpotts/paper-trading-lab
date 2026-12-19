import type { Candle, Costs, ExitReason, Side, Trade } from "./types.ts";

/**
 * A fake-money account that trades one leveraged position at a time, with
 * isolated margin: a position can lose its own margin and no more.
 *
 * Every fill pays a fee and slippage. Inside a bar we always assume the worst
 * order of events (stop before take-profit), and a bar that opens past the stop
 * fills at the open, not at the stop. That gap is the risk the tweet ignored.
 */

export interface OpenPosition {
  side: Side;
  entryTime: number;
  entryPrice: number;
  quantity: number;
  margin: number;
  leverage: number;
  entryFee: number;
  stopPrice: number;
  takeProfitPrice: number | null;
  liquidationPrice: number;
}

export interface OpenOrder {
  side: Side;
  /** Market price the order is sent at, before slippage. */
  price: number;
  time: number;
  /** Share of free cash committed (margin plus entry fee), 0 to 1. */
  equityFraction: number;
  leverage: number;
  /** Stop distance from the entry fill, as a fraction, e.g. 0.01 = 1%. */
  stopPct: number;
  /** Take-profit distance from the entry fill, or null for none. */
  takeProfitPct: number | null;
}

const dir = (side: Side) => (side === "long" ? 1 : -1);

/** Price at which margin plus unrealised PnL falls to the maintenance requirement. */
export function liquidationPrice(
  side: Side,
  entryPrice: number,
  quantity: number,
  margin: number,
  maintenanceMargin: number,
): number {
  if (side === "long") {
    return Math.max(0, (quantity * entryPrice - margin) / (quantity * (1 - maintenanceMargin)));
  }
  return (margin + quantity * entryPrice) / (quantity * (1 + maintenanceMargin));
}

export class PaperLedger {
  cash: number;
  position: OpenPosition | null = null;
  readonly trades: Trade[] = [];
  readonly costs: Costs;

  constructor(startingCash: number, costs: Costs) {
    if (!(startingCash > 0)) throw new Error("startingCash must be positive");
    this.cash = startingCash;
    this.costs = costs;
  }

  /** Opens a position. Returns false if one is already open or the account is empty. */
  open(order: OpenOrder): boolean {
    const { side, price, time, equityFraction, leverage, stopPct, takeProfitPct } = order;
    if (this.position) return false;
    if (!(leverage >= 1)) throw new Error("leverage must be at least 1");
    if (!(equityFraction > 0 && equityFraction <= 1)) throw new Error("equityFraction must be in (0, 1]");
    if (!(stopPct > 0)) throw new Error("stopPct must be positive");
    if (takeProfitPct !== null && !(takeProfitPct > 0)) throw new Error("takeProfitPct must be positive or null");

    const committed = this.cash * equityFraction;
    // Margin plus fee on the full notional must fit inside the committed cash.
    const margin = committed / (1 + leverage * this.costs.feeRate);
    if (margin < 1e-9) return false;

    const notional = margin * leverage;
    const entryPrice = price * (1 + dir(side) * this.costs.slippage);
    const quantity = notional / entryPrice;
    const entryFee = notional * this.costs.feeRate;

    this.cash -= margin + entryFee;
    this.position = {
      side,
      entryTime: time,
      entryPrice,
      quantity,
      margin,
      leverage,
      entryFee,
      stopPrice: entryPrice * (1 - dir(side) * stopPct),
      takeProfitPrice: takeProfitPct === null ? null : entryPrice * (1 + dir(side) * takeProfitPct),
      liquidationPrice: liquidationPrice(side, entryPrice, quantity, margin, this.costs.maintenanceMargin),
    };
    return true;
  }

  /**
   * Closes the open position at a market price (slippage is applied here).
   * A liquidation ignores the price and loses the whole margin.
   */
  close(marketPrice: number, time: number, reason: ExitReason): Trade | null {
    const p = this.position;
    if (!p) return null;
    const d = dir(p.side);

    let exitPrice: number;
    let exitFee: number;
    let returned: number;
    if (reason === "liquidation") {
      exitPrice = p.liquidationPrice;
      exitFee = 0;
      returned = 0;
    } else {
      exitPrice = marketPrice * (1 - d * this.costs.slippage);
      exitFee = p.quantity * exitPrice * this.costs.feeRate;
      // Isolated margin: the most a position can lose is its own margin.
      returned = Math.max(0, p.margin + p.quantity * (exitPrice - p.entryPrice) * d - exitFee);
    }

    const grossPnl = p.quantity * (exitPrice - p.entryPrice) * d;
    const trade: Trade = {
      side: p.side,
      entryTime: p.entryTime,
      exitTime: time,
      entryPrice: p.entryPrice,
      exitPrice,
      quantity: p.quantity,
      leverage: p.leverage,
      margin: p.margin,
      grossPnl,
      fees: p.entryFee + exitFee,
      netPnl: returned - p.margin - p.entryFee,
      exitReason: reason,
    };
    this.cash += returned;
    this.position = null;
    this.trades.push(trade);
    return trade;
  }

  /**
   * Checks one bar against the open position's stop, liquidation and take-profit,
   * assuming the worst order of events. Returns the trade if the bar closed it.
   */
  checkBar(c: Candle): Trade | null {
    const p = this.position;
    if (!p) return null;
    const long = p.side === "long";
    // "Past" means at or beyond a level in the direction that hurts (adverse) or helps (favourable).
    const adverse = (price: number, level: number) => (long ? price <= level : price >= level);
    const favourable = (price: number, level: number) => (long ? price >= level : price <= level);
    const worst = long ? c.low : c.high;
    const best = long ? c.high : c.low;

    // 1. The bar opens past a level: fills at the open, not at the level.
    if (adverse(c.open, p.liquidationPrice)) return this.close(c.open, c.time, "liquidation");
    if (adverse(c.open, p.stopPrice)) return this.close(c.open, c.time, "stop");
    if (p.takeProfitPrice !== null && favourable(c.open, p.takeProfitPrice)) {
      return this.close(c.open, c.time, "take_profit");
    }

    // 2. Inside the bar, losses come first. Whichever adverse level is nearer the entry is hit first.
    const stopFirst = long ? p.stopPrice > p.liquidationPrice : p.stopPrice < p.liquidationPrice;
    if (stopFirst) {
      if (adverse(worst, p.stopPrice)) return this.close(p.stopPrice, c.time, "stop");
    } else if (adverse(worst, p.liquidationPrice)) {
      return this.close(p.liquidationPrice, c.time, "liquidation");
    }

    // 3. Only then the take-profit.
    if (p.takeProfitPrice !== null && favourable(best, p.takeProfitPrice)) {
      return this.close(p.takeProfitPrice, c.time, "take_profit");
    }
    return null;
  }

  /** Account value if the position were marked at this price (before exit costs). */
  equity(markPrice: number): number {
    const p = this.position;
    if (!p) return this.cash;
    return this.cash + Math.max(0, p.margin + p.quantity * (markPrice - p.entryPrice) * dir(p.side));
  }
}
