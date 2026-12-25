// MICRO-PT119 · THE INTERFACE'S DEFECTS (E.D., 25 Dec 2026; the manual's
// section H on dev.219 and the iPad screenshots of PT109 / PT113).
//
//   node scripts/check-pt119-interfaccia.mjs
//
// One proof per defect, on the code and on the texts as they run:
//   1 · Settings ▸ AI provider: a row the code hides is hidden (`[hidden]`
//       beat by `.settings-sect label {display:grid}`);
//   2 · the vocabulary picker: the detail of a term is not cut (the list
//       gives way to it), and «Why» / «e.g.» are texts of the dictionary;
//   3 · the singulars: 1 graph loaded, 1 unit, 1 node, 1 row, 1 lesson —
//       EN, IT (and DE for the rows, the key was there);
//   4 · Publish counts the stratigraphic units, not every node;
//   5 · the facing text: its tell is above the veil, an original in a
//       language proposes another for the translation, Save waits for one;
//   6 · the list of the sources is wide;
//   7 · Consolidate: the same asking joins the one in flight (a window that
//       grows does not start it again);
//   8 · StratiMiner: the model of Settings is sent and said;
//   9 · the media viewer: the photos first, the gestures one row, only those
//       that make sense (no «(0)»);
//  10 · «Earlier placements»: the text above, the button below, never a
//       letter per line;
//  11 · the training card: one count, «4 lessons» until one is done.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const read = (f) => readFileSync(`${SRC}${f}`, "utf8");
let checks = 0;
const ok = (cond, what) => { assert.ok(cond, what); checks++; console.log(`  ✓ ${what}`); };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; console.log(`  ✓ ${what}`); };

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), clear: () => mem.clear() };
globalThis.navigator ??= { language: "en", platform: "MacIntel", userAgent: "node" };
const bundle = await esbuild.build({
  stdin: { contents: `export * as I from "./i18n";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, logLevel: "silent", define: { __EM_LAB__: "false" },
});
const { I } = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const tr = (lang) => (k, v) => I.tLang(lang, k).replace(/\{(\w+)\}/g, (w, name) => (v && name in v ? String(v[name]) : w));
const css = read("style.css"), main = read("main.ts");

console.log("1 · Settings: the hidden rows are hidden");
ok(/\.settings-sect \[hidden\] \{ display: none !important; \}/.test(css), "`.settings-sect [hidden]` wins over the grid of the labels");

console.log("2 · the vocabulary picker");
ok(/\.vocab-menu \.cm-list \{[^}]*flex: 1 1 auto;[^}]*min-height: 72px/.test(css) && /\.vocab-menu \.vocab-detail \{[^}]*flex: 0 0 auto/.test(css),
   "the list gives way, the detail keeps its height");
ok(/t\("l\.detailWhy"\)/.test(main) && /t\("l\.detailEg"\)/.test(main), "«Why» and «e.g.» from the dictionary");
eq([I.tLang("en", "l.detailWhy"), I.tLang("it", "l.detailWhy"), I.tLang("it", "l.detailEg")], ["Why", "Perché", "es."], "…in English and Italian");

console.log("3 · the singulars");
for (const [lang, key, n, want] of [
  ["en", "inspect.title", 1, "Inspect — 1 graph loaded"], ["en", "inspect.title", 3, "Inspect — 3 graphs loaded"],
  ["it", "inspect.title", 1, "Ispeziona — 1 grafo caricato"], ["it", "inspect.title", 2, "Ispeziona — 2 grafi caricati"],
  ["en", "facet.word.units", 1, "1 unit"], ["en", "facet.word.units", 5, "5 units"], ["it", "facet.word.nodes", 1, "1 nodo"],
  ["en", "table.rows", 1, "1 row"], ["it", "table.rows", 1, "1 riga"], ["de", "table.rows", 1, "1 Zeile"], ["en", "table.rows", 7, "7 rows"],
  ["en", "pt92.trw.lessons", 1, "1 lesson"], ["it", "pt92.trw.lessons", 4, "4 lezioni"],
]) eq(I.tn(key, n, { n: String(n) }, tr(lang)), want, `${lang} ${key} ${n}`);
eq(I.tn("pt92.trw.progress", 4, { done: "0", n: "4" }, tr("en")), "0 of 4 lessons", "en progress");

console.log("4 · Publish counts the stratigraphic units");
ok(/filter\(\(n\) => isStratigraphicType\(n\.node_type\)\)\.length;\s*const line = el\("p", "pub-line", tn\("pubflow\.whatLine", units/.test(main), "the line counts isStratigraphicType nodes");
eq(I.tn("pubflow.whatLine", 1, { name: "T" }, tr("en")), "«T» · 1 stratigraphic unit", "…and says so (EN)");
eq(I.tn("pubflow.whatLine", 116, { name: "T", n: "116" }, tr("it")), "«T» · 116 unità stratigrafiche", "…(IT)");

console.log("5 · the facing text");
const trui = read("translation-ui.ts");
ok(/body:has\(\.ff-veil\) \.app-dialog \{ z-index: 9100; \}/.test(css), "a dialog asked from the facing text is above its veil");
ok(/function proposeLang\(/.test(trui) && /draft\.lang = proposeLang\(v\)/.test(trui), "an original in the same language proposes another, not none");
ok(/ff-need-lang/.test(trui) && /t\("tr\.needLang"\)/.test(trui), "Save without a language says why");
eq([I.tLang("en", "tr.needLang"), I.tLang("it", "tr.needLang")], ["Choose the language of the translation first.", "Scegli prima la lingua della traduzione."], "…in words");

console.log("6 · the list of the sources");
ok(/\.app-dialog\[data-app-dialog="source-list"\] \.modal-card \{ width: min\(920px, 94vw\)/.test(css), "920 px wide (94 % on a small screen)");

console.log("7 · Consolidate does not start again");
ok(/let assetAskInFlight/.test(main) && /assetAskInFlight\?\.key === key\) return assetAskInFlight\.p/.test(main), "the same asking joins the one in flight");

console.log("8 · StratiMiner and the model of Settings");
const sm = read("stratiminer.ts");
ok(/model: getSettings\(\)\.ai\.model\.trim\(\)/.test(main), "the model of Settings reaches StratiMiner");
ok(/data-sm-model/.test(sm) && /sm\.modelUsed/.test(sm) && /sm\.modelDefault/.test(sm), "…which says which model");
ok(/StratiMiner too, and when the model is empty/.test(I.tLang("en", "settings.aiHint")) && !/with its own model/.test(I.tLang("en", "settings.aiHint")),
   "Settings no longer says StratiMiner has its own model");

console.log("9 · the media viewer");
ok(/actsRow\.className = "mv-acts";/.test(main) && /if \(!enabled\) return;/.test(main), "one row, only the gestures that make sense");
ok(/\.vw-bar \.mv-acts \{ display: flex; flex-wrap: nowrap;[^}]*overflow-x: auto/.test(css), "…which scrolls sideways, never takes the column");

console.log("10 · Earlier placements");
ok(/\.insp-placed \.pm-history-row \{[^}]*flex-wrap: wrap/.test(css) && /\.pm-history-row > span \{ flex: 1 1 11em;[^}]*overflow-wrap: break-word/.test(css),
   "the text keeps at least 11em, the button goes below");

console.log("11 · the training card");
const tc = read("training-catalogue.ts");
ok(/tn\("pt92\.trw\.(lessons|progress)"/.test(tc), "one count of the lessons");

console.log(`check-pt119-interfaccia: ${checks} checks passed`);
