// SHIFT-A fase 6b · executable check of the glyphs drawn FROM THEIR PATHS.
//
//   node scripts/check-glyphs.mjs
//
// Three facts, each asked of the code that does it rather than of a comment:
//
//  1. every type of `2d_render_glyph_types` (and every DTC kind) resolves to a
//     glyph of `2d_glyphs` — `glyphs.ts::glyphFor` — with layers that parse;
//  2. the RENDERER draws those types from paths and never with `drawImage`:
//     `renderer.ts::render` is run on a recording 2D context over a matrix scene
//     holding one node of each glyph type (and the ornament badges), with the
//     icon loader stubbed to hand out a decoded image — so if any path asked for
//     a bitmap, `drawImage` would be recorded;
//  3. the HIT TEST of a glyph is its first ground layer: a point inside the
//     glyph's rect but outside its disc does not select, one on the disc does
//     (`scene.ts::hitTest`, with a real point-in-path over the M/L/C/Z data).
//
// And the dark theme: only the roles `_roles` declares recolourable change.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { parseHTML } from "linkedom";

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};
const { window, document } = parseHTML(`<!doctype html><html><body></body></html>`);
globalThis.window = window;
globalThis.document = document;
window.devicePixelRatio = 1;

// ── a point-in-path for the M/L/C/Z data the glyph tool emits ────────────────
function flatten(d) {
  const polys = [];
  let cur = [];
  const t = d.match(/[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [];
  let i = 0;
  let x = 0, y = 0, sx = 0, sy = 0;
  const num = () => Number(t[i++]);
  while (i < t.length) {
    const c = t[i++];
    if (c === "M") {
      if (cur.length) polys.push(cur);
      x = num(); y = num(); sx = x; sy = y; cur = [[x, y]];
      while (i < t.length && !/[MLCZ]/i.test(t[i])) { x = num(); y = num(); cur.push([x, y]); }
    } else if (c === "L") {
      while (i < t.length && !/[MLCZ]/i.test(t[i])) { x = num(); y = num(); cur.push([x, y]); }
    } else if (c === "C") {
      while (i < t.length && !/[MLCZ]/i.test(t[i])) {
        const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x3 = num(), y3 = num();
        for (let k = 1; k <= 12; k++) {
          const u = k / 12, v = 1 - u;
          cur.push([v * v * v * x + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * x3,
                    v * v * v * y + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y3]);
        }
        x = x3; y = y3;
      }
    } else if (c === "Z" || c === "z") {
      x = sx; y = sy;
    }
  }
  if (cur.length) polys.push(cur);
  return polys;
}
function inPath(d, px, py, rule = "nonzero") {
  let wind = 0, cross = 0;
  for (const p of flatten(d))
    for (let k = 0; k < p.length; k++) {
      const [x1, y1] = p[k], [x2, y2] = p[(k + 1) % p.length];
      if ((y1 <= py) !== (y2 <= py)) {
        const xi = x1 + ((py - y1) / (y2 - y1)) * (x2 - x1);
        if (xi > px) { cross++; wind += y2 > y1 ? 1 : -1; }
      }
    }
  return rule === "evenodd" ? cross % 2 === 1 : wind !== 0;
}
globalThis.Path2D = class { constructor(d) { this.d = d; } };

// ── a recording 2D context ────────────────────────────────────────────────────
function recordingContext() {
  const calls = [];
  const props = { lineWidth: 1, globalAlpha: 1, font: "10px sans-serif" };
  const ctx = new Proxy({}, {
    get(_, k) {
      if (k === "calls") return calls;
      if (k === "measureText") return (s) => ({ width: String(s).length * 6 });
      if (k === "isPointInPath") return (p, x, y, rule) => inPath(p.d, x, y, rule);
      if (k === "isPointInStroke") return () => false;
      if (k === "createLinearGradient" || k === "createRadialGradient" || k === "createPattern")
        return () => ({ addColorStop() {} });
      if (k === "getLineDash") return () => [];
      if (k in props) return props[k];
      return (...a) => { calls.push([k, a]); };
    },
    set(_, k, v) { props[k] = v; return true; },
  });
  return ctx;
}
// the hit test builds its own context through the DOM
const realCreate = document.createElement.bind(document);
document.createElement = (tag) => {
  const el = realCreate(tag);
  if (String(tag).toLowerCase() === "canvas") el.getContext = () => recordingContext();
  return el;
};

const SRC = new URL("../src/", import.meta.url).pathname;
const bundle = await esbuild.build({
  stdin: {
    contents: `
      export * from "./glyphs";
      export { render } from "./renderer";
      export { buildMatrixScene, newRestackMemo } from "./views/matrix";
      export { hitTest, visibleBoxOf } from "./scene";
      export { glyphRectOf } from "./shape-geom";
      export { setCanvasTheme } from "./theme";
    `,
    resolveDir: SRC,
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  write: false,
  loader: { ".woff2": "empty", ".ttf": "empty" },
  plugins: [
    {
      name: "stub-icons",
      setup(build) {
        build.onResolve({ filter: /\.\/icons$/ }, () => ({ path: "icons-stub", namespace: "stub" }));
        build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          // a loader that ALWAYS has a decoded image: if the renderer asked for
          // one for a glyph type, drawImage would be called and recorded
          contents: `
            import rules from "${SRC}assets/em_visual_rules.json";
            export const ICON_NODE_TYPES = new Set(rules["2d_render_glyph_types"].types);
            const img = { complete: true, naturalWidth: 32, naturalHeight: 32, src: "stub.png" };
            export const imageFor = () => img;
            export const imageForUrl = () => img;
            export const iconUrlFor = () => "stub.png";
            export const dtcGlyphUrl = (b) => (b ? "stub.svg" : null);
            export const crispImage = (i) => i;
            export const setIconRedraw = () => {};
          `,
          loader: "ts",
          resolveDir: SRC,
        }));
      },
    },
  ],
});
const M = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);

let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };

import rules from "../src/assets/em_visual_rules.json" with { type: "json" };
const GLYPH_TYPES = rules["2d_render_glyph_types"].types;

// ── 1 · every glyph type is drawn from paths ─────────────────────────────────
{
  for (const t of GLYPH_TYPES) {
    const g = M.glyphFor(t);
    ok(g && g.layers.length > 0, `${t} has a 2d_glyphs entry with layers`);
    ok(g.layers.every((l) => /^[MLCZ0-9.\s,\-e]+$/i.test(l.d)), `${t}: layers are absolute M/L/C/Z only`);
    ok(Math.abs(g.aspect - (rules["2d_render_glyph_types"].aspect[t] ?? 1)) < 1e-9,
       `${t}: the glyph's aspect is the one the layout reads`);
  }
  const kinds = M.glyphKeys().filter((k) => k.startsWith("dtc:"));
  ok(kinds.length > 10, `the DTC kinds are there too (${kinds.length})`);
  for (const k of kinds)
    ok(M.glyphFor("link", { dtc_kind: k.slice(4) })?.key === k, `a node with dtc_kind ${k.slice(4)} draws ${k}`);
  eq(M.glyphFor("US"), null, "a shape type is not a glyph");
  // no glyph is a draft (em_visual_rules 1.6.20) — save the site's, drawn as a
  // DRAFT in visual rules 1.6.41 (MICRO lab sito, 30 Oct 2026) and awaiting
  // E.D.'s approval; it came with the datamodel sync of MICRO valore-proprietà
  // MICRO-PT45 (visual rules 1.6.65, 12 Dec 2026): the HC10 valuation (solid and
  // the researcher's dashed variant), the HC12 declaration, the community (E74)
  // and the crown of a work (full, dashed) — drafts from the HC1 façade, awaiting
  // E.D.'s approval too
  // MICRO-PT48 (visual rules 1.6.66, 12 Dec 2026): E.D. APPROVED them all but the
  // crown «in attesa», redrawn as an outline of the full pediment — the only one
  // of PT45's still waiting
  // MICRO-PT50 (visual rules 1.6.67, 12 Dec 2026): the crown «in attesa» approved
  // too, and renamed crown:pending (crown:researcher an alias until 1.7.0)
  // MICRO-PT66 (visual rules 1.6.70, 18 Dec 2026): the CIDOC entities with no EM
  // type — one glyph per family of the registry and three of a class (E57, E30,
  // E74) — drafts on a hexagonal plate, awaiting E.D.'s approval
  // MICRO-PT79 (visual rules 1.6.73, 19 Dec 2026): the sign in the corner of the
  // unit — mark:hammer (the UL), mark:brush and the variant US:pictorial — drafts
  // MICRO-PT81 (E.D., 19 Dec 2026): PT79's signs and US:pictorial are approved
  // finds_bag (visual rules 1.6.76, 23 Dec 2026): the bag of finds, a draft «to be
  // decided by E.D.» in s3Dgraphy's own datamodel — awaiting, as the site (MICRO-PT125)
  const DRAFTS_AWAITING = new Set(["site", "finds_bag"]);
  const isCidocDraft = (k) => k.startsWith("cidoc:");
  eq(Object.entries(rules["2d_glyphs"]).filter(([, e]) => e && typeof e === "object" && e.draft)
       .map(([k]) => k).filter((k) => !DRAFTS_AWAITING.has(k) && !isCidocDraft(k)), [],
     "no glyph is a draft but the site's (1.6.41), the finds bag's (1.6.76) and PT66's CIDOC ones (1.6.70); PT79's signs approved (1.6.74)");
  const cidocKeys = Object.keys(rules["2d_glyphs"]).filter(isCidocDraft);
  ok(cidocKeys.length === 22 && cidocKeys.every((k) => rules["2d_glyphs"][k].draft),
     `PT66 · the 22 CIDOC glyphs are there and all drafts (${cidocKeys.length})`);
  for (const k of ["heritage_valuation", "heritage_valuation:pending", "heritage_declaration", "community", "crown", "crown:pending"])
    ok(rules["2d_glyphs"][k] && !rules["2d_glyphs"][k].draft && !/\/bozze\//.test(rules["2d_glyphs"][k].source),
       `${k}: approved by E.D. (MICRO-PT48), drawn from ${rules["2d_glyphs"][k]?.source}`);
  {
    const pend = rules["2d_glyphs"]["crown:pending"];
    ok(pend && !pend.draft && pend.layers.filter((l) => l.fill === "#6E6E6E").every((l) => l.fill_rule === "evenodd" && !l.stroke),
       "the crown «in attesa» is approved and an OUTLINE (even-odd rings, no dashes)");
    // the PASSAGE of the old names (visual rules 1.6.67): the old key resolves the new glyph
    eq(M.glyphByKey("crown:researcher")?.key, "crown:pending", "crown:researcher is an alias of crown:pending");
    ok(M.glyphByKey("crown:researcher")?.layers.length === M.glyphByKey("crown:pending")?.layers.length, "the alias draws the same glyph");
    const wc = rules.render_modes.work_crown;
    eq([wc.glyph_pending, wc.glyph_dashed], ["2d_glyphs.crown:pending", "2d_glyphs.crown:pending"], "glyph_pending, and glyph_dashed its alias");
    ok(!("crown:researcher" in rules["2d_glyphs"]), "no entry is drawn under the old key");
    // MICRO-PT51 (visual rules 1.6.68): the dashed valuation renamed «pending» too, the same passage
    eq(M.glyphByKey("heritage_valuation:researcher")?.key, "heritage_valuation:pending", "heritage_valuation:researcher is an alias of heritage_valuation:pending");
    ok(M.glyphByKey("heritage_valuation:researcher")?.layers.length === M.glyphByKey("heritage_valuation:pending")?.layers.length
       && M.glyphByKey("heritage_valuation:pending")?.layers.length === 4, "…the alias draws the same dashed plate");
    ok(!("heritage_valuation:researcher" in rules["2d_glyphs"]) && !("heritage_valuation:researcher" in rules["2d_render_glyph_types"].variant_glyphs),
       "…no entry under the old key");
  }
  // MICRO-PT45 · a VARIANT chosen by the data comes before the type's own entry,
  // and the crown follows the kinds in force (render_modes.work_crown)
  eq(M.glyphFor("heritage_valuation", { valuation_kind: "researcher" })?.key, "heritage_valuation:pending",
     "the researcher's proposal draws the dashed plate (variant_glyphs)");
  eq(M.glyphFor("heritage_valuation", { valuation_kind: "institution" })?.key, "heritage_valuation",
     "an institution's valuation draws the solid plate");
  // MICRO-PT50 (visual rules 1.6.67): a valuation of no kind said is DASHED (`""` in `when` = absent)
  eq(M.glyphFor("heritage_valuation", {})?.key, "heritage_valuation:pending", "a valuation of no kind said: the dashed plate");
  eq(M.glyphFor("heritage_valuation", { valuation_kind: "" })?.key, "heritage_valuation:pending", "an empty kind: the dashed plate");
  eq(M.glyphFor("heritage_valuation", null)?.key, "heritage_valuation:pending", "no data at all: the dashed plate");
  eq(M.glyphFor("heritage_valuation", { valuation_kind: "community" })?.key, "heritage_valuation", "a community's valuation: the solid plate");
  eq(M.variantGlyphKey("FunctionalUnitNodeGroup", {}), null, "a computed variant (the crown) is never taken from data");
  // NIGHT-SPAZIO · the eight DTC glyphs drawn on 30 Sep and approved (visual
  // rules 1.6.25): each is drawn from paths on the canvas (the DTC) and has its
  // SVG among the vendored pictograms, which is what the palette (Shift+A in a
  // DTC window, the legend) shows beside its name.
  const APPROVED = ["gnss_survey", "field_drawing", "recording_sheet", "decimation",
    "georeferencing", "format_conversion", "classification", "vectorization"];
  const dtcKinds = rules.dtc_kinds;
  for (const k of APPROVED) {
    const base = Object.keys(dtcKinds).find((b) => !b.startsWith("_") && dtcKinds[b][k]);
    const glyph = dtcKinds[base]?.[k]?.glyph;
    const e = rules["2d_glyphs"][`dtc:${k}`];
    ok(glyph && e && !e.draft && e.layers?.length > 0 && /^src\/2D\/dtc\//.test(e.source ?? ""),
       `${k}: approved (${e?.source}), drawn from ${e?.layers?.length ?? 0} layers`);
    ok(existsSync(new URL(`../src/assets/dtc-glyphs/${glyph}.svg`, import.meta.url)),
       `${k}: the palette's pictogram assets/dtc-glyphs/${glyph}.svg is vendored`);
  }
}

// ── 2 · the renderer never drawImage's a glyph type ──────────────────────────
const N = (id, node_type, extra = {}) => ({ id, name: id, node_type, description: "", ...extra });
{
  const nodes = [N("A", "EpochNode", { data: { start_time: 0, end_time: 100 } }), N("u1", "US")];
  const positions = { u1: { x: 100, y: 40, w: 90, h: 32 } };
  const edges = [{ id: "e0", source: "u1", target: "A", edge_type: "has_first_epoch" }];
  let x = 240;
  for (const t of [...GLYPH_TYPES, "link"]) {
    const extra = t === "link" ? { data: { dtc_kind: "photo" } } : {};
    nodes.push(N(`g_${t}`, t, extra));
    positions[`g_${t}`] = { x, y: 40, w: 32, h: 32 };
    edges.push({ id: `e_${t}`, source: `g_${t}`, target: "A", edge_type: "has_first_epoch" });
    x += 60;
  }
  const doc = { graph: { nodes, edges }, layout: { swimlanes: [{ epoch_id: "A", y: 0, height: 200 }], positions } };
  const scene = M.buildMatrixScene(doc, undefined, undefined, new Set(), new Set(), M.newRestackMemo(), "k");
  // the ornament BADGES too: the referent u1 carries author, license, embargo
  scene.byId.get("u1").adornments = [
    { kind: "author", ornamentId: "g_author" },
    { kind: "license", ornamentId: "g_license" },
    { kind: "embargo", ornamentId: "g_embargo" },
  ];
  for (const theme of ["light", "dark"]) {
    M.setCanvasTheme(theme);
    const ctx = recordingContext();
    M.render(ctx, scene, { x: 0, y: 0, scale: 2, toWorld: (a, b) => ({ x: a / 2, y: b / 2 }) },
             { selectedId: null, hoverId: null, selectedIds: new Set(), drawLabels: true }, 1400, 900);
    const names = ctx.calls.map((c) => c[0]);
    eq(names.filter((n) => n === "drawImage").length, 0,
       `${theme} · no drawImage anywhere: every glyph type, the DTC kind and the badges come from paths`);
    ok(ctx.calls.some((c) => c[0] === "fill" && c[1][0] instanceof Path2D),
       `${theme} · the glyphs are filled from Path2D layers`);
  }
}

// ── 3 · the hit test is the glyph's ground layer ─────────────────────────────
{
  const nodes = [N("A", "EpochNode"), N("x", "extractor")];
  const doc = { graph: { nodes, edges: [{ id: "e", source: "x", target: "A", edge_type: "has_first_epoch" }] },
                layout: { swimlanes: [{ epoch_id: "A", y: 0, height: 200 }], positions: { x: { x: 100, y: 50, w: 32, h: 32 } } } };
  const scene = M.buildMatrixScene(doc, undefined, undefined, new Set(), new Set(), M.newRestackMemo(), "k");
  const n = scene.byId.get("x");
  const r = M.visibleBoxOf(n);
  const g = M.glyphFor("extractor");
  ok(M.groundLayer(g), "the extractor has a ground layer (its disc)");
  // the corner of the rect is outside the disc
  const corner = { x: r.x + 0.6, y: r.y + 0.6 };
  const centre = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  eq(M.hitTest(scene, corner.x, corner.y, 0)?.id ?? null, null,
     "a point in the glyph's rect but OFF its ground layer does not select");
  eq(M.hitTest(scene, centre.x, centre.y, 0)?.id, "x", "a point on the ground layer selects");
  // a glyph with no filled first layer keeps its rect
  const strokeFirst = M.glyphKeys().find((k) => k.startsWith("dtc:") && !M.groundLayer(M.glyphByKey(k)));
  if (strokeFirst) ok(M.groundLayer(M.glyphByKey(strokeFirst)) === null,
                      `${strokeFirst} starts with a stroke: no ground layer, the rect is the target`);
}

// ── 4 · dark theme: only the recolourable roles move ─────────────────────────
{
  const dark = { ink: "#e3e8ef", paper: "#121821", dark: true };
  const light = { ink: "#e3e8ef", paper: "#121821", dark: false };
  for (const t of GLYPH_TYPES)
    for (const l of M.glyphFor(t).layers) {
      const hex = l.fill ?? l.stroke;
      eq(M.layerColor(l, light), hex, `${t}/${l.role}: light keeps the EM hex`);
      if (!M.roleRecolors(l.role)) eq(M.layerColor(l, dark), hex, `${t}/${l.role}: a fixed role keeps its hex in dark`);
    }
  ok(M.roleRecolors("ink") && M.roleRecolors("paper") && M.roleRecolors("halo"), "ink, paper, halo recolour");
  ok(!M.roleRecolors("ground") && !M.roleRecolors("accent"), "ground and accent never do");
  const svg = M.glyphSvg(M.glyphFor("combiner"));
  ok(svg.startsWith("<svg") && svg.includes("<path") && !svg.includes("<image"),
     "the SVG of a glyph is paths, never an embedded image");
}

// ── G9 · the glyphs of the 3D objects (visual rules 1.6.32) ──────────────────
{
  const dist = { tier: "distribution", url_type: "3d_model" };
  const key = (t, d) => M.glyphFor(t, d)?.key ?? null;
  eq(key("representation_model"), "representation_model", "an RM draws its own glyph (a glyph type since 1.6.32)");
  eq(key("representation_model_doc"), "representation_model_doc", "…the RM of a document too");
  eq(key("resource", { ...dist, url: "RB/versions/podium_lod1.glb" }), "version:gltf", "a .glb version → version:gltf");
  eq(key("resource", { ...dist, url: "RB/versions/podium_obj", packaging: "file_set" }), "version:mesh", "an OBJ file set → version:mesh");
  eq(key("resource", { ...dist, url: "x/survey.3tz", media_type: "application/vnd.maxar.archive.3tz+zip" }), "version:tiles", "a .3tz version → version:tiles");
  eq(key("resource", { tier: "master", url_type: "3d_model", packaging: "datablock", media_type: "application/x-blender", url: "TM.blend/US001" }),
     "version:scene", "a .blend master → version:scene");
  eq(key("resource", { url: "x/tileset.json" }), "tileset", "a tileset that is no version → tileset");
  eq(key("resource", { url_type: "proxy_model", url: "proxies/US001.glb" }), "proxy", "a proxy file → proxy");
  eq(key("semantic_shape"), "proxy", "a semantic shape → proxy");
  eq(key("RepresentationModelNodeGroup"), "container", "the RM container → container");
  eq(key("resource", { url_type: "External link", url: "a/photo.jpg" }), null, "a photograph keeps its own drawing");
  eq(key("extractor", { url: "x.glb" }), "extractor", "a glyph TYPE wins over the data");
  // the frame: under 24 px the circle is left out and the drawing fills the box
  const rm = M.glyphFor("representation_model");
  ok(rm.frameless && rm.layers[0].frame && rm.layers[1].frame && !rm.layers[2].frame, "the frame is marked, its box is read");
  const big = M.glyphSvg(rm, null, 48), small = M.glyphSvg(rm, null, 16);
  ok(big.includes('viewBox="0 0 ') && (big.match(/<path/g) ?? []).length === rm.layers.length, "at 48 px: the whole glyph, frame included");
  ok(small.includes(`viewBox="${rm.frameless.join(" ")}"`) && (small.match(/<path/g) ?? []).length === rm.layers.length - 2,
     "at 16 px: the frame's two layers left out, the viewBox is the drawing's box");
  ok(M.glyphSvg(M.glyphFor("combiner"), null, 16).includes('viewBox="0 0 '), "a glyph with no frame is whole at every size");
}

console.log(`check-glyphs: ${checks} checks ✓`);
