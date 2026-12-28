// MICRO-PT79 · the SIGN inside a unit's frame (visual rules 1.6.73, drafts;
// MICRO-PT81, 1.6.74: approved, the pictorial US read from the EM quale
// layer_nature, no sign below a frame 16 px high):
//
//   node scripts/check-corner-marks.mjs
//
//  1. the rules declare it: corner_marks (UL → mark:hammer, US:pictorial →
//     mark:brush), the variant US:pictorial computed, no entry a draft (PT81);
//  2. the two signs resolve to glyphs of `2d_glyphs` with layers;
//  3. `cornerMarksOf` (twin of s3dgraphy.pictorial): a US is pictorial by its
//     property layer_nature carrying the EM term pictorial (the concept, or
//     the key as value); a STARC term on another quale is no longer read; a
//     UL takes the hammer;
//  4. the placement: a square in the TOP-RIGHT corner, inside the frame; not
//     drawn below `min_height_px` (16);
//  5. the renderer draws the sign after the frame (`cornerBox` + `drawGlyph`),
//     only when `cornerMarkVisible` (PT81).
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const bundle = await esbuild.build({
  stdin: { contents: `export * from "./corner-marks"; export { glyphByKey } from "./glyphs";`,
           resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, loader: { ".woff2": "empty", ".ttf": "empty" },
});
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const rules = JSON.parse(readFileSync(new URL("../src/assets/em_visual_rules.json", import.meta.url)));

let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };

// 1 · the declaration
const T = rules["2d_render_glyph_types"];
eq(rules.version.localeCompare("1.6.74", "en", { numeric: true }) >= 0, true, "visual rules 1.6.74 or later");
eq(T.corner_marks.by_type, { UL: "mark:hammer" }, "the UL carries the hammer");
eq(T.corner_marks.by_variant, { "US:pictorial": "mark:brush" }, "the pictorial US carries the brush");
eq(T.variant_glyphs["US:pictorial"].computed, "s3dgraphy.pictorial.is_pictorial", "the variant is computed");
for (const k of ["mark:hammer", "mark:brush", "US:pictorial"])
  ok(rules["2d_glyphs"][k] && !rules["2d_glyphs"][k].draft && !/\/bozze\//.test(rules["2d_glyphs"][k].source), `${k} is approved (PT81)`);
eq(T.variant_glyphs["US:pictorial"].when_property.qualia, ["layer_nature"], "the variant reads the EM quale layer_nature");
eq(T.variant_glyphs["US:pictorial"].when_property.values, ["pictorial"], "… its term pictorial");
ok(!JSON.stringify(T.variant_glyphs["US:pictorial"].when_property.concepts).includes("/profile/"), "no community term in the rule");

// 2 · the glyphs
for (const k of ["mark:hammer", "mark:brush", "US:pictorial"]) {
  const g = M.glyphByKey(k);
  ok(g && g.layers.length >= 2, `${k} resolves to a glyph with its layers`);
}

// 3 · the computed variant
const S = "https://w3id.org/extendedmatrix/profile/starc/vocab/types/";
const N = "https://w3id.org/extendedmatrix/vocab/layer-nature/";
const doc = { graph: {
  nodes: [
    { id: "paint", node_type: "US", name: "Pictorial - original layer" },
    { id: "prep", node_type: "US", name: "Preparation - lower layer" },
    { id: "support", node_type: "US", name: "Wooden support" },
    { id: "plaster", node_type: "US", name: "Render" },
    { id: "ul", node_type: "UL", name: "UL1" },
    { id: "usvs", node_type: "USVs", name: "USV1" },
    { id: "p1", node_type: "property", name: "LayerNature", data: { property_type: "layer_nature", value: "Pictorial - original layer", concept: { concept: N + "pictorial" } } },
    { id: "p2", node_type: "property", name: "layer_nature", data: { property_type: "layer_nature", value: "pictorial" } },
    { id: "p3", node_type: "property", name: "DecorationType", data: { property_type: "type", value: "Painting", concept: { concept: S + "decorationtype/painting" } } },
    { id: "p4", node_type: "property", name: "layer_nature", data: { property_type: "layer_nature", value: "pictorial" } },
    { id: "p5", node_type: "property", name: "layer_nature", data: { property_type: "layer_nature", value: "Render", concept: { concept: N + "coating" } } },
  ],
  edges: [
    { id: "e1", edge_type: "has_property", source: "paint", target: "p1" },
    { id: "e2", edge_type: "has_property", source: "prep", target: "p2" },
    { id: "e3", edge_type: "has_property", source: "support", target: "p3" },
    { id: "e4", edge_type: "has_property", source: "usvs", target: "p4" },
    { id: "e5", edge_type: "has_property", source: "plaster", target: "p5" },
  ] } };
const marks = M.cornerMarksOf(doc);
eq(marks.get("paint"), "mark:brush", "layer_nature with the EM term: pictorial");
eq(marks.get("prep"), "mark:brush", "layer_nature with the key as value: pictorial");
eq(marks.get("support"), undefined, "a STARC term on another quale is not read any more (PT81)");
eq(marks.get("plaster"), undefined, "another nature (coating) is not pictorial");
eq(marks.get("ul"), "mark:hammer", "a UL carries the hammer");
eq(marks.get("usvs"), undefined, "the variant is of the US only");

// 4 · the placement
const c = M.cornerBox(0, 0, 90, 32);
ok(c.x + c.s <= 90 && c.y >= 0 && c.x > 45 && c.y + c.s < 32 / 2 + 1, "a square in the top-right corner, inside the frame");
eq(T.corner_marks.placement.min_height_px, 16, "min_height_px 16 declared (PT81)");
eq([M.cornerMarkVisible(15.9), M.cornerMarkVisible(16), M.cornerMarkVisible(32)], [false, true, true], "no sign below a frame 16 px high");

// 5 · the renderer draws it after the frame
const renderer = readFileSync(new URL("../src/renderer.ts", import.meta.url), "utf8");
ok(/n\.cornerMark && cornerMarkVisible\(sh \* vp\.scale\)[\s\S]{0,200}cornerBox\(sx, sy, sw, sh\)[\s\S]{0,200}drawGlyph\(ctx, mark/.test(renderer), "renderer: the sign drawn in the frame's corner, not below 16 px on screen");

console.log(`check-corner-marks: ${checks} checks ✓`);
