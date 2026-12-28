// MICRO-PT137 p.2 · src/visible-in.ts against s3Dgraphy dev249 `visible_in`
// (units_visible_in, units_visible_in_rm, models_showing): the same graphs, every resource and every
// unit — a synthetic one with the four ways, a tombstone, an absent unit and a
// property on the RM; the shapes s3Dgraphy's tests build; Templu Mare.
//   node scripts/check-visible-in.mjs   (needs ../../s3Dgraphy/.venv, read only)
import * as esbuild from "esbuild"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { execFileSync } from "node:child_process";
import { repoFile, skip } from "./esito.mjs";
const FE = new URL("..", import.meta.url).pathname, S3D = path.join(FE, "../../s3Dgraphy"), PY = path.join(S3D, ".venv/bin/python");
if (!fs.existsSync(PY)) skip("venv", "the whole check");
const b = await esbuild.build({ entryPoints: [path.join(FE, "src/visible-in.ts")], bundle: true, format: "esm", write: false, logLevel: "silent", loader: { ".json": "json" } });
const V = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
let bad = 0, n = 0;
const eq = (got, want, what) => { n++; const a = JSON.stringify(got), w = JSON.stringify(want); if (a !== w) { bad++; console.log(`  ✗ ${what}\n    page      ${a.slice(0, 600)}\n    s3Dgraphy ${w.slice(0, 600)}`); } };

const N = (id, node_type, data = {}, name = id) => ({ id, node_type, name, description: "", data });
const E = (s, ty, t, attributes) => ({ id: `${s}__${ty}__${t}`, source: s, target: t, edge_type: ty, ...(attributes ? { attributes } : {}) });
const synth = { graph_id: "synth", name: "synth", nodes: [
  N("M", "resource", { resource_type: "3d_model", url: "m.glb" }, "Microsurvey"), N("PH", "resource", { url: "p.jpg" }), N("M2", "resource", { resource_type: "3d_model", url: "m2.glb" }),
  N("RM", "representation_model"), N("RM2", "representation_model"), N("EP", "EpochNode", { start_time: 0, end_time: 1 }), N("DOC", "document"),
  N("ANN", "US"), N("LNK", "US"), N("DCM", "US"), N("OLD", "US"), N("ALL", "USD"), N("SF", "SF"), N("GONE", "US", { removed: { ts: "2026-12-27T10:00:00.000Z" } }), N("NONE", "US"),
  N("P1", "property"), N("X1", "extractor"), N("R1", "annotation_region"), N("P2", "property"), N("C2", "combiner"), N("X2", "extractor"), N("R2", "annotation_region"),
], edges: [
  E("RM", "has_linked_resource", "M"), E("RM2", "has_linked_resource", "M2"), E("EP", "has_representation_model", "RM"), E("DOC", "has_representation_model", "RM"),
  E("DOC", "has_linked_resource", "M"), E("DOC", "has_linked_resource", "PH"),
  E("ANN", "has_property", "P1"), E("P1", "has_data_provenance", "X1"), E("X1", "extracted_from", "R1"), E("R1", "is_on_resource", "M"),
  E("ALL", "has_property", "P2"), E("P2", "has_data_provenance", "C2"), E("C2", "combines", "X2"), E("X2", "extracted_from", "R2"), E("R2", "is_on_resource", "RM"),
  E("LNK", "has_linked_resource", "M"), E("ALL", "has_linked_resource", "M"), E("SF", "has_linked_resource", "PH"), E("DCM", "has_documentation", "DOC"), E("ALL", "has_documentation", "DOC"),
  E("OLD", "has_representation_model", "RM"), E("ALL", "has_representation_model", "RM"), E("GONE", "has_linked_resource", "M"), E("ABSENT", "has_linked_resource", "M"),
  E("NONE", "has_linked_resource", "M", { removed: { ts: "2026-12-27T10:00:00.000Z" } }), E("SF", "has_representation_model", "RM2"),
] };
const docs = [["synthetic", synth]];
for (const f of ["TempluMare.em.json"]) {
  const d = JSON.parse(fs.readFileSync(path.join(FE, "testdata", f), "utf8"));
  docs.push([f, d.graph ?? Object.values(d.graphs)[0]]);
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "visible-in-"));
try {
  fs.writeFileSync(path.join(tmp, "in.json"), JSON.stringify(docs));
  execFileSync(PY, ["-c", `
import json, sys
from s3dgraphy.importer.emjson_importer import parse_emjson
from s3dgraphy.visible_in import units_visible_in, units_visible_in_rm, models_showing
out = []
for name, g in json.load(open(sys.argv[1] + "/in.json")):
    graph, _ = parse_emjson({"header": {"format": "em.json", "version": "1.0"}, "graphs": {str(g.get("graph_id") or "g"): g}})
    ids = [n["id"] for n in g["nodes"]]
    res = [n["id"] for n in g["nodes"] if n.get("node_type") == "resource"]
    out.append({"models": {i: units_visible_in(graph, i) for i in res}, "units": {i: models_showing(graph, i) for i in ids}, "rms": {i: units_visible_in_rm(graph, i) for i in ids}})
json.dump(out, open(sys.argv[1] + "/out.json", "w"))
`, tmp], { env: { ...process.env, PYTHONPATH: path.join(S3D, "src"), PYTHONDONTWRITEBYTECODE: "1" }, stdio: ["ignore", "ignore", "inherit"] });
  const out = JSON.parse(fs.readFileSync(path.join(tmp, "out.json"), "utf8"));
  const row = (r) => ({ unit: r.unit, name: r.name, via: r.via, properties: r.properties ?? [], documents: r.documents ?? [], rms: r.rms ?? [] });
  docs.forEach(([name, g], i) => {
    const ix = V.visibleIndex(g);
    for (const [id, want] of Object.entries(out[i].models)) eq(ix.unitsVisibleIn(id).map(row), want.map(row), `${name} · units visible in ${id}`);
    for (const [id, want] of Object.entries(out[i].rms)) eq(ix.unitsVisibleInRm(id), want, `${name} · units visible in the RM ${id}`);
    for (const [id, want] of Object.entries(out[i].units)) eq(ix.modelsShowing(id), want, `${name} · models showing ${id}`);
  });
  const seen = V.unitsVisibleIn(synth, "M").map((x) => `${x.unit}: ${x.via.join("+")}`);
  eq(seen, ["ANN: annotation", "ALL: annotation+linked_resource+documentation+representation_model", "LNK: linked_resource", "DCM: documentation", "OLD: representation_model"],
    "synthetic · the four ways, each unit once; no tombstone, no absent unit, no removed edge");
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
// MICRO-PT144 · s3Dgraphy's shared cases (MICRO-COL9): «Visible in» names 3D models only
{
  const { cases } = JSON.parse(fs.readFileSync(repoFile(path.join(FE, "testdata/models-showing-parity.json")), "utf8"));
  eq(cases.length, 8, "models-showing-parity · the eight shared cases");
  for (const c of cases) {
    const ix = V.visibleIndex(c.graph);
    eq(ix.modelsShowing(c.ask), c.expect, `parity · ${c.name}`);
    for (const [id, want] of Object.entries(c.is_model)) eq(ix.isModel(id), want, `parity · ${c.name}: is ${id} a model`);
  }
}
console.log(`check-visible-in: ${n} readings compared, ${bad} different`);
process.exit(bad ? 1 : 0);
