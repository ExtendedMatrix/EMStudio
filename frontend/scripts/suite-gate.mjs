// MICRO-PT140 p.6 (E.D., 28 Dec 2026) · the wide suite as a gate of the release:
// `./em.sh devrel` and `ghrelease` run it, `./em.sh suite` alone.
//
//   node scripts/suite-gate.mjs            # every case, in six parts side by side
//   node scripts/suite-gate.mjs S4 S7.bar  # some cases (never what a release runs)
//
// 1 · the cases of check-interactions.mjs are dealt into six parts, each with a bench of its
//     own (suite-bench.mjs), at the same time: ~22 minutes on E.D.'s machine (PT138);
// 2 · what is red — or did not answer: a part that broke leaves its cases unanswered — is run
//     again ALONE, one bench, one case after the other (the load makes some fail);
// 3 · a case still red stops the release, unless it is in `suite-explained.json`: the reds
//     somebody has explained, each with its case, its reason and its date. Empty today.
//     An explained case that is green again is said, so the list gets shorter.
// 4 · playwright-core and s3Dgraphy's venv are obligatory here: without one the gate is RED
//     (MICRO-PT141). A case that could not look at something of this machine (E.D.'s files)
//     answers `skipped`: it is not counted green, and the line of the release names it.
//
// Exit: 0 green (or only explained reds) · 1 a red stays · 2 the suite could not run.
// The last line, «suite: …», is what the release writes in its commit.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NEEDS, lacking } from "./esito.mjs";

const HERE = new URL(".", import.meta.url).pathname;
// the check of this gate gives a pretend suite, runner and list
const CASES = process.env.SUITE_GATE_CASES ?? `${HERE}check-interactions.mjs`;
const RUNNER = process.env.SUITE_GATE_RUNNER ?? `${HERE}suite-bench.mjs`;
const EXPLAINED = process.env.SUITE_GATE_EXPLAINED ?? `${HERE}suite-explained.json`;
const PARTS = 6;
const stop = (code, why) => { console.log(`suite: ${why}`); process.exit(code); };

// ── the list of the explained reds: a line without its reason or date is no line ──
let explained;
try { explained = JSON.parse(readFileSync(EXPLAINED, "utf8")).reds; } catch (e) { stop(2, `the list of the explained reds cannot be read (${e.message})`); }
if (!Array.isArray(explained)) stop(2, `${EXPLAINED}: «reds» is not a list`);
for (const r of explained)
  if (!r?.case || !String(r.reason ?? "").trim() || !/^\d{4}-\d{2}-\d{2}$/.test(r.date ?? ""))
    stop(2, `an explained red needs its case, its reason and its date (YYYY-MM-DD): ${JSON.stringify(r)}`);

// (a pretend suite has a pretend machine: SUITE_GATE_LACK)
const lack = process.env.SUITE_GATE_RUNNER ? (process.env.SUITE_GATE_LACK ?? "").split(",").filter(Boolean) : await lacking();
if (lack.length) stop(1, `RED: missing here, and a release needs it: ${lack.map((k) => `${k} (${NEEDS[k]})`).join(" · ")}`);

// asked to the suite itself, never read from its source: `11.shelf1280` and `11.shelf1600`, made
// in a loop, were not dealt to any part, and nobody said so (28 Dec 2026: 314 cases of 316)
const listed = spawnSync(process.execPath, [CASES, "--list"], { encoding: "utf8" });
let every;
try { every = [...new Set(JSON.parse(listed.stdout.trim().split("\n").pop()))]; }
catch { stop(2, `the suite did not say its cases: ${(listed.stderr || listed.stdout).trim().slice(-600)}`); }
if (!every.length) stop(2, `no case found in ${CASES}`);
const asked = process.argv.slice(2);
const cases = asked.length ? every.filter((id) => asked.some((a) => id === a || id.startsWith(`${a}.`))) : every;
if (!cases.length) stop(2, `no case is called ${asked.join(", ")}`);
for (const r of explained) if (!every.includes(r.case)) stop(2, `the explained red ${r.case} is not a case of the suite any more: take it off the list`);

const TMP = mkdtempSync(join(tmpdir(), "em-suite-gate-"));
process.on("exit", () => rmSync(TMP, { recursive: true, force: true }));
const running = new Set();
process.on("SIGINT", () => { for (const c of running) c.kill("SIGINT"); process.exit(130); });
/** one bench on some cases → its answers by case (none for a case it did not reach), and how it ended */
const run = (name, ids) => new Promise((res) => {
  const at = join(TMP, `${name}.json`);
  const c = spawn(process.execPath, [RUNNER, ...ids, "--json", at], { stdio: ["ignore", "pipe", "pipe"] });
  running.add(c);
  let tail = "", line = "";
  const got = new Map();
  c.stdout.on("data", (d) => {
    line += d;
    const ls = line.split("\n"); line = ls.pop();
    // each case as it ends: a part that breaks later keeps what it has answered
    for (const l of ls) { const m = /^([✓✗⊘◐]) (\S+) /.exec(l); if (m) { got.set(m[2], { pass: m[1] !== "✗", skipped: /[⊘◐]/.test(m[1]) ? l.split(" ⊘ ").pop() : null, detail: l.slice(0, 600) }); if (m[1] === "✗") console.log(`  ${name} · ${l.slice(0, 260)}`); } }
    tail = (tail + d).slice(-1500);
  });
  c.stderr.on("data", (d) => { tail = (tail + d).slice(-1500); });
  c.on("exit", (code) => {
    running.delete(c);
    if (existsSync(at)) for (const r of JSON.parse(readFileSync(at, "utf8"))) got.set(r.id, { pass: !!r.pass, skipped: r.skipped ?? null, detail: JSON.stringify(r.detail).slice(0, 600) });
    res({ got, code: code ?? 1, tail });
  });
});

const t0 = Date.now();
const minutes = () => `${Math.max(1, Math.round((Date.now() - t0) / 60000))} min`;
const parts = Array.from({ length: Math.min(PARTS, cases.length) }, (_, k) => cases.filter((__, i) => i % PARTS === k));
console.log(`the wide suite: ${cases.length} cases in ${parts.length} parts`);
const first = await Promise.all(parts.map(async (ids, k) => {
  const r = await run(`part ${k + 1}`, ids);
  console.log(`  part ${k + 1}: ${ids.filter((id) => r.got.get(id)?.pass).length}/${ids.length} · ${minutes()}`);
  return r;
}));
const answer = new Map(first.flatMap((r) => [...r.got]));
if (![...answer.keys()].some((id) => cases.includes(id))) { console.log(first[0].tail); stop(2, "it could not run here (see above)"); }
const again = cases.filter((id) => !answer.get(id)?.pass);
if (again.length) {
  console.log(`again, alone: ${again.join(" ")}`);
  const r = await run("alone", again);
  for (const id of again) { const x = r.got.get(id); if (x) answer.set(id, x); }
  if (!r.got.size) console.log(r.tail);
}
const red = cases.filter((id) => !answer.get(id)?.pass);
const why = new Map(explained.map((r) => [r.case, r]));
for (const id of red) {
  const r = why.get(id);
  console.log(r ? `  explained · ${id}: ${r.reason} (${r.date})` : `✗ ${id} — ${answer.get(id)?.detail ?? "it never answered"}`);
}
for (const id of why.keys()) if (cases.includes(id) && !red.includes(id)) console.log(`  ${id} is green again: take it off ${EXPLAINED.split("/").pop()}`);
const bad = red.filter((id) => !why.has(id)), said = red.filter((id) => why.has(id));
const not = cases.filter((id) => answer.get(id)?.pass && answer.get(id).skipped);
for (const id of not) console.log(`  ⊘ ${id} — ${answer.get(id).skipped}`);
const sum = `${cases.length - red.length - not.length}/${cases.length} green${not.length ? `, skipped (whole or in part): ${not.join(" ")}` : ""}${again.length ? `, ${again.length} run again alone` : ""}${said.length ? `, explained reds: ${said.join(" ")}` : ""}${asked.length ? " (some cases only)" : ""} · ${minutes()}`;
if (bad.length) stop(1, `${sum} — RED: ${bad.join(" ")}`);
stop(0, sum);
