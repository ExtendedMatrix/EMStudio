// MICRO-PT149 (E.D., 29 Dec 2026) · the checks that open the built page open a build of the
// code they prove (fresh-dist.mjs), never the frontend/dist somebody left.
//
//   node scripts/check-fresh-dist.mjs
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isFresh, lastChange } from "./fresh-dist.mjs";

const HERE = new URL(".", import.meta.url).pathname;
let checks = 0;
const eq = (a, b, what) => { assert.deepEqual(a, b, what); checks++; };
const tmp = mkdtempSync(join(tmpdir(), "fresh-dist-check-"));
try {
  const src = join(tmp, "src"), dist = join(tmp, "dist"), page = join(dist, "index.html");
  mkdirSync(join(src, "deep"), { recursive: true }); mkdirSync(dist);
  const at = (p, s) => utimesSync(p, s, s);
  writeFileSync(join(src, "deep/a.ts"), "1"); writeFileSync(join(src, "deep/b.ts"), "1");
  const old = () => { at(join(src, "deep/a.ts"), 1000); at(join(src, "deep"), 1000); at(src, 1000); };
  at(join(src, "deep/b.ts"), 1000); old();
  eq(isFresh(dist, lastChange([src])), false, "no page: not fresh");
  writeFileSync(page, "x"); at(page, 2000);
  eq(isFresh(dist, lastChange([src])), true, "a page newer than the code");
  at(join(src, "deep/a.ts"), 3000);
  eq(isFresh(dist, lastChange([src])), false, "a file changed after the page: old");
  old();
  rmSync(join(src, "deep/b.ts"));
  eq(isFresh(dist, lastChange([src])), false, "a file taken away after the page: old");
} finally { rmSync(tmp, { recursive: true, force: true }); }
const direct = readdirSync(HERE).filter((f) => /^check-.+\.mjs$/.test(f) && f !== "check-fresh-dist.mjs")
  .filter((f) => /join\(FE, "dist(\/index\.html)?"/.test(readFileSync(HERE + f, "utf8")));
eq(direct, [], "no check opens frontend/dist by itself");
console.log(`fresh-dist: ${checks} checks passed`);
