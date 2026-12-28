// MICRO-PT82 (E.D., 19 Dec 2026, decision 5) · the VALUES of a quale's closed
// EM list in the interface language, never the raw key:
//
//   node scripts/check-closed-list-values.mjs
//
//  1. the datamodel copy has layer_nature 1.6.32 with its seven keys (support
//     the seventh) and their translations (1.37);
//  2. `rules.qualiaValueLabel`: «coating» → «Rivestimento» in Italian,
//     «Coating» in English; an unknown key → null;
//  3. `rules.translatedValueKeys`: layer_nature is a closed translated list,
//     feature_shape's indicative seeds are not (their field stays free);
//  4. the Inspector draws a select whose options are the labels, the key the
//     value, a source's own word kept «as written» (inspector.ts source);
//  5. the i18n keys exist in EN and IT.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const bundle = await esbuild.build({
  stdin: { contents: `export { qualiaValueLabel, translatedValueKeys } from "./rules"; export { setLocale } from "./i18n";`,
           resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, platform: "browser",
  loader: { ".woff2": "empty", ".ttf": "empty", ".png": "empty", ".svg": "text", ".css": "empty" },
  define: { "import.meta.env": "{}" },
});
globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.navigator ??= { language: "en" };
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf-8");
const qualia = JSON.parse(read("../src/assets/em_qualia_types.json"));
const tr = JSON.parse(read("../src/assets/datamodel_translations.json"));

let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };

// 1 · the datamodel copy
const all = qualia.qualia_categories.flatMap((c) => Object.values(c.subcategories).flatMap((s) => s.qualia));
const ln = all.find((q) => q.id === "layer_nature");
ok(qualia.metadata.version.localeCompare("1.6.32", "en", { numeric: true }) >= 0, "qualia 1.6.32 or later");
eq(ln.values, ["natural_deposit", "anthropic_deposit", "construction", "coating", "pictorial", "protective", "support"], "seven keys, support the seventh");
ok(tr.version.localeCompare("1.37", "en", { numeric: true }) >= 0, "translations 1.37 or later");
for (const k of ln.values) ok(tr.qualia.layer_nature[`value_${k}`]?.it, `value_${k} translated`);

// 2 · the label
eq(M.qualiaValueLabel("layer_nature", "coating", "it"), "Rivestimento", "coating in Italian");
eq(M.qualiaValueLabel("layer_nature", "support", "it"), "Supporto", "support in Italian");
eq(M.qualiaValueLabel("layer_nature", "coating", "en"), "Coating", "coating in English");
eq(M.qualiaValueLabel("layer_nature", "nope", "it"), null, "an unknown key has no label");

// 3 · which lists are closed and translated
eq(M.translatedValueKeys("layer_nature", ln.values), ln.values, "layer_nature is a closed translated list");
const fs = all.find((q) => q.id === "feature_shape");
eq(M.translatedValueKeys("feature_shape", fs?.values), null, "feature_shape's seeds stay free");
eq(M.translatedValueKeys("color", undefined), null, "a quale without values stays free");

// 4 · the Inspector
const insp = read("../src/inspector.ts");
ok(/closedListOf\(node\)/.test(insp) && /dataset\.closedList = quale/.test(insp), "the Inspector draws the closed list");
ok(/new Option\(qualiaValueLabel\(quale, k\) \?\? k, k\)/.test(insp), "each option shows the label, its value is the key");
ok(/insp\.valueAsWritten/.test(insp), "a source's own word is kept as written");

// 5 · i18n EN + IT
const i18n = read("../src/i18n.ts");
for (const k of ["insp.valueAsWritten", "insp.valueNone", "insp.valueKeyTitle"])
  eq((i18n.match(new RegExp(`"${k.replace(".", "\\.")}":`, "g")) || []).length, 2, `${k} in EN and IT`);

console.log(`closed-list values: ${checks} checks passed`);
