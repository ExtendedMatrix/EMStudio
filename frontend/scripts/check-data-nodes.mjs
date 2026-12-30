// MICRO-PT153 (E.D., 30 Dec 2026) · who, when and where are nodes (s3Dgraphy MICRO-PYA8):
// `src/data-nodes.ts` against `s3dgraphy.data_to_nodes`, and what the panels show of an
// old file and of the same file after the library's conversion.
//
//   node scripts/check-data-nodes.mjs [file.em.json …]     # more files: read, never written
//
// 1 · a study dated and signed here, in the store, and there: the same nodes and edges
// 2 · the readers on an old file and on the converted one: the same authors, date, site
// 3 · one step of undo, the old key gone with its tombstone, nothing left when emptied
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as esbuild from "esbuild";
import { part } from "./esito.mjs";

globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const SRC = new URL("../src/", import.meta.url).pathname;
const S3D = process.env.S3D ?? new URL("../../../s3Dgraphy", import.meta.url).pathname;
const PY = `${S3D}/.venv/bin/python`;
const b = await esbuild.build({ stdin: { resolveDir: SRC, loader: "ts", contents: `
  export * as D from "./data-nodes"; export { DocumentStore } from "./model"; export { hdtoChain } from "./hdto"; export { readSitePosition } from "./geo";
  export { actFacts } from "./card-facts"; export { declareDerivation, derivationChain } from "./ingest"; export { documentDating } from "./doc-dating";` },
  bundle: true, format: "esm", write: false, plugins: [{ name: "stub-icons", setup(x) {
    x.onResolve({ filter: /\.\/icons$/ }, () => ({ path: "icons", namespace: "stub" }));
    x.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export const ICON_NODE_TYPES = new Set(); export const imageFor = () => null; export const iconUrl = () => null; export const imageForUrl = () => null; export const dtcGlyphUrl = () => null;", loader: "ts" }));
  } }] });
const { D, DocumentStore, hdtoChain, readSitePosition, actFacts, declareDerivation, derivationChain, documentDating } =
  await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
let checks = 0;
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; console.log(`  ✓ ${what}`); };
const clone = (x) => JSON.parse(JSON.stringify(x));
const dir = mkdtempSync(join(tmpdir(), "em-data-nodes-"));
const python = (code, input) => {
  const f = join(dir, "in.json");
  writeFileSync(f, JSON.stringify(input));
  return JSON.parse(execFileSync(PY, ["-I", "-c", `import json, sys\nsys.path.insert(0, ${JSON.stringify(`${S3D}/src`)})\nX = json.load(open(sys.argv[1]))\n${code}`, f],
    { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] }).split("\n").filter(Boolean).pop());
};
const venv = existsSync(PY);
if (!venv) part("venv", "the same nodes as s3dgraphy.data_to_nodes");

const HDTO = { studyTitle: "Scavo", heritageName: "", heritageUri: "", parentName: "", parentUri: "", projectName: "", twin: { state: "none" }, studyCode: "SC1" };
const WHO = ["Anna Bianchi; Carlo Verdi", "Anna Bianchi, Carlo Verdi", "Demetrescu, E.", "0000-0002-1694-233X", "https://orcid.org/0000-0002-1694-233X; Anna", "Claude Opus", "Anna Bianchi, Istituto"];

console.log("1 · written here, written there");
const facts = (g, id) => g.edges.filter((e) => e.source === id && ["has_author", "has_property"].includes(e.edge_type)).map((e) => {
  const n = g.nodes.find((x) => x.id === e.target);
  return [e.id, n.id, n.node_type, n.name, JSON.stringify(n.data?.value ?? null), n.data?.crs ?? null].join(" | ");
}).sort();
if (venv) {
  const mine = WHO.map((who, i) => {
    const s = new DocumentStore({ graph: { graph_id: "g", nodes: [{ id: "st", node_type: "study", name: "Scavo", description: "", data: { hdto_role: "study" } },
      { id: "root", node_type: "graph", name: "g", description: "", data: {} }], edges: [] } });
    s.applyHdto({ ...HDTO, studyAuthors: who, studyDate: `201${i}` });
    s.setSitePosition(12.5 + i, 41.9);
    return [facts(s.doc.graph, "st"), facts(s.doc.graph, "root").filter((x) => x.includes("absolute_position"))];
  });
  const theirs = python(`
from s3dgraphy import data_to_nodes as D
from s3dgraphy.graph import Graph
from s3dgraphy.exporter.emjson_exporter import build_emjson
from s3dgraphy.nodes.study_node import StudyNode
from s3dgraphy.nodes.graph_node import GraphNode
out = []
for i, who in enumerate(X):
    g = Graph("g"); g.add_node(StudyNode("st", name="Scavo")); g.add_node(GraphNode("root", "g"))
    D.set_author(g, "st", who); D.set_date(g, "st", "201%d" % i); D.set_site_position(g, "root", {"lon": 12.5 + i, "lat": 41.9})
    out.append(build_emjson(g)["graph"])
print(json.dumps(out))`, WHO).map((g) => [facts(g, "st"), facts(g, "root")]);
  WHO.forEach((who, i) => eq(mine[i], theirs[i], `«${who}»: the same authors, date and site`));
}

console.log("2 · the panels, on the old form and on the converted one");
const OLD = { graph: { graph_id: "g", name: "G", nodes: [
  { id: "root", node_type: "graph", name: "g", description: "", data: { site_position: { lon: 12.48, lat: 41.89, crs: "EPSG:4326" } } },
  { id: "st", node_type: "study", name: "Scavo", description: "", data: { hdto_role: "study", authors: "Anna Bianchi; Carlo Verdi", date: "2016" } },
  { id: "r1", node_type: "resource", name: "a.glb", description: "", data: { url: "a.glb" } },
  { id: "r2", node_type: "resource", name: "b.glb", description: "", data: { url: "b.glb" } },
  { id: "p", node_type: "dtc_process", name: "decimate", description: "", data: { dtc_kind: "simplification", operator: { label: "Anna Bianchi", id: "" }, tool: { name: "gltfpack", version: "0.2" } } },
  { id: "x", node_type: "extractor", name: "D.1.1", description: "", data: { area_m2: 12.5 } },
  { id: "D.1", node_type: "document", name: "D.1", description: "", data: { absolute_time_start: "1870" } }],
  edges: [["st", "root", "study_produced_proposition_set"], ["p", "r1", "dtc_had_output"], ["p", "r2", "dtc_had_input"], ["x", "D.1", "extracted_from"]]
    .map(([source, target, edge_type]) => ({ id: `${source}__${edge_type}__${target}`, source, target, edge_type })) } };
const shown = (doc) => {
  const g = doc.graph, node = (id) => g.nodes.find((n) => n.id === id), h = new DocumentStore(clone(doc)).readHdto(), c = hdtoChain(doc).study;
  const acts = g.nodes.filter((n) => n.node_type.startsWith("dtc_")).map((n) => { const f = actFacts(n, g.edges, node); return [n.id, f.operator, f.tools]; });
  return { authors: h.studyAuthors, date: h.studyDate, chain: c && [c.authors, c.date], site: readSitePosition(doc), acts,
    areas: g.nodes.filter((n) => n.node_type === "extractor").map((n) => [n.id, D.areaReading(g, n.id).value]).filter(([, v]) => v !== null),
    years: g.nodes.filter((n) => n.node_type === "document").map((n) => [n.id, documentDating(doc, n.id).year]) };
};
const convert = (doc) => python(`
from s3dgraphy.importer.emjson_importer import parse_emjson
from s3dgraphy.exporter.emjson_exporter import build_emjson
from s3dgraphy import data_to_nodes as D
X["header"] = {"format": "em.json", "version": "1.6", **(X.get("header") or {})}
g = parse_emjson(X)[0]
D.migrate(g)
d = build_emjson(g)
print(json.dumps({"graph": d["graph"], "layout": {}}))`, doc);
const before = shown(OLD);
eq([before.authors, before.date, before.site.lon, before.acts[0][1], before.areas, before.years], ["Anna Bianchi; Carlo Verdi", "2016", 12.48, "Anna Bianchi", [["x", 12.5]], [["D.1", 1870]]], "an old file is read");
if (venv) {
  const now = convert(OLD);
  eq(now.graph.nodes.flatMap((n) => Object.keys(n.data ?? {}).filter((k) => ["authors", "site_position", "operator", "tool", "area_m2"].includes(k))), [], "…the library's conversion leaves none of the old keys");
  eq(shown(now), before, "…and every panel says the same");
}
for (const f of process.argv.slice(2)) {
  const j = JSON.parse(readFileSync(f, "utf8"));
  for (const [gid, g] of Object.entries(j.graphs ?? { [j.graph?.graph_id]: j.graph })) {
    const doc = { header: j.header, graph: { ...g, graph_id: g.graph_id ?? gid }, layout: {} };
    const a = shown(doc), z = shown(convert(doc));
    // nothing lost: a document whose date sat in a key no panel read (D.42 of TempluMare, `data.date`) now has its year
    const gained = z.years.filter(([, y], i) => y !== null && a.years[i][1] === null).length;
    z.years = z.years.map(([id, y], i) => [id, a.years[i][1] === null ? null : y]);
    eq(z, a, `${f.split("/").pop()} · ${gid}: ${JSON.stringify([a.authors, a.date, a.site])}, ${a.acts.length} acts, ${a.areas.length} areas, ${a.years.length} documents${gained ? `, ${gained} with a year nobody showed before` : ""}`);
  }
}

console.log("3 · in the store");
{
  const s = new DocumentStore(clone(OLD)), start = JSON.stringify(s.doc.graph);
  const ops = [];
  s.onOp((op) => ops.push(op));
  s.applyHdto({ ...s.readHdto(), studyDate: "2017" });
  const st = () => s.node("st");
  eq(["authors" in st().data, "date" in st().data], [false, false], "a commit of the Study writes the new form only");
  eq([s.readHdto().studyAuthors, s.readHdto().studyDate], ["Anna Bianchi; Carlo Verdi", "2017"], "…and nothing is lost");
  eq(ops.filter((o) => o.op === "update_node").flatMap((o) => (o.fields ?? []).filter((f) => f.removed).map((f) => f.field)).sort(), ["data.authors", "data.date"], "…the old keys leave a tombstone for the room");
  const n = s.doc.graph.nodes.length;
  s.applyHdto({ ...s.readHdto(), studyTitle: "Scavo 2" });
  eq(s.doc.graph.nodes.length, n, "another commit makes nothing twice");
  s.undo(); s.undo();
  eq(JSON.stringify(s.doc.graph), start, "two steps of undo: the file as it was");
  s.applyHdto({ ...s.readHdto(), studyAuthors: "Anna Bianchi", studyDate: "" });
  eq([s.readHdto().studyAuthors, s.readHdto().studyDate, s.doc.graph.nodes.filter((x) => ["author", "property"].includes(x.node_type)).map((x) => x.name)], ["Anna Bianchi", "", ["Anna Bianchi"]], "a person and the date taken away leave no orphan");
  // in a room, a page not yet updated writes its own key beside the author who is in the graph:
  // nobody saw it here, and a commit of the panel does not take it away
  s.updateNode("st", { data: { ...st().data, authors: "Dora Neri", date: "2030" } });
  s.applyHdto({ ...s.readHdto(), studyTitle: "Scavo 3", studyAuthors: "Anna Bianchi; Carlo Verdi" });
  eq([st().data.authors, s.readHdto().studyAuthors], ["Dora Neri", "Anna Bianchi; Carlo Verdi"], "what a page not yet updated wrote beside is kept, never erased unseen");
  s.undo(); s.undo();
  s.setSitePosition(11, 44);
  eq([s.readSitePosition(), "site_position" in s.graphRootNode().data], [{ lon: 11, lat: 44, crs: "EPSG:4326" }, false], "the site moved: the property, the old key gone");
  s.clearSitePosition();
  eq(s.readSitePosition(), null, "…and cleared");
  const store = { node: (id) => s.node(id), liveNodes: () => s.liveNodes(), liveEdges: () => s.liveEdges(), addNode: (x) => s.addNode(x), updateNode: (i, p) => s.updateNode(i, p), addEdge: (a, z, e) => s.addEdge(a, z, e), hasEdge: (a, z, e) => s.hasEdge(a, z, e) };
  eq(derivationChain(store, "r1").madeBy.map((m) => m.tool), ["gltfpack"], "a derivation of an old file names its tool");
  const made = declareDerivation(store, { output: "r2", inputs: ["r1"], tool: "Blender" });
  eq([s.node(made.processId).data.software, "tool" in s.node(made.processId).data], [[{ name: "Blender" }], false], "a new one writes `software`");
}
console.log(`check-data-nodes: ${checks} checks passed`);
