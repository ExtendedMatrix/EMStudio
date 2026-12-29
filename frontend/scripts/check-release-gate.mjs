// MICRO-PT147 p.4 · the battery as a gate of the release, beside the wide suite: em.sh's
// own functions, run on a pretend repository — the real battery.mjs over a folder of
// four small checks, a pretend git that writes down what it is asked. Nothing is released.
//
//   node scripts/check-release-gate.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const ROOT = new URL("../../", import.meta.url).pathname;
let checks = 0;
const ok = (c, what, d) => { assert.ok(c, `${what}${d === undefined ? "" : ` — ${String(d).slice(-1200)}`}`); checks++; console.log(`  ✓ ${what}`); };
const TMP = mkdtempSync(join(tmpdir(), "release-gate-check-"));
process.on("exit", () => rmSync(TMP, { recursive: true, force: true }));
mkdirSync(join(TMP, "frontend/scripts"), { recursive: true });
mkdirSync(join(TMP, "scripts"));
mkdirSync(join(TMP, "bin"));
mkdirSync(join(TMP, "pretend"));
for (const f of ["battery.mjs", "esito.mjs", "fresh-dist.mjs"]) copyFileSync(`${HERE}${f}`, join(TMP, "frontend/scripts", f));
const put = (name, body, dir = "frontend/scripts") => writeFileSync(join(TMP, dir, `check-${name}.mjs`), body);
put("green", `console.log("ok");`);
put("whole", `import { skip } from "./esito.mjs"; skip("tool", "the whole check");`);
put("half", `import { part } from "./esito.mjs"; part("tool", "a page"); console.log("the rest ok");`);
put("green", `console.log("ok");`, "pretend");
writeFileSync(join(TMP, "scripts/set-version.mjs"), "");
writeFileSync(join(TMP, "bin/git"), `#!/bin/sh\nprintf '%s|' "$@" >> "${TMP}/git.txt"; echo >> "${TMP}/git.txt"\n`, { mode: 0o755 });

const sh = readFileSync(`${ROOT}em.sh`, "utf8");
const fn = (name) => { const i = sh.indexOf(`\n${name}() {`); assert.ok(i >= 0, `em.sh has ${name}`); return sh.slice(i, sh.indexOf("\n}\n", i) + 3); };
const line = (name) => sh.split("\n").find((l) => l.startsWith(`${name}() {`));
/** em.sh's releases with every OTHER gate answered «yes»: what is left is the suite's line and the battery */
const run = (cmd, env = {}) => {
  writeFileSync(join(TMP, "git.txt"), "");
  const prog = [line("log"), line("warn"), line("fail"), line("die"), fn("skip_reason"), 'SUITE_LINE=""', 'BATTERY_LINE=""', fn("do_battery_gate"), fn("do_devrel"), fn("do_ghrelease"),
    "require_release_branch() { :; }", "require_clean_tree() { :; }", "s3d_gate() { :; }", "do_apertura() { :; }", "do_embargo_guard() { :; }",
    'do_suite_gate() { SUITE_LINE="suite: 8/8 green · 1 min"; }', "do_build() { echo BUILT; }", "do_inc() { echo INC >> \"$ROOT/git.txt\"; }",
    "app_version() { echo 1.6.0-dev.1; }", "next_dev_version() { echo 1.6.0-dev.2; }", "pinned_s3dgraphy() { echo x; }"].join("\n");
  const r = spawnSync("bash", ["-c", `set -euo pipefail\nROOT=${TMP}\nFE=${TMP}/frontend\nREPO_URL=x\nRELEASE_BRANCH=1.6\n${prog}\n${cmd}`],
    { encoding: "utf8", env: { ...process.env, PATH: `${TMP}/bin:${process.env.PATH}`, ...env } });
  return { code: r.status, out: r.stdout + r.stderr, git: readFileSync(join(TMP, "git.txt"), "utf8") };
};
const commit = (r) => r.git.split("\n").find((l) => l.includes("|commit|")) ?? "";

for (const [name, cmd] of [["devrel", "do_devrel --yes"], ["ghrelease", "do_ghrelease 1.6.0"]]) {
  let r = run(cmd);
  ok(r.code === 0 && /BUILT/.test(r.out) && r.out.indexOf("BUILT") < r.out.indexOf("battery: 3 checks"), `${name}: the page is built, then the battery runs`, r.out);
  ok(/suite: 8\/8 green/.test(commit(r)) && /battery: 3 checks · 1 green · 0 red · 1 skipped · 1 skipped in part/.test(commit(r)), `${name}: the skipped are counted, and both lines are in the commit`, r.git + r.out);
  ok(/\|tag\|/.test(r.git) && /\|push\|/.test(r.git), `${name}: …and only then it tags`, r.git);
  // a red
  put("rotten", `console.error("the simulated red"); process.exit(1);`);
  r = run(cmd);
  ok(r.code !== 0 && /1 red/.test(r.out) && /RED: rotten/.test(r.out) && /nothing is tagged/.test(r.out), `${name}: a simulated red stops it, by name`, r.out);
  ok(!/commit|\|tag\||push|INC/.test(r.git), `${name}: …nothing written: no version, no commit, no tag, no push`, r.git);
  // a pretend folder in the environment does not make it green
  r = run(cmd, { BATTERY_DIR: join(TMP, "pretend") });
  ok(r.code !== 0 && /RED: rotten/.test(r.out), `${name}: BATTERY_DIR in the environment is not a way round`, r.out);
  // declared
  r = run(`${cmd} --skip-battery "the runner has no browser"`);
  ok(r.code === 0 && /THE BATTERY IS NOT RUN: the runner has no browser/.test(r.out) && /battery: SKIPPED — the runner has no browser/.test(commit(r)), `${name}: skipped only with a reason, said and in the commit`, r.out + r.git);
  for (const bad of ["", '""', "--yes"]) {
    r = run(`${cmd} --skip-battery ${bad}`);
    ok(r.code !== 0 && /--skip-battery needs its reason/.test(r.out) && !r.git, `${name}: --skip-battery ${bad || "(nothing)"}: refused`, r.out);
  }
  rmSync(join(TMP, "frontend/scripts/check-rotten.mjs"));
}
{
  put("rotten", "process.exit(1);");
  const r = run('do_build() { return 1; }; do_devrel --yes');
  ok(r.code !== 0 && !/commit|\|tag\||push/.test(r.git), "a page that does not build: nothing is tagged", r.out);
  writeFileSync(join(TMP, "frontend/scripts/battery.mjs"), "");
  const s = run("do_devrel --yes");
  ok(s.code !== 0 && /left no count/.test(s.out) && !/commit|\|tag\||push/.test(s.git), "a battery that says nothing is not green", s.out);
}
ok(/skip_battery:/.test(readFileSync(`${ROOT}.github/workflows/nightly.yml`, "utf8")), "the button on GitHub asks for this reason too");
ok(existsSync(`${HERE}battery.mjs`) && /battery\) node "\$FE\/scripts\/battery\.mjs"/.test(sh), "./em.sh battery is the same program");
console.log(`check-release-gate: ${checks} checks passed`);
