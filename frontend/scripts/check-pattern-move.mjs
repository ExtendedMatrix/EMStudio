// MICRO-PT10 · the tab Pattern as a canvas — pure and on the sources:
//   1. a lane placed with pins (`placeLane`): the pinned boxes where the hand
//      left them (held in the lane's width), the others flowing past them,
//      the same as the automatic flow when nothing is pinned;
//   2. «Part of» / «Put inside…» (`parentChoices`): never itself nor ANY of its
//      descendants (a cycle), by default only WIDER scales; `wouldCycle`;
//   3. the scale «settlement» between territory and complex everywhere;
//   4. the derived container in the Space (`repChoose`): a frame that does not
//      hide its sub-patterns, a point only once their points gather;
//   5. the sources: no text selection, the canvas, the drag that moves
//      (in its lane) and ⌥ that puts inside, the pins in the layout's view
//      layer (one step, kept by a «Layout»), «Fit» / «Rearrange», the help,
//      the status of the representation, the texts only in the LAB blocks.
//
//   node scripts/check-pattern-move.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (mod) => {
  const b = await esbuild.build({ stdin: { contents: `export * from "./${mod}";`, resolveDir: SRC, loader: "ts" },
    bundle: true, format: "esm", write: false, loader: { ".json": "json", ".css": "empty", ".svg": "text", ".png": "empty" },
    platform: "neutral", logLevel: "silent",
    // Vite's import.meta.glob (the icons) has no meaning here: nothing is drawn
    banner: { js: "import.meta.glob = () => ({});" } });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const FM = await load("functional-matrix");
const PC = await load("pattern-create");
const PR = await load("pattern-representation");
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// ── 1 · placeLane ────────────────────────────────────────────────────────────
const boxes = [{ id: "a", w: 100, h: 60 }, { id: "b", w: 100, h: 60 }, { id: "c", w: 100, h: 60 }];
const free = FM.placeLane(boxes, null, 100, 600);
eq(free.at.map((p) => [p.box.id, p.x, p.dy, p.pinned]), [["a", 100, 10, false], ["b", 210, 10, false], ["c", 320, 10, false]],
   "no pin: the boxes flow from the left, 10 apart, as before");
eq(free.h, 10 + 60 + 10 + 4, "no pin: the lane's height is the flow's (as fmSvg's before PT10)");
const pinned = FM.placeLane(boxes, { b: { x: 400, dy: 80 } }, 100, 600);
const at = Object.fromEntries(pinned.at.map((p) => [p.box.id, p]));
ok(at.b.pinned && at.b.x === 400 && at.b.dy === 80, "a pinned box stays where the hand left it");
ok(!at.a.pinned && at.a.x === 100 && at.c.x === 210, "the others flow, closing the gap it left");
ok(pinned.h >= 80 + 60, "the lane holds the pinned box");
const hit = FM.placeLane(boxes, { c: { x: 100, dy: 10 } }, 100, 600);
const at2 = Object.fromEntries(hit.at.map((p) => [p.box.id, p]));
ok(at2.a.x >= 100 + 100 + 10, "a flowing box steps past a pinned one in its way");
const clamp = FM.placeLane(boxes, { a: { x: 5000, dy: 10 } }, 100, 600);
ok(clamp.at.find((p) => p.box.id === "a").x === 500, "a pin past the lane's width is held inside it (a narrower window)");
const top = FM.placeLane(boxes, null, 100, 600, 40);
ok(top.at[0].dy === 40, "the flow may start lower (a stretched lane: the boxes in its middle)");
eq(FM.pinStep(null), "all", "the pins of a graph with no scale: the step «all»");
eq(FM.pinStep("room"), "room", "…else the scale of the step");

// ── 2 · parentChoices: no cycle, wider scales ────────────────────────────────
const F = (id, scale) => ({ id, node_type: "FunctionalUnitNodeGroup", name: id, data: scale ? { scale } : {} });
const E = (s, t) => ({ edge_type: "is_in_functional_unit", source: s, target: t });
const doc = { nodes: [F("prov", "region"), F("city", "settlement"), F("tm", "building"), F("temple", "room"), F("col", "room"),
                      F("court", "room"), F("free", null), F("terr", "territory")],
              edges: [E("temple", "tm"), E("col", "tm"), E("court", "col"), E("tm", "city"), E("city", "prov")] };
const ids = (l) => l.map((c) => c.id).sort();
eq(ids(PC.parentChoices(doc, "tm")), ["free", "prov", "terr"], "TempluMare (building): not itself, not its descendants, not where it already is (the city), only wider scales (and one with no scale)");
eq(ids(PC.parentChoices(doc, "court")), ["city", "free", "prov", "terr", "tm"], "the Courtyard (room, inside Columnade): every wider pattern but its container; no room");
eq(ids(PC.parentChoices(doc, "tm", { higherThan: null })), ["free", "prov", "terr"],
   "…with every scale allowed its descendants are still out (Columnade, Courtyard, Temple: a cycle)");
eq(ids(PC.parentChoices(doc, null, { higherThan: "complex", banned: ["tm"] })), ["city", "free", "prov", "terr"],
   "«Group into a pattern…» over TempluMare at «complex»: its descendants are banned, only wider scales are offered");
ok(PC.wouldCycle(doc, "tm", "court") && PC.wouldCycle(doc, "tm", "tm") && !PC.wouldCycle(doc, "court", "temple"), "wouldCycle: inside itself or a descendant");
const fakeDoc = { createElement: (tag) => globalThis.document?.createElement?.(tag) };
void fakeDoc;

// ── 3 · settlement ───────────────────────────────────────────────────────────
for (const [file, re] of [["../src/functional-matrix.ts", /FM_SCALES = \[([^\]]+)\]/],
                          ["../src/functional-jar.ts", /export const SCALES = \[([^\]]+)\]/],
                          ["../src/landscape-cube.ts", /LC_FSCALES: readonly LcFScale\[\] = \[([^\]]+)\]/]])
  eq(re.exec(read(file))[1].replace(/\s|"/g, "").split(","), ["region", "territory", "settlement", "complex", "building", "room", "component"], `${file}: settlement between territory and complex`);
ok(/settlement: 2, complex: 3/.test(read("../src/landscape-cube.ts")), "the Cube's ranks follow");
eq(PC.proposedScale({ nodes: [F("x", "complex")], edges: [] }, ["x"]), "settlement", "over a complex the step proposed is «settlement» (PT5's proposal)");
const i18n = read("../src/i18n.ts");
ok(/"fm\.scale\.settlement": "settlement"/.test(i18n) && /"fm\.scale\.settlement": "insediamento"/.test(i18n), "«settlement» / «insediamento» are words");
const sizes = PR.repPt8Rules().scaleBounds.map(([s0]) => s0);
ok(sizes.indexOf("settlement") > sizes.indexOf("complex") && sizes.indexOf("settlement") < sizes.indexOf("territory"), "the scale from the size knows settlement");

// ── 4 · the derived container: a frame, a point when gathered ────────────────
const N = (id, children, share, more = {}) => [id, { id, children, share, ...more }];
const city = new Map([N("city", ["temple"], 0.2, { derivedFrame: true, gathered: false }), N("temple", [], 0.2)]);
const c1 = PR.repChoose(city, ["city"]);
eq([c1.get("city"), c1.get("temple")], ["frame", "volume"], "the City (derived from the Temple, same extent): a frame, the Temple still drawn");
const c2 = PR.repChoose(new Map([N("city", ["temple"], 0.002, { derivedFrame: true, gathered: true }), N("temple", [], 0.002)]), ["city"]);
eq([c2.get("city"), c2.has("temple")], ["point", false], "…its sub-patterns' points gathered: the City's point, the Temple in it");
const c3 = PR.repChoose(new Map([N("city", ["temple"], 0.6, { derivedFrame: true, gathered: false }), N("temple", [], 0.6)]), ["city"]);
eq([c3.has("city"), c3.has("temple")], [false, false], "…close: members read, no frame needed");
const c4 = PR.repChoose(new Map([N("city", ["temple"], 0.2, { declaredAreal: true }), N("temple", [], 0.05)]), ["city"]);
eq([c4.get("city"), c4.has("temple")], ["areal", false], "a DECLARED areal follows PT7's thresholds (stands for its sub-patterns)");
const c5 = PR.repChoose(new Map([N("city", ["intra", "extra"], 0.7, { declaredAreal: true }), N("intra", [], 0.3, { declaredAreal: true, bare: true }), N("extra", [], 0.7, { declaredAreal: true, bare: true })]), ["city"]);
eq([c5.has("city"), c5.get("intra"), c5.get("extra")], [false, "areal", "areal"], "close up, intra / extra moenia (declared areals, nothing under them) keep their areal");
const c6 = PR.repChoose(new Map([N("t", [], 0.7, { declaredAreal: true })]), ["t"]);
eq(c6.has("t"), false, "…a declared areal WITH members drawn still gives way to them close up (PT7)");

// ── 4b · the WKT of an areal with a hole ─────────────────────────────────────
const w = PR.polygonRingsWkt("EPSG:3844", [[[0, 0], [10, 0], [10, 10], [0, 10]], [[2, 2], [4, 2], [4, 4]]]);
ok(/POLYGON \(\(0 0, 10 0, 10 10, 0 10, 0 0\), \(2 2, 4 2, 4 4, 2 2\)\)$/.test(w), "an areal with a hole: outer and inner ring, closed");
eq(PR.parseWkt(w).polygons[0].length, 2, "…read back with its two rings");
ok(PR.inRing([5, 5], [[0, 0], [10, 0], [10, 10], [0, 10]]) && !PR.inRing([15, 5], [[0, 0], [10, 0], [10, 10], [0, 10]]), "inRing");

// ── 4c · the status of a representation ──────────────────────────────────────
const U = (more) => ({ id: "u", name: "u", members: [], children: [], count_all: 0, ...more });
eq(FM.fmRepStatus(U({ representation: { form: "areal", source: null } })).status, "declared", "an own areal: declared");
eq(FM.fmRepStatus(U({ representation_derived: { point: [0, 0], crs: null, from: ["a", "b"], rule: "" } })).n, 2, "nothing own, a derived point from two: derived, 2");
eq(FM.fmRepStatus(U({})).status, "none", "nothing: none");
eq(FM.fmRepStatus(U({ representation_status: { status: "derived", from: ["x"], n: 1 } })).status, "derived", "the bridge's status wins when it says one");
for (const k of ["declared", "derived", "none"]) ok(FM.repStatusSign(k, 5, 5, "#000").includes(`data-fm-rep-status="${k}"`), `the sign of «${k}»`);

// ── 5 · the sources ──────────────────────────────────────────────────────────
const fm = read("../src/functional-matrix.ts"), main = read("../src/main.ts"), css = read("../src/style.css"), model = read("../src/model.ts");
ok(/\.fm-svg, \.fm-scroll, \.fm-canvas \{ -webkit-user-select: none; user-select: none; \}/.test(css), "no text selection on the drawing");
ok(/ev\.preventDefault\(\);\s*\n\s*body\.focus\(\{ preventScroll: true \}\);/.test(fm), "the press on the drawing starts no selection");
ok(/\.fm-body-canvas > \.fm-canvas \{ flex: 1 1 auto;[^}]*overflow: clip;/.test(css), "the canvas fills the panel, no inner scroll bars");
ok(/nesting = e\.altKey \|\| !moving\.length;/.test(fm), "⌥ held: put inside; without: move");
ok(/m\.ny = Math\.max\(m\.top \+ 2, Math\.min\(wantY, m\.bot - m\.h - 2\)\);/.test(fm), "the move is held in the band of its lane");
ok(/setAttribute\("data-fm-lane-edge"/.test(fm) && /\[data-fm-lane-edge\]/.test(css), "at the lane's edge: a discreet sign");
ok(/h\.create\?\.canNest && !h\.create\.canNest\(member, to\)/.test(fm) && /canNest: \(member: string, into: string\) => !!store && !pt5WouldCycle/.test(main), "⌥-drag refuses a cycle");
// MICRO-PT36 · the drop asks the scene for the innermost WORK under the point; the lines are a hit of their own (`rel`), never a work (adjusted on purpose)
ok(/return wrap \? pickAt\(wrap, clientX, clientY\)\?\.unit\?\.id \?\? null : null;/.test(fm) && /out\.rel = id/.test(read("../src/palimpsest-scene.ts")), "the relation lines never take a drop");
ok(/setPatternPins\(step: string,/.test(model) && /this\.checkpoint\(\);\s*\n\s*const layout = \(this\.doc\.layout \?\?= \{\}\);\s*\n\s*const views/.test(model), "the pins: one step of the store, in the layout");
ok(/layout\.views\.pattern\[<step>\]\[<lane>\]\[<pattern id>\]/.test(model), "…in its view layer, per step and lane");
ok(/if \(old\?\.views && typeof old\.views === "object" && !layout\.views\) layout\.views = old\.views;/.test(model), "a «Layout» of the Matrix keeps the view layer");
ok(/dataset\.fmFit/.test(fm) && /dataset\.fmRearrange/.test(fm) && /h\.pins\?\.clear\(pst\)/.test(fm), "«Fit» and «Rearrange» in the bar");
ok(/helpMark\(t\("pt10\.help"\)\)/.test(main), "the tab's «?»");
ok(/ptPinsSig/.test(main), "an Undo of a pin repaints the tab");
ok(/repStatusSign\(rs, /.test(fm) && /data-fm-legend="rep-\$\{k\}"/.test(fm), "the status sign on the circle and in the legend");
ok(/data-pt10-rep-status|pt10RepStatus/.test(main), "the status at the top of the Inspector's Representation");
ok(/"\/graph\/pattern-clip"/.test(main) && /route == "\/graph\/pattern-clip"/.test(read("../../tools/em_bridge.py")), "«Clip with…»: page and bridge");
ok(/holes\.map\(\(h\) => h\.map/.test(read("../src/scene3d.ts")), "the Space draws an areal's holes");
ok(/form === "frame"/.test(read("../src/scene3d.ts")), "the Space draws the derived frame");
// texts: only in the LAB blocks EN + IT
const labBlocks = [...i18n.matchAll(/LAB_TEXTS[^{]*\{([\s\S]*?)\n\s*\};?/g)].map((m) => m[1]);
const keys = [...new Set([...i18n.matchAll(/"(pt10\.[^"]+)":/g)].map((m) => m[1]))];
ok(keys.length >= 30, `the PT10 texts (${keys.length})`);
let inLab = 0;
for (const k of keys) {
  const n = (i18n.match(new RegExp(`"${k.replace(/\./g, "\\.")}":`, "g")) ?? []).length;
  ok(n === 2, `«${k}» twice (EN, IT)`);
  if (labBlocks.some((b) => b.includes(`"${k}":`))) inLab++;
}
ok(labBlocks.length === 0 || inLab === keys.length, "every PT10 text in a LAB block");
console.log(`check-pattern-move: ${checks} checks passed`);
