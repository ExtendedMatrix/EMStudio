// MICRO-PT140 p.6 · the wide suite as a gate of the release (suite-gate.mjs, em.sh), with a
// pretend suite of eight cases: the real one takes ~22 minutes and is what the gate runs.
//
//   node scripts/check-suite-gate.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const ROOT = new URL("../../", import.meta.url).pathname;
let checks = 0;
const ok = (c, what, d) => { assert.ok(c, `${what}${d === undefined ? "" : ` — ${String(d).slice(0, 900)}`}`); checks++; };
const TMP = mkdtempSync(join(tmpdir(), "suite-gate-check-"));
process.on("exit", () => rmSync(TMP, { recursive: true, force: true }));
writeFileSync(join(TMP, "cases.mjs"), ["A1", "A2", "B1", "B2", "B3", "C1", "C2", "C3"].reduce((s, id) => `${s}cases.push(${JSON.stringify(id)});\n`, "const cases = [];\n") + 'if (process.argv.includes("--list")) console.log(JSON.stringify(cases));');
// a pretend bench: FAKE says who is red (always), who only under load (beside others), who breaks the run
writeFileSync(join(TMP, "runner.mjs"), `
import { appendFileSync, writeFileSync } from "node:fs";
const ids = process.argv.slice(2, process.argv.indexOf("--json")), at = process.argv.at(-1);
const F = JSON.parse(process.env.FAKE ?? "{}");
appendFileSync(${JSON.stringify(join(TMP, "runs.txt"))}, ids.join(" ") + "\\n");
if (F.nothing) { console.error("suite-bench: missing GT16_STUDY"); process.exit(2); }
const alone = /alone\.json$/.test(at);
const out = [];
for (const id of ids) {
  if ((F.breaks ?? []).includes(id) && !alone) process.exit(1);
  const pass = !(F.red ?? []).includes(id) && (alone || !(F.load ?? []).includes(id));
  const skipped = (F.skips ?? []).includes(id) ? "private · a file" : undefined;
  console.log((!pass ? "✗ " : skipped ? "⊘ " : "✓ ") + id + " x  {}" + (skipped ? " ⊘ " + skipped : "")); out.push({ id, what: "x", pass, skipped, detail: {} });
}
writeFileSync(at, JSON.stringify(out)); process.exit(out.every((r) => r.pass) ? 0 : 1);`);
const list = (reds) => { const f = join(TMP, "explained.json"); writeFileSync(f, JSON.stringify({ reds })); return f; };
const gate = (fake, reds = [], args = [], lack = "") => {
  writeFileSync(join(TMP, "runs.txt"), "");
  const r = spawnSync(process.execPath, [`${HERE}suite-gate.mjs`, ...args], { encoding: "utf8",
    env: { ...process.env, SUITE_GATE_CASES: join(TMP, "cases.mjs"), SUITE_GATE_RUNNER: join(TMP, "runner.mjs"), SUITE_GATE_EXPLAINED: list(reds), SUITE_GATE_LACK: lack, FAKE: JSON.stringify(fake) } });
  return { code: r.status, out: r.stdout + r.stderr, last: r.stdout.trim().split("\n").pop(), runs: readFileSync(join(TMP, "runs.txt"), "utf8").trim().split("\n") };
};

// ── the gate ────────────────────────────────────────────────────────────────
let g = gate({});
ok(g.code === 0 && g.runs.length === 6 && g.runs.join(" ").split(" ").sort().join() === "A1,A2,B1,B2,B3,C1,C2,C3", "green: six parts, every case once", g.out);
ok(/^suite: 8\/8 green · \d+ min$/.test(g.last), "…and the line for the commit", g.last);
g = gate({ load: ["B2"] });
ok(g.code === 0 && g.runs.length === 7 && g.runs[6] === "B2" && /1 run again alone/.test(g.last), "red under load: run again alone, green", g.out);
g = gate({ red: ["C1"] });
ok(g.code === 1 && /RED: C1$/.test(g.last) && /✗ C1/.test(g.out), "a red that stays stops the release, by name", g.out);
g = gate({ breaks: ["A2"] });
ok(g.code === 0 && g.runs[6].split(" ").includes("A2"), "a part that broke: the cases it never answered are run again, not taken for green", g.out);
g = gate({ red: ["C1"] }, [{ case: "C1", reason: "waits for the server", date: "2026-12-28" }]);
ok(g.code === 0 && /explained reds: C1/.test(g.last) && /waits for the server \(2026-12-28\)/.test(g.out), "an explained red lets it through, and is in the line", g.out);
g = gate({ red: ["C2"] }, [{ case: "C1", reason: "waits for the server", date: "2026-12-28" }]);
ok(g.code === 1 && /C1 is green again/.test(g.out), "…another red does not; the explained one that is green is said", g.out);
for (const [bad, what] of [[{ case: "C1", date: "2026-12-28" }, "without a reason"], [{ case: "C1", reason: "x" }, "without a date"], [{ case: "Z9", reason: "x", date: "2026-12-28" }, "of a case that is not there"]]) {
  g = gate({ red: ["C1"] }, [bad]);
  ok(g.code === 2 && g.runs[0] === "", `an explained red ${what} is refused before running`, g.out);
}
g = gate({ nothing: true });
ok(g.code === 2 && /could not run/.test(g.last), "a bench without its studies: 2, never green", g.out);
g = gate({}, [], ["B"]);
ok(g.code === 2, "an unknown case is said", g.out);
g = gate({}, [], ["B1"]);
ok(g.code === 0 && /some cases only/.test(g.last), "some cases: the line says so", g.out);
// MICRO-PT141 · a skip is not green, and in a release playwright and the venv are obligatory
g = gate({ skips: ["B2"] });
ok(g.code === 0 && /^suite: 7\/8 green, skipped \(whole or in part\): B2 · \d+ min$/.test(g.last) && /⊘ B2 — private · a file/.test(g.out), "a case skipped: not counted green, named with its reason", g.out);
for (const k of ["playwright", "venv"]) {
  g = gate({}, [], [], k);
  ok(g.code === 1 && g.runs[0] === "" && new RegExp(`RED: missing here.*${k}`).test(g.last), `without ${k} the gate is red, before running`, g.out);
}

// ── em.sh ───────────────────────────────────────────────────────────────────
const sh = readFileSync(`${ROOT}em.sh`, "utf8");
const fn = (name) => { const i = sh.indexOf(`\n${name}() {`); return sh.slice(i, sh.indexOf("\n}\n", i) + 3); };
const line = (name) => sh.split("\n").find((l) => l.startsWith(`${name}() {`));
const prog = [line("log"), line("warn"), line("fail"), line("die"), fn("skip_reason"), 'SUITE_LINE=""', fn("do_suite_gate")].join("\n");
const bash = (body, node) => { writeFileSync(join(TMP, "node"), `#!/bin/sh\n${node ?? "echo 'suite: 8/8 green · 1 min'"}\n`, { mode: 0o755 });
  const r = spawnSync("bash", ["-c", `set -euo pipefail\nFE=/nowhere\n${prog}\n${body}`], { encoding: "utf8", env: { ...process.env, PATH: `${TMP}:${process.env.PATH}` } });
  return { code: r.status, out: r.stdout, err: r.stderr }; };
let b = bash('do_suite_gate ""; echo "COMMIT $SUITE_LINE"');
ok(b.code === 0 && /COMMIT suite: 8\/8 green/.test(b.out), "em.sh: the suite's line goes to the commit", b.out + b.err);
b = bash('do_suite_gate ""; echo NO', "echo 'suite: 7/8 green — RED: C1'; exit 1");
ok(b.code === 1 && !/NO/.test(b.out) && /nothing is tagged/.test(b.err), "…a red stops it", b.out + b.err);
b = bash('do_suite_gate ""; echo NO', "exit 2");
ok(b.code === 2 && /could not run here/.test(b.err), "…a suite that could not run stops it too", b.out + b.err);
b = bash('do_suite_gate "the runner has no studies"; echo "COMMIT $SUITE_LINE"', "echo RAN; exit 1");
ok(b.code === 0 && !/RAN/.test(b.out) && /COMMIT suite: SKIPPED — the runner has no studies/.test(b.out) && /NOT RUN/.test(b.err), "…skipped with a reason: said aloud, and in the commit", b.out + b.err);
for (const v of ['""', '"  "', '"--yes"']) { b = bash(`x="$(skip_reason ${v})" || exit 1; echo NO`); ok(b.code === 1 && /needs its reason/.test(b.err), `…--skip-suite ${v}: refused`, b.err); }
const dev = fn("do_devrel"), gh = fn("do_ghrelease");
ok(dev.indexOf('do_suite_gate "$skip_suite"') > dev.indexOf("require_clean_tree") && dev.indexOf('do_suite_gate "$skip_suite"') < dev.indexOf("do_inc"), "devrel: the suite before anything is written, on a clean tree");
ok(gh.indexOf('do_suite_gate "$skip_suite"') > 0 && gh.indexOf('do_suite_gate "$skip_suite"') < gh.indexOf("set-version.mjs"), "ghrelease: the same");
for (const [f, n] of [[dev, "devrel"], [gh, "ghrelease"]])
  ok(/export EM_REQUIRE="playwright,venv"/.test(f) && f.indexOf("EM_REQUIRE") < f.indexOf("do_apertura"), `${n}: a check that skips for want of playwright or the venv is red`);
ok(/-m "\$SUITE_LINE"/.test(dev) && /-m "\$SUITE_LINE"/.test(gh), "both write the line in the commit");
const r = spawnSync("bash", [`${ROOT}em.sh`, "devrel", "--skip-suite"], { encoding: "utf8" });
ok(r.status === 1 && /needs its reason/.test(r.stderr), "./em.sh devrel --skip-suite alone is refused", r.stderr);
ok(/skip_suite:/.test(readFileSync(`${ROOT}.github/workflows/nightly.yml`, "utf8")), "the button on GitHub asks for the reason too");
console.log(`suite-gate: ${checks} checks ✓`);
