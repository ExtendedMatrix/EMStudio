// MICRO valore-proprietà (E.D., 28 Oct 2026) · the value of a property in two
// places — `description` (EM's historical place) and `data.value`, which
// mirrors it — written together by every gesture; the geometry property and a
// uuid value (a pointer) excepted. And p.6: property → document is READ from
// the datamodel (connections 1.6.51, `read_only_sources`), not written here.
//
//   node scripts/check-valore-proprieta.mjs
//
// The data part runs on a COPY of Templu Mare v5 (TEMPLU_V5=<path>, default
// /tmp/vpd/data/TempluMare_v5.em.json, else the OneDrive original, only read).
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { part } from "./esito.mjs";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const SRC = new URL("../src/", import.meta.url).pathname;
const CONN = `${SRC}assets/s3Dgraphy_connections_datamodel.json`;
async function load({ withoutReadOnly = false } = {}) {
  const bundle = await esbuild.build({
    stdin: {
      contents: `
        export * as pv from "./property-value";
        export * as chain from "./paradata-chain";
        export { DocumentStore } from "./model";
        export { throughExtractor, linkedItems, handleEdgeTypes } from "./add-menu";
        export { readOnlyEdgeTypes, allowedEdgeTypes } from "./rules";
        export { addQualiaClaim } from "./em-data";
        export { readFromProperty } from "./property-source";
      `,
      resolveDir: SRC,
      loader: "ts",
    },
    bundle: true, format: "esm", write: false,
    plugins: [{
      name: "stub-icons-and-datamodel",
      setup(build) {
        build.onResolve({ filter: /\.\/icons$/ }, () => ({ path: "icons-stub", namespace: "stub" }));
        build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: `export const ICON_NODE_TYPES = new Set(["extractor", "combiner"]);`, loader: "ts" }));
        if (withoutReadOnly) {
          // the same datamodel without the read-only declaration: the rule must go with it
          build.onLoad({ filter: /s3Dgraphy_connections_datamodel\.json$/ }, () => {
            const dm = JSON.parse(readFileSync(CONN, "utf8"));
            delete dm.edge_types.has_documentation.allowed_connections.read_only_sources;
            return { contents: JSON.stringify(dm), loader: "json" };
          });
        }
      },
    }],
  });
  return import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
}
const M = await load();
const { pv, chain, DocumentStore, throughExtractor, readOnlyEdgeTypes, allowedEdgeTypes, addQualiaClaim, readFromProperty } = M;

let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };
const SHAPE = "0b9b6a3e-6e7b-4a52-9d1c-1f2c3d4e5f60";
const two = (n) => [n.description, n.data?.value];

// ── the rule, alone ───────────────────────────────────────────────────────────
{
  const a = { id: "a", node_type: "property", name: "material", description: "tufo", data: {} };
  ok(pv.alignPropertyAtBirth(a), "a description only is completed");
  eq(two(a), ["tufo", "tufo"], "description → data.value at birth");
  const b = { id: "b", node_type: "property", name: "material", description: "", data: { value: "tufo" } };
  pv.alignPropertyAtBirth(b);
  eq(two(b), ["tufo", "tufo"], "data.value → description at birth");
  const c = { id: "c", node_type: "property", name: "material", description: "a note", data: { value: "tufo" } };
  ok(!pv.alignPropertyAtBirth(c), "a text beside the value is its reason: both stay (s3Dgraphy MICRO-LOS1)");
  eq(two(c), ["a note", "tufo"], "…the value is the value, the note stays a note");
  const o = { id: "o", node_type: "property", name: "absolute_time_start", description: "1300", data: { value: "1400" } };
  pv.alignPropertyAtBirth(o);
  eq(two(o), ["1400", "1400"], "a bare number that is not the value is an old copy: data.value wins");
  const g = { id: "g", node_type: "property", name: "geometry", description: "the proxy", data: { property_type: "geometry", value: SHAPE } };
  ok(!pv.alignPropertyAtBirth(g), "geometry is exempt");
  eq(two(g), ["the proxy", SHAPE], "geometry keeps its two places apart");
  const u = { id: "u", node_type: "property", name: "find_spot", description: "found in US12", data: { value: SHAPE } };
  ok(!pv.alignPropertyAtBirth(u), "a uuid value is a pointer, not mirrored");
  const n = { id: "n", node_type: "property", name: "height", description: "", data: { value: 3.2 } };
  pv.alignPropertyAtBirth(n);
  eq(two(n), ["3.2", 3.2], "a number mirrors as its text and stays a number");
  ok(!pv.alignPropertyAtBirth({ id: "x", node_type: "US", name: "US1", description: "a wall" }), "not a property: untouched");
}

// ── every gesture through the store ───────────────────────────────────────────
{
  const st = new DocumentStore({ graph: { graph_id: "G", nodes: [
    { id: "US1", node_type: "US", name: "US1", description: "a wall" },
    { id: "P0", node_type: "property", name: "colour", description: "red", data: { property_type: "colour" } },
    { id: "PG", node_type: "property", name: "geometry", description: "", data: { property_type: "geometry", value: SHAPE } },
  ], edges: [] }, layout: {} });
  eq(two(st.node("P0")), ["red", "red"], "opening a document completes the missing place, in memory");
  ok(!st.dirty, "…and does not mark it changed: the file changes when it is saved");
  const p = st.addNode({ id: "P1", node_type: "property", name: "material", description: "tufo", data: { property_type: "material" } });
  eq(two(p), ["tufo", "tufo"], "addNode (Shift+A, the menus, the importers in the client) writes both");
  st.updateNode("P1", { description: "peperino" });
  eq(two(st.node("P1")), ["peperino", "peperino"], "updateNode on the description rewrites data.value");
  st.updateNode("P1", { data: { property_type: "material", value: "marmo" } });
  eq(two(st.node("P1")), ["marmo", "marmo"], "updateNode on data.value rewrites the description");
  st.setPropertyValue("P1", "travertino");
  eq(two(st.node("P1")), ["travertino", "travertino"], "setPropertyValue (Inspector, «Usa come valore») writes both");
  st.setPropertyValue("P1", "");
  eq([st.node("P1").description, "value" in st.node("P1").data], ["", false], "emptying empties both");
  st.updateNode("PG", { description: "the proxy of US1" });
  eq(two(st.node("PG")), ["the proxy of US1", SHAPE], "the geometry's description does not touch its shape");
  st.undo();
  eq(two(st.node("PG")), ["", SHAPE], "undo restores both places");
  const pp = st.addNode({ id: "PP", node_type: "property", name: "find_spot", description: "found in US12", data: { value: SHAPE } });
  eq(two(pp), ["found in US12", SHAPE], "a uuid value (a pointer) is not mirrored at birth");
  st.updateNode("PP", { description: "found in US13" });
  eq(two(st.node("PP")), ["found in US13", SHAPE], "…nor when its description changes");
  st.updateNode("PP", { data: { value: "US12" } });
  eq(two(st.node("PP")), ["US12", "US12"], "…and mirrored again once the value is no longer a pointer");
  const q = addQualiaClaim(st, "US1", "height", "2.4");
  eq(two(st.node(q)), ["2.4", "2.4"], "addQualiaClaim (the em-data sheet) writes both, inside data");
  ok(!("value" in st.node(q)), "…and no stray top-level value");
  // «Take from another property»: the master gets its data.value, its description stays the same
  const m = st.addNode({ id: "PM", node_type: "property", name: "material", description: "", data: { property_type: "material" } });
  st.doc.graph.nodes.find((x) => x.id === "PM").description = "tufo giallo"; // an old file: description only
  delete st.doc.graph.nodes.find((x) => x.id === "PM").data.value;
  readFromProperty(st, "P1", "PM");
  eq(two(st.node("PM")), ["tufo giallo", "tufo giallo"], "readFromProperty aligns the master in both places");
  ok(pv.divergentProperties(st.doc).length === 0, "no property of the document diverges");
  void m;
}

// ── MICRO-PT153 · the value and its reason: the same as s3Dgraphy, write after write ─────
{
  const WHY = "1400 — Data messa d'ufficio: da ricontrollare.";
  const VALUES = ["1400", "1450", "", 1450, 200, "tufo", SHAPE];
  const TEXTS = [WHY, "1400", "1450", "1400.0", "", "another reason", "tufo — seen on site", "tufo"];
  const cases = [];
  for (const type of ["absolute_time_start", "material", "definition", "geometry"])
    for (const v of ["1400", "", 1400, "tufo"]) for (const d of [WHY, "1300", "1400", "", "a note", "tufo — seen"])
      for (const [k, x] of [...VALUES.map((x) => ["value", x]), ...TEXTS.map((x) => ["description", x])]) cases.push({ type, v, d, steps: [[k, x], ["value", "1500"]] });
  const PY = process.env.PYTHON ?? new URL("../../../s3Dgraphy/.venv/bin/python", import.meta.url).pathname;
  if (!existsSync(PY)) part("venv", "the reason of a value, beside s3Dgraphy's own answers");
  else {
    const S3D = new URL("../../../s3Dgraphy/src", import.meta.url).pathname;
    const theirs = JSON.parse(execFileSync(PY, ["-I", "-c", `
import json, sys
sys.path.insert(0, ${JSON.stringify(S3D)})
from s3dgraphy.nodes.property_node import PropertyNode
out = []
for c in json.load(open(sys.argv[1])):
    p = PropertyNode("p", c["type"], c["d"], value=c["v"], property_type=c["type"])
    row = [[p.description, p.value, p.own_text()]]
    for k, x in c["steps"]:
        setattr(p, k, x)
        row.append([p.description, p.value, p.own_text()])
    out.append(row)
print(json.dumps(out))`, (() => { const f = join(mkdtempSync(join(tmpdir(), "em-value-")), "cases.json"); writeFileSync(f, JSON.stringify(cases)); return f; })()], { encoding: "utf8", maxBuffer: 1 << 26 }));
    const say = (n) => [String(n.description ?? ""), String(n.data?.value ?? ""), pv.ownText(n)];
    let bad = 0;
    cases.forEach((c, i) => {
      const n = { id: "p", node_type: "property", name: c.type, description: c.d, data: { property_type: c.type, value: c.v } };
      pv.alignPropertyAtBirth(n);
      const row = [say(n)];
      for (const [k, x] of c.steps) {
        Object.assign(n, pv.alignPropertyPatch(n, k === "value" ? { data: { ...n.data, value: x } } : { description: x }));
        row.push(say(n));
      }
      const want = theirs[i].map((r) => r.map((x) => String(x ?? "")));
      if (JSON.stringify(row) !== JSON.stringify(want) && bad++ < 5) console.error("  ✗", JSON.stringify(c), "\n    here  ", JSON.stringify(row), "\n    library", JSON.stringify(want));
    });
    eq(bad, 0, `the value and its reason: ${cases.length} stories as s3Dgraphy's PropertyNode`);
  }
  // the gestures that write the value in BOTH places do not erase the reason
  const st = new DocumentStore({ graph: { graph_id: "R", nodes: [{ id: "E1.start", node_type: "property", name: "absolute_time_start", description: WHY,
    data: { property_type: "absolute_time_start", value: "1400" } }], edges: [] }, layout: {} });
  eq(two(st.node("E1.start")), [WHY, "1400"], "opening keeps the reason");
  st.setPropertyValue("E1.start", "1400");
  eq(two(st.node("E1.start")), [WHY, "1400"], "the same value written again keeps it");
  st.setPropertyValue("E1.start", "1450");
  eq(two(st.node("E1.start")), [WHY.replace("1400", "1450"), "1450"], "a new value keeps it, and reads with it");
  eq(two(new DocumentStore(JSON.parse(JSON.stringify(st.doc))).node("E1.start")), [WHY.replace("1400", "1450"), "1450"], "saved and opened again: there");
  st.undo(); st.undo();
  eq(two(st.node("E1.start")), [WHY, "1400"], "undo gives both back");
}

// ── p.6 · property → document, read from the datamodel ────────────────────────
{
  eq(readOnlyEdgeTypes("property", "document"), ["has_documentation"], "the datamodel declares property → document read-only");
  eq(readOnlyEdgeTypes("US", "document"), [], "a unit documented in a document is authored as before");
  ok(allowedEdgeTypes("property", "document").includes("has_documentation"), "…and an old file's edge still validates");
  ok(throughExtractor("property", "document"), "throughExtractor: property → document goes through the extractor");
  ok(!throughExtractor("US", "document"), "throughExtractor: a unit → document does not");
  const W = await load({ withoutReadOnly: true });
  ok(!W.throughExtractor("property", "document"),
     "with the declaration taken out of the datamodel, the rule goes with it: it is read, not written by hand");
  eq(W.readOnlyEdgeTypes("property", "document"), [], "…and nothing else holds it");
}

// ── the data: a copy of Templu Mare v5 ────────────────────────────────────────
const ONEDRIVE = `${homedir()}/Library/CloudStorage/OneDrive-CNR/Dottorato Bucarest/14_EM_1.6_lavoro/TempluMare_v2_for_3DR_2026-10-06/EM/TempluMare_v5.em.json`;
const PATH = process.env.TEMPLU_V5 ?? ONEDRIVE;
if (!existsSync(PATH)) {
  part("private", "the data: Templu Mare v5 (TEMPLU_V5)");
  console.log(`check-valore-proprieta: ${checks} checks OK`);
  process.exit(0);
}
{
  const f = JSON.parse(readFileSync(PATH, "utf8"));
  const gids = Object.keys(f.graphs);
  let props = 0, before = 0, after = 0;
  for (const gid of gids) {
    const g = f.graphs[gid];
    const raw = { graph: JSON.parse(JSON.stringify({ ...g, id: gid })), layout: {} };
    before += pv.divergentProperties(raw).length;
    const st = new DocumentStore({ graph: { ...JSON.parse(JSON.stringify(g)), id: gid }, layout: {} });
    props += st.doc.graph.nodes.filter((n) => n.node_type === "property").length;
    after += pv.divergentProperties(st.doc).length;
  }
  ok(props > 300, `Templu Mare v5 has its properties (${props})`);
  eq(before, 0, "Templu Mare v5 as it is on disk: zero divergent properties (it was migrated)");
  eq(after, 0, "…and zero after opening it");
  // change one value and compare what would be saved with what was opened
  const gid = f.active_graph_id ?? gids[0];
  const orig = JSON.parse(JSON.stringify(f.graphs[gid].nodes));
  const st = new DocumentStore({ graph: { ...JSON.parse(JSON.stringify(f.graphs[gid])), id: gid }, layout: {} });
  const target = st.doc.graph.nodes.find((n) => n.node_type === "property" && !pv.mirrorExempt(n)
    && !pv.isUuidPointer(n.data?.value) && String(n.description ?? "").trim());
  st.setPropertyValue(target.id, "valore cambiato");
  const changed = st.doc.graph.nodes.filter((n) => {
    const o = orig.find((x) => x.id === n.id);
    const strip = (x) => { const c = JSON.parse(JSON.stringify(x)); delete c._clock; delete c.data?._clock; delete c.data?._fields; delete c._fields; return c; };
    return !o || JSON.stringify(strip(o)) !== JSON.stringify(strip(n));
  }).map((n) => n.id);
  ok(changed.includes(target.id), `the changed property is in the diff (${target.name})`);
  eq(two(st.node(target.id)), ["valore cambiato", "valore cambiato"], "…with its two places equal");
  eq(pv.divergentProperties(st.doc).length, 0, "…and still no divergent property");
  console.log(`  Templu Mare v5 (${PATH}): ${props} properties, divergent on disk ${before}, after opening ${after}; nodes changed by one edit: ${changed.length} (${changed.join(", ")})`);
}

console.log(`check-valore-proprieta: ${checks} checks OK`);
