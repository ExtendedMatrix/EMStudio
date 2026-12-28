// MICRO-PT141 (E.D., 28 Dec 2026) · a green check has checked something. How a check
// says that it did not, the same for all of them (not a check itself):
//
//   exit 0   green: everything it has to look at was looked at
//   exit 77  SKIPPED: nothing was looked at
//   exit 78  PARTLY skipped: what ran is green, a part did not run
//   other    red
//
//   import { skip, part, repoFile } from "./esito.mjs";
//   skip("playwright", "the page");                      // says it and leaves, 77
//   if (!pw) part("playwright", "the page");             // says it; at the end 78
//   if (!pw || !py) part([!pw && "playwright", !py && "venv"], "the page");
//   const text = readFileSync(repoFile(path), "utf8");   // not there: RED, with its name
//
// What a skip may wait for is of the MACHINE (`NEEDS`), never a file the repository
// should give: that one is `repoFile`. In a release (`EM_REQUIRE=playwright,venv`, set
// by ./em.sh devrel / ghrelease and by suite-gate.mjs) the skip of a thing named there
// is RED. Each skip is one line, which battery.mjs reads:
//
//   ⊘ skipped · playwright · the page
//   ⊘ part skipped · venv · the comparison with s3Dgraphy
import { existsSync } from "node:fs";

export const SKIPPED = 77;
export const PARTLY = 78;
/** what a check may lack on a machine, and how to give it */
export const NEEDS = {
  playwright: "playwright-core and its Chromium (PLAYWRIGHT_CORE, CHR)",
  venv: "the s3Dgraphy checkout with its .venv (../s3Dgraphy)",
  sibling: "another repository beside this one",
  build: "a build of the page (frontend/dist: npm run build)",
  stack: "the development stack, up",
  private: "a private file of E.D. (_datasets, OneDrive)",
  tool: "a program that is not on this machine",
  option: "something only who runs it can give (a variable, an argument)",
};
const required = new Set((process.env.EM_REQUIRE ?? "").split(",").map((s) => s.trim()).filter(Boolean));
for (const r of required) if (!(r in NEEDS)) { console.error(`✗ EM_REQUIRE: «${r}» is not one of ${Object.keys(NEEDS).join(", ")}`); process.exit(1); }

const said = new Set();
let partly = false, red = false;
const say = (word, needs, what) => {
  const ks = [needs].flat().filter(Boolean);
  if (!ks.length) throw new Error(`esito: a skip without what is missing («${what}»)`);
  for (const k of ks) if (!(k in NEEDS)) throw new Error(`esito: «${k}» is not one of ${Object.keys(NEEDS).join(", ")}`);
  const line = `⊘ ${word} · ${ks.join("+")} · ${String(what).replace(/\s+/g, " ").trim()}`;
  if (!said.has(line)) { said.add(line); console.log(line); }
  const must = ks.filter((k) => required.has(k));
  if (must.length) { red = true; console.error(`✗ required here, and missing: ${must.map((k) => NEEDS[k]).join(" · ")}`); }
};
/** nothing can be looked at here: says why and leaves (77; red where it is required) */
export function skip(needs, what) {
  say("skipped", needs, what);
  process.exit(red ? 1 : SKIPPED);
}
/** a part is not looked at: says it, the check goes on; a green end becomes 78 */
export function part(needs, what) { say("part skipped", needs, what); partly = true; }
/** a file the repository gives: its path, or RED with its name */
export function repoFile(path) {
  const p = path instanceof URL ? path.pathname : path;
  if (!existsSync(p)) { console.error(`✗ the repository should have this file, and it is not here: ${p}`); process.exit(1); }
  return p;
}
/** what a release cannot do without, and is not on this machine: of `playwright` and `venv` */
export async function lacking() {
  let pw = null;
  for (const t of [process.env.PLAYWRIGHT_CORE, "playwright-core", new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!t || pw) continue;
    try { pw = await import(t); } catch { /* next */ }
  }
  return [!pw && "playwright", !existsSync(new URL("../../../s3Dgraphy/.venv/bin/python", import.meta.url).pathname) && "venv"].filter(Boolean);
}
process.on("exit", (code) => {
  if (code !== 0) return;
  if (red) process.exitCode = 1;
  else if (partly) process.exitCode = PARTLY;
});
