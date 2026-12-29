// MICRO-PT141 (E.D., 28 Dec 2026) · the battery: every check-*.mjs, and an honest count.
//
//   ./em.sh battery                     # all of them, seven side by side
//   node scripts/battery.mjs sheet pt1  # the ones whose name begins so
//     --jobs N     how many side by side (7)
//     --live       the ones on the development stack too (they WRITE on it)
//     --json F     the answers, one by one
//     EM_DIST=<folder>              the built page the checks open (else fresh-dist.mjs gives it)
//     EM_REQUIRE=playwright,venv        their skip is red, as in a release
//
// Three numbers: green · red · skipped with the reason; the ones skipped in PART (a page,
// a comparison) are counted beside the green ones, never among them (esito.mjs: exit 77
// and 78). What is red with the others is run again ALONE, once (the load makes some
// fail), and said. Not launched here, and counted as skipped with why: the checks on the
// live stack, and check-interactions, which is the wide suite (./em.sh suite).
//
// Exit: 0 no red · 1 a red · 2 nothing to run.
import { spawn } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { PARTLY, SKIPPED } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const HERE = process.env.BATTERY_DIR ?? new URL(".", import.meta.url).pathname;   // its own check gives a pretend folder
const args = process.argv.slice(2);
const take = (name, dflt) => { const i = args.indexOf(name); return i < 0 ? dflt : args.splice(i, 2)[1]; };
const jobs = Math.max(1, Number(take("--jobs", 7)) || 7);
const json = take("--json", null);
const li = args.indexOf("--live"), live = li >= 0;
if (live) args.splice(li, 1);

const ON_STACK = (n) => /-live$/.test(n) || n === "room-offline";
const every = readdirSync(HERE).filter((f) => /^check-.+\.mjs$/.test(f)).map((f) => f.slice(6, -4)).sort();
const names = args.length ? every.filter((n) => args.some((a) => n.startsWith(a.replace(/^check-/, "").replace(/\.mjs$/, "")))) : every;
if (!names.length) { console.error(`battery: no check begins with ${args.join(", ")}`); process.exit(2); }

const LONGEST = 15;   // minutes: the longest check takes four, one that hangs is red
const results = new Map();
const run = (name) => new Promise((res) => {
  const t0 = Date.now();
  const c = spawn(process.execPath, [`${HERE.replace(/\/?$/, "/")}check-${name}.mjs`], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  const late = setTimeout(() => { out += `\nbattery: stopped after ${LONGEST} min`; c.kill("SIGKILL"); }, LONGEST * 60000);
  const add = (d) => { out = (out + d).slice(-400000); };
  c.stdout.on("data", add); c.stderr.on("data", add);
  c.on("close", (code, signal) => {
    clearTimeout(late);
    const why = [...out.matchAll(/^⊘ (?:part )?skipped · (.+)$/gm)].map((m) => m[1]);
    let state = code === 0 ? (why.length ? "partly" : "green") : code === SKIPPED ? "skipped" : code === PARTLY ? "partly" : "red";
    // a skip that does not say why is not a skip
    if ((state === "skipped" || state === "partly") && !why.length) state = "red";
    res({ name, state, code: code ?? signal, why, s: Math.round((Date.now() - t0) / 1000), out });
  });
});
const MARK = { green: "✓", partly: "◐", skipped: "⊘", red: "✗" };
const show = (r) => console.log(`${MARK[r.state]} ${r.name} · ${r.s}s${r.why.length && r.state !== "red" ? ` · ${r.why.join(" | ")}` : ""}${r.state === "red" ? ` · exit ${r.code}` : ""}`);

const queue = [];
for (const n of names) {
  if (n === "interactions") results.set(n, { name: n, state: "skipped", why: ["the wide suite: ./em.sh suite"], s: 0, notRun: true });
  else if (ON_STACK(n) && !live) results.set(n, { name: n, state: "skipped", why: ["stack · it writes on the development stack: --live"], s: 0, notRun: true });
  else queue.push(n);
}
// MICRO-PT149 · the checks that open the built page look at ONE build of this code, made here
// once: never at the frontend/dist somebody left (fresh-dist.mjs)
if (!process.env.BATTERY_DIR && queue.some((n) => /fresh-dist\.mjs/.test(readFileSync(`${HERE}check-${n}.mjs`, "utf8")))) process.env.EM_DIST = freshDist();
const t0 = Date.now();
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
  for (let n; (n = queue.shift());) { const r = await run(n); results.set(n, r); show(r); }
}));
const again = [...results.values()].filter((r) => r.state === "red").map((r) => r.name);
if (again.length && names.length > 1) {
  console.log(`\nagain, alone: ${again.join(" ")}`);
  for (const n of again) { const r = await run(n); r.alone = true; results.set(n, r); show(r); }
}
const all = names.map((n) => results.get(n));
const of = (s) => all.filter((r) => r.state === s);
for (const r of of("red")) console.log(`\n✗ check-${r.name} (exit ${r.code})\n${r.out.trimEnd().split("\n").slice(-14).map((l) => `    ${l.slice(0, 300)}`).join("\n")}`);
if (of("skipped").length) console.log(`\nskipped\n${of("skipped").map((r) => `  ⊘ ${r.name} — ${r.why.join(" | ")}`).join("\n")}`);
if (of("partly").length) console.log(`\nskipped in part\n${of("partly").map((r) => `  ◐ ${r.name} — ${r.why.join(" | ")}`).join("\n")}`);
if (json) writeFileSync(json, JSON.stringify(all.map(({ out, ...r }) => (r.state === "red" ? { ...r, tail: out.slice(-2000) } : r)), null, 1));
const alone = of("green").concat(of("partly")).filter((r) => r.alone).length;
console.log(`\nbattery: ${all.length} checks · ${of("green").length} green · ${of("red").length} red · ${of("skipped").length} skipped · ${of("partly").length} skipped in part`
  + `${alone ? ` (${alone} only when run again alone)` : ""} · ${Math.max(1, Math.round((Date.now() - t0) / 60000))} min${of("red").length ? ` — RED: ${of("red").map((r) => r.name).join(" ")}` : ""}`);
process.exit(of("red").length ? 1 : 0);
