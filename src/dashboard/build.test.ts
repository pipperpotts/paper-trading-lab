import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildDashboard, finding, render, tally, type SweepLog } from "./build.ts";
import { RandomReviewer } from "../agent/reviewer.ts";
import { randomWalk } from "../data/synthetic.ts";
import { evolve } from "../evolve.ts";
import { DEFAULT_SETTINGS } from "../strategy.ts";
import { DEFAULT_COSTS } from "../types.ts";

const candles = randomWalk({ seed: 2, bars: 1500 });
const opts = { windowBars: 168, holdoutFraction: 0.3 };

async function log(): Promise<SweepLog> {
  const runs = [];
  for (const s of [1, 2, 3]) runs.push(await evolve(candles, DEFAULT_SETTINGS, new RandomReviewer(s), DEFAULT_COSTS, opts));
  const pass = { name: "pass", propose: async () => ({ settings: null, reason: "No change: </script><b>thin</b>" }) };
  const claude = await evolve(candles, DEFAULT_SETTINGS, pass, DEFAULT_COSTS, opts);
  return {
    model: "test",
    opts,
    spentUsd: 0,
    markets: [{ symbol: "TESTUSDT", control: runs.map((r) => r.holdout.evolved.returnPct), start: claude.holdout.start, buyAndHold: claude.holdout.buyAndHold, claude: [{ result: claude, failedReplies: 0 }] }],
  };
}

test("rebuilds the run from its candles, ending where the log says", async () => {
  const l = await log();
  const d = await buildDashboard(l, "2026-01-01", async () => candles);
  const c = d.coins[0]!;
  assert.equal(c.coin, "TEST");
  assert.ok(Math.abs(c.curve.claude!.at(-1)! - 1000 * (1 + c.claude[0]!.ret / 100)) < 0.01);
  assert.equal(c.curve.low.length, c.curve.time.length);
  assert.equal(d.tallies.claude.passed, l.markets[0]!.claude[0]!.result.steps.length);
  assert.equal(d.headline, "Claude changed nothing");
});

test("refuses a log that doesn't match the data", async () => {
  const l = await log();
  l.markets[0]!.control[1]! += 1;
  await assert.rejects(() => buildDashboard(l, "2026-01-01", async () => candles), /random run 2 rebuilds/);
});

test("the headline follows the numbers", () => {
  assert.match(finding([], { kept: 0, rejected: 0, passed: 0 }).headline, /luck sets the bar/);
  const coin = (ret: number) => ({ claude: [{ ret, kept: 1, beats: 0 }], random: { median: 2 } }) as never;
  assert.equal(finding([coin(3), coin(1)], { kept: 2, rejected: 1, passed: 0 }).headline, "Claude beat typical luck on 1 of 2 coins");
  const on = (wins: number) => finding(Array.from({ length: 10 }, (_, i) => coin(i < wins ? 3 : 1)), { kept: 1, rejected: 0, passed: 0 }).summary;
  assert.match(on(9), /more than luck/);
  assert.match(on(8), /Luck alone could/);
  assert.match(on(2), /Luck alone could/);
  assert.match(on(1), /worse than luck/);
});

test("tally splits kept, rejected and passed", () => {
  const s = (accepted: boolean, verdict: string) => ({ accepted, verdict }) as never;
  assert.deepEqual(tally([s(true, "Better"), s(false, "Not enough"), s(false, "Nothing to judge")]), { kept: 1, rejected: 1, passed: 1 });
});

test("text from a model can't break out of the page's script", async () => {
  const template = await readFile(new URL("./template.html", import.meta.url), "utf8");
  const evil = { headline: "</script><script>alert(1)</script> $& $1" } as never;
  const html = render(template, evil);
  assert.ok(!html.includes("<script>alert"));
  assert.ok(html.includes("$& $1"));
});
