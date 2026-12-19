import { test } from "node:test";
import assert from "node:assert/strict";
import { parseKlines } from "./binance.ts";
import { randomWalk } from "./synthetic.ts";

test("parses Binance kline rows into candles", () => {
  const rows = [[1700000000000, "100.5", "101", "99.5", "100.8", "12.3", 1700003599999, "0", 10, "0", "0", "0"]];
  assert.deepEqual(parseKlines(rows), [
    { time: 1700000000000, open: 100.5, high: 101, low: 99.5, close: 100.8, volume: 12.3 },
  ]);
});

test("rejects malformed kline data", () => {
  assert.throws(() => parseKlines({ code: -1121, msg: "Invalid symbol." }));
  assert.throws(() => parseKlines([[1, "a", "b", "c", "d", "e"]]));
  assert.throws(() => parseKlines([[1, "1"]]));
});

test("random walk is repeatable and its bars are well formed", () => {
  const a = randomWalk({ seed: 11, bars: 500 });
  assert.deepEqual(a, randomWalk({ seed: 11, bars: 500 }));
  for (const c of a) {
    assert.ok(c.high >= Math.max(c.open, c.close));
    assert.ok(c.low <= Math.min(c.open, c.close));
    assert.ok(c.low > 0);
  }
});
