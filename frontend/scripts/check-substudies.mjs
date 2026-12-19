// MICRO-PT57 · executable check of sub-studies, parallel graphs and the three
// gestures between graphs in EMStudio: `graph-moves.ts` and `substudies.ts`
// answer as s3Dgraphy's `graph_moves` / `substudies` (MICRO-PT56) on the PT56
// fixture «Basilica Iulia piccola» (testdata/substudies-parity.json, written
// by s3Dgraphy: s3Dgraphy/.claude/wip/reports/2026-12-18-pt57/scripts/fixture.py),
// a gesture and its undo give back the container as it was, and the shelf keeps
// the nodes that are not resources (the main study, the shared epochs, the
// shared paradata).
//
//   node scripts/check-substudies.mjs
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
    contents: `export * from "./graph-moves";
      export * as SS from "./substudies";
      export { loadShelfDocument, shelfToDocument, resetShelf, shelfEntries, shelfOtherNodes } from "./shelf";`,
    resolveDir: SRC, loader: "ts",
  },
  bundle: true, format: "esm", write: false, plugins: [globPlugin],
  loader: { ".svg": "text", ".png": "text", ".woff2": "empty", ".ttf": "empty" }, logLevel: "silent",
});
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const SS = M.SS;
const P = JSON.parse(readFileSync(new URL("../testdata/substudies-parity.json", import.meta.url), "utf8"));

let checks = 0;
const ok = (c, w) => { assert.ok(c, w); checks++; };
const eq = (a, b, w) => { assert.deepStrictEqual(a, b, `${w} — got ${JSON.stringify(a)}`); checks++; };
const clone = (x) => JSON.parse(JSON.stringify(x));

/** what «without losing» compares (the s3Dgraphy test's `_snapshot`): every
 *  graph's node ids, edge quadruples, links; the shelf's ids */
function snap(c) {
  const out = {};
  for (const [gid, g] of Object.entries(c.graphs)) {
    if (g.data?.em_collection && g.data.em_collection !== "ShelfGraph") continue;
    out[gid] = [
      (g.nodes ?? []).map((n) => n.id).sort(),
      (g.edges ?? []).map((e) => [e.id, e.source, e.edge_type, e.target].join("|")).sort(),
      (g.links ?? []).map((l) => JSON.stringify(l, Object.keys(l).sort()) + JSON.stringify(l.target)).sort(),
      (g.data?.em_kind ?? null),
    ];
  }
  return out;
}

// ── study tree, elements, epochs ────────────────────────────────────────────
const C = P.container;
eq(SS.studyTree(clone(C)), P.study_tree, "study_tree = s3Dgraphy's");
for (const [k, v] of Object.entries(P.element_of)) {
  const got = SS.elementOf(clone(C), "monumento", k);
  eq(got, v, `element_of(${k}) = s3Dgraphy's`);
}
for (const [g, v] of Object.entries(P.epoch_scope)) eq(SS.epochScope(clone(C), g), v, `epoch_scope(${g})`);
eq(SS.elementInstances(clone(C), "blocco_B2"), [{ graph_id: "monumento", node_id: "SF_B2", root: "B2" }], "the instances of block 2");

// ── the gestures, one by one, against s3Dgraphy ─────────────────────────────
const SUMMARY_KEYS = ["moved", "shared", "shelved", "links_made", "links_resolved", "links_retargeted", "dropped_frame", "kept_studies", "warnings"];
for (const cs of P.cases) {
  const c = clone(C);
  const a = cs.args;
  let r;
  if (a.gesture === "extract") r = M.extractToParallelGraph(c, a.source, a.ids, { graphId: a.graph_id, name: a.gname, kind: a.kind });
  else if (a.gesture === "move") r = M.moveToGraph(c, a.source, a.ids, a.target);
  else if (a.gesture === "merge") r = M.mergeGraphs(c, a.into, a.others);
  else if (a.gesture === "promote") r = SS.promoteEpochs(c, a.graph, a.ids, a.to);
  else if (a.gesture === "place") {
    const res = c.graphs.shelf.nodes.find((n) => n.id === a.resource);
    r = SS.placeInstance(c, a.graph, a.unit, res, a.transform);
    eq(r.shape_id, cs.result.shape_id, `${cs.name}: the shape's id is s3Dgraphy's uuid5`);
    eq(r.property_id, cs.result.property_id, `${cs.name}: the property's id is s3Dgraphy's uuid5`);
    const shape = c.graphs[a.graph].nodes.find((n) => n.id === r.shape_id);
    eq(shape.data.transform, cs.result.transform, `${cs.name}: the placement as s3Dgraphy writes it`);
    eq(snap(c), snap(cs.after), `${cs.name}: the container as s3Dgraphy leaves it`);
    // placing again rewrites, it does not add
    const n = c.graphs[a.graph].nodes.length;
    SS.placeInstance(c, a.graph, a.unit, res, { position: [1, 2, 3] });
    eq(c.graphs[a.graph].nodes.length, n, `${cs.name}: placing again adds nothing`);
    continue;
  }
  if (a.gesture === "promote") eq(r, cs.result, `${cs.name}: the answer`);
  else for (const k of SUMMARY_KEYS) eq([...r[k]].sort(), [...cs.result[k]].sort(), `${cs.name}: ${k}`);
  eq(snap(c), snap(cs.after), `${cs.name}: the container as s3Dgraphy leaves it`);
  // MICRO-PT76: the study tree after the gesture, specific studies included
  if (cs.study_tree) eq(SS.studyTree(c), cs.study_tree, `${cs.name}: study_tree (with specific studies) = s3Dgraphy's`);
  // the node payloads travel untouched (a node moved is the same node)
  for (const [gid, g] of Object.entries(cs.after.graphs)) {
    if (!c.graphs[gid]) continue;
    for (const n of g.nodes) {
      const mine = c.graphs[gid].nodes.find((x) => x.id === n.id);
      if (gid === a.graph_id && n.node_type === "geo_position") continue;
      eq(mine, n, `${cs.name}: ${gid}/${n.id} as s3Dgraphy writes it`);
    }
  }
}

// ── the frame never moves; an unknown node is refused ───────────────────────
{
  const c = clone(C);
  const study = c.graphs.blocco_B2.nodes.find((n) => n.data?.hdto_role === "study").id;
  assert.throws(() => M.moveToGraph(c, "blocco_B2", [study], "blocco_B3"), (e) => e.code === "frame"); checks++;
  assert.throws(() => M.moveToGraph(c, "blocco_B2", ["nope"], "blocco_B3"), (e) => e.code === "no_node"); checks++;
  eq(snap(c), snap(C), "a refused gesture changes nothing");
}

// ── the preview is the gesture on a copy ────────────────────────────────────
{
  const c = clone(C);
  const pv = M.preview(c, (x) => M.extractToParallelGraph(x, "monumento", ["B1"], { graphId: "blocco_B1", kind: "element" }));
  eq(snap(c), snap(C), "the preview touches nothing");
  eq(pv.summary.links_made.length, 2, "the preview says how many edges become links");
  eq(pv.summary.shelved, ["D01"], "…and which paradata goes to the shelf");
}

// ── extract and merge back: the monument as it was (the s3Dgraphy test) ───
{
  const c = clone(C);
  M.extractToParallelGraph(c, "monumento", ["B1"], { graphId: "blocco_B1", kind: "element" });
  M.mergeGraphs(c, "monumento", ["blocco_B1"]);
  const before = snap(C).monumento, after = snap(c).monumento;
  eq(after[0], before[0], "extract + merge: the monument's nodes as before");
  eq(after[1], before[1], "extract + merge: its edges, with their ids");
  eq(after[2], before[2], "extract + merge: its links");
  ok(c.graphs.shelf.nodes.some((n) => n.id === "D01"), "D.01 stays in the shelf");
}

// ── MICRO-PT74 · «Riunisci» keeps the study of the graph that goes ─────────
{
  const c = clone(C);
  const main = c.graphs.shelf.nodes.find((n) => n.node_type === "study").id;
  const sub = c.graphs.blocco_B3.nodes.find((n) => n.data?.hdto_role === "study").id;
  const frame = c.graphs.blocco_B3.nodes.filter((n) => ["graph", "geo_position"].includes(n.node_type)).map((n) => n.id).sort();
  const r = M.mergeGraphs(c, "monumento", ["blocco_B3"]);
  const mon = c.graphs.monumento;
  const kept = mon.nodes.find((n) => n.id === sub);
  ok(!c.graphs.blocco_B3, "merge: the gathered graph leaves the file");
  ok(kept && kept.name === "Blocco 3 — studio", "merge: its study survives in the monument, the same id");
  ok(!kept.data?.hdto_role, "…without a role: the monument's study is still the monument's");
  eq(mon.nodes.filter((n) => n.data?.hdto_role === "study").map((n) => n.id), [main], "…the monument has one study with the role");
  eq(r.kept_studies, [sub], "merge: kept_studies names it");
  ok(mon.edges.some((e) => e.edge_type === "includes_study" && e.source === main && e.target === sub), "…a part of the main study (includes_study)");
  eq(mon.edges.filter((e) => e.edge_type === "studied_specifically" && e.source === sub).map((e) => e.target).sort(), ["B3", "B3_inc"],
     "…studied_specifically towards the units it studied");
  eq([...r.dropped_frame].sort(), frame, "merge: the graph node and the geo position stay in dropped_frame");
  // «Annulla» is the container as it was (main.ts applyContainerChange applies the difference back)
  const pv = M.preview(clone(C), (x) => M.mergeGraphs(x, "monumento", ["blocco_B3"]));
  eq(snap(pv.after), snap(c), "the preview is the gesture");
  eq(snap(clone(C)), snap(C), "undo: the container as it was");
}
{
  // a file before PT56: one study per graph, no main one → tied to the receiving study
  const g = (gid, us, study) => ({ graph_id: gid, name: gid, nodes: [
    { id: us, node_type: "US", name: us },
    { id: `S_${gid}`, node_type: "study", name: study, data: { hdto_role: "study" } }], edges: [] });
  const c = { graphs: { s1: g("s1", "US1", "Saggio 1"), s2: g("s2", "US9", "Saggio 2") } };
  const r = M.mergeGraphs(c, "s1", ["s2"]);
  eq(r.kept_studies, ["S_s2"], "no main study: the gathered study is kept");
  ok(c.graphs.s1.edges.some((e) => e.edge_type === "includes_study" && e.source === "S_s1" && e.target === "S_s2"),
     "…a part of the receiving graph's study");
  ok(c.graphs.s1.edges.some((e) => e.edge_type === "studied_specifically" && e.source === "S_s2" && e.target === "US9"),
     "…with studied_specifically towards its unit");
}

// ── «+ pezzo» and «Oggetto» ─────────────────────────────────────────────────
{
  const c = { header: { title: "Volti di Bursich", kind: "collection" }, graphs: {} };
  const a = SS.addPiece(c, "Volto 1", { graphId: "volto1" });
  const b = SS.addPiece(c, "Volto 2", { graphId: "volto2" });
  const tree = SS.studyTree(c);
  eq(tree.main?.name, "Volti di Bursich", "the collection's main study, from the title, in the shelf");
  eq(tree.graphs.map((g) => [g.graph_id, g.kind, g.role]), [["volto1", "element", "sub"], ["volto2", "element", "sub"]],
     "each piece a graph, an element, a sub-study of the collection");
  ok(c.graphs.volto1.nodes.find((n) => n.id === a.root).node_type === "SF", "the principal unit of a piece is an SF");
  ok(b.study !== a.study, "two pieces, two sub-studies");
}

// ── external references, read offline ──────────────────────────────────────
{
  const c = clone(C);
  SS.addExternalLink(c, "monumento", "SF_B4", { id: "BURSICH", title: "Volti di Bursich", path: "../Bursich/volti.em.json" }, "volto1", "V1");
  let e = SS.elementOf(c, "monumento", "SF_B4");
  eq([e.where, e.root, e.chain], ["missing", "V1", []], "another em.json, no copy: missing, said");
  ok(/Volti di Bursich/.test(e.said), "…in a sentence that names it");
  c.graphs.monumento.data.external_links[0].copy = { chain: ["V1", "V1_rest"], kind: "element", copied_at: "2026-12-18T10:00:00Z" };
  e = SS.elementOf(c, "monumento", "SF_B4");
  eq([e.where, e.chain, e.kind], ["copy", ["V1", "V1_rest"], "element"], "with its read-only copy: the copy");
  SS.addExternalLink(c, "monumento", "SF_B4", { id: "BURSICH", title: "Volti di Bursich", path: "../Bursich/volti.em.json" }, "volto1", "V1");
  eq(SS.externalLinks(c.graphs.monumento).length, 1, "a reference written twice is written once");
}

// ── the shelf keeps what is not a resource (the guasto PT57 found) ──────────
{
  M.resetShelf();
  const shelf = clone(C.graphs.shelf);
  shelf.nodes.push({ id: "RM_X", node_type: "resource", name: "x.glb", data: { url: "RM/x.glb" } });
  shelf.edges = [{ id: "e1", source: "EP_AUG", target: "RM_X", edge_type: "generic_connection" }];
  const res = M.loadShelfDocument({ header: {}, graph: shelf });
  ok(res.ok, "the PT56 shelf opens");
  eq(M.shelfEntries().map((e) => e.id), ["RM_B2", "RM_X"], "its resources are the entries");
  const back = M.shelfToDocument().graph;
  eq(back.nodes.map((n) => n.id).sort(), shelf.nodes.map((n) => n.id).sort(), "the main study, the epoch, the geo position come back on save");
  eq(back.nodes.find((n) => n.id === "EP_AUG"), shelf.nodes.find((n) => n.id === "EP_AUG"), "…as they came");
  eq(back.edges, shelf.edges, "…and the shelf's edges too");
  M.resetShelf();
  eq(M.shelfOtherNodes(), [], "an emptied shelf forgets them");
}

// ── MICRO-PT76 · the Study setup lists the specific studies under each graph ─
{
  const merged = P.cases.find((x) => x.name === "merge_B3");
  const mon = merged.study_tree.graphs.find((g) => g.graph_id === "monumento");
  eq([mon.specific.length, mon.specific[0].name, mon.specific[0].objects], [1, "Blocco 3 — studio", ["B3", "B3_inc"]],
     "after «Riunisci», s3Dgraphy's tree lists the kept study under the monument, with its title");
  ok(P.study_tree.graphs.every((g) => Array.isArray(g.specific) && g.specific.length === 0), "before, no graph holds a specific study");
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const body = main.slice(main.indexOf("function substudiesInto("), main.indexOf("function moveGraph("));
  ok(/g\.specific/.test(body) && /dataset\.setupSpecific = s\.id/.test(body) && /t\("gm\.setupSpecific"/.test(body),
     "substudiesInto draws a row per specific study ([data-setup-specific]) with its title");
}

console.log(`check-substudies: ${checks} checks green`);
