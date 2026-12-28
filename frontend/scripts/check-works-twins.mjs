// MICRO-PT40 · the twin works: s3Dgraphy's answer (functional_units.twins, the
// bridge's `coherence.twins`) and the page's reserve (works-twins.ts) say the
// same groups.
//
//   node scripts/check-works-twins.mjs [path/to/TempluMare_v14.em.json]
//
// The em.json is read by s3Dgraphy through python (S3D_PY, else the sibling
// checkout's .venv) and by `workTwins` here; `twinsFromCoherence` turns the
// first into the shape of the second. A minimal synthetic graph is checked too.
// Without a file given, the study is the generic one (studio-generico.mjs).
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { N, studioFile } from "./studio-generico.mjs";
import os from "node:os";
import { skip } from "./esito.mjs";

const SRC = new URL("../src/", import.meta.url).pathname;
const S3D = path.resolve(SRC, "../../../s3Dgraphy");
const PY = process.env.S3D_PY || path.join(S3D, ".venv/bin/python");
if (!fs.existsSync(PY)) skip("venv", "the whole check");
const bundle = await esbuild.build({
  stdin: { contents: `export * from "./works-twins";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false,
});
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
let checks = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); checks++; };
const ok = (v, m) => { assert.ok(v, m); checks++; };

const STRAT = new Set(["US", "USM", "USVs", "USVn", "USD", "SF", "VSF", "USN", "TSU", "serSU"]);
const isUnit = (t) => STRAT.has(t);

function fromS3d(file) {
  const code = `import json,sys
from s3dgraphy import api, functional_units as FU
g,_=api.load_emjson(json.load(open(sys.argv[1])))
print(json.dumps(FU.coherence(g)["twins"]))`;
  return JSON.parse(execFileSync(PY, ["-c", code, file], { encoding: "utf8", env: { ...process.env, PYTHONPATH: path.join(S3D, "src") } }));
}
const shape = (groups) => groups.map((g) => g.map((w) => `${w.id}|${w.name}|${w.scale}|${w.members}|${w.created}|${w.parents.join(",")}`))
  .sort((a, b) => a[0].localeCompare(b[0]));

// a minimal graph
{
  const N = (id, name, scale, extra = {}) => ({ id, node_type: "FunctionalUnitNodeGroup", name, data: { ...(scale ? { scale } : {}), ...extra } });
  const U = (id) => ({ id, node_type: "US", name: id });
  const E = (s, t) => ({ id: `${s}>${t}`, source: s, target: t, edge_type: "is_in_functional_unit" });
  const doc = { header: { format: "em.json", version: "1.0" }, graph: { graph_id: "g", id: "g", name: "g", nodes: [
    N("V", "Villa", "building"), N("R1", "Room", "room", { created_at: "2026-11-23T10:00:00Z" }), N("R2", "room", "room", { created_at: "2026-12-07T10:00:00Z" }),
    N("R3", "Room", "component"), U("US1"), U("US2"),
  ], edges: [E("R1", "V"), E("US1", "R1"), E("US2", "R1"), E("US1", "R2"), E("US2", "R2"), E("US1", "R3"), E("US2", "R3")] } };
  const local = M.workTwins(doc, isUnit);
  eq(local.length, 1, "minimal: one group locally");
  eq(local[0].map((w) => w.id), ["R1", "R2"], "…R1 (nested in the Villa) and R2, the oldest first; R3 another scale");
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "em-twins-")), "minimal.em.json");
  fs.writeFileSync(tmp, JSON.stringify(doc));
  const s3d = fromS3d(tmp);
  fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
  eq(shape(M.twinsFromCoherence(s3d)), shape(local), "minimal: s3Dgraphy says the same groups as the reserve");
}

// (MICRO-PT141 · the generic study: rooms made twice; the real one when it is given)
const GIVEN = process.argv[2];
{
  const TEMPLU = GIVEN || studioFile().file;
  const file = JSON.parse(fs.readFileSync(TEMPLU, "utf8"));
  // a container: the page's document is its active graph
  const doc = file.graphs ? { graph: file.graphs[file.active_graph_id] } : file;
  const local = M.workTwins(doc, isUnit);
  const s3d = M.twinsFromCoherence(fromS3d(TEMPLU));
  eq(s3d.length, GIVEN ? 6 : N.rooms, `${GIVEN ? "TempluMare_v14: six" : `the study: ${N.rooms}`} rooms twice (s3Dgraphy)`);
  ok(s3d.every((g) => g.length === 2 && g[0].created < g[1].created && g[0].parents.length >= 1 && g[1].parents.length === 0),
    "…the first series, nested in its building, before; the copy outside after");
  eq(shape(s3d), shape(local), "…and the reserve says the same");
}

console.log(`check-works-twins: ${checks} checks ✓`);
