// MICRO-PT9 · the palaeosurface of an epoch and the gradient of evidence
// (`src/paleosurface.ts` and its wiring), pure and on the sources:
//   1. the rules: s3Dgraphy's visual rules 1.6.55 `render_modes`, the colours
//      TAKEN from the families (node_styles.<type>.border_color), none cabled;
//   2. the gradient: 1 on a cited point, 0 from the radius, monotone on every
//      curve, the same numbers as s3dgraphy.paleosurface.evidence_weight; the
//      mesh coloured from the USD colour to the USV/s colour by the distance
//      to the CITED points only; binary = all USV/s; the fill map's ramp;
//   3. the glyphs: by the relation with the interface (disc, arrows, square,
//      neutral ring), hollow when excluded, the undefined PQ with its warning;
//      the core's radius never under the minimum on screen;
//   4. the inverse of gis-scene toThree (the Inspector's point), the reading
//      of a point (family, distance, extractor, document);
//   5. the sources: the Space option and the probe, the overlay section only
//      in the lab, the texts only in the LAB blocks EN + IT (the same keys),
//      the bridge routes, nothing written by the render mode.
//   6. MICRO-PT12: the gradient on the PROXIES (vertex colours by the distance to
//      the cited anchors), the CRS declared in the boreholes dialog, the epochs
//      proposed, the chain DEM → contours → mesh, the Inspector's φ.
//
//   node scripts/check-paleosurface.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const bundle = await esbuild.build({ stdin: { contents: `export * from "./paleosurface"; export { toThree } from "./gis-scene";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, loader: { ".json": "json" }, logLevel: "silent" });
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// 1 · the rules
const rules = JSON.parse(read("../src/assets/em_visual_rules.json"));
ok(rules.version >= "1.6.55", `visual rules 1.6.55 or later (${rules.version})`);
const rm = rules.render_modes;
ok(rm && rm.evidence_gradient && rm.point_glyph && rm.spot_glyphs && rm.core && rm.fill_map && rm.binary, "render_modes: binary, evidence_gradient, point_glyph, spot_glyphs, core, fill_map");
const fc = M.familyColours(rm, rules.node_styles);
ok(fc.documentary === rules.node_styles.USD.style.border_color && fc.reconstructive === rules.node_styles.USVs.style.border_color
  && fc.stratigraphic === rules.node_styles.US.style.border_color, "the family colours are the node styles' (US, USD, USV/s)");
ok(rm.evidence_gradient.from.node_style === "USD" && rm.evidence_gradient.to.node_style === "USVs", "the gradient goes from USD to USV/s");
ok(!Object.values(rules.node_styles).some((v) => JSON.stringify(v).includes("evidence_gradient")), "a render mode, not the style of a node type");
const src = read("../src/paleosurface.ts");
ok(!/#D86400|#248FE7|#9B3333/.test(src.replace(/FALLBACK_COLOURS[^\n]*\n/, "")), "no family colour cabled outside the fallback");

// 2 · the gradient
for (const c of ["linear", "smoothstep", "exponential"]) {
  const ws = [0, 5, 10, 20, 25, 40].map((d) => M.evidenceWeight(d, 25, c));
  ok(ws[0] === 1 && ws[4] === 0 && ws[5] === 0, `${c}: 1 on the point, 0 from the radius`);
  ok(ws.every((w, i) => i === 0 || w <= ws[i - 1]), `${c}: monotone`);
}
ok(M.evidenceWeight(null, 25) === 0 && M.evidenceWeight(3, 0) === 0, "no point, no radius: no documentary share");
// the same numbers as s3dgraphy.paleosurface.evidence_weight (computed there: d 10, r 25)
ok(near(M.evidenceWeight(10, 25, "smoothstep"), 1 - (0.4 * 0.4 * (3 - 0.8)), 1e-12), "smoothstep as in s3Dgraphy");
ok(near(M.evidenceWeight(10, 25, "exponential"), Math.exp(-1.2) * 0.6, 1e-12), "exponential as in s3Dgraphy");
const grid = { origin: [0, 0], cell: 10, nx: 5, ny: 5, z: Array.from({ length: 25 }, (_, k) => (k === 24 ? null : 20 + (k % 5) * 0.1)) };
const id3 = (X, Y, Z) => [X, Z, -Y];
const anchors = [{ x: 0, y: 0 }];
const g = M.surfaceMesh({ grid, toThree: id3, mode: "gradient", colours: fc, anchors, radius: 25, curve: "smoothstep" });
const doc = M.hexRgb(fc.documentary), rec = M.hexRgb(fc.reconstructive);
ok(near(g.colors[0], doc[0], 1e-6) && near(g.colors[1], doc[1], 1e-6), "on the cited point: the USD colour");
const far = (4 * 5 + 3) * 3;  // node (3, 4): 50 m away
ok(near(g.colors[far], rec[0], 1e-6) && near(g.colors[far + 2], rec[2], 1e-6), "beyond the radius: the USV/s colour");
ok(g.weights[1] > g.weights[2] && g.weights[2] > 0 && g.weights[3] === 0, "the weight falls with the distance");
ok(g.drawn === 15 && g.indices.length === 15 * 6, "a cell with a corner without data is not drawn (16 cells, one missing)");
ok(near(g.positions[1], 20, 1e-6) && near(g.positions[5 * 3 + 2], -10, 1e-6), "the nodes through toThree (z = −north)");
const b = M.surfaceMesh({ grid, toThree: id3, mode: "binary", colours: fc, anchors, radius: 25, curve: "smoothstep" });
ok(near(b.colors[0], rec[0], 1e-6), "binary: the whole surface is USV/s, the point invisible in it (E.D.'s complaint)");
const g0 = M.surfaceMesh({ grid, toThree: id3, mode: "gradient", colours: fc, anchors: [], radius: 25, curve: "smoothstep" });
ok(near(g0.colors[0], rec[0], 1e-6), "no cited point: no anchor (an excluded point anchors nothing)");
const th = M.thickness({ ...grid, z: grid.z.map((v) => (v == null ? null : v + 5)) }, grid);
ok(near(th.z[0], 5, 1e-9) && th.z[24] === null && near(th.lo, 5, 1e-9), "the fill map: top − bottom");
const rc = M.rampColour(5, 0, 10, ["#000000", "#FFFFFF"]);
ok(near(rc[0], 0.5, 1e-6) && M.rampColour(-1, 0, 10, ["#000000"], "#FF0000")[0] === 1, "the ramp, and a negative thickness in its own colour");

// 3 · the glyphs and the cores
const G = (relation, known, cited) => M.glyphOf({ relation, known, cited }, rm, true);
ok(G("on_interface", true, true).shape === "disc" && !G("on_interface", true, true).hollow, "PQ1 cited: a full disc");
ok(G("on_interface", true, false).hollow, "excluded by the filter: hollow");
ok(G("lower_bound", true, false).shape === "arrow_up" && G("upper_bound", true, false).shape === "arrow_down", "PQ2 arrow up, PQ3 arrow down");
ok(G("structure", true, false).shape === "square", "PQ4–PQ10: a square");
const u = G("undefined", true, false);
ok(u.shape === "ring" && u.neutral && u.warning === "pq_undefined" && !u.hollow, "PQ11: a neutral ring with the warning");
ok(G("on_interface", false, false).neutral, "a code the vocabulary does not have: undefined");
const ppm = M.pxPerMetre(1000, 50, 800);
ok(near(M.coreRadius(0.5, 3, ppm), 3 / ppm, 1e-9) && M.coreRadius(0.5, 3, 1000) === 0.5, "the core: never under the minimum on screen, its own radius near");

// 4 · the inverse of toThree and the reading of a point
const f = { epsg: 3004, x: 2312000, y: 4640000, z: 10, rotation: 17 };
const P3 = M.toThree(f, 2312345.5, 4640123.25, 31.5);
const back = M.fromThree(f, P3);
ok(near(back[0], 2312345.5, 1e-6) && near(back[1], 4640123.25, 1e-6) && near(back[2], 31.5, 1e-9), "fromThree inverts toThree (rotation too)");
const spots = [{ extractor: "X1", x: 0, y: 0, name: "C1", document: "D1", document_name: "Carotaggio C1" },
  { extractor: "X2", x: 100, y: 0, name: "C2", document: "D2", document_name: "C2" }];
const surf = { cited: ["X1"], grid };
const r1 = M.pointReading(surf, spots, 3, 4, 25, "smoothstep");
ok(r1.spot.extractor === "X1" && near(r1.distance, 5, 1e-9) && r1.family === "documentary", "near the cited point: documentary, its extractor and document");
const r2 = M.pointReading(surf, spots, 95, 0, 25, "smoothstep");
ok(r2.spot.extractor === "X1" && r2.family === "reconstructive", "near an UNCITED point: still the distance to the cited one");

// 5 · the sources
const scene = read("../src/scene3d.ts"), main = read("../src/main.ts"), ov = read("../src/overlays.ts"), i18n = read("../src/i18n.ts"), bridge = read("../../tools/em_bridge.py");
ok(/paleo\?: \(\) => ScenePaleo \| null/.test(scene) && /__spacePaleo = /.test(scene) && /placePaleo\(\);/.test(scene), "the Space: the option, the probe, drawn every frame");
ok(/paleoSigDrawn/.test(scene.slice(scene.indexOf("const tick = () =>"), scene.indexOf("const tick = () =>") + 2500)), "the Space rests only when the palaeosurface drawn is the one asked");
ok(/\.\.\.\(LAB \? \[\{ key: "s3_paleo"/.test(ov), "the overlay section only in the lab");
ok(/paleo: FM_ON \? \(\) => pt9Scene\(win\.id\)/.test(main) && /FM_ON && v === "space" && g\.key === "s3_paleo"/.test(main), "main: the scene's option and the overlay's controls behind FM_ON");
const keys = [...new Set([...main.matchAll(/"(pt9\.[A-Za-z.]+)"/g)].map((m) => m[1]))];
const labBlocks = [...i18n.matchAll(/\.\.\.\(LAB_TEXTS \? \{([\s\S]*?)\n  \} : \{\}\)/g)].map((m) => m[1]);
ok(labBlocks.length >= 2, "two LAB blocks (EN, IT)");
for (const k of [...keys, "ov.group.s3_paleo", "ov.item.s3_paleo", "ov.item.s3_paleo_points", "ov.item.s3_paleo_cores", "pt9.mode.gradient", "pt9.rel.lower_bound", "pt9.family.documentary", "pt9.curve.smoothstep"]) {
  const n = labBlocks.filter((b2) => b2.includes(`"${k}":`)).length;
  ok(n >= 2, `${k}: in the LAB blocks EN and IT (${n})`);
}
const outside = i18n.replace(/\.\.\.\(LAB_TEXTS \? \{[\s\S]*?\n  \} : \{\}\)/g, "");
ok(!/"pt9\./.test(outside) && !/s3_paleo/.test(outside), "no PT9 text outside the LAB blocks");
for (const r of ["/graph/paleosurface", "/graph/paleo-interpolate", "/graph/paleo-surface-import", "/graph/boreholes-table", "/graph/boreholes-import"])
  ok(bridge.includes(`"${r}"`), `bridge route ${r}`);
ok(!/postGraph[^\n]*paleosurface"[^\n]*delta/.test(main), "the palaeosurface is read, never written (no delta)");
ok(/legendFrom/.test(main) && /data-pt9-legend|pt9Legend/.test(main), "the legend «documentary truth → interpolation»");


// 6 · MICRO-PT12
{
  const xz = new Float32Array([0, 0, 5, 0, 10, 0, 50, 0]);
  const got = M.proxyVertexColours(xz, [[0, 0]], 10, "linear", 1, "#D86400", "#248FE7");
  ok(got.colors.length === 12 && got.weights.length === 4, "proxyVertexColours: one rgb per vertex");
  ok(near(got.weights[0], 1) && near(got.weights[1], 0.5) && near(got.weights[2], 0) && near(got.weights[3], 0), "the weight: 1 on the anchor, 0 from the radius");
  const d = M.hexRgb("#D86400"), v = M.hexRgb("#248FE7");
  ok(near(got.colors[0], d[0], 1e-6) && near(got.colors[1], d[1], 1e-6) && near(got.colors[2], d[2], 1e-6), "on the anchor: the USD colour");
  ok(near(got.colors[9], v[0], 1e-6) && near(got.colors[10], v[1], 1e-6) && near(got.colors[11], v[2], 1e-6), "far: the USV/s colour");
  const none = M.proxyVertexColours(xz, [], 10, "linear", 1, "#D86400", "#248FE7");
  ok([...none.weights].every((w) => w === 0), "no anchor: all reconstructive");
  ok(/proxyTints\?: Array</.test(scene) && /tintProxies\(set\)/.test(scene) && /paleoTint = \{ mat: mat0/.test(scene) && /untintProxies/.test(scene),
    "the Space: proxy tints applied, the original material kept and given back");
  ok(/proxyTint: \{ \.\.\.tintSeen \}/.test(scene), "the probe reports the proxy tints");
  ok(/a\.anchors \?\? \[\]/.test(main) && /pt9View\.mode === "gradient" && surf/.test(main), "main: the tints from the answer's anchors, in gradient mode only");
  ok(/data-pt12-crs|pt12Crs/.test(main) && /crsRequired/.test(main) && /prj\.coherent/.test(main), "the boreholes dialog: the CRS proposed when coherent, asked otherwise, required");
  ok(/c\.epoch_proposed/.test(main) && /pt12Proposed/.test(main), "the epochs proposed from the acronyms");
  ok(/stratigraphy: strat\.checked/.test(main), "the stratigraphy in the cores is a choice of the dialog");
  for (const r of ["/graph/paleo-dem-export", "/graph/paleo-contours", "/graph/paleo-mesh"]) {
    ok(bridge.includes(`"${r}"`), `bridge route ${r}`);
    ok(main.includes(`"${r}"`), `main calls ${r}`);
  }
  ok(/proxyRelPath\(name, studyCode\(st\.doc\)\)/.test(main), "the mesh goes where the proxies go");
  ok(/sf\.phi_per_m != null/.test(main) && /pt12\.noDem/.test(main), "the Inspector: φ and the DEM");
  const keys12 = [...new Set([...main.matchAll(/"(pt12\.[A-Za-z.]+)"/g)].map((m) => m[1]))];
  ok(keys12.length >= 20, `PT12 texts used (${keys12.length})`);
  for (const k of keys12) ok(labBlocks.filter((b2) => b2.includes(`"${k}":`)).length >= 2, `${k}: in the LAB blocks EN and IT`);
  ok(!/"pt12\./.test(outside), "no PT12 text outside the LAB blocks");
}

console.log(`check-paleosurface: ${checks} checks passed`);
