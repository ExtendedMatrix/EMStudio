// MICRO-PT66 · executable check of the CIDOC entities in EMStudio: a node whose
// node_type is a class of the CIDOC-family registry (s3Dgraphy CidocEntityNode)
// is drawn with the glyph of its class or family, named by its class, judged by
// the datamodel as a CidocEntityNode, and promoted to an EM type keeping its
// identity.
//
//   node scripts/check-cidoc-entities.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};

const SRC = new URL("../src/", import.meta.url).pathname;
const globPlugin = {
  name: "glob",
  setup(build) {
    build.onLoad({ filter: /\.ts$/ }, async (args) => {
      let text = readFileSync(args.path, "utf8");
      text = text.replace(/import\.meta\.glob\(\s*"\.\/assets\/([^/]+)\/\*\.(\{[^}]+\}|\w+)"[\s\S]*?\}\)/g,
        (_m, dir, ext) => {
          const exts = ext.startsWith("{") ? ext.slice(1, -1).split(",") : [ext];
          const files = readdirSync(`${SRC}assets/${dir}`).filter((f) => exts.some((e) => f.endsWith(`.${e}`)));
          return JSON.stringify(Object.fromEntries(files.map((f) => [`./assets/${dir}/${f}`, `url:${f}`])));
        });
      return { contents: text, loader: "ts" };
    });
  },
};
const bundle = await esbuild.build({
  stdin: {
    contents: `export * from "./cidoc-entities";
      export { glyphFor, glyphByKey } from "./glyphs";
      export { glyphAspect, drawsAsGlyph } from "./shape-geom";
      export { typeLabel, typeDescription, ancestorsOf, classOf, allowedEdgeTypes, connectValidity } from "./rules";
      export { DocumentStore } from "./model";
      export { nodeLeaf, nodeFamilyOf, UNKNOWN_NODE_LEAF } from "./filters";
      export { normalizeIdentifier, personCandidates, persistentIds } from "./person-identity";`,
    resolveDir: SRC, loader: "ts",
  },
  bundle: true, format: "esm", write: false, plugins: [globPlugin],
  loader: { ".svg": "text", ".png": "text", ".woff2": "empty", ".ttf": "empty" }, logLevel: "silent",
});
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));

let checks = 0;
const ok = (c, w) => { assert.ok(c, w); checks++; };
const eq = (a, b, w) => { assert.deepStrictEqual(a, b, `${w} — got ${JSON.stringify(a)}`); checks++; };

// ── every class of the index is drawn, with a hexagonal plate ───────────────
const classes = M.cidocClasses();
ok(classes.length >= 160, `the index carries the registry (${classes.length} classes)`);
for (const c of classes) {
  const g = M.glyphFor(c, null);
  ok(M.drawsAsGlyph(c, null), `${c} is hit as its glyph`);
  eq(M.glyphAspect(c, null), 1, `${c}: aspect 1`);
  if (c.startsWith("hdto:")) continue;   // MICRO-PT75: the square plates, below
  ok(g && g.key.startsWith("cidoc:"), `${c} is drawn with a CIDOC glyph`);
  ok(g.layers[0].d.startsWith("M5 64L34 13L94 13L123 64"), `${c}: the hexagonal plate first`);
}

// ── MICRO-PT75 · all of HDT-O 1.1 in the registry, drawn in its square plate ─
const hdto = classes.filter((c) => c.startsWith("hdto:"));
eq(hdto.length, 20, "the twenty HDT-O 1.1 classes are in the index");
for (const c of hdto) {
  const g = M.glyphFor(c, null);
  ok(g && !g.key.startsWith("cidoc:"), `${c}: not the CIDOC hexagon`);
  ok(g.layers[0].d.startsWith("M18 4L110 4"), `${c}: the HDT-O square plate first (${g.key})`);
}
eq(M.cidocGlyphKey("hdto:HC1_Heritage_Entity"), "heritage_entity", "HC1 keeps its glyph");
eq(M.cidocGlyphKey("hdto:HC2_Heritage_Digital_Twin"), "hdt", "HC2 keeps its glyph");
eq(M.cidocGlyphKey("hdto:HC9_Study"), "study", "HC9 keeps its glyph");
eq(M.cidocGlyphKey("hdto:HC3_Tangible_Heritage_Entity"), "hdto:physical", "HC3: the physical plate");
eq(M.cidocGlyphKey("hdto:HC4_Intangible_Heritage_Entity"), "hdto:conceptual", "HC4: the conceptual plate");
eq(M.cidocGlyphKey("hdto:HC8_3D_Model"), "hdto:information", "HC8: the information plate");
eq(M.cidocGlyphKey("hdto:HC20_Illicit_Removal"), "hdto:event", "HC20: the event plate");
eq(M.classOf("hdto:HC3_Tangible_Heritage_Entity"), "TangibleHeritageEntityNode", "HC3 is an EM node type");
eq(M.classOf("hdto:HC4_Intangible_Heritage_Entity"), "IntangibleHeritageEntityNode", "HC4 is an EM node type");
eq(M.promotionTargets("hdto:HC3_Tangible_Heritage_Entity"), [], "HC3 is not promoted to itself");
ok(M.allowedEdgeTypes("hdto:HC3_Tangible_Heritage_Entity", "property").includes("has_property"),
   "has_property from an HC3 (connections 1.6.76)");
ok(!M.allowedEdgeTypes("heritage_entity", "property").includes("has_property"),
   "a generic HC1 keeps its rule: no has_property");

// ── the STARC classes: own glyph or family ──────────────────────────────────
eq(M.cidocGlyphKey("crm:E57_Material"), "cidoc:crm:E57_Material", "Material: its own glyph");
eq(M.cidocGlyphKey("crm:E30_Right"), "cidoc:crm:E30_Right", "Right: its own glyph");
eq(M.cidocGlyphKey("crm:E74_Group"), "cidoc:crm:E74_Group", "Group: its own glyph");
eq(M.cidocGlyphKey("crm:E39_Actor"), "cidoc:actor", "Actor: the family");
eq(M.cidocGlyphKey("crm:E53_Place"), "cidoc:place", "Place: the family");
eq(M.cidocGlyphKey("crm:E4_Period"), "cidoc:period", "Period: the family");
eq(M.cidocGlyphKey("crm:E55_Type"), "cidoc:type", "Type: the family");
eq(M.cidocGlyphKey("crm:E54_Dimension"), "cidoc:dimension", "Dimension: the family");
eq(M.cidocGlyphKey("US"), null, "an EM type is not a CIDOC entity");
eq(M.cidocGlyphKey("crm:E999_Nothing"), null, "an unknown class is not one");
ok(M.glyphFor("US", null) === null || !M.glyphFor("US", null).key.startsWith("cidoc:"), "a US keeps its own drawing");

// ── the class in clear ──────────────────────────────────────────────────────
eq(M.typeLabel("crm:E57_Material"), "E57 Material", "the type label is the class");
ok(M.typeDescription("crm:E57_Material").includes("materials"), "the description is the scope note's first sentence");
eq(M.classOf("crm:E57_Material"), "CidocEntityNode", "its datamodel class is CidocEntityNode");
ok(M.ancestorsOf("crm:E55_Type").includes("CidocEntityNode"), "…in the ancestry the edges are judged on");
ok(M.allowedEdgeTypes("crm:E57_Material", "property").includes("has_property"),
   "has_property from a CIDOC entity (connections 1.6.73)");
eq(M.cidocFamilyLabel("type", "it"), "Tipo", "the family's label in Italian");

// ── promotion ───────────────────────────────────────────────────────────────
eq(M.promotionTargets("crm:E39_Actor"), ["author", "community"], "an actor may become an author or a community — never an AI (MICRO-PT73, nodes 1.6.80)");
eq(M.promotionTargets("crm:E77_Persistent_Item"), [], "an E77 is no longer promoted to an AI author (MICRO-PT73)");
eq(M.promotionTargets("crm:E4_Period"), ["EpochNode", "TimeBranchNodeGroup"], "a period an epoch");
eq(M.promotionTargets("crm:E57_Material"), [], "a material has no EM type: it stays");
{
  const doc = { version: "1", layout: {}, graph: { graph_id: "g", name: "g", data: {}, nodes: [
    { id: "obj", node_type: "heritage_entity", name: "Monastery", description: "" },
    { id: "per", node_type: "crm:E4_Period", name: "Byzantine period", description: "" },
    { id: "grp", node_type: "crm:E74_Group", name: "The Cyprus Institute", description: "" },
  ], edges: [
    { id: "e1", source: "obj", target: "per", edge_type: "crm:P10_falls_within" },
    { id: "e2", source: "obj", target: "grp", edge_type: "has_author" },
  ] } };
  const st = new M.DocumentStore(doc);
  eq(st.promoteCidocEntity("obj", "EpochNode"), null, "only a CIDOC entity is promoted");
  const r = st.promoteCidocEntity("per", "EpochNode", { start_time: 330, end_time: 1453 });
  ok(r, "the period is promoted");
  const per = st.node("per");
  eq([per.id, per.name, per.node_type, per.data.start_time, per.data.end_time],
     ["per", "Byzantine period", "EpochNode", 330, 1453], "same id and name, the type and the dates");
  ok(st.doc.layout.swimlanes.some((l) => l.epoch_id === "per"), "the epoch has its lane");
  ok(st.doc.graph.edges.some((e) => e.id === "e1" && e.edge_type === "crm:P10_falls_within"), "a CIDOC relation is kept as written");
  const g = st.promoteCidocEntity("grp", "community");
  ok(g && st.node("grp").node_type === "community", "the group becomes a community");
  st.undo();
  eq(st.node("grp").node_type, "crm:E74_Group", "one undo step brings the entity back");
}

// ── MICRO-PT73 · the edge remembers the type asked ──────────────────────────
{
  // s3Dgraphy kept `has_author` towards an E21 as generic_connection with the
  // type asked in the edge's attributes: promoting the entity judges it again
  const doc = { version: "1", layout: {}, graph: { graph_id: "g", name: "g", data: {}, nodes: [
    { id: "u1", node_type: "US", name: "US1", description: "" },
    { id: "p1", node_type: "crm:E21_Person", name: "Mario Rossi", description: "" },
  ], edges: [
    { id: "u1__has_author__p1", source: "u1", target: "p1", edge_type: "generic_connection",
      attributes: { requested_edge_type: "has_author" } },
  ] } };
  const st = new M.DocumentStore(doc);
  const r = st.promoteCidocEntity("p1", "author");
  eq(r, { generic: 0 }, "PT73 · the asked edge is not counted as generic");
  const e = st.doc.graph.edges.find((x) => x.id === "u1__has_author__p1");
  eq([e?.edge_type, e?.attributes?.requested_edge_type], ["has_author", undefined],
     "PT73 · promoted: the edge is has_author, same id, and the request is gone");
}

// ── MICRO-PT78 · the promotion leaves as an add_node that says it is one ─────
{
  const doc = { version: "1", layout: {}, graph: { graph_id: "g", name: "g", data: {}, nodes: [
    { id: "p1", node_type: "crm:E21_Person", name: "Mario Rossi", description: "" },
  ], edges: [] } };
  const st = new M.DocumentStore(doc);
  const ops = [];
  st.onOp((op) => ops.push(op));
  st.promoteCidocEntity("p1", "author");
  const add = ops.filter((o) => o.op === "add_node");
  eq([ops.some((o) => o.op === "update_node"), add.length, add[0]?.node?.node_type, add[0]?.promoted_from],
     [false, 1, "author", "crm:E21_Person"],
     "PT78 · no update_node of node_type (refused at the door): one add_node, marked promoted_from");
  // a second hand promoted the same entity to community: the store says the conflict
  st.applyCrdtOp({ op: "add_node", id: "p1", node: { id: "p1", node_type: "community", name: "Mario Rossi" },
                   ts: "2999-01-01T00:00:00Z", author: "0000-0001-5109-3700", promoted_from: "crm:E21_Person" });
  eq(st.typeConflicts().p1?.types, ["author", "community"], "PT78 · two promotions, two types: the signal");
  ok(st.resolveTypeConflict("p1", "nope") === false, "PT78 · only one of the two types resolves it");
}

// ── MICRO-PT73 · one person, one node ───────────────────────────────────────
{
  const ANNA = "0000-0002-1825-0097", BRUNO = "0000-0001-5109-3700";
  eq(M.normalizeIdentifier(`https://orcid.org/${ANNA}`), `orcid:${ANNA}`, "PT73 · an ORCID in its URL form");
  eq(M.normalizeIdentifier(ANNA), `orcid:${ANNA}`, "PT73 · a bare ORCID");
  eq(M.normalizeIdentifier(`isni:${ANNA}`), "isni:0000000218250097", "PT73 · an ISNI is not an ORCID");
  eq(M.normalizeIdentifier("https://www.wikidata.org/wiki/q42"), "wikidata:Q42", "PT73 · a Wikidata item");
  eq(M.normalizeIdentifier("https://viaf.org/viaf/12345"), "viaf:12345", "PT73 · a VIAF");
  const mk = (extra = []) => ({ version: "1", layout: {}, graph: { graph_id: "g", name: "g", data: {}, nodes: [
    { id: "u1", node_type: "US", name: "US1", description: "" },
    { id: "ed", node_type: "author", name: "Mario", description: "", data: { orcid: ANNA, surname: "Rossi" } },
    { id: "p1", node_type: "crm:E21_Person", name: "Mario Rossi", description: "costruttore" },
    ...extra.filter((x) => !x.source),
  ], edges: [
    { id: "k1", source: "u1", target: "p1", edge_type: "crm:P49_has_former_or_current_keeper" },
    { id: "h1", source: "u1", target: "p1", edge_type: "generic_connection", attributes: { requested_edge_type: "has_author" } },
    ...extra.filter((x) => x.source),
  ] } });
  // (b) the name only: a proposal
  eq(M.personCandidates(mk(), "p1"), [{ author: "ed", authorName: "Mario", reason: "same-name" }],
     "PT73 · the same name only is a proposal");
  // two different ORCIDs: two people
  const two = mk([{ id: "i1", node_type: "crm:E42_Identifier", name: BRUNO },
                  { id: "x1", source: "p1", target: "i1", edge_type: "crm:P48_has_preferred_identifier" }]);
  eq(M.personCandidates(two, "p1"), [], "PT73 · two different ORCIDs are two people, even with one name");
  // (a) the same iD
  const same = mk([{ id: "i1", node_type: "crm:E42_Identifier", name: `https://orcid.org/${ANNA}` },
                   { id: "x1", source: "p1", target: "i1", edge_type: "crm:P48_has_preferred_identifier" }]);
  eq(M.personCandidates(same, "p1"), [{ author: "ed", authorName: "Mario", reason: "same-id", id: `orcid:${ANNA}` }],
     "PT73 · the same ORCID is the same person");
  // the confirmation: one node, the edges on the author, the request judged
  const st = new M.DocumentStore(mk());
  eq(st.mergePersonIntoAuthor("ed", "p1"), null, "PT73 · refused the wrong way round");
  const r = st.mergePersonIntoAuthor("p1", "ed");
  eq(r, { generic: 0 }, "PT73 · merged, nothing kept generic");
  ok(!st.node("p1"), "PT73 · the entity is gone");
  const es = st.doc.graph.edges.map((e) => [e.id, e.source, e.edge_type, e.target]).sort();
  eq(es, [["h1", "u1", "has_author", "ed"], ["k1", "u1", "crm:P49_has_former_or_current_keeper", "ed"]],
     "PT73 · the edges are on the author, same ids, has_author judged again");
  eq(st.node("ed").description, "costruttore", "PT73 · the author had no description: the entity's");
  ok(typeof st.node("ed").data.modified_at === "string", "PT73 · the act is stamped on the author (when)");
  st.undo();
  ok(st.node("p1") && st.doc.graph.edges.some((e) => e.id === "h1" && e.target === "p1"), "PT73 · one undo step");
}


// ── the filter knows them: the leaf of cidoc_entity, never «unknown» ────────
for (const c of ["crm:E57_Material", "crm:E4_Period", "crm:E39_Actor", "crmarchaeo:A1_Excavation_Processing_Unit"]) {
  eq(M.nodeLeaf(c), "n:cidoc_entity", `${c} filters with the datamodel's cidoc_entity`);
  eq(M.nodeFamilyOf(c), M.nodeFamilyOf("cidoc_entity"), `${c} sits in cidoc_entity's family`);
}
eq(M.nodeLeaf("crm:E999_Nothing"), M.UNKNOWN_NODE_LEAF, "a class the registry does not know is still unknown");
eq(M.nodeLeaf("US"), "n:US", "an EM type keeps its own leaf");

console.log(`check-cidoc-entities: ${checks} checks, all green`);
