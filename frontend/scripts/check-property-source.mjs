// FONTE · executable check of «la proprietà come fonte» in EMStudio
// (MICRO-EMSTUDIO-PROPRIETA-COME-FONTE v2): «Prendi da un'altra proprietà…»
// writes the library's form — the extractor `extracted_from` the MASTER with
// the value read, never an instance node — in ONE undo step; the view draws the
// instance; s3Dgraphy reads the result as its own (`source_changed` after a
// change of the master, quiet after «Riallinea»).
//
//   node scripts/check-property-source.mjs
//
// On the fixture of the trusses (`testdata/capriate.em.json`). s3Dgraphy's
// diagnostics come from its venv (`property_source.diagnose`); without it they
// are skipped.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { part } from "./esito.mjs";

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};

const SRC = new URL("../src/", import.meta.url).pathname;
const bundle = await esbuild.build({
  stdin: {
    contents: `
      export * as PS from "./property-source";
      export * as V from "./paradata-view";
      export { DocumentStore } from "./model";
    `,
    resolveDir: SRC,
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  write: false,
  plugins: [{
    name: "stub-icons",
    setup(build) {
      build.onResolve({ filter: /\.\/icons$/ }, () => ({ path: "icons-stub", namespace: "stub" }));
      build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
        contents: `export const ICON_NODE_TYPES = new Set(["extractor", "combiner"]);`, loader: "ts" }));
    },
  }],
});
const M = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);
const { PS, V, DocumentStore } = M;

const S3D = new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const PY = `${S3D}.venv/bin/python`;
/** s3Dgraphy's reading of a document: the diagnostics of property_source,
 *  validate's ok/issues, and the instances of the view */
export function library(doc) {
  if (!existsSync(PY)) { part("venv", "s3Dgraphy's reading beside ours"); return null; }
  const script = `
import json,sys
from s3dgraphy import api
from s3dgraphy.property_source import diagnose
from s3dgraphy.paradata_view import all_view_instances
g, w = api.load_emjson(json.loads(sys.stdin.read()))
v = api.validate(g)
print(json.dumps({"diagnose": diagnose(g), "ok": v["ok"], "issues": v["issues"], "load_warnings": w,
                  "instances": all_view_instances(g)}, default=str))`;
  return JSON.parse(execFileSync(PY, ["-c", script], { input: JSON.stringify(doc), maxBuffer: 1 << 28,
    env: { ...process.env, PYTHONPATH: `${S3D}src` } }).toString().trim().split("\n").pop());
}

let checks = 0;
const ok = (cond, what) => { assert.ok(cond, what); checks++; };
const eq = (got, want, what) => {
  assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`);
  checks++;
};
const FIXTURE = new URL("../testdata/capriate.em.json", import.meta.url);
const fresh = () => new DocumentStore(JSON.parse(readFileSync(FIXTURE, "utf8")));
const E = (st, type) => st.doc.graph.edges.filter((e) => e.edge_type === type);
const graphOf = (st) => JSON.stringify(st.doc.graph);
const codes = (lib) => lib ? lib.diagnose.map((r) => r.code).sort() : null;

// ── 1. «Prendi da un'altra proprietà…»: USV 40's «essenza» reads US 12's ───
const st = fresh();
const start = graphOf(st);
const nodes0 = st.doc.graph.nodes.length;
const depth0 = st.undoDepth;
const r = PS.readFromProperty(st, "P40", "P12");
eq(st.undoDepth - depth0, 1, "one undo step");
const x = st.node(r.extractorId);
eq(x.node_type, "extractor", "an extractor");
eq(x.name, "US 12.01", "named after the master's unit (NAME1)");
eq(x.data.read_value, "quercia", "it remembers the value read");
ok(/^\d{4}-\d\d-\d\dT/.test(x.data.read_at), "…and when");
ok(st.hasEdge(r.extractorId, "P12", "extracted_from"), "extracted_from the MASTER (P12, in US 12)");
ok(st.hasEdge("P40", r.extractorId, "has_data_provenance"), "has_data_provenance from the property that reads");
ok(st.hasEdge(r.extractorId, "PD_USV_40", "is_in_paradata_nodegroup"), "the extractor in the reader's group");
eq(st.doc.graph.nodes.length, nodes0 + 1, "one node written: the extractor (no instance)");
ok(!st.doc.graph.nodes.some((n) => n.data?.instance_of), "no data.instance_of anywhere");
const inst = V.viewInstances(st.doc, "PD_USV_40").find((i) => i.master === "P12");
eq([inst?.id, inst?.owner_name], ["P12##PD_USV_40", "US 12"], "the view draws the instance «da US 12»");
let lib = library(JSON.parse(st.toJSON()));
if (lib) {
  eq(codes(lib), ["undeclared_owners", "undeclared_owners"], "s3Dgraphy: no source_changed, only the fixture's two owners");
  eq(lib.load_warnings.filter((w) => /instance/.test(w)), [], "s3Dgraphy folds no stored instance (there is none)");
  eq(lib.instances.PD_USV_40.map((i) => i.id), V.viewInstances(st.doc, "PD_USV_40").map((i) => i.id),
     "s3Dgraphy's view_instances draws the same");
}

// ── 2. the master changes: source_changed; «Riallinea» reads again ────────
st.setPropertyValue("P12", "rovere");
eq(st.node("P12").data.value, "rovere", "a value is written in data.value too (where s3Dgraphy reads it)");
lib = library(JSON.parse(st.toJSON()));
if (lib) {
  const sc = lib.diagnose.filter((d) => d.code === "source_changed");
  eq(sc.map((d) => [d.node, d.master, d.read, d.current]), [[r.extractorId, "P12", "quercia", "rovere"]],
     "s3Dgraphy: «la fonte è cambiata», read quercia, now rovere");
}
const d1 = st.undoDepth;
eq(PS.rereadProperty(st, r.extractorId), "rovere", "«Riallinea il valore letto»: rovere");
eq(st.undoDepth - d1, 1, "…one undo step");
lib = library(JSON.parse(st.toJSON()));
if (lib) eq(lib.diagnose.filter((d) => d.code === "source_changed"), [], "s3Dgraphy: quiet again");

// ── 3. asked again: the same extractor reads again, no second one ─────────
const again = PS.readFromProperty(st, "P40", "P12");
ok(again.reread && again.extractorId === r.extractorId, "the same reading, read again");
eq(E(st, "extracted_from").filter((e) => e.target === "P12").length, 1, "one extracted_from towards P12");

// ── 4. a second source: the combiner, as «+ lettura» makes it ─────────────
const r2 = PS.readFromProperty(st, "P40", "P13");
ok(r2.combinerCreated, "a second source makes a combiner");
eq(st.node(r2.extractorId).name, "US 13.01", "the second extractor is named after US 13");
ok(st.hasEdge(r2.combinerCreated, r.extractorId, "combines") && st.hasEdge(r2.combinerCreated, r2.extractorId, "combines"),
   "the combiner combines both readings");
ok(st.hasEdge(r2.combinerCreated, "PD_USV_40", "is_in_paradata_nodegroup"), "the combiner in the group");
const insts = V.viewInstances(st.doc, "PD_USV_40").map((i) => i.master).sort();
eq(insts, ["D1", "P12", "P13"], "PD_USV 40 draws US 12's and US 13's essenza (through the combiner) and D.1");

// ── 5. a property in no group: its owner's group is made, one step ────────
const st2 = fresh();
const r3 = PS.readFromProperty(st2, "P13", "P12");
ok(r3.groupCreated, "US 13 had no group: made");
ok(st2.hasEdge("US_13", r3.group, "has_paradata_nodegroup") && st2.hasEdge("P13", r3.group, "is_in_paradata_nodegroup")
   && st2.hasEdge(r3.extractorId, r3.group, "is_in_paradata_nodegroup"), "PD_US 13 holds the property and its extractor");
st2.undo();
eq(graphOf(st2), graphOf(fresh()), "one undo gives the start back");

// ── 6. a property cannot read itself ───────────────────────────────────────
assert.throws(() => PS.readFromProperty(fresh(), "P12", "P12"));
checks++;

st.undo(); st.undo(); st.undo(); st.undo(); st.undo();
eq(graphOf(st), start, "every step undone: the start");

// ── 7. the library's operations, as the bridge serves them, applied as ONE
//    step (`applyDelta`): the trace, the cascade, the cycle, the two cures ───
const TOOLS = new URL("../../tools/", import.meta.url).pathname;
function libraryOp(doc, op, args) {
  const script = `
import json,sys
sys.path.insert(0, ${JSON.stringify(TOOLS)})
import em_bridge
body = json.loads(sys.stdin.read())
print(json.dumps(em_bridge.property_source_op(body["doc"], body["op"], body["args"]), default=str))`;
  return JSON.parse(execFileSync(PY, ["-c", script], { input: JSON.stringify({ doc, op, args }), maxBuffer: 1 << 28,
    env: { ...process.env, PYTHONPATH: `${S3D}src` } }).toString().trim().split("\n").pop());
}
if (!existsSync(PY)) part("venv", "s3Dgraphy's reading beside ours");
if (existsSync(PY)) {
  const s7 = fresh();
  const rr = PS.readFromProperty(s7, "P40", "P12");
  const json = () => JSON.parse(s7.toJSON());
  // who leans on US 12
  const deps = libraryOp(json(), "dependents", { node: "US_12" }).result;
  ok(deps.some((d) => d.id === "P12") && deps.some((d) => d.id === rr.extractorId),
     "dependents_of US 12: its essenza and the extractor of USV 40 that reads it");
  // remove keeping the trace
  const d7 = s7.undoDepth;
  s7.removeKeepingTrace("US_12");
  eq(s7.undoDepth - d7, 1, "the trace: one undo step");
  ok(s7.node("US_12").data.removed?.ts, "data.removed = {ts, by}");
  ok(s7.hasEdge("US_12", "P12", "has_property"), "its edges stay");
  ok(!s7.liveNodes().some((n) => n.id === "US_12"), "it is no live node");
  let L = library(json());
  const sr = L.diagnose.filter((d) => d.code === "source_removed");
  eq(sr.map((d) => [d.node, d.source]), [[rr.extractorId, "US_12"]], "s3Dgraphy: «fonte rimossa» on the extractor, source US 12");
  // restore
  s7.restoreTrace("US_12");
  ok(!s7.node("US_12").data?.removed, "Ripristina: data.removed gone");
  L = library(json());
  eq(L.diagnose.filter((d) => d.code === "source_removed"), [], "s3Dgraphy: quiet again");
  // the cascade
  const c = libraryOp(json(), "cascade", { node: "US_12" });
  const d8 = s7.undoDepth;
  PS.applyDelta(s7, c.delta);
  eq(s7.undoDepth - d8, 1, "the cascade: one undo step");
  ok(!s7.node("US_12") && !s7.node("P12"), "US 12 and its own essenza go");
  ok(!!s7.node("P40"), "USV 40's essenza stays (another unit's property)");
  eq(c.result.removed.includes("P40"), false, "…the library keeps it");
  s7.undo();
  ok(s7.node("US_12") && s7.node("P12"), "undo gives US 12 back");
  // a cycle: US 12's essenza reads USV 40's, which reads US 12's
  PS.readFromProperty(s7, "P12", "P40");
  L = library(json());
  const cyc = L.diagnose.filter((d) => d.code === "reasoning_cycle");
  eq(cyc.map((d) => [...d.properties].sort()), [["P12", "P40"]], "s3Dgraphy: «ragionamento circolare» P12 ↔ P40");
  s7.undo();
  // the two cures of two owners nobody declared
  const dc = libraryOp(json(), "declare", { property: "PC", owner: "US_12" });
  PS.applyDelta(s7, dc.delta);
  ok(s7.doc.graph.edges.find((e) => e.source === "US_13" && e.target === "PC").attributes?.inherited === true,
     "Dichiara l'eredità: US 13 → conservazione inherited");
  const dup = libraryOp(json(), "duplicate", { property: "PF" });
  const before = s7.doc.graph.nodes.length;
  PS.applyDelta(s7, dup.delta, { renameCopies: true });
  eq(s7.doc.graph.nodes.length - before, 2, "Duplica: the copy of finitura and of its extractor");
  const names = s7.doc.graph.nodes.filter((n) => n.node_type === "extractor").map((n) => n.name);
  eq(names.length, new Set(names).size, "…the copied extractor renamed by NAME1 (no duplicate name)");
  ok(dup.delta.add_nodes.every((n) => s7.doc.layout.positions[n.id]), "…placed in the Matrix");
  L = library(json());
  eq(L.diagnose.filter((d) => d.code === "undeclared_owners"), [], "s3Dgraphy: no owners undeclared any more");
  ok(!s7.doc.graph.nodes.some((n) => n.data?.instance_of), "still no instance written");
}

console.log(`property-source: ${checks} checks passed`);
