// MICRO-PT22 (E.D. 8 Dec 2026, «procedi» on questions 1–3 of the report of
// PT20) · the instances without a number, the contact only physical, the
// verbs before the label — pure and on the sources:
//   1. a unit in two patterns is drawn in each, with NO number (s3Dgraphy's
//      visual rules 1.6.64, `shared_member.mark` none, read by pattern-rules);
//      selecting it still lights every instance; the legend has no «shared»;
//   2. the title of a contact says only its physical relations (no «N in
//      common»: s3Dgraphy no longer derives a contact from shared units);
//   3. the braces' words shrink after every other label of the head but
//      before the verbs leave for «⋯» (`data-hdr-compact="7"`).
//
//   node scripts/check-pattern-instances.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (mod) => {
  const b = await esbuild.build({ stdin: { contents: `export * from "./${mod}";`, resolveDir: SRC, loader: "ts" },
    bundle: true, format: "esm", write: false, loader: { ".json": "json", ".css": "empty", ".svg": "text", ".png": "empty" },
    platform: "neutral", logLevel: "silent", banner: { js: "import.meta.glob = () => ({});" } });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const FM = await load("functional-matrix");
const PR = await load("pattern-rules");
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── 1 · the rules and the drawing ─────────────────────────────────────────
const vr = JSON.parse(read("../src/assets/em_visual_rules.json"));
const sm = vr.node_styles.FunctionalUnitNodeGroup.shared_member;
ok(vr.version >= "1.6.64" && sm.mark === "none", `1 · the visual rules (s3Dgraphy ${vr.version}, synced) say shared_member.mark none`);
eq(PR.patternRules().sharedMark, "none", "1 · pattern-rules reads it");
eq(PR.patternRules().sharedMin, 2, "1 · …and still knows from how many patterns a unit is shared");

// two patterns A and B of the same lane, X a member of both
const M = (id) => ({ id, name: id, type: "US", lane: "L", from_lane: null, from_name: null, life: [100, 199], alive: true, evidence: "stratigraphic" });
const U = (id, members) => ({ id, name: id, scale: "room", life: [100, 199], lane: "L", lanes: ["L"], parents: [], children: [],
  members: members.map(M), count: members.length, count_all: members.length, evidence: "stratigraphic", evidence_own: "stratigraphic", collapsed: false });
const A = {
  lanes: [{ id: "L", name: "II A.D.", start: 100, end: 199 }],
  units: [U("A", ["X", "A1"]), U("B", ["X", "B1"])], roots: ["A", "B"], chain: [],
  readers: { X: ["A", "B"], A1: ["A"], B1: ["B"] },
  relations: { rule: "", conflicts: [], relations: [] },
};
const t = (k, p) => (p ? `${k}${JSON.stringify(p)}` : k);
const open = { open: new Set(["A", "B"]), closed: new Set() };
{
  const svg = FM.fmSvg(A, 900, null, t, open, { scaleStep: "room", def: "closed" });
  eq((svg.match(/data-fm-member="X"/g) ?? []).length, 2, "1 · X is instanced in each of its two patterns");
  eq((svg.match(/class="fm-shared"/g) ?? []).length, 0, "1 · no number on any instance");
  eq((svg.match(/data-fm-shared="2"/g) ?? []).length, 2, "1 · the instances still know they are shared (not drawn)");
  const sel = FM.fmSvg(A, 900, "X", t, open, { scaleStep: "room", def: "closed" });
  eq((sel.match(/data-fm-member="X"[^>]*data-fm-selected="1"/g) ?? []).length, 2, "1 · selecting X lights both instances");
}
const fm = read("../src/functional-matrix.ts"), i18n = read("../src/i18n.ts"), main = read("../src/main.ts"), css = read("../src/style.css");
ok(/isShared && patternRules\(\)\.sharedMark === "count"/.test(fm), "1 · the number is drawn only when the rules say count");
ok(!/data-fm-legend="shared"/.test(fm) && !i18n.includes('"fm.legend.shared"') && !css.includes(".fm-sw-shared"), "1 · no legend entry «shared» (EN + IT, swatch gone)");

// ── 2 · the contact ───────────────────────────────────────────────────────
{
  const r = { id: "contact:A:B", kind: "contact", a: "A", b: "B", status: "derived", reason: null, declared: null, derived: { physical: ["e1"], n_physical: 1 } };
  const s = FM.fmRelationText(r, (id) => id, t);
  ok(s.includes('"phys":1') && !s.includes("shared"), `2 · the contact's title: physical relations only (${s.slice(0, 60)}…)`);
  const en = /"fm\.rel\.contact": "([^"]*)"/g;
  const texts = [...i18n.matchAll(en)].map((m) => m[1]);
  ok(texts.length >= 2 && texts.every((x) => !x.includes("{shared}")), "2 · fm.rel.contact EN + IT without «N in common»");
}

// ── 3 · the verbs before the label ────────────────────────────────────────
{
  const b = main.slice(main.indexOf("function bracesToggle("), main.indexOf("function openGraphTab("));
  ok(/hdrCompact = "7"/.test(b) && !/hdrCompactLate/.test(b), "3 · the braces' words: level 7, not the last step");
  const levels = [...main.matchAll(/hdrCompact = "(\d+)"/g)].map((m) => +m[1]);
  eq(Math.max(...levels), 7, "3 · …after every other label of the head");
  ok(main.indexOf("// (1) labels → icons") < main.indexOf("// (2) verbs into «⋯»"), "3 · …and every label shrinks before a verb leaves");
}

console.log(`✓ check-pattern-instances: ${checks} checks passed`);
