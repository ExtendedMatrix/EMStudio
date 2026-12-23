// MICRO-PT104 · the properties a unit is EXPECTED to have come from the
// vocabulary, never from a list in TypeScript.
//
//   node scripts/check-expected-qualia.mjs     (npm run check:expected-qualia)
//
// s3Dgraphy's qualia (1.6.37) declare `expected_for` on a quale: the node types,
// written as in the node datamodel, on which it is expected (`existence` on USD,
// serUSD, USVn, VSF, serUSVn, serVSF). The dialogue of the properties
// (`openQualiaPicker`) puts those terms first for the unit the property is for,
// under a heading of their own and marked. This check:
//
//   1. the vendored vocabulary declares the field, and every name in it is a
//      stratigraphic node type of the vendored node datamodel;
//   2. vocab.ts reads the field (`expected_for` → `expectedFor`) and answers
//      `expectedQualia(type)` from it;
//   3. the dialogue asks `expectedQualia` for the type of the unit reached by
//      has_property, and names no node type itself (a FENCE: no literal of the
//      types the vocabulary lists inside openQualiaPicker);
//   4. the words of the heading and of the mark exist in English and Italian.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const FRONTEND = new URL("..", import.meta.url).pathname;
const read = (p) => readFileSync(join(FRONTEND, p), "utf8");
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, `${msg} — got ${JSON.stringify(a)}`); checks++; };

// ── 1 · the vocabulary ───────────────────────────────────────────────────────
const qualia = JSON.parse(read("src/assets/em_qualia_types.json"));
const nodes = JSON.parse(read("src/assets/s3Dgraphy_node_datamodel.json"));
const strat = new Set(Object.keys(nodes.stratigraphic_nodes?.StratigraphicNode?.subtypes ?? {}));
ok(strat.size > 10, "the node datamodel's stratigraphic types are read");
ok(typeof qualia.metadata?.expected_for_rule === "string", "the vocabulary declares the rule of expected_for");
const declared = {};
for (const c of qualia.qualia_categories ?? [])
  for (const sub of Object.values(c.subcategories ?? {}))
    for (const q of sub.qualia ?? [])
      if ("expected_for" in q) declared[q.id] = q.expected_for;
eq(declared.existence, ["USD", "serUSD", "USVn", "VSF", "serUSVn", "serVSF"],
  "existence is expected on the six types alike");
const allTypes = new Set();
for (const [id, types] of Object.entries(declared)) {
  ok(Array.isArray(types), `${id}: expected_for is a list`);
  for (const t of types) {
    ok(strat.has(t), `${id}: expected_for names ${t}, a stratigraphic node type`);
    allTypes.add(t);
  }
}

// ── 2 · vocab.ts reads it ────────────────────────────────────────────────────
const vocab = read("src/vocab.ts");
ok(/expected_for\?: string\[\]/.test(vocab), "vocab.ts reads expected_for from the raw vocabulary");
ok(/expectedFor: q\.expected_for/.test(vocab), "vocab.ts keeps it as expectedFor");
ok(/export function expectedQualia\(nodeType/.test(vocab), "vocab.ts answers expectedQualia(type)");
ok(/q\.expectedFor\?\.includes\(nodeType\)/.test(vocab), "expectedQualia reads the vocabulary's field");

// ── 3 · the dialogue, and the fence ──────────────────────────────────────────
const main = read("src/main.ts");
const start = main.indexOf("function openQualiaPicker(");
ok(start > 0, "openQualiaPicker is found");
const end = main.indexOf("\n}\n", start);
const body = main.slice(start, end);
ok(/expectedQualia\(ownerType\)/.test(body), "the dialogue asks the vocabulary for the owner's type");
ok(/e\.target === nodeId && e\.edge_type === "has_property"/.test(body),
  "the owner is the unit whose has_property reaches the property");
ok(/data-vocab-expected|dataset\.vocabExpected\b/.test(body), "the heading carries data-vocab-expected");
ok(/cm-expected-mark/.test(body), "an expected term carries its mark");
for (const t of allTypes)
  ok(!new RegExp(`["'\`]${t}["'\`]`).test(body), `no literal "${t}" in openQualiaPicker (FENCE)`);
ok(!/["'`](USVn|VSF|USD)["'`]/.test(vocab.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, "")),
  "no node type literal in vocab.ts (FENCE)");

// ── 4 · the words ────────────────────────────────────────────────────────────
const i18n = read("src/i18n.ts");
for (const k of ["l.expectedFor", "l.expectedForHint", "l.expectedMark"]) {
  const n = (i18n.match(new RegExp(`"${k.replace(".", "\\.")}":`, "g")) ?? []).length;
  ok(n >= 2, `${k} in English and in Italian (${n})`);
}

console.log(`expected-qualia: ${checks} checks passed`);
