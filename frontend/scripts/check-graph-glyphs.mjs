// MICRO-PT80 (E.D., 19 Dec 2026) · «la Matrix in bianco e nero per difetto, il
// grafo con tutti i glifi»:
//  · the Graph view hides no node type by default (every node leaf on), the
//    HDT-O switch is on by default;
//  · every CIDOC-family class of the index (crm*, dln, hdto) is drawn in the
//    Graph with a glyph (its class's, else its family's plate); an entity the
//    index does not know takes its ontology's plate; the document its sheet;
//  · the Matrix header has the colour button (one truth with the filter's
//    checkbox), its words in EN and IT;
//  · a plate (CIDOC / DLN hexagon, HDT-O square) is drawn in place of the disc.
//
//   node scripts/check-graph-glyphs.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };

const b = await esbuild.build({
  stdin: { contents: `export * as F from "./filters"; export * as V from "./views/liquid"; export * as C from "./cidoc-entities"; export * as R from "./rules";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, logLevel: "error",
});
const { F, V, C, R } = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));

// 1 · nothing hidden by type in the Graph by default
const types = R.typesOfClass("Node");
const all = [...types, ...C.cidocClasses()];
const def = F.defaultVisibleLeaves("graph");
const off = [...new Set(all.map((t) => F.nodeLeaf(t, "graph")).filter(Boolean))].filter((l) => !def.has(l));
ok(off.length === 0, `the Graph hides no node type by default — off: ${off.join(" ")}`);
const main = readFileSync(SRC + "main.ts", "utf8");
ok(/^let liquidHdto = true;$/m.test(main), "the Graph's HDT-O switch is on by default");

// 2 · every CIDOC / DLN / HDT-O class has its glyph in the Graph
const byOnt = {};
for (const t of C.cidocClasses()) {
  const s = V.discStyle(t, {});
  ok(!!s.glyph, `${t} has a glyph in the Graph`);
  const ont = t.split(":")[0];
  const shape = s.glyph.key.startsWith("hdto:") || !s.glyph.key.startsWith("cidoc:") ? "square/own" : "hexagon";
  (byOnt[ont] ??= new Set()).add(shape);
}
ok(byOnt.dln && byOnt.dln.has("hexagon"), "DLN classes drawn in the CIDOC hexagonal plates");
ok(byOnt.crm && byOnt.crm.has("hexagon"), "crm classes drawn in the hexagonal plates");
ok(byOnt.hdto && !byOnt.hdto.has("hexagon"), "HDT-O classes drawn in their square plates, never the hexagon");
ok(V.discStyle("dln:NotYetInTheIndex", {}).glyph?.key === "cidoc:entity", "an unknown DLN class: the CIDOC entity plate");
ok(V.discStyle("hdto:HC99_Unknown", {}).glyph?.key === "hdto:entity", "an unknown HDT-O class: the HDT-O entity plate");
ok(V.discStyle("cidoc_entity", {}).glyph?.key === "cidoc:entity", "the generic CIDOC entity: the entity plate");
ok(V.discStyle("document", {}).glyph?.key === "document", "the document: its sheet (2d_glyphs.document)");
ok(V.discStyle("US", {}).family === "real" && V.discStyle("USVs", {}).family === "virtual", "EM units keep the Graph's grammar (family disc + rings)");
for (const t of ["study", "heritage_entity", "hdt", "project", "graph"]) ok(!!V.discStyle(t, {}).glyph && V.discStyle(t, {}).plate === true, `HDT-O ${t}: its square plate, drawn as the node`);
for (const t of ["crm:E57_Material", "dln:Narrative", "dln:Narration", "hdto:HC3_Tangible_Heritage_Entity", "crmsci:S4_Single_Observation"])
  ok(V.discStyle(t, {}).plate === true, `${t}: a plate, drawn in place of the disc`);
for (const t of ["US", "property", "document", "author", "EpochNode"]) ok(!V.discStyle(t, {}).plate, `${t}: not a plate (disc grammar)`);
const render = readFileSync(SRC + "liquid-render.ts", "utf8");
ok(/disc\.plate && disc\.glyph && px >= 9/.test(render), "the renderer draws a plate in place of the disc from 9 px");

// 3 · the Matrix header's colour button, one truth with the checkbox
ok(/function certaintyColourBtn\(win: Win\)/.test(main), "the header's colour button exists");
ok(/frag\.appendChild\(certaintyColourBtn\(win\)\)/.test(main), "…appended in the Matrix header");
const at = main.indexOf("frag.appendChild(certaintyColourBtn(win))");
const before = main.slice(Math.max(0, at - 4000), at);
ok(before.lastIndexOf('if (winMode(win) === "matrix") {') > -1, "…inside the Matrix branch only");
ok(/ownMono\(win\.state, "matrix"\)/.test(main) && /setMonoOf\(win\.id, !ownMono/.test(main), "…reads and writes the window's lens (ownMono / setMonoOf)");
ok(/monoCb\.checked = ownMono\(winById\(filterWinId\(\)\)\?\.state, fv\)/.test(main), "the filter's checkbox reads the same value, with the view's default");
const i18n = readFileSync(SRC + "i18n.ts", "utf8");
for (const k of ["hdr.certaintyColours", "hdr.certaintyColoursShow", "hdr.certaintyColoursHide"])
  ok((i18n.match(new RegExp(`"${k.replace(".", "\\.")}":`, "g")) ?? []).length >= 2, `${k} in EN and IT`);

console.log(`check-graph-glyphs: ${checks} checks OK`);
