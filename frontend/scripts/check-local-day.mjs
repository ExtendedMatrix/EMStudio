// MICRO-PT149 (E.D., 29 Dec 2026) · the day of a person's act is the day HERE.
//
//   node scripts/check-local-day.mjs
//
// `functional-workspace` was red between midnight and one: the page dated an AI proposal
// with the day in Greenwich (yesterday), the check with the day here. The page was wrong.
//   1 · localDay, half an hour after midnight in Italy, winter and summer, and west of Greenwich;
//   2 · no source takes today's day from toISOString() again.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import * as esbuild from "esbuild";

const SRC = new URL("../src/", import.meta.url).pathname;
let checks = 0;
const eq = (a, b, what) => { assert.deepEqual(a, b, what); checks++; };
const code = (await esbuild.build({ entryPoints: [`${SRC}local-day.ts`], bundle: true, format: "esm", write: false })).outputFiles[0].text;
const day = (tz, iso) => execFileSync(process.execPath, ["--input-type=module", "-e",
  `${code}\nprocess.stdout.write(localDay(new Date(${JSON.stringify(iso)})))`], { env: { ...process.env, TZ: tz }, encoding: "utf8" });
eq(day("Europe/Rome", "2026-12-28T23:30:00Z"), "2026-12-29", "00:30 in Italy, winter: the day begun");
eq(day("Europe/Rome", "2026-06-30T22:10:00Z"), "2026-07-01", "00:10 in Italy, summer");
eq(day("Pacific/Honolulu", "2026-01-01T06:00:00Z"), "2025-12-31", "west of Greenwich, the evening before");
const bad = readdirSync(SRC, { recursive: true }).map(String).filter((f) => f.endsWith(".ts"))
  .flatMap((f) => readFileSync(SRC + f, "utf8").split("\n").map((l, i) => [`${f}:${i + 1}`, l]))
  .filter(([, l]) => /(new Date\([^()]*\)|\b(now|today)(\(\))?)\.toISOString\(\)\.(slice\(0, ?10\)|split\("T"\)\[0\])/.test(l)).map(([at]) => at);
eq(bad, [], "today's day is localDay()");
console.log(`local-day: ${checks} checks passed`);
