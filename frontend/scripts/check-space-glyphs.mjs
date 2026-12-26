// MICRO-PT19 (E.D., 8 Dec 2026) · THE SPACE DRAWS A NODE TYPE OF EM ONLY WITH A FORM
// THE VISUAL RULES HAVE. «Nello Spazio l'estrattore si disegna con il suo glifo EM»:
// PT14 had drawn the extractor as a diamond and PT16 as a disc, two forms the language
// does not have. This check fails when that comes back, and when a new overlay of the
// Space puts a «glyph» of a node type on the screen without saying which form of the
// rules it is.
//
//   node scripts/check-space-glyphs.mjs
//
// What it holds:
//  1. every DOM glyph the Space creates (`className = \`scn-…-glyph`) is in FORMS below,
//     with the rule it draws; an unknown one fails («say which form of the rules it is»);
//  2. a form `glyph:<key>` exists in `2d_glyphs` and is the glyph of the node style it
//     names (`2d_file_vect` = the glyph's source); a form `render_mode:<mode>` lists in its
//     CSS only shapes that `render_modes.<mode>` declares;
//  3. the CSS of a `glyph:` element draws no shape of its own: no background colour, no
//     rotation, no border, no clip-path on the element (a ring in ::after is a state);
//  4. the element is FILLED with the glyph's markup (scene3d.ts), built from the rules
//     (main.ts → extractors-space.ts `extGlyphHtml`), and that markup is exactly the
//     paths of `2d_glyphs[key]` (bundled and run here);
//  5. (MICRO-PT21) the extractors' builder makes no tube: the «sigaretta» is the USD's.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const read = (f) => readFileSync(SRC + f, "utf8");
const RULES = JSON.parse(read("assets/em_visual_rules.json"));
const SCENE = read("scene3d.ts");
const MAIN = read("main.ts");
const CSS = read("style.css");

let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };

/** What the Space draws as a glyph, per DOM class: the node type and the rule. */
const FORMS = {
  "scn-ext-glyph": { node: "ExtractorNode", form: "glyph:extractor", style: "EXT",
    why: "the extractors lit in the Space (MICRO-PT14/16, corrected by PT19): the EM glyph" },
  "scn-paleo-glyph": { node: "the reading of a spot height cited by a palaeosurface", form: "render_mode:spot_glyphs",
    modifiers: ["hollow", "neutral"], why: "render_modes.spot_glyphs (MICRO-PT9): the relation with the interface" },
  // MICRO-PT125 · PT35 (lab): the pin of a landscape unit's footprint draws the unit's own shape — its
  // node_styles entry (shape, fill, border) read by the renderer's style, as the Matrix draws it
  "scn-lfp-glyph": { node: "the landscape units (UT, UT0, district)", form: "node_style:landscape",
    why: "the footprints of the landscape units in the Space (PT35): the node's style, never a shape of its own" },
};

// ── 1 · every DOM glyph the Space creates is registered ──
const created = new Set([...SCENE.matchAll(/className\s*=\s*[`"'](scn-[a-z0-9-]*glyph)\b/g)].map((m) => m[1]));
ok(created.size > 0, "the Space creates DOM glyphs (the scan found none: the code moved?)");
for (const cls of created)
  ok(cls in FORMS, `scene3d.ts creates «${cls}»: say which form of em_visual_rules it draws (add it to FORMS in this check, with the rule)`);

const rulesOf = (cls) => [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map((m) => ({ sel: m[1].trim(), body: m[2] }))
  .filter((r) => r.sel.split(",").some((s) => new RegExp(`\\.${cls}(?![-\\w])`).test(s)));

for (const [cls, f] of Object.entries(FORMS)) {
  const [kind, key] = f.form.split(":");
  if (kind === "glyph") {
    // ── 2 · the glyph exists and is the node style's ──
    const g = RULES["2d_glyphs"]?.[key];
    ok(!!g && Array.isArray(g.layers) && g.layers.length > 0, `${cls}: 2d_glyphs.${key} exists`);
    const st = RULES.node_styles?.[f.style];
    ok(!!st && st["2d_file_vect"] === g.source, `${cls}: 2d_glyphs.${key} is the glyph of node_styles.${f.style} (${st?.["2d_file_vect"]} = ${g.source})`);
    // ── 3 · the element draws no shape of its own ──
    for (const r of rulesOf(cls)) {
      const own = r.sel.split(",").filter((s) => new RegExp(`\\.${cls}(?![-\\w])`).test(s) && !/::?(after|before)|>\s*svg/.test(s));
      if (!own.length) continue;
      const bg = r.body.match(/background(?:-color)?\s*:\s*([^;]+)/);
      ok(!bg || /^(transparent|none)\b/.test(bg[1].trim()), `${cls}: «${r.sel}» paints a background (${bg?.[1]}): a shape of its own, not the EM glyph`);
      ok(!/rotate\(/.test(r.body), `${cls}: «${r.sel}» rotates the element (PT14's diamond)`);
      ok(!/(^|;|\s)border(-width|-style|-color)?\s*:/.test(r.body), `${cls}: «${r.sel}» draws a border on the element (a disc or a square of its own)`);
      ok(!/clip-path|mask\s*:/.test(r.body), `${cls}: «${r.sel}» cuts a shape (clip-path / mask)`);
    }
    // ── 4 · filled with the glyph's markup, built from the rules ──
    const at = SCENE.indexOf(`className = \`${cls}`);
    ok(/innerHTML\s*=\s*set\.glyphHtml/.test(SCENE.slice(at, at + 600)), `${cls}: the element is filled with the EM glyph (innerHTML = set.glyphHtml)`);
    ok(/glyphHtml:\s*extGlyphHtml\(/.test(MAIN), `${cls}: main.ts builds glyphHtml with extGlyphHtml (the rules' glyph)`);
  } else if (kind === "node_style") {
    // the markup is the node style's shape (landscape-footprints.ts: shapeGlyphSvg of the renderer's style)
    const LF = readFileSync(`${SRC}landscape-footprints.ts`, "utf8");
    const at = SCENE.indexOf(`className = "${cls}"`);
    ok(/innerHTML\s*=\s*it\.glyphHtml/.test(SCENE.slice(at, at + 300)), `${cls}: the element is filled with the item's glyph`);
    ok(/const st = d\.style\(type\);[\s\S]{0,600}glyphHtml: shapeGlyphSvg\(st\)/.test(LF), `${cls}: landscape-footprints.ts builds it from the node's style (shapeGlyphSvg(d.style(type)))`);
  } else if (kind === "render_mode") {
    const mode = RULES.render_modes?.[key];
    ok(!!mode, `${cls}: render_modes.${key} exists`);
    const declared = new Set(Object.values(mode).filter((v) => v && typeof v === "object" && v.shape).map((v) => v.shape));
    const used = new Set([...CSS.matchAll(new RegExp(`\\.${cls}\\.pg-([a-z_]+)`, "g"))].map((m) => m[1]).filter((s) => !(f.modifiers ?? []).includes(s)));
    for (const s of used) ok(declared.has(s), `${cls}: the CSS draws «${s}», which render_modes.${key} does not declare (${[...declared]})`);
  }
}

// ── 4b · the markup is exactly the rules' glyph (the pure module, bundled) ──
const bundle = await esbuild.build({ entryPoints: [`${SRC}extractors-space.ts`], bundle: true, format: "esm", write: false, loader: { ".json": "json" } });
const X = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const EXT = RULES.render_modes.extractors_in_space;
ok(EXT.glyph?.key === "extractor", "render_modes.extractors_in_space.glyph.key = extractor (visual rules ≥ 1.6.61)");
ok(X.extGlyphKey(EXT) === EXT.glyph.key, "extGlyphKey reads the rule's key");
ok(X.extGlyphPx(EXT) === EXT.size_px && EXT.size_px >= 14, `extGlyphPx = the rule's size (${EXT.size_px})`);
const html = X.extGlyphHtml(EXT, X.extGlyphPx(EXT));
const ds = [...html.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
const want = RULES["2d_glyphs"][EXT.glyph.key].layers;
ok(ds.length === want.length && want.every((l, i) => l.d === ds[i]), "extGlyphHtml draws exactly the paths of 2d_glyphs.extractor, in order");
const fills = [...html.matchAll(/fill="(#[0-9A-Fa-f]{6})"/g)].map((m) => m[1].toUpperCase());
ok(want.every((l, i) => !l.fill || l.fill.toUpperCase() === fills[i]), "…in its canonical colours (no colour of the kind on the glyph)");
ok(!/<circle|<rect|<polygon/.test(html), "…and nothing else (no disc, no square, no diamond)");
ok(EXT.draw_as.options.join() === "glyph" && !("circle" in EXT.draw_as) && !("extruded" in EXT.draw_as), "draw_as: glyph only (the «circle» of PT16 and the «extruded» of PT16–PT19 are aliases only, MICRO-PT21)");
ok(EXT.draw_as.aliases?.circle === "glyph" && EXT.draw_as.aliases?.extruded === "glyph", "draw_as.aliases: circle → glyph, extruded → glyph");
ok(X.drawChoice(null, EXT).drawAs === "glyph" && X.drawChoice({ drawAs: "circle" }, EXT).drawAs === "glyph", "a saved «circle» is read as the EM glyph");
ok(X.drawChoice({ drawAs: "extruded" }, EXT).drawAs === "glyph", "a saved «extruded» is read as the EM glyph (MICRO-PT21)");

// ── 5 · MICRO-PT21 · no form of the extractor but its glyph: no tube in the Space ──
// («niente estruso sugli estrattori», E.D. 8 Dec 2026: the «sigaretta» of a core is the
// USD's, render_modes.core). The block of scene3d.ts that builds the extractors makes
// no mesh (a cylinder, a tube), only the glyph and the thin stroke (a THREE.Line).
const extAt = SCENE.indexOf("const extBuild = ");
const extBlock = SCENE.slice(extAt, SCENE.indexOf("const placeExtractors", extAt));
ok(extAt > 0 && extBlock.length > 0, "scene3d.ts: the extractors' builder found (extBuild … placeExtractors)");
ok(!/CylinderGeometry|TubeGeometry|new THREE\.Mesh\(/.test(extBlock), "scene3d.ts: the extractors' builder makes no mesh (no tube, no cylinder: the core is the USD's)");
ok(!/extruded/.test(extBlock) && !/drawAs\s*===\s*["']extruded["']/.test(MAIN), "no «extruded» way of drawing an extractor in scene3d.ts or main.ts");
ok(!/\["extruded",\s*t\(/.test(MAIN), "main.ts offers no «extruded» option in the overlay");

console.log(`check-space-glyphs: ${checks} checks passed`);
