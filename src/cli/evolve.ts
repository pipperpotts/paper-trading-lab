// Runs the self-improvement loop and scores it honestly on held-back data.
// Usage: npm run evolve -- [--reviewer random] [--window-bars 168] [--holdout 0.3] [--symbol ...] [--synthetic]
import { mkdir, writeFile } from "node:fs/promises";
import { RandomReviewer, type Reviewer } from "../agent/reviewer.ts";
import { evolve } from "../evolve.ts";
import { statsTable } from "../report.ts";
import { DEFAULT_SETTINGS } from "../strategy.ts";
import { DEFAULT_COSTS } from "../types.ts";
import { candlesFrom, num, parse } from "./args.ts";

const values = parse({
  reviewer: { type: "string", default: "random" },
  "window-bars": { type: "string", default: "168" },
  holdout: { type: "string", default: "0.3" },
});

let reviewer: Reviewer;
if (values.reviewer === "random") reviewer = new RandomReviewer(num(values.seed, "seed"));
else throw new Error(`Unknown reviewer "${values.reviewer}". Only "random" exists so far; the Claude reviewer waits on a cost OK.`);

const { candles, label } = await candlesFrom(values);
const result = await evolve(candles, DEFAULT_SETTINGS, reviewer, DEFAULT_COSTS, {
  windowBars: num(values["window-bars"], "window-bars"),
  holdoutFraction: num(values.holdout, "holdout"),
});

const accepted = result.steps.filter((s) => s.accepted);
console.log(`Data: ${label}. Reviewer: ${result.reviewer}.`);
console.log(`${result.steps.length} reviews, ${accepted.length} changes kept.\n`);
for (const s of accepted) console.log(`  window ${s.window}: ${s.proposal} (${s.verdict})`);
console.log(`\nScored on the holdout (last ${candles.length - result.holdoutStart} bars, never used for any decision):\n`);
console.log(
  statsTable([
    ["Starting rules", result.holdout.start],
    ["Evolved rules", result.holdout.evolved],
    ["Buy and hold", result.holdout.buyAndHold],
  ]),
);

await mkdir("runs", { recursive: true });
const file = `runs/evolve-${result.reviewer}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
await writeFile(file, JSON.stringify({ data: label, ...result }, null, 2));
console.log(`\nFull log: ${file}`);
