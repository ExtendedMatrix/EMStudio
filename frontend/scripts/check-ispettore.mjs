// MICRO-PT117 · in Italian the window is «Ispettore» (E.D., 25 Dec 2026).
//
//   node scripts/check-ispettore.mjs
//
// Every value of the Italian dictionary (the lab's texts included) says
// «Ispettore / ispettore», never «Inspector»: before this check 40 values said
// «nell'Inspector», «Inspector ▸ Proposte»…, against 30 already in Italian.
// The keys (`insp.*`), the names in the code and the English stay as they are.
// No exceptions: a value that needs the English word is a question for E.D.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";

const SRC = new URL("../src/", import.meta.url).pathname;
let checks = 0;
const ok = (cond, what) => { assert.ok(cond, what); checks++; };
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.navigator ??= { language: "en", platform: "MacIntel", userAgent: "node" };
const bundle = await esbuild.build({
  stdin: { contents: `export { dictionaryOf } from "./i18n";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, logLevel: "silent", define: { __EM_LAB__: "true" },
});
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const IT = M.dictionaryOf("it"), EN = M.dictionaryOf("en");

const bad = Object.entries(IT).filter(([, v]) => /\binspector\b/i.test(v)).map(([k, v]) => `${k}: ${v}`);
ok(bad.length === 0, `«Ispettore» in Italian:\n  ${bad.join("\n  ")}`);
// 70 at PT117; MICRO-PT118 removed two dead keys that said it (ws.studioHint, win.defaultLayout)
ok(Object.values(IT).filter((v) => /\b[Ii]spettore\b/.test(v)).length >= 68, "the Italian says «Ispettore» (68 values at least)");
ok(/Ispettore/.test(IT["feat.endTransformed.desc"]) && /nell'Ispettore ▸ Finisce in/.test(IT["feat.endTransformed.desc"]),
   "«in Inspector ▸» became «nell'Ispettore ▸», with its preposition");
ok(Object.values(EN).some((v) => /\bInspector\b/.test(v)), "the English keeps «Inspector»");
console.log(`check-ispettore: ${checks} checks passed`);
