export interface Spread {
  runs: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
}

/** Linear-interpolated quantile, q from 0 to 1. */
export function quantile(values: readonly number[], q: number): number {
  if (!values.length) throw new Error("No values");
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}

export function spread(values: readonly number[]): Spread {
  const at = (q: number) => quantile(values, q);
  return { runs: values.length, min: at(0), q1: at(0.25), median: at(0.5), q3: at(0.75), max: at(1) };
}

/** Share of the control runs this value beats, 0 to 100. Ties count half. */
export function percentileAgainst(control: readonly number[], value: number): number {
  if (!control.length) throw new Error("No control runs");
  const below = control.filter((c) => c < value).length;
  const ties = control.filter((c) => c === value).length;
  return ((below + ties / 2) / control.length) * 100;
}
