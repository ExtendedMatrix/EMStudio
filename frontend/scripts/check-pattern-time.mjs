// MICRO-PT20 · the tab Pattern: once, time in vertical, and the finishing —
// pure and on the sources:
//   1. a nested pattern is drawn ONCE (`fmStepRoots`): inside its container (a
//      circle in the circle, or its braces inside the open braces), never also
//      as a circle of its own in the same step;
//   2. inside a lane the order in time in height (`fmLaneRanks`, `placeLane`
//      with ranks): the more recent above, an order in conflict or mixed
//      orders nothing, a cycle does not loop;
//   3. the lines (`fmSvg`): an order goes DOWN, from the more recent to the
//      older, its head on the older; a relation not in time (contact,
//      comparison) goes sideways; `same_time` is not drawn (no sign of
//      contemporaneity nor of shared members is added);
//   4. the finishing on the sources: the braces' words while there is room,
//      the Matrix framed as «Adatta» at the opening, the Inspector's gestures
//      apart and aligned, the dark chips (AA), the name in the Inspector's
//      head, «Da vagliare · N» on one line, the legend not selectable, the
//      bridge warming s3dgraphy before it serves; texts EN + IT in LAB; the
//      layout read from s3Dgraphy's visual rules (1.6.62, `pattern.relations`).
//
//   node scripts/check-pattern-time.mjs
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
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// a small answer: lane L, five room patterns; N nested in T (same scale);
// order: E before T, T before R (R the most recent); E–R also contact; a
// same_time between C and R; a comparison C–E
const U = (id, extra = {}) => ({ id, name: id, scale: "room", life: [100, 199], lane: "L", lanes: ["L"], parents: [], children: [],
  members: [{ id: `${id}-m`, name: `${id}-m`, type: "US", lane: "L", from_lane: null, from_name: null, life: [100, 199], alive: true, evidence: "stratigraphic" }],
  count: 1, count_all: 1, evidence: "stratigraphic", evidence_own: "stratigraphic", collapsed: false, ...extra });
const rel = (id, kind, a, b, status = "derived", more = {}) => ({ id, kind, a, b, status, reason: null, derived: {}, declared: null, ...more });
const A = {
  lanes: [{ id: "L", name: "II A.D.", start: 100, end: 199 }],
  units: [U("E"), U("T", { children: ["N"], count_all: 2 }), U("N", { parents: ["T"] }), U("R"), U("C")],
  roots: ["E", "T", "R", "C"], chain: [], readers: {},
  relations: { rule: "", conflicts: [], relations: [
    rel("o1", "order", "E", "T"), rel("o2", "order", "T", "R"), rel("o3", "order", "N", "R"),
    rel("k1", "contact", "C", "E"), rel("s1", "same_time", "C", "R"),
    rel("c1", "comparison", "C", "E", "declared", { declared: { edge_id: "e1", edge_type: "is_comparable_to", origin: null, source: null, role: "support" } }),
  ] },
};
const t = (k) => k;

// ── 1 · once ────────────────────────────────────────────────────────────────
eq(FM.fmScaleRoots(A, "room").sort(), ["C", "E", "N", "R", "T"], "1 · the roots of the step: every pattern of its scale (as before)");
eq(FM.fmStepRoots(A, "room").sort(), ["C", "E", "R", "T"], "1 · drawn as roots: N lives inside T, not beside it");
{
  const svg = FM.fmSvg(A, 900, null, t, undefined, { scaleStep: "room", def: "closed" });
  eq((svg.match(/data-fm-box="N"/g) ?? []).length, 0, "1 · closed: N has no box of its own");
  eq((svg.match(/data-fm-sub="N"/g) ?? []).length, 1, "1 · closed: N is the circle inside T's circle, once");
  const open = FM.fmSvg(A, 900, null, t, { open: new Set(["T", "N"]), closed: new Set() }, { scaleStep: "room", def: "closed" });
  eq((open.match(/data-fm-unit="N"/g) ?? []).length, 1, "1 · T open (braces): N out as its own pattern inside them, once");
  eq((open.match(/data-fm-box="N"/g) ?? []).length, 0, "1 · …and not as a box of the lane");
}

// ── 2 · the order in height ────────────────────────────────────────────────
{
  const r = FM.fmLaneRanks(["E", "T", "R", "C"], A.relations);
  eq([r.get("R"), r.get("T"), r.get("E"), r.get("C")], [0, 1, 2, 0], "2 · ranks: R (most recent) 0, T 1, E 2; C unordered 0");
  const conf = { relations: [rel("x", "order", "E", "T", "conflict"), rel("y", "order", "T", "R", "derived", { derived: { mixed: true } })] };
  eq(FM.fmLaneRanks(["E", "T", "R"], conf).size === 0 || [...FM.fmLaneRanks(["E", "T", "R"], conf).values()].every((v) => v === 0), true, "2 · an order in conflict or mixed orders nothing");
  const cyc = { relations: [rel("a", "order", "E", "T"), rel("b", "order", "T", "E")] };
  ok([...FM.fmLaneRanks(["E", "T"], cyc).values()].every(Number.isFinite), "2 · a cycle does not loop");
  const boxes = [{ id: "E", w: 100, h: 60 }, { id: "T", w: 100, h: 60 }, { id: "R", w: 100, h: 60 }, { id: "C", w: 100, h: 60 }];
  const p = FM.placeLane(boxes, null, 100, 900, 10, r);
  const dy = Object.fromEntries(p.at.map((a) => [a.box.id, a.dy]));
  ok(dy.R < dy.T && dy.T < dy.E, `2 · placed: the more recent above (R ${dy.R} < T ${dy.T} < E ${dy.E})`);
  eq(dy.C, dy.R, "2 · an unordered one stays in the top row");
  const pinned = FM.placeLane(boxes, { E: { x: 500, dy: 5 } }, 100, 900, 10, r);
  eq(pinned.at.find((a) => a.box.id === "E").dy, 5, "2 · a pin is untouched by the ranks");
  eq(FM.placeLane(boxes, null, 100, 900).at.map((a) => a.dy), [10, 10, 10, 10], "2 · no ranks: the flow of before");
}

// ── 3 · the lines ──────────────────────────────────────────────────────────
{
  const svg = FM.fmSvg(A, 900, null, t, undefined, { scaleStep: "room", def: "closed" });
  const g = (id) => { const m = new RegExp(`<g class="fm-rel[^"]*" data-fm-rel="${id}"[^>]*>(.*?)</g>`).exec(svg); return m ? { head: m[0], body: m[1] } : null; };
  ok(!g("s1"), "3 · same_time is not drawn in this view");
  ok(!svg.includes("fm-rel-same_time"), "3 · no contemporaneity line at all");
  const o2 = g("o2");
  ok(o2 && /data-fm-rel-dir="down"/.test(o2.head), "3 · an order is drawn in vertical");
  const d = /class="fm-rel-line" d="M([\d.]+),([\d.]+) C[^ ]+ [^ ]+ ([\d.]+),([\d.]+)"/.exec(o2.body);
  ok(d && +d[2] < +d[4], `3 · it leaves the more recent from below and meets the older from above (y ${d?.[2]} → ${d?.[4]})`);
  const head = /class="fm-rel-head" data-fm-rel-head-y="([-\d.]+)"/.exec(o2.body);
  ok(head && +head[1] > 0.9, `3 · its arrowhead on the older, pointing down (${head?.[1]})`);
  ok(!g("o3"), "3 · an order to a nested pattern has no second circle to reach (drawn once)");
  const c1 = g("c1");
  ok(c1 && /data-fm-rel-dir="side"/.test(c1.head) && !/fm-rel-head/.test(c1.body), "3 · a comparison goes sideways, no arrow");
  const dc = /class="fm-rel-line" d="M([\d.]+),([\d.]+) C([\d.]+),([\d.]+) ([\d.]+),([\d.]+) ([\d.]+),([\d.]+)"/.exec(c1.body);
  ok(dc && +dc[2] === +dc[4] && +dc[6] === +dc[8], "3 · …leaving and arriving horizontally (side to side)");
  ok(!/data-fm-rel="k1"/.test(svg), "3 · a contact between two already related (comparison) stays folded into it, as PT6");
}

// ── 4 · the sources ────────────────────────────────────────────────────────
const fm = read("../src/functional-matrix.ts"), main = read("../src/main.ts"), css = read("../src/style.css"), i18n = read("../src/i18n.ts");
const bridge = read("../../tools/em_bridge.py");
ok(/const roots = c\.scaleStep \? fmStepRoots\(/.test(fm), "4 · fmSvg draws the step's roots without the nested ones");
ok(/if \(hidden\.has\(r\.kind\)\) continue;/.test(fm), "4 · relationsSvg skips the kinds the visual rules hide");
{
  const vr = JSON.parse(read("../src/assets/em_visual_rules.json"));
  const rel = vr.node_styles.FunctionalUnitNodeGroup.pattern.relations;
  ok(vr.version.localeCompare("1.6.62", "en", { numeric: true }) >= 0 && rel?.time_axis === "vertical" && rel.order?.direction === "down" && rel.not_temporal === "side",
     "4 · the visual rules (s3Dgraphy 1.6.62, synced) declare the time in vertical, the order down, the rest sideways");
  eq(rel.hidden, ["same_time"], "4 · …same_time hidden in the view");
  eq(rel.nested, "once", "4 · …a nested pattern once");
  const PR = await load("pattern-rules");
  eq(PR.patternRules().relations, { timeVertical: true, orderDown: true, nestedOnce: true, hidden: ["same_time"] }, "4 · pattern-rules reads them");
}
{
  const b = main.slice(main.indexOf("function bracesToggle("), main.indexOf("function openGraphTab("));
  // MICRO-PT22 · the verbs before the label: level 7 (after every other label, before «⋯»)
  ok(/hdrCompact = "7"/.test(b) && !/hdrCompactLate = "1"/.test(b), "4 · PT22: the braces' words shrink after the other labels, before the verbs leave");
  ok(/\.win-header \.win-act\.win-braces \{ width: auto; \}/.test(css), "4 · …and the button is as wide as its words");
}
ok(!/firstViewBounds\(s\)/.test(main) && /vp\.fit\(sceneBounds\(s\), w, h\)/.test(main), "4 · the Matrix opens framed as «Adatta» (all its nodes)");
ok(/\.pt7-btns \{ display: flex; flex-wrap: wrap;[^}]*gap:/.test(css) && /\.pt7-btns > \.tv-link \{ text-align: left; \}/.test(css), "4 · the Inspector's gestures apart and aligned at the left");
ok(/\.lc-layer-btn\[aria-pressed="true"\] \{[^}]*color: var\(--on-accent\)/.test(css), "4 · an active chip of the Data cube: dark ink on ocre (AA in both themes)");
ok(/\.insp-head-named > \.insp-name-row \{ flex: 1 1 14em;/.test(css), "4 · the name in the Inspector's head takes its own line beside a long chip");
ok(/\.fp-triage button \{ white-space: nowrap; \}/.test(css), "4 · «Da vagliare · N» on one line");
ok(/\.fm-legend, \.graph-legend:has\(\.fm-legend\) \{ user-select: none;/.test(css), "4 · the Pattern legend is not selectable");
ok(/def _warm_s3dgraphy\(\)/.test(bridge) && bridge.indexOf("_warm_s3dgraphy()\n") < bridge.indexOf("httpd.serve_forever()"), "4 · the bridge imports s3dgraphy whole before it serves");
const labIt = i18n.indexOf("...(LAB_TEXTS ? {", i18n.indexOf('"issues.sameTimeOrdered": "{a} è'));
ok(i18n.indexOf('"pt20.legend.order"') > i18n.indexOf("...(LAB_TEXTS ? {") && i18n.lastIndexOf('"pt20.legend.order"') > labIt && labIt > 0, "4 · the legend's arrow said in EN and IT, in the LAB blocks");
ok(/data-fm-legend="rel-order"/.test(fm), "4 · the legend says the arrow of time");

console.log(`✓ check-pattern-time: ${checks} checks passed`);
