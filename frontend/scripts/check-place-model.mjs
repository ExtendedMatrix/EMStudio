// MICRO-PT113 · executable check of src/place-model.ts — the model that landed
// as a document (StratiField's series: a resource linked to the units, no RM)
// dragged into the Space, scaled, levelled, placed, given its epoch:
//   · the geometry: the similarity and the data's transform (both ways, and
//     the scene's pose through transform3d's xfToPose), the scale from two
//     points of a glb of a KNOWN wrong scale back within 0.5 %, the level from
//     three points, the pairs model → scene with their residual;
//   · the fixture with StratiField's shape (24 photographs with `taken_at`, the
//     glb produced by a D7, a document without RM, US 42 named by the edges and
//     absent, US1 present): what is placeable, the absent unit said, the epoch
//     of the shots, «current state» proposed when none covers them;
//   · the shape written (one RM, one transform, the edges and their direction),
//     placing again = the same transform updated, «back to a document» leaves
//     the document and the resource; is_metric, «not to scale»;
//   · PARITY with s3Dgraphy (../../s3Dgraphy/.venv): the same placement built by
//     `hat_as_representation_model` + `registration_transform`, the edges added
//     with the datamodel's validation on, `is_metric` / `scale_origin_of` answer
//     as the page reads them.
//
//   node scripts/check-place-model.mjs [--write-fixture]
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SRC = new URL("../src/", import.meta.url).pathname;
const b = await esbuild.build({
  stdin: { contents: `export * from "./place-model"; export { xfToPose, quatFromThreeEuler, readTransform } from "./transform3d"; export { mediaOf } from "./media";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, logLevel: "silent",
});
const M = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));

let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };
const near = (a, b, tol, what) => {
  const A = [a].flat(2), B = [b].flat(2);
  assert.ok(A.length === B.length && A.every((x, i) => Math.abs(x - B[i]) <= tol), `${what} — got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
  checks++;
};

// ── 1 · the similarity and the data's transform ─────────────────────────────
const rotZ = (a) => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
const rotX = (a) => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const mm = (A, B) => A.map((r, i) => B[0].map((_, j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
const P0 = { s: 0.37, R: mm(rotZ(0.7), rotX(0.3)), t: [12.5, -3.25, 490.1] };
const v = [1.2, -0.4, 2.5];
const w = M.applyPlacement(P0, v);
near(M.toLocal(P0, w), v, 1e-12, "toLocal undoes applyPlacement");
const xf = M.placementToXf(P0);
const back = M.xfToPlacement(xf);
near(back.R, P0.R, 1e-9, "the transform's rotation read back");
near([back.s, ...back.t], [P0.s, ...P0.t], 1e-9, "…its scale and translation");
const reread = M.readTransform(M.placementDelta({
  placeable: { resourceId: "r", name: "m", documentId: null, units: [], absentUnits: [], existingRm: null },
  rmId: "x", placement: P0, scaleOrigin: null, epochId: null, at: "2026-12-26" }).nodes[0].data);
near(M.applyPlacement(M.xfToPlacement(reread), v), w, 1e-6, "data.transform as written (degrees, pivot 0) carries a point where the placement does");
// the scene's pose (three's axes): x_three = C · (s R x_data + t), x_data = C⁻¹ x_three
{
  const pose = M.xfToPose(xf);
  const q = M.quatFromThreeEuler(pose.rotation);
  const [qw, qx, qy, qz] = q;
  const R3 = [[1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qw * qz), 2 * (qx * qz + qw * qy)],
              [2 * (qx * qy + qw * qz), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qw * qx)],
              [2 * (qx * qz - qw * qy), 2 * (qy * qz + qw * qx), 1 - 2 * (qx * qx + qy * qy)]];
  const vt = M.dataToThree(v);
  const sv = [vt[0] * pose.scale[0], vt[1] * pose.scale[1], vt[2] * pose.scale[2]];
  const wt = [0, 1, 2].map((i) => R3[i][0] * sv[0] + R3[i][1] * sv[1] + R3[i][2] * sv[2] + pose.position[i]);
  near(M.threeToData(wt), w, 1e-9, "the scene's pose draws the file's point where the placement puts it");
}

// ── 2 · the steps ───────────────────────────────────────────────────────────
// a glb of a KNOWN wrong scale: a 1.000 m stadia drawn 2.734 units long
const WRONG = 2.734;
const a = [0.1, 0.2, 0.0], bb = [0.1 + WRONG * 0.6, 0.2 + WRONG * 0.8, 0.0];
const sc = M.scaleByTwoPoints(M.IDENTITY_PLACEMENT, a, bb, 1.0);
ok(sc, "two points and the true distance: a factor");
const got = Math.hypot(...[0, 1, 2].map((i) => M.applyPlacement(sc.placement, bb)[i] - M.applyPlacement(sc.placement, a)[i]));
ok(Math.abs(got - 1.0) / 1.0 < 0.005, `the measure comes back within 0.5 % (${got.toFixed(5)} m)`);
near(sc.factor, 1 / WRONG, 1e-12, "…the factor is 1 / the wrong scale");
near(M.applyPlacement(sc.placement, a), M.applyPlacement(M.IDENTITY_PLACEMENT, a), 1e-12, "…the first point stays where it was");
eq(M.scaleByTwoPoints(M.IDENTITY_PLACEMENT, a, a, 1), null, "one point twice: no scale");
eq(M.scaleByTwoPoints(M.IDENTITY_PLACEMENT, a, bb, 0), null, "a zero distance: no scale");
near(M.rescale(M.IDENTITY_PLACEMENT, 0.25).s, 0.25, 1e-15, "a factor typed");
// level: a plane tilted 20° about x on the model → its normal goes up
{
  const tilt = rotX(20 * Math.PI / 180);
  const mv = (R, p) => [0, 1, 2].map((i) => R[i][0] * p[0] + R[i][1] * p[1] + R[i][2] * p[2]);
  const pts = [[0, 0, 0], [1, 0, 0], [0, 1, 0]].map((p) => mv(tilt, p));
  const L = M.levelByThree(M.IDENTITY_PLACEMENT, pts[0], pts[1], pts[2]);
  ok(L, "three points of a plane: levelled");
  const W = pts.map((p) => M.applyPlacement(L, p));
  near([W[0][2] - W[1][2], W[0][2] - W[2][2]], [0, 0], 1e-9, "…the three at one height after");
  const c0 = [0, 1, 2].map((i) => (pts[0][i] + pts[1][i] + pts[2][i]) / 3);
  near(M.applyPlacement(L, c0), c0, 1e-9, "…their centroid kept");
  eq(M.levelByThree(M.IDENTITY_PLACEMENT, [0, 0, 0], [1, 0, 0], [2, 0, 0]), null, "three on a line: no level");
}
// pairs: four points of the model and their coordinates in the graph
{
  const truth = { s: 0.5, R: rotZ(1.1), t: [100, 200, 30] };
  const locals = [[0, 0, 0], [4, 0, 0], [0, 3, 0], [1, 1, 2]];
  const pairs = locals.map((l, i) => ({ id: `P${i + 1}`, local: l, world: M.applyPlacement(truth, l) }));
  pairs[3].world = pairs[3].world.map((x, i) => x + (i === 0 ? 0.004 : 0));
  const f = M.fitPairs(pairs);
  ok(f && Math.abs(f.placement.s - 0.5) < 1e-3, "pairs: the similarity found (scale)");
  ok(f.rms > 0 && f.rms < 0.004, `…the residual said (${(f.rms * 1000).toFixed(2)} mm)`);
  eq(Object.keys(f.residuals), ["P1", "P2", "P3", "P4"], "…one residual per pair");
  eq(M.fitPairs(pairs.slice(0, 2)), null, "two pairs: no fit");
}
eq(["points", "factor", "unknown", null].map((x) => M.scaleOriginOf(x, false)), ["prior", "prior", "arbitrary", null], "scale_origin: a measure and a factor are prior, «not known» arbitrary, nothing said undeclared");
eq(M.scaleOriginOf("unknown", true), "control", "pairs with coordinates are control");

// ── 3 · StratiField's shape ─────────────────────────────────────────────────
const H = (s) => `sha256:${s.repeat(64).slice(0, 64)}`;
function fixture() {
  const nodes = [
    { id: "EP-now", node_type: "EpochNode", name: "Current state", data: { start_time: 1950, end_time: 2026 } },
    { id: "EP-rom", node_type: "EpochNode", name: "Roman", data: { start_time: -100, end_time: 400 } },
    { id: "US1", node_type: "US", name: "US1", description: "the unit present" },
    { id: "MODEL", node_type: "resource", name: "US 42 · photogrammetric model",
      data: { url: H("a"), checksum: H("a"), residency: "resident", media_type: "model/gltf-binary", resource_type: "3d_model", dtc_kind: "mesh",
              created_by: "stratifield", created_at: "2026-12-23T18:02:00Z", url_test: "pt113-box.glb" } },
    { id: "D7", node_type: "dtc_process", name: "OpenDroneMap reconstruction", description: "24 photographs → US 42 · photogrammetric model",
      data: { dtc_kind: "photogrammetry", mode: "local", image_count: 24 } },
    { id: "DOC", node_type: "document", name: "D.42 · series US 42", description: "the series, without RM" },
  ];
  const edges = [];
  const e = (s, t, ty) => edges.push({ id: `${s}__${ty}__${t}`, source: s, target: t, edge_type: ty });
  for (let i = 1; i <= 24; i++) {
    const id = `PH${String(i).padStart(2, "0")}`;
    nodes.push({ id, node_type: "resource", name: `IMG_${4200 + i}.jpg`,
      data: { url: H(i.toString(16)), checksum: H(i.toString(16)), residency: "resident", media_type: "image/jpeg", taken_at: "2026-12-23T10:1" + (i % 10) + ":00Z" } });
    e("D7", id, "dtc_had_input");
    e("US42", id, "has_linked_resource");   // US 42 named, absent from the graph
    if (i <= 3) e("US1", id, "has_linked_resource");
  }
  e("D7", "MODEL", "dtc_had_output");
  e("US42", "MODEL", "has_linked_resource");
  e("US1", "MODEL", "has_linked_resource");
  e("DOC", "MODEL", "has_linked_resource");
  return { nodes, edges };
}
const g = fixture();
const pv = M.placeableOf(g, "MODEL");
ok(pv.ok, "the model is placeable");
eq(pv.placeable.units, ["US1"], "…the unit of the series present: US1");
eq(pv.placeable.absentUnits, ["US42"], "…US 42 named and absent: said, not invented");
eq(pv.placeable.documentId, "DOC", "…its document");
eq(pv.placeable.existingRm, null, "…no RM yet");
eq(M.placeableOf(g, "DOC").ok && M.placeableOf(g, "DOC").placeable.resourceId, "MODEL", "from the document: the same model");
eq(M.placeableOf(g, "PH01"), { ok: false, why: "not3d" }, "a photograph is not a model");
eq(M.placeableOf(g, "US1").ok && M.placeableOf(g, "US1").placeable.resourceId, "MODEL", "from a unit of the series: its model");
const media = M.mediaOf(g, "US1");
ok(media.some((x) => x.id === "MODEL" && x.medium === "3d") && media.filter((x) => x.medium === "image").length === 3,
  "the handoff's point 1: a unit's photographs and model addressed by digest are among its media (media.ts kept them out)");
const ep = M.proposeEpoch(g, "MODEL", "DOC");
eq([ep.epochId, ep.year, ep.from, ep.covers], ["EP-now", 2026, "shots", true], "the epoch covering the shots (taken_at of the D7's inputs)");
{
  const g2 = fixture();
  for (const n of g2.nodes) if (n.id === "EP-now") n.data = { start_time: 1950, end_time: 2000 };
  const e2 = M.proposeEpoch(g2, "MODEL", "DOC");
  eq([e2.epochId, e2.covers], ["EP-now", false], "no epoch covers 2026: the newest proposed as «current state», for the person to confirm");
}

// ── 4 · the shape written ───────────────────────────────────────────────────
const placement = sc.placement;
const d = M.placementDelta({ placeable: pv.placeable, rmId: "RM-1", placement, scaleOrigin: "prior", epochId: "EP-now",
  rms: null, residuals: null, author: "E.D.", at: "2026-12-26T10:00:00Z" });
eq(d.nodes.map((n) => [n.id, n.node_type]), [["RM-1", "representation_model"], ["RM-1-registration", "registration_transform"]], "one RM, one transform");
eq(d.edges.map((x) => `${x.source} -${x.edge_type}-> ${x.target}`).sort(), [
  "DOC -has_representation_model-> RM-1",
  "MODEL -has_registration_transform-> RM-1-registration",
  "RM-1 -has_first_epoch-> EP-now",
  "RM-1 -has_linked_resource-> MODEL",
  "US1 -has_representation_model-> RM-1",
].sort(), "the edges the datamodel declares, in their direction (no edge from the absent US 42)");
eq(Object.keys(d.nodes[1].data).sort(), ["created_at", "created_by", "crs", "residuals", "rms", "rotation", "scale", "scale_origin", "translation"],
  "the transform's data: the similarity, the error bar, where the scale comes from, who and when — no new field");
eq(d.nodes[0].data.transform.angle_unit, "deg", "the RM's data.transform in the new form");
const placed = { nodes: [...g.nodes, ...d.nodes], edges: [...g.edges, ...d.edges] };
ok(M.isMetric(placed, "MODEL") && M.isMetric(placed, "RM-1"), "is_metric: a prior scale is metric (from the resource and from the RM)");
ok(!M.isMetric(g, "MODEL"), "…before the placement it is not");
eq(M.placeableOf(placed, "MODEL").placeable.existingRm, "RM-1", "placed once: the next drag goes to it, no duplicate");
const arb = M.placementDelta({ placeable: pv.placeable, rmId: "RM-1", placement, scaleOrigin: "arbitrary", epochId: "EP-now", author: "E.D.", at: "x" });
const placedArb = { nodes: [...g.nodes, ...arb.nodes], edges: [...g.edges, ...arb.edges] };
ok(!M.isMetric(placedArb, "MODEL") && M.notToScale(placedArb, "RM-1"), "«scale not known»: arbitrary, not metric, «not to scale»");
ok(!M.notToScale(placed, "RM-1"), "…a prior scale is not labelled");
eq(arb.nodes[1].id, d.nodes[1].id, "placing again: the same transform (its id derived from the RM's), updated");
const un = M.unplaceIds(placed, "RM-1");
eq(un.nodes, ["RM-1", "RM-1-registration"], "«back to a document»: RM and transform go");
ok(!un.nodes.includes("DOC") && !un.nodes.includes("MODEL"), "…the document and the resource stay");
eq(un.edges.length, 5, "…with their five edges");
const rb = M.placedOf(placed, "RM-1");
eq([rb.scaleOrigin, rb.by, rb.at], ["prior", "E.D.", "2026-12-26T10:00:00Z"], "the placement read back: scale origin, who, when");
near(rb.placement.s, placement.s, 1e-9, "…and its scale");

if (process.argv.includes("--write-fixture")) {
  const out = path.join(SRC, "../testdata/PT113-stratifield.em.json");
  fs.writeFileSync(out, JSON.stringify({ schema_version: 3, graph: { id: "pt113", name: "PT113 · StratiField series", ...g } }, null, 1));
  console.log(`  fixture written: ${out}`);
}

// ── 5 · PARITY with s3Dgraphy ───────────────────────────────────────────────
const S3D = path.resolve(SRC, "../../../s3Dgraphy");
const PY = path.join(S3D, ".venv/bin/python");
if (fs.existsSync(PY) && fs.existsSync(path.join(S3D, "src/s3dgraphy/photogrammetry/delta.py"))) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pt113-"));
  fs.writeFileSync(path.join(tmp, "page.json"), JSON.stringify({ delta: d, arb: arb.nodes[1] }));
  fs.writeFileSync(path.join(tmp, "make.py"), `
import json, sys
from s3dgraphy import Graph, api
from s3dgraphy.nodes.epoch_node import EpochNode
from s3dgraphy.nodes.resource_node import ResourceNode
from s3dgraphy.nodes.document_node import DocumentNode
from s3dgraphy.nodes.stratigraphic_node import StratigraphicUnit
from s3dgraphy.photogrammetry import is_metric, scale_origin_of
page = json.load(open(sys.argv[1] + "/page.json"))
d = page["delta"]
rgt = [n for n in d["nodes"] if n["node_type"] == "registration_transform"][0]
def build(rgt_data):
    g = Graph("pt113")
    g.add_node(EpochNode("EP-now", "Current state", 1950, 2026))
    g.add_node(ResourceNode("MODEL", "US 42 · photogrammetric model", url="sha256:" + "a" * 64))
    g.add_node(DocumentNode("DOC", "D.42 · series US 42"))
    g.add_node(StratigraphicUnit("US1", "US1"))
    r = api.hat_as_representation_model(g, "MODEL", rm_id="RM-1", epochs=["EP-now"])
    t = api.registration_transform("RM-1-registration", rotation=rgt_data["rotation"], translation=rgt_data["translation"],
        scale=rgt_data["scale"], rms=rgt_data["rms"], residuals=rgt_data["residuals"], scale_origin=rgt_data.get("scale_origin"))
    g.add_node(t)
    # the edges the page adds beyond the hat, with the datamodel's validation on
    g.add_edge("MODEL__has_registration_transform__RM-1-registration", "MODEL", "RM-1-registration", "has_registration_transform")
    g.add_edge("DOC__has_representation_model__RM-1", "DOC", "RM-1", "has_representation_model")
    g.add_edge("US1__has_representation_model__RM-1", "US1", "RM-1", "has_representation_model")
    return g, r, t
g, r, t = build(rgt["data"])
ga, _, _ = build(page["arb"]["data"])
rm = g.find_node_by_id("RM-1")
out = {
  "rm_type": rm.node_type,
  "edges": sorted(f"{e.edge_source} -{e.edge_type}-> {e.edge_target}" for e in g.edges),
  "rgt_type": t.node_type,
  "rgt_keys": sorted(t.to_dict()["data"].keys()),
  "metric": is_metric(g, "MODEL"), "origin": scale_origin_of(g, "RM-1-registration"),
  "metric_arb": is_metric(ga, "MODEL"),
}
json.dump(out, open(sys.argv[1] + "/py.json", "w"))
`);
  execFileSync(PY, [path.join(tmp, "make.py"), tmp], { env: { ...process.env, PYTHONPATH: path.join(S3D, "src") }, stdio: ["ignore", "ignore", "inherit"] });
  const py = JSON.parse(fs.readFileSync(path.join(tmp, "py.json"), "utf8"));
  eq(d.nodes[0].node_type, py.rm_type, "PARITY · the RM's type is hat_as_representation_model's");
  eq(d.nodes[1].node_type, py.rgt_type, "PARITY · the transform's type is registration_transform's");
  eq(d.edges.map((x) => `${x.source} -${x.edge_type}-> ${x.target}`).sort(), py.edges, "PARITY · the same edges (the hat's two, then three validated by the datamodel)");
  const pageKeys = Object.keys(d.nodes[1].data).filter((k) => !["created_by", "created_at"].includes(k)).sort();
  eq(pageKeys, py.rgt_keys, "PARITY · the transform's data has registration_transform's keys (plus who and when, as the photogrammetry's delta)");
  eq([M.isMetric(placed, "MODEL"), "prior"], [py.metric, py.origin], "PARITY · is_metric and scale_origin_of answer as the page reads them");
  eq(M.isMetric(placedArb, "MODEL"), py.metric_arb, "PARITY · an arbitrary scale is not metric there either");
} else console.log("– parity with s3Dgraphy: no ../../s3Dgraphy/.venv: skipped");

console.log(`place-model: ${checks} checks passed`);
