// MICRO-PT141 (E.D., 28 Dec 2026) · a green check has checked something: the outcomes of
// esito.mjs, the count of battery.mjs, and no check that skips in silence.
//
//   node scripts/check-esito.mjs
//
// 1 · esito.mjs in a process: 77 whole, 78 in part, red where a release requires the thing,
//     a missing file of the repository red with its name;
// 2 · battery.mjs on a pretend folder: green, red, skipped, in part, a skip without a reason;
// 3 · the source of every check-*.mjs: nobody says «skipped» by itself, nobody leaves out a
//     comparison without saying it, nobody waits for a copy in /tmp.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
let checks = 0;
const ok = (c, what, d) => { assert.ok(c, `${what}${d === undefined ? "" : ` — ${String(d).slice(0, 9000)}`}`); checks++; };
const TMP = mkdtempSync(join(tmpdir(), "esito-check-"));
process.on("exit", () => rmSync(TMP, { recursive: true, force: true }));
const put = (name, body) => writeFileSync(join(TMP, `check-${name}.mjs`), `import { skip, part, repoFile } from ${JSON.stringify(`${HERE}esito.mjs`)};\n${body}\n`);
const env = (more) => { const e = { ...process.env, ...more }; if (!more.EM_REQUIRE) delete e.EM_REQUIRE; return e; };
const run = (name, more = {}) => { const r = spawnSync(process.execPath, [join(TMP, `check-${name}.mjs`)], { encoding: "utf8", env: env(more) }); return { code: r.status, out: r.stdout + r.stderr }; };

// ── 1 · the outcomes ────────────────────────────────────────────────────────
put("green", 'console.log("3 checks passed");');
put("whole", 'skip("playwright", "the page"); console.log("NEVER");');
put("some", 'part("venv", "the comparison"); part("venv", "the comparison"); console.log("5 checks passed");');
put("leaves", 'part("private", "the big archive"); process.exit(0);');
put("both", 'const pw = null, dist = true; part([!pw && "playwright", !dist && "build"], "the page");');
put("red", 'part("venv", "the comparison"); console.log("✗ one"); process.exit(1);');
put("throws", 'part("venv", "the comparison"); throw new Error("broken");');
put("file", 'repoFile("/nowhere/testdata/TempluMare.em.json");');
put("wrong", 'part("moon", "the page");');
put("nothing", 'part([false, null], "the page");');
put("silent", "process.exit(77);");
let r = run("whole");
ok(r.code === 77 && r.out === "⊘ skipped · playwright · the page\n", "a whole skip: 77, one line, nothing after it", r.out);
r = run("some");
ok(r.code === 78 && r.out === "⊘ part skipped · venv · the comparison\n5 checks passed\n", "a part skipped: the check goes on, its green end is 78, said once", r.out);
ok(run("leaves").code === 78, "…with process.exit(0) too");
r = run("both");
ok(/⊘ part skipped · playwright · the page/.test(r.out), "only what is missing is named", r.out);
ok(run("red").code === 1 && run("throws").code === 1, "a red stays red, whatever was skipped");
ok(run("green").code === 0, "nothing skipped: 0");
r = run("file");
ok(r.code === 1 && r.out.includes("/nowhere/testdata/TempluMare.em.json"), "a file the repository should give: red, with its name", r.out);
ok(run("wrong").code === 1 && run("nothing").code === 1, "a skip without a known reason is an error");
for (const [n, need] of [["whole", "playwright"], ["some", "venv"], ["leaves", "private"]]) {
  r = run(n, { EM_REQUIRE: need });
  ok(r.code === 1 && /required here, and missing/.test(r.out), `EM_REQUIRE=${need}: the same skip is red`, r.out);
}
ok(run("leaves", { EM_REQUIRE: "playwright,venv" }).code === 78, "…what a release does not require stays a skip");
ok(run("green", { EM_REQUIRE: "playwrite" }).code === 1, "…a word that is not a need is refused");

// ── 2 · the battery ─────────────────────────────────────────────────────────
put("load", `import { existsSync, writeFileSync } from "node:fs"; const f = ${JSON.stringify(join(TMP, "ran"))}; if (!existsSync(f)) { writeFileSync(f, ""); process.exit(1); }`);
put("something-live", 'console.log("NEVER RUN"); process.exit(1);');
const battery = (args, more = {}) => { const b = spawnSync(process.execPath, [`${HERE}battery.mjs`, ...args], { encoding: "utf8", env: env({ BATTERY_DIR: TMP, ...more }) });
  return { code: b.status, out: b.stdout + b.stderr, last: b.stdout.trim().split("\n").pop() }; };
let b = battery(["green", "whole", "some", "something-live", "load"]);
ok(b.code === 0 && /^battery: 5 checks · 2 green · 0 red · 2 skipped · 1 skipped in part \(1 only when run again alone\)/.test(b.last), "green, skipped and in part are counted apart", b.out);
ok(/⊘ whole — playwright · the page/.test(b.out) && /◐ some — venv · the comparison/.test(b.out) && /⊘ something-live — stack/.test(b.out), "…each skip with its reason", b.out);
b = battery(["green", "red", "silent"]);
ok(b.code === 1 && /1 green · 2 red · 0 skipped/.test(b.last) && /RED: red silent$/.test(b.last), "a red stops it, and a skip that does not say why is red", b.out);
b = battery(["whole", "some"], { EM_REQUIRE: "playwright,venv" });
ok(b.code === 1 && /2 red/.test(b.last), "in a release the two are red", b.out);
ok(battery(["zzz"]).code === 2, "a name that is not there is said");

// ── 3 · the source of the checks ────────────────────────────────────────────
const SAYS = /\bconsole\.(?:log|error)\(.*(?:\bskipped\b(?!\})|\bSKIP(?:PED)?\b|not (?:checked|measured|compared|tried|run) here|(?:is|are|was) not (?:checked|measured|compared|tried)|not on this machine|not next door|not beside this checkout)/i;
const NEED = /^(\s*)if \((?:\w+ && )?(?:fs\.)?existsSync\((?:PY|py|PYTHON|S3D|sibling|theirs|py3|THEIRS)\)[^{]*\) (\{$|.+;$)/;
/** what a check of the suite or of the app says itself, each with its reason */
const MAY = {
  apertura: "the release's gate: without a browser it is red (exit 2), never a skip",
  interactions: "the wide suite: suite-gate.mjs asks for playwright before it starts",
};
const bad = [];
for (const f of readdirSync(HERE).filter((x) => /^check-.+\.mjs$/.test(x) && x !== "check-esito.mjs" && x !== "check-suite-gate.mjs")) {
  const name = f.slice(6, -4), L = readFileSync(HERE + f, "utf8").split("\n");
  // said once for the whole file, at the first level
  const once = L.some((l) => /^if \(!(?:fs\.)?existsSync\(\w+\)\) part\(/.test(l));
  L.forEach((l, i) => {
    if (/^\s*(\/\/|\*)/.test(l)) return;
    const say = (why) => bad.push(`${f}:${i + 1} ${why}: ${l.trim().slice(0, 120)}`);
    if (!MAY[name] && SAYS.test(l)) say("says a skip by itself (skip/part of esito.mjs)");
    if (!MAY[name] && /throw new Error\(.*playwright-core not found/.test(l)) say("red without playwright (skip)");
    if (/(?:\?\?|\|\||:)\s*["'`](?:\/private)?\/tmp\/[^"'`]*\.(?:em\.json|3tz|glb|xlsx)["'`]\s*[;)]/.test(l)) say("waits for a copy in /tmp");
    const m = NEED.exec(l);
    if (!m || once) return;
    let after = L[i + 1] ?? "";
    if (m[2] === "{") {
      // the end of the block, not a brace inside a template (an odd count of backticks so far)
      const end = new RegExp(`^${m[1]}\\}(\\s*$|\\s*else|\\s*//)`);
      let j = i + 1, ticks = 0;
      for (; j < L.length && !(end.test(L[j]) && ticks % 2 === 0); j++) ticks += (L[j].replace(/\\`/g, "").match(/`/g) ?? []).length;
      after = `${L[j] ?? ""}\n${L[j + 1] ?? ""}`;
    }
    const inside = m[2] === "{" ? "" : m[2];
    if (!/\belse\b/.test(after) && !/return|part\(|skip\(/.test(inside)) say("a comparison left out in silence (else part(…))");
  });
}
ok(!bad.length, "no check skips in silence", `\n  ${bad.join("\n  ")}`);
console.log(`check-esito: ${checks} checks ✓`);
