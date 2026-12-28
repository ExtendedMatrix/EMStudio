// MICRO-PT84 (E.D., 19 Dec 2026, decision 2) · the nature of the layer
// PROPOSED by the genre of the sheet carries a sign, and the Inspector says it:
//
//   node scripts/check-nature-proposal.mjs
//
//  1. the datamodel copy has qualia 1.6.33 (term_rule, the proposal's note);
//  2. `paradata-chain.proposalOf` reads the sign from the shape alone — the
//     layer_nature property → has_data_provenance → an extractor extracted_from
//     the unit that has the property, no author — and nothing else: an
//     authored extractor, one from a document, another quale;
//  3. the Inspector draws it quietly (the study code's «insp-proposal» row),
//     and changing or confirming takes the extractor away in ONE undo step,
//     the confirmation stamping the property (inspector.ts source);
//  4. the i18n keys exist in EN and IT.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const bundle = await esbuild.build({
  stdin: { contents: `export { proposalOf } from "./paradata-chain";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, platform: "browser",
  loader: { ".woff2": "empty", ".ttf": "empty", ".png": "empty", ".svg": "text", ".css": "empty", ".glsl": "text" },
  define: { "import.meta.env": "{}" },
});
globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.navigator ??= { language: "en" };
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf-8");
const qualia = JSON.parse(read("../src/assets/em_qualia_types.json"));

let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };

// 1 · the datamodel copy
ok(qualia.metadata.version.localeCompare("1.6.33", "en", { numeric: true }) >= 0, "qualia 1.6.33 or later");
ok(qualia.metadata.term_rule?.rdf?.from_property === "crm:P2_has_type", "the term rule");
const all = qualia.qualia_categories.flatMap((c) => Object.values(c.subcategories).flatMap((s) => s.qualia));
ok(/THE PROPOSAL CARRIES A SIGN/.test(all.find((q) => q.id === "layer_nature").proposed_from.note), "the proposal's note");

// 2 · the sign, from the shape alone
const doc = (extra = { nodes: [], edges: [] }) => ({
  graph: {
    nodes: [
      { id: "r1", node_type: "US", name: "USR1", data: { stratigraphic_kind: "coating" } },
      { id: "p", node_type: "property", name: "layer_nature", data: { property_type: "layer_nature", value: "coating" } },
      { id: "x", node_type: "extractor", name: "USR1.1", data: {} },
      { id: "q", node_type: "property", name: "material_type", data: { property_type: "material_type" } },
      ...extra.nodes,
    ],
    edges: [
      { id: "e1", source: "r1", target: "p", edge_type: "has_property" },
      { id: "e2", source: "p", target: "x", edge_type: "has_data_provenance" },
      { id: "e3", source: "x", target: "r1", edge_type: "extracted_from" },
      { id: "e4", source: "r1", target: "q", edge_type: "has_property" },
      ...extra.edges,
    ],
  },
});
eq(M.proposalOf(doc(), "p"), { extractor: "x", unit: "r1" }, "the proposal is read");
eq(M.proposalOf(doc(), "q"), null, "another quale has no proposal");
eq(M.proposalOf(doc(), "r1"), null, "a unit is not a property");
eq(M.proposalOf(doc({ nodes: [{ id: "a", node_type: "author", name: "E.D." }],
                      edges: [{ id: "e5", source: "x", target: "a", edge_type: "has_author" }] }), "p"),
   null, "an authored extractor is a person's choice");
eq(M.proposalOf(doc({ nodes: [{ id: "d", node_type: "document", name: "D.1" }],
                      edges: [{ id: "e6", source: "x", target: "d", edge_type: "extracted_from" }] }), "p"),
   null, "an extractor that also reads a document is a reading");
const removed = doc();
removed.graph.nodes.find((n) => n.id === "x").data.removed = { ts: 1 };
eq(M.proposalOf(removed, "p"), null, "a removed extractor signs nothing");

// 3 · the Inspector
const insp = read("../src/inspector.ts");
ok(/proposalOf\(store\.doc, nodeId\)/.test(insp), "the Inspector asks for the sign");
ok(/el\("div", "insp-proposal"\)/.test(insp) && /dataset\.natureProposed = nodeId/.test(insp), "a quiet row, as the study's proposed code");
ok(/sel\.classList\.add\("insp-proposed"\)/.test(insp), "the menu drawn as proposed");
ok(/store\.batch\(\(\) => \{ store\.setPropertyValue\(id, v\); settle\(id\); \}\)/.test(insp), "a change takes the sign away, one undo step");
ok(/settle\(nodeId\);[\s\S]{0,200}store\.updateNode\(nodeId, \{ data:/.test(insp), "a confirmation takes it away and stamps the property");
ok(/if \(sign\) store\.deleteNode\(sign\.extractor\)/.test(insp), "the extractor goes");

// 4 · i18n EN + IT
const i18n = read("../src/i18n.ts");
for (const k of ["insp.natureProposed", "insp.natureProposedKindNone", "insp.natureProposedHint",
                 "insp.natureConfirm", "insp.natureConfirmHint"])
  eq((i18n.match(new RegExp(`"${k.replace(".", "\\.")}":`, "g")) || []).length, 2, `${k} in EN and IT`);
ok(/"insp\.natureProposed": "Proposta dal genere della scheda \(\{kind\}\)"/.test(i18n), "the Italian words");

console.log(`nature proposal: ${checks} checks passed`);
