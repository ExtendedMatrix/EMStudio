// MICRO-PT79 · the SIGN inside a unit's frame (visual rules 1.6.73, drafts):
//
//   node scripts/check-corner-marks.mjs
//
//  1. the rules declare it: corner_marks (UL → mark:hammer, US:pictorial →
//     mark:brush), the variant US:pictorial computed, every entry a draft;
//  2. the two signs resolve to glyphs of `2d_glyphs` with layers;
//  3. `cornerMarksOf` (twin of s3dgraphy.pictorial): a US is pictorial by a
//     LISTED term on a property of a listed quale (type, definition,
//     construction_technique), never by a word; a UL takes the hammer;
//  4. the placement: a square in the TOP-RIGHT corner, inside the frame;
//  5. the renderer draws the sign after the frame (`cornerBox` + `drawGlyph`).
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
eq(rules.version >= "1.6.73", true, "visual rules 1.6.73 or later");
eq(T.corner_marks.by_type, { UL: "mark:hammer" }, "the UL carries the hammer");
eq(T.corner_marks.by_variant, { "US:pictorial": "mark:brush" }, "the pictorial US carries the brush");
eq(T.variant_glyphs["US:pictorial"].computed, "s3dgraphy.pictorial.is_pictorial", "the variant is computed");
for (const k of ["mark:hammer", "mark:brush", "US:pictorial"]) ok(rules["2d_glyphs"][k]?.draft === true, `${k} is a draft`);

// 2 · the glyphs
for (const k of ["mark:hammer", "mark:brush", "US:pictorial"]) {
  const g = M.glyphByKey(k);
  ok(g && g.layers.length >= 2, `${k} resolves to a glyph with its layers`);
}

// 3 · the computed variant
const S = "https://w3id.org/extendedmatrix/profile/starc/vocab/types/";
const doc = { graph: {
  nodes: [
    { id: "paint", node_type: "US", name: "Pictorial - original layer" },
    { id: "prep", node_type: "US", name: "Preparation - lower layer" },
    { id: "support", node_type: "US", name: "Wooden support" },
    { id: "ul", node_type: "UL", name: "UL1" },
    { id: "usvs", node_type: "USVs", name: "USV1" },
    { id: "p1", node_type: "property", name: "DecorationType", data: { property_type: "type", value: "Painting", concept: { concept: S + "decorationtype/painting" } } },
    { id: "p2", node_type: "property", name: "DecorationLayer", data: { property_type: "definition", concept: { concept: S + "decorationposition/preparation-lower-layer" } } },
    { id: "p3", node_type: "property", name: "type", data: { property_type: "type", value: "Painting" } },
    { id: "p4", node_type: "property", name: "DecorationType", data: { property_type: "type", concept: { concept: S + "decorationtype/painting" } } },
  ],
  edges: [
    { id: "e1", edge_type: "has_property", source: "paint", target: "p1" },
    { id: "e2", edge_type: "has_property", source: "prep", target: "p2" },
    { id: "e3", edge_type: "has_property", source: "support", target: "p3" },
    { id: "e4", edge_type: "has_property", source: "usvs", target: "p4" },
  ] } };
const marks = M.cornerMarksOf(doc);
eq(marks.get("paint"), "mark:brush", "a type with a listed term: pictorial");
eq(marks.get("prep"), "mark:brush", "a definition with a listed term: pictorial");
eq(marks.get("support"), undefined, "a word without a term is not pictorial");
eq(marks.get("ul"), "mark:hammer", "a UL carries the hammer");
eq(marks.get("usvs"), undefined, "the variant is of the US only");

// 4 · the placement
const c = M.cornerBox(0, 0, 90, 32);
ok(c.x + c.s <= 90 && c.y >= 0 && c.x > 45 && c.y + c.s < 32 / 2 + 1, "a square in the top-right corner, inside the frame");

// 5 · the renderer draws it after the frame
const renderer = readFileSync(new URL("../src/renderer.ts", import.meta.url), "utf8");
ok(/n\.cornerMark[\s\S]{0,200}cornerBox\(sx, sy, sw, sh\)[\s\S]{0,200}drawGlyph\(ctx, mark/.test(renderer), "renderer: the sign drawn in the frame's corner");

console.log(`check-corner-marks: ${checks} checks ✓`);
