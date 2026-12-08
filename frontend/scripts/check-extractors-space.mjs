// MICRO-PT14 · EMBARGO (lab) · the extractors in the Space — pure parts (`src/extractors-space.ts`), in node:
//
//   node scripts/check-extractors-space.mjs
//
// The filters (codes, campaign, the epoch referred to — not the document's date —,
// linked or not), the uncertainty widening the interval, the eyes at three levels,
// the tree with its counts, the colours by code, the snap, the refers_to written by
// hand and read back as years (an epoch alone stands for both sides).
import * as esbuild from "esbuild";
import assert from "node:assert/strict";

const SRC = new URL("../src/", import.meta.url).pathname;
const bundle = await esbuild.build({ entryPoints: [`${SRC}extractors-space.ts`], bundle: true, format: "esm", write: false });
const X = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));

let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };

const EPOCHS = { "EP.ANT": [-100, 299], "EP.MED": [601, 1500], "EP.MOD": [1800, 2026] };
const bounds = (id) => EPOCHS[id] ?? null;
const it = (id, o = {}) => ({ extractor: id, name: id, frame: "world", crs: "EPSG:3004", region: id + ".r", on: null, kind: "spot_height", family: null,
  code: null, category: null, vertices: [[0, 0, 0]], top: 0, bottom: null, document: "D1", document_name: "D.01", document_date: [2008, null],
  campaign: { id: "C1", name: "2008" }, act: [null, null], refers_to: null, linked: false, properties: [], units: [], ...o });

// ── refers_to: written by hand, read back ──
const v = X.refersValue({ from: 950, to: 1700, uFrom: 50, note: " la torre in piedi " });
eq(v, { from: 950, to: 1700, uncertainty: { from: 50, to: null }, set_by: "hand", note: "la torre in piedi" }, "refersValue · years + one-sided uncertainty");
eq(X.refersValue({}), null, "refersValue · nothing = cleared");
eq(X.refersValue({ from: 1, to: 2, uFrom: 5, uTo: 5 }).uncertainty, 5, "refersValue · same uncertainty on both sides = a number");
const ved = X.resolveRefers(v, bounds);
eq(ved.years, [950, 1700], "resolveRefers · years win");
eq(ved.uncertainty, { from: 50, to: null }, "resolveRefers · uncertainty kept");
eq(X.resolveRefers({ from_epoch: "EP.ANT" }, bounds).years, [-100, 299], "resolveRefers · one epoch stands for both sides");
eq(X.resolveRefers({ from_epoch: "EP.ANT", to: 450 }, bounds).years, [-100, 450], "resolveRefers · epoch + year");
eq(X.resolveRefers({ note: "x" }, bounds), null, "resolveRefers · no bound = not set");
eq(X.resolveRefers({ from: 1, to: 2, uncertainty: 10 }, bounds).uncertainty, { from: 10, to: 10 }, "resolveRefers · number uncertainty → both sides");
eq(X.refersWords(ved, (id) => id), "950 ± 50 – 1700", "refersWords · years");
eq(X.refersWords(X.resolveRefers({ from_epoch: "EP.MED", to_epoch: "EP.MED" }, bounds), (id) => ({ "EP.MED": "Medievale" })[id]), "Medievale", "refersWords · one epoch");

// ── overlaps, widened by the uncertainty ──
ok(X.overlaps([950, 1700], 601, 1500), "950–1700 meets Medievale");
ok(!X.overlaps([950, 1700], 1800, 2026), "950–1700 does not meet Moderno");
ok(X.overlaps([300, 600], 601, 1500, { from: 0, to: 10 }), "600 + 10 reaches 601");
ok(!X.overlaps([300, 600], 601, 1500), "600 alone does not");
ok(X.overlaps([null, 100], -100, 299), "an open start meets");

// ── the filters ──
const items = [
  it("a", { code: "PQ5", refers_to: X.resolveRefers({ from_epoch: "EP.ANT" }, bounds) }),
  it("b", { code: "PQ8", refers_to: X.resolveRefers({ from_epoch: "EP.ANT" }, bounds), campaign: { id: "C2", name: "2001" }, document: "D2", document_name: "D.02" }),
  it("c", { code: "PQ1", refers_to: X.resolveRefers({ from_epoch: "EP.MOD" }, bounds), linked: true }),
  it("d", { code: "PQ5", refers_to: null }),
  it("ved", { kind: null, code: null, document: "VED", document_name: "Veduta 1700", document_date: [1700, null], campaign: null, refers_to: ved }),
];
const pass = (f, b) => items.filter((x) => X.extMatches(x, f, b)).map((x) => x.extractor);
eq(pass({}), ["a", "b", "c", "d", "ved"], "no filter");
eq(pass({ codes: X.codesBetween("PQ5", "PQ8") }), ["a", "b", "d"], "PQ5–PQ8");
eq(pass({ codes: X.codesBetween("PQ5", "PQ8"), epoch: true }, EPOCHS["EP.ANT"]), ["a", "b"], "PQ5–PQ8 of the ancient epoch (unset refers_to excluded)");
eq(pass({ epoch: true }, EPOCHS["EP.MED"]), ["ved"], "Medievale: the view of 1700 refers to it");
eq(pass({ epoch: true }, EPOCHS["EP.MOD"]), ["c"], "Moderno: the view's DOCUMENT date (1700) does not light it");
eq(pass({ docDate: [1600, 1750] }), ["ved"], "document date 1600–1750");
eq(pass({ refers: [1000, 1100] }), ["ved"], "refers to years 1000–1100");
eq(pass({ campaigns: ["C2"] }), ["b"], "one campaign");
eq(pass({ linked: true }), ["c"], "linked");
eq(pass({ linked: false }).length, 4, "not linked");
ok(!X.filtersOn({}) && !X.filtersOn({ codes: [], refers: [null, null] }), "empty filters are off");
ok(X.filtersOn({ linked: false }) && X.filtersOn({ epoch: true }), "set filters are on");
eq(X.codesBetween("pq8", "PQ5"), ["PQ5", "PQ6", "PQ7", "PQ8"], "codesBetween · any order, upper case");

// ── the eyes and the tree ──
eq(X.extEyeKeys(items[0]), ["extc:C1", "extd:D1", "ext:a"], "eye keys from the widest");
const hidden = new Set(["extc:C2"]);
ok(!X.extEyeOpen(items[1], hidden) && X.extEyeOpen(items[0], hidden), "a campaign's eye turns off its extractors");
const tree = X.extTree(items, () => true, hidden, { noCampaign: "Senza campagna", noDocument: "Senza documento" });
eq(tree.map((c) => [c.label, c.lit, c.all]), [["2001", 0, 1], ["2008", 3, 3], ["Senza campagna", 1, 1]], "tree · campaigns with lit/all, «no campaign» last");
eq(tree[1].kids[0].kids.map((x) => x.id), ["a", "c", "d"], "tree · extractors under their document");
eq(tree[2].eye, "extc:-", "tree · the no-campaign eye");

// ── colours and snap ──
const col = X.kindColours(items, ["#1", "#2", "#3"], "#base");
eq([col.get("PQ1"), col.get("PQ5"), col.get("PQ8"), col.get("")], ["#1", "#2", "#3", "#base"], "colours by code in numeric order, none = EXT");
eq(X.colourKey(items[4]), "", "the plain extractor has no colour key");
const snap = X.nearestSnap([{ id: "a", end: "top", p: [0, 0, 0], sx: 10, sy: 10 }, { id: "a", end: "bottom", p: [0, -1, 0], sx: 10, sy: 30 },
  { id: "b", end: "top", p: [1, 0, 0], sx: 50, sy: 50 }], 12, 27, 12);
eq(snap && [snap.id, snap.end], ["a", "bottom"], "snap · the nearest end within the radius");
eq(X.nearestSnap([{ id: "b", end: "top", p: [1, 0, 0], sx: 50, sy: 50 }], 12, 27, 12), null, "snap · nothing within the radius");

// ── MICRO-PT16 · the EM glyph (MICRO-PT19; the only way since MICRO-PT21), colour by kind or category, the profile's colours ──
eq(X.drawChoice(null, {}), { drawAs: "glyph", colourBy: "kind" }, "drawChoice · the defaults: the EM glyph, kind (MICRO-PT19)");
eq(X.drawChoice({ drawAs: "circle" }, { draw_as: { aliases: { circle: "glyph" } } }), { drawAs: "glyph", colourBy: "kind" }, "drawChoice · PT16's «circle» saved in a view is read as the EM glyph");
eq(X.drawChoice(null, { draw_as: { default: "circle" } }), { drawAs: "glyph", colourBy: "kind" }, "drawChoice · a rule still saying circle (1.6.60) → the EM glyph");
eq(X.drawChoice(null, { draw_as: { default: "extruded" }, colour_by: "category" }), { drawAs: "glyph", colourBy: "category" }, "drawChoice · a rule still saying extruded (≤ 1.6.62) → the EM glyph; the rule's colour_by");
eq(X.drawChoice({ drawAs: "extruded", colourBy: "nonsense" }, {}), { drawAs: "glyph", colourBy: "kind" }, "drawChoice · PT16–PT19's «extruded» saved in a view is read as the EM glyph (MICRO-PT21), an unknown value ignored");
eq(X.drawChoice({ drawAs: "extruded" }, { draw_as: { options: ["glyph"], aliases: { circle: "glyph", extruded: "glyph" } } }), { drawAs: "glyph", colourBy: "kind" }, "drawChoice · the rules' alias extruded → glyph (1.6.63)");
eq(X.drawChoice({ drawAs: "tube" }, {}), { drawAs: "glyph", colourBy: "kind" }, "drawChoice · a way the rules do not have → the default, the EM glyph");
ok(!("tubeRadius" in X), "no tube any more (MICRO-PT21): tubeRadius is gone");
const cat = [it("c1", { code: "PQ1", category: "TA", category_concept: "https://x/cat/ta", code_concept: "https://x/pq/pq1" }),
  it("c2", { code: "PQ2", category: "MED" }), it("c3", { code: null, category: "AL-M" })];
eq(X.colourKeyBy(cat[0], "category"), "TA", "colourKeyBy · category");
eq(X.colourKeyBy(cat[0], "kind"), "PQ1", "colourKeyBy · kind = the code");
const byCat = X.colourMap(cat, "category", ["#1", "#2", "#3"], "#base", new Map([["https://x/cat/ta", "#ta"]]));
eq([byCat.get("TA"), byCat.get("AL-M"), byCat.get("MED"), byCat.get("")], ["#ta", "#1", "#2", "#base"], "colourMap · the profile colours its concept, the palette the rest in order");
const byKind = X.colourMap(cat, "kind", ["#1", "#2"], "#base", new Map([["https://x/pq/pq1", "#pq1"]]));
eq([byKind.get("PQ1"), byKind.get("PQ2")], ["#pq1", "#1"], "colourMap · a PQ code coloured by the profile");
eq(X.colourMap(items, "kind", ["#1", "#2", "#3"], "#base", null).get("PQ5"), col.get("PQ5"), "colourMap · no profile = the colours of PT14");

// ── MICRO-PT21 · the scope of a quale, read from the vocabulary (em_qualia_types ≥ 1.6.26), not hard-coded ──
const vb = await esbuild.build({ entryPoints: [`${SRC}vocab.ts`], bundle: true, format: "esm", write: false, loader: { ".json": "json" } });
const V = await import("data:text/javascript;base64," + Buffer.from(vb.outputFiles[0].text).toString("base64"));
for (const q of ["refers_to_time", "evidence_type_max", "evidence_type_min", "depth_top", "depth_bottom", "computation_parameter", "computation_descriptor"])
  eq(V.scopeOf(q), "act", `scopeOf · ${q} is of the act (never tied to a unit)`);
for (const q of ["elevation_max_absolute", "elevation_min_absolute", "absolute_position", "elevation", "orientation", "evidence_category", "material_type", "nonsense"])
  eq(V.scopeOf(q), "unit", `scopeOf · ${q} is of the unit (declared, or the default)`);
ok(V.isActQuale("Refers_To_Time") && !V.isActQuale(null), "isActQuale · case-insensitive; nothing = unit");

console.log(`check-extractors-space: ${checks} checks passed`);
