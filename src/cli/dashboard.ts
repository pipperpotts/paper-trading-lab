// Turns a sweep log into one self-contained page. Free: it makes no API calls.
// Usage: npm run dashboard -- [--file runs/sweep-....json]     (default: the latest sweep)
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { buildDashboard, render, type SweepLog } from "../dashboard/build.ts";
import { loadCandles } from "../data/binance.ts";

const { values } = parseArgs({ options: { file: { type: "string" } } });
const latest = (await readdir("runs").catch(() => [])).filter((f) => /^sweep-.*\.json$/.test(f)).sort().at(-1);
const file = values.file ?? (latest && `runs/${latest}`);
if (!file) throw new Error("No sweep logs in runs/. Run npm run sweep first.");

const log = JSON.parse(await readFile(file, "utf8")) as SweepLog;
// The first logs had no start time, but the file name carries the day.
const day = log.startedAt?.slice(0, 10) ?? /(\d{4}-\d{2}-\d{2})T/.exec(basename(file))?.[1];
if (!day) throw new Error(`Can't tell which day ${file} was run`);
const data = await buildDashboard(log, day, (symbol) => loadCandles(symbol, log.interval ?? "1h", log.days ?? 180, Date.parse(log.dataEnd ?? day)));
const template = await readFile(new URL("../dashboard/template.html", import.meta.url), "utf8");
await writeFile("runs/dashboard.html", render(template, data));
console.log(`${data.headline}. ${data.summary}\n\nDashboard: runs/dashboard.html (from ${file})`);
