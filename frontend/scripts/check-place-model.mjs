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
//     placing again = a NEW transform (MICRO-PT116: the history, the last in
//     force, «Go back to this one»), «back to a document» leaves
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
const b4 = await esbuild.build({ stdin: { contents: `export { placementOriginsOf, isPlaced } from "./gcp-desk";`, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
const bI = await esbuild.build({ stdin: { contents: `export { tAll, tLang } from "./i18n";`, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", define: { __EM_LAB__: "false" } });
const I = await import("data:text/javascript;base64," + Buffer.from(bI.outputFiles[0].text).toString("base64"));
const G4 = await import("data:text/javascript;base64," + Buffer.from(b4.outputFiles[0].text).toString("base64"));

let checks = 0;
// MICRO-PT132 · a declaration with only the scale said (the shape of the placements by hand before PT132)
const D = (so) => ({ scale: { origin: so ?? null }, levelling: { origin: null }, orientation: { origin: null }, position: { origin: null } });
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
  rmId: "x", placement: P0, decl: D(null), epochId: null, at: "2026-12-26" }).nodes[0].data);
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
  // MICRO-PT116 · «current state»: created from the date, never the newest proposed
  const names = I.tAll("pm.currentStateName");
  const g2 = fixture();
  for (const n of g2.nodes) if (n.id === "EP-now") { n.data = { start_time: 1950, end_time: 2000 }; n.name = "Modern"; }
  const e2 = M.proposeEpoch(g2, "MODEL", "DOC", names);
  eq([e2.epochId, e2.covers, e2.create, e2.current], [null, false, { year: 2026 }, false], "no epoch covers 2026: «current state» to CREATE from the date of the shots, not the newest");
  eq(M.currentStateEpoch(2026, I.tLang("it", "pm.currentStateName")), { name: "Stato attuale", start: 2026, end: 2026 }, "…named in the graph's language (it), its span the year of the acquisition");
  eq(I.tLang("en-GB", "pm.currentStateName"), "Current state", "…(en)");
  const g3 = fixture();
  for (const n of g3.nodes) if (n.id === "EP-now") { n.data = { start_time: 1950, end_time: 2000 }; n.name = "stato attuale"; }
  const e3 = M.proposeEpoch(g3, "MODEL", "DOC", names);
  eq([e3.epochId, e3.create, e3.current], ["EP-now", null, true], "a «current state» already in the graph (any language, any case) is the one: never a second");
  const g4 = fixture();
  for (const n of g4.nodes) if (n.id === "EP-now") { n.data = { start_time: 1950, end_time: 2000 }; n.name = "Modern"; }
  for (const n of g4.nodes) if (n.data?.taken_at) delete n.data.taken_at;
  for (const n of g4.nodes) if (n.data?.created_at) delete n.data.created_at;
  const e4 = M.proposeEpoch(g4, "MODEL", "DOC", names);
  eq([e4.epochId, e4.year, e4.create], [null, null, null], "the date not known: nothing proposed, nothing to create");
}

// ── 4 · the shape written ───────────────────────────────────────────────────
const placement = sc.placement;
const d = M.placementDelta({ placeable: pv.placeable, rmId: "RM-1", placement, decl: D("prior"), epochId: "EP-now",
  rms: null, residuals: null, author: "E.D.", at: "2026-12-26T10:00:00Z", registrationId: "RM-1-registration-1" });
eq(d.nodes.map((n) => [n.id, n.node_type]), [["RM-1", "representation_model"], ["RM-1-registration-1", "registration_transform"]], "one RM, one transform (its id the RM's, numbered: MICRO-PT116)");
eq(d.edges.map((x) => `${x.source} -${x.edge_type}-> ${x.target}`).sort(), [
  "DOC -has_representation_model-> RM-1",
  "MODEL -has_registration_transform-> RM-1-registration-1",
  "EP-now -has_representation_model-> RM-1",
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
const arb = M.placementDelta({ placeable: pv.placeable, rmId: "RM-1", placement, decl: D("arbitrary"), epochId: "EP-now", author: "E.D.", at: "x", registrationId: "RM-1-registration-1" });
const placedArb = { nodes: [...g.nodes, ...arb.nodes], edges: [...g.edges, ...arb.edges] };
ok(!M.isMetric(placedArb, "MODEL") && M.notToScale(placedArb, "RM-1"), "«scale not known»: arbitrary, not metric, «not to scale»");
ok(!M.notToScale(placed, "RM-1"), "…a prior scale is not labelled");
const un = M.unplaceIds(placed, "RM-1");
eq(un.nodes, ["RM-1", "RM-1-registration-1"], "«back to a document»: RM and transform go");
ok(!un.nodes.includes("DOC") && !un.nodes.includes("MODEL"), "…the document and the resource stay");
eq(un.edges.length, 5, "…with their five edges");
const rb = M.placedOf(placed, "RM-1");
eq([rb.scaleOrigin, rb.by, rb.at], ["prior", "E.D.", "2026-12-26T10:00:00Z"], "the placement read back: scale origin, who, when");
near(rb.placement.s, placement.s, 1e-9, "…and its scale");
// MICRO-PT116 · placing again keeps the history: a NEW transform each time, the last in force
eq(M.nextRegistrationIdOf(placed, "RM-1"), "RM-1-registration-2", "placing again: a NEW transform, the next number");
const again = M.placementDelta({ placeable: pv.placeable, rmId: "RM-1", placement, decl: D("arbitrary"), epochId: "EP-now",
  author: "E.D.", at: "2026-12-27T09:00:00Z", registrationId: M.nextRegistrationIdOf(placed, "RM-1") });
const twice = { nodes: [...placed.nodes, again.nodes[1]], edges: [...placed.edges, ...again.edges.filter((e) => e.edge_type === "has_registration_transform")] };
eq(M.registrationsOf(twice, "RM-1").map((r) => [r.id, r.byHand, r.current]), [["RM-1-registration-1", true, false], ["RM-1-registration-2", true, true]],
  "…the earlier one stays as provenance, the last added is in force");
eq(M.placedOf(twice, "RM-1").current, "RM-1-registration-2", "…placedOf reads the one in force");
eq(M.placedOf(twice, "RM-1").scaleOrigin, "arbitrary", "…its scale origin");
// MICRO-PT120 · s3Dgraphy 1.6.0.dev240: only the placement in force counts — the earlier prior lends nothing
ok(!M.isMetric(twice, "RM-1") && M.notToScale(twice, "RM-1"), "is_metric reads only the placement in force: placed again with «scale not known», not metric, «not to scale»");
// MICRO «scala non nota» (E.D., 25 Dec 2026, 13:37 / 14:41, over PT120) · «Place again» inherits nothing:
// the scale skipped is a scale not known — no origin, not metric
// MICRO-PT132 · the scale's origin is the declaration's (place-model `Declaration`): placementScaleOrigin is gone
ok(!("placementScaleOrigin" in M), "placementScaleOrigin is gone: each component says its own origin");
ok(!("inheritedScaleOrigin" in M), "…nothing inherited from the placement in force (inheritedScaleOrigin is gone)");
const unknownAgain = M.placementDelta({ placeable: pv.placeable, rmId: "RM-1", placement, decl: D(null),
  epochId: "EP-now", author: "E.D.", at: "2026-12-27T09:00:00Z", registrationId: M.nextRegistrationIdOf(placed, "RM-1") });
const unknownG = { nodes: [...placed.nodes, unknownAgain.nodes[1]], edges: [...placed.edges, ...unknownAgain.edges.filter((e) => e.edge_type === "has_registration_transform")] };
ok(!("scale_origin" in unknownAgain.nodes[1].data), "scale not known after «Place again»: no scale_origin written, even over a measured one in force");
ok(!M.isMetric(unknownG, "RM-1") && !M.isMetric(unknownG, "MODEL"), "…the model is no longer metric (the prior before lends nothing)");
eq(M.placedOf(unknownG, "RM-1").scaleOrigin, null, "…the placement in force says no scale (scale not declared)");
// a placement by hand writes only what the person knows: levelling, orientation, position stay without origin
eq(["levelling_origin", "orientation_origin", "position_origin"].filter((k) => k in unknownAgain.nodes[1].data || k in d.nodes[1].data), [],
   "by hand: the components not declared stay without origin («I don't know»), none filled for convenience");
eq(G4.placementOriginsOf(unknownG, unknownAgain.nodes[1].id), { scale: null, levelling: null, orientation: null, position: null },
   "…read back as s3Dgraphy reads them: four unknowns");
// the legacy id (PT113, no number) is one of this gesture's
const legacy = JSON.parse(JSON.stringify(placed));
for (const n of legacy.nodes) if (n.id === "RM-1-registration-1") n.id = "RM-1-registration";
for (const e of legacy.edges) if (e.target === "RM-1-registration-1") e.target = "RM-1-registration";
ok(M.isByHand("RM-1", "RM-1-registration") && M.byHandNumber("RM-1", "RM-1-registration") === 0, "the id of before (no number) is still a placement by hand");
eq(M.nextRegistrationIdOf(legacy, "RM-1"), "RM-1-registration-1", "…the next after it is number 1");
ok(!M.isByHand("RM-1", "RM-1-registrationX") && !M.isByHand("RM-1", "RM-10-registration") && !M.isByHand("R.1", "RX1-registration"), "…and nothing else is (the RM's id read literally)");
eq(M.registrationsOf(legacy, "RM-1").map((r) => r.byHand), [true], "an RM placed with the id of before stays valid");
// a placement of StratiField and one by control points: in the history, never touched
const withOthers = JSON.parse(JSON.stringify(twice));
withOthers.nodes.push({ id: "SF-REG", node_type: "registration_transform", name: "landing", data: { rotation: [[1,0,0],[0,1,0],[0,0,1]], translation: [1, 2, 3], scale: 1, crs: null, created_at: "2026-12-20T08:00:00Z" } });
withOthers.nodes.push({ id: "GCP-REG", node_type: "registration_transform", name: "gcp", data: { rotation: [[1,0,0],[0,1,0],[0,0,1]], translation: [500010, 4600020, 30], scale: 1.37, crs: "EPSG:32633", rms: 0.0021, scale_origin: "control", levelling_origin: "control", orientation_origin: "control", position_origin: "control", created_at: "2026-12-27T12:00:00Z" } });
withOthers.nodes.push({ id: "GSET", node_type: "gcp_set", name: "set", data: { points: [] } });
withOthers.edges.splice(0, 0, { id: "e-sf", source: "MODEL", target: "SF-REG", edge_type: "has_registration_transform" });
withOthers.edges.push({ id: "e-g", source: "MODEL", target: "GCP-REG", edge_type: "has_registration_transform" }, { id: "e-gs", source: "GCP-REG", target: "GSET", edge_type: "has_gcp_set" });
eq(M.registrationsOf(withOthers, "RM-1").map((r) => [r.id, r.byHand, r.gcp, r.current]),
  [["SF-REG", false, false, false], ["RM-1-registration-1", true, false, false], ["RM-1-registration-2", true, false, false], ["GCP-REG", false, true, true]],
  "StratiField's and the control points' placements are in the same history, in the order added");
// MICRO-PT120 · the one in force is read as s3Dgraphy reads it: the latest stamp, then the order of the file
const stamps = JSON.parse(JSON.stringify(withOthers));
stamps.nodes.find((n) => n.id === "GCP-REG").data.created_at = "2026-12-26T08:00:00Z";
eq(M.currentRegistrationOf(stamps, "RM-1"), "RM-1-registration-2", "in force: the latest birth stamp, not the last edge of the file");
ok(!M.isMetric(stamps, "MODEL") && M.isMetric(withOthers, "MODEL"), "…is_metric follows it (the control points older than the arbitrary one lend nothing)");
const unst = JSON.parse(JSON.stringify(withOthers));
delete unst.nodes.find((n) => n.id === "GCP-REG").data.created_at;
eq(M.currentRegistrationOf(unst, "RM-1"), "RM-1-registration-2", "…a stamped transform beats an unstamped one, even added after it");
const same = JSON.parse(JSON.stringify(withOthers));
same.nodes.find((n) => n.id === "GCP-REG").data.created_at = "2026-12-27T09:00:00Z";
eq(M.currentRegistrationOf(same, "RM-1"), "GCP-REG", "…equal stamps: the order of the file, the later winning");
const naive = JSON.parse(JSON.stringify(withOthers));
naive.nodes.find((n) => n.id === "GCP-REG").data.created_at = "2026-12-27T09:30:00";
eq(M.currentRegistrationOf(naive, "RM-1"), "GCP-REG", "…a stamp without a zone is read as UTC (s3Dgraphy's _birth_stamp)");
eq(G4.isPlaced(withOthers, "MODEL") && !G4.isPlaced(stamps, "MODEL"), true, "is_placed reads only the placement in force too");
const un2 = M.unplaceIds(withOthers, "RM-1");
eq(un2.nodes.sort(), ["RM-1", "RM-1-registration-1", "RM-1-registration-2"], "«back to a document»: the RM and ONLY the transforms written by hand");
ok(!un2.edges.includes("e-sf") && !un2.edges.includes("e-g") && !un2.edges.includes("e-gs"), "…StratiField's and the control points' stay, with their edges");
// «Go back to this one»
const gb = M.goBackDelta(withOthers, "RM-1", "RM-1-registration-1", { author: "E.D.", at: "2026-12-28T10:00:00Z" });
eq(gb.node.id, "RM-1-registration-3", "«Go back to this one»: a NEW transform, the next number");
eq(Object.fromEntries(Object.entries(gb.node.data).filter(([k]) => !["created_at", "created_by"].includes(k))),
   Object.fromEntries(Object.entries(withOthers.nodes.find((n) => n.id === "RM-1-registration-1").data).filter(([k]) => !["created_at", "created_by"].includes(k))),
   "…equal to that one (who and when are of now)");
eq(gb.edges.map((e) => `${e.source} -${e.edge_type}-> ${e.target}`), ["MODEL -has_registration_transform-> RM-1-registration-3"], "…added last on the resource");
near(M.applyPlacement(M.xfToPlacement(M.readTransform({ transform: gb.transform })), v), M.applyPlacement(placement, v), 1e-6, "…the RM drawn by it");
const back3 = { nodes: [...withOthers.nodes, gb.node], edges: [...withOthers.edges, ...gb.edges] };
eq(M.registrationsOf(back3, "RM-1").at(-1).id, "RM-1-registration-3", "…and in force");
const gbG = M.goBackDelta(back3, "RM-1", "GCP-REG", { at: "x", frame: { crs: "EPSG:32633", shift: [500000, 4600000, 0] } });
eq(gbG.edges.map((e) => `${e.source} -${e.edge_type}-> ${e.target}`), ["MODEL -has_registration_transform-> RM-1-registration-4", "RM-1-registration-4 -has_gcp_set-> GSET"],
  "going back to a placement by control points follows its control set (the four components stay true)");
near(M.xfToPlacement(M.readTransform({ transform: gbG.transform })).t, [10, 20, 30], 1e-6, "…drawn minus the study's shift, as the desk draws it");

// ── 6 · MICRO-PT132 · the four components, the judge, the incomplete placement ──
const A = await (async () => {
  const bA = await esbuild.build({ stdin: { contents: `export * from "./space-admission";`, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
  return import("data:text/javascript;base64," + Buffer.from(bA.outputFiles[0].text).toString("base64"));
})();
const geoG = (g0) => ({ nodes: [...g0.nodes, { id: "geo_g", node_type: "geo_position", data: { epsg: 32633, shift_x: 2355500, shift_y: 4617500, shift_z: 0 } }], edges: g0.edges });
const DL = { scale: { origin: "prior", sensor: "measured_distance", how: "two points on the model, 1.000 m apart" },
  levelling: { origin: "prior", how: "three points of a horizontal plane on the model" },
  orientation: { origin: "arbitrary" }, position: { origin: "arbitrary" } };
const DG = { ...DL, orientation: { origin: "prior", rests: "model", on: "RM-OLD" }, position: { origin: "prior", rests: "known", how: "the stake P3 of the grid" } };
{
  const gl = fixture(), gg = geoG(fixture());
  eq(A.studySystem(gl).system, "local", "a study with no CRS: a local system");
  eq(A.studySystem(gg).system, "georeferenced", "…with EPSG:32633 declared: georeferenced");
  const adm = (gx, decl) => A.spaceAdmission(gx, { transform: { origins: M.originsOfDecl(decl) } });
  eq([adm(gl, DL).verdict, adm(gl, DL).placement], ["admitted", "local"], "local study: scale and levelling measured, position and orientation declared arbitrary → admitted, in a local system");
  eq(adm(gg, DL).verdict, "refused", "…the same in a georeferenced study → refused");
  eq(adm(gg, DL).missing.map((m) => [m.component, m.origin]), [["orientation", "arbitrary"], ["position", "arbitrary"]], "…naming the components and their origin");
  eq([adm(gg, DG).verdict, adm(gg, DG).placement], ["admitted", "placed"], "georeferenced: four measured (position and orientation by hand, saying what they rest on) → placed");
  eq(adm(gl, D(null)).missing.map((m) => m.component), ["scale", "levelling", "orientation", "position"], "«scale not known» and nothing else said: refused, the four named");
  eq(adm(gl, { ...DL, position: { origin: null } }).missing.map((m) => m.component), ["position"], "local: «I don't know» is not a local frame");
  ok(!M.declaredEnough({ origin: "prior", rests: "model" }) && M.declaredEnough({ origin: "prior", rests: "model", on: "X" })
    && !M.declaredEnough({ origin: "prior", rests: "known", how: " " }) && M.declaredEnough({ origin: "prior", rests: "known", how: "the stake" })
    && M.declaredEnough({ origin: "prior", sensor: "measured_distance" }) && M.declaredEnough({ origin: "arbitrary" }) && M.declaredEnough({ origin: null }),
    "a measure by hand says what it rests on (which model, or how): otherwise it is not one");
  const words = M.placementWords(DG, (id) => (id === "RM-OLD" ? "US 41 · model" : id));
  ok(words.includes("matches US 41 · model [RM-OLD]") && words.includes("«the stake P3 of the grid»") && words.includes("scale: prior (measured_distance)"),
    "the person's words go into the description of the placement");
  // the incomplete placement: NO RM, the work kept on the model
  const inc = M.incompleteDelta({ placeable: pv.placeable, placement, decl: { ...D("prior"), scale: { origin: "prior", sensor: "measured_distance" } }, author: "E.D.", at: "2026-12-27T10:00:00Z" });
  eq(inc.nodes.map((n) => n.node_type), ["registration_transform"], "refused: no RM — one transform, the work kept");
  eq(inc.edges.map((x) => `${x.source} -${x.edge_type}-> ${x.target}`), [`MODEL -has_registration_transform-> ${inc.nodes[0].id}`], "…on the model, which stays a document");
  const gi = { nodes: [...gg.nodes, ...inc.nodes], edges: [...gg.edges, ...inc.edges] };
  eq(M.placeableOf(gi, "DOC").placeable.existingRm, null, "…no RM in the graph");
  eq(A.spaceAdmission(gi, { modelId: "MODEL" }).verdict, "refused", "…the judge reads it in force on the model: refused (to be taken up)");
  const bf = M.placementBefore(gi, "MODEL");
  eq([bf.id, bf.origins.scale, bf.origins.position, bf.declared.scale.sensor], [inc.nodes[0].id, "prior", null, "measured_distance"], "«before it was…»: the placement in force, to SHOW");
  ok(Object.values(M.undeclared()).every((x) => x.origin === null), "a new gesture starts from «I don't know» on the four: nothing taken from before");
  // the RM unsaid (no registration, the models placed in Blender): not judged, shown as today
  const blender = { nodes: [...gg.nodes, { id: "RMB", node_type: "representation_model", data: { transform: {} } }], edges: [...gg.edges, { source: "RMB", target: "MODEL", edge_type: "has_linked_resource" }] };
  eq(A.spaceAdmission(blender, { modelId: "RMB" }).verdict, "unsaid", "an RM with no registration transform: unsaid, drawn as today");
  // an RM placed again without declaring all: refused, kept in the graph
  const full = M.placementDelta({ placeable: pv.placeable, rmId: M.rmIdFor("MODEL"), placement, decl: DG, epochId: "EP-now", author: "E.D.", at: "2026-12-27T10:00:00Z" });
  const gf = { nodes: [...gg.nodes, ...full.nodes], edges: [...gg.edges, ...full.edges] };
  eq(A.spaceAdmission(gf, { modelId: M.rmIdFor("MODEL") }).verdict, "admitted", "placed with the four measured: admitted");
  const again2 = M.incompleteDelta({ placeable: pv.placeable, placement, decl: { ...DG, scale: { origin: null } }, author: "E.D.", at: "2026-12-27T11:00:00Z" });
  const ga2 = { nodes: [...gf.nodes, ...again2.nodes], edges: [...gf.edges, ...again2.edges] };
  eq(A.spaceAdmission(ga2, { modelId: M.rmIdFor("MODEL") }).verdict, "refused", "placed again without the scale: refused (out of the view)…");
  ok(ga2.nodes.some((n) => n.id === M.rmIdFor("MODEL")) && ga2.edges.filter((e) => e.target === M.rmIdFor("MODEL") || e.source === M.rmIdFor("MODEL")).length === full.edges.filter((e) => e.target === M.rmIdFor("MODEL") || e.source === M.rmIdFor("MODEL")).length,
    "…the RM and its links stay in the graph");
  eq(M.registrationsOf(ga2, M.rmIdFor("MODEL")).length, 2, "…and its history");
  const un3 = M.unplaceIds(ga2, M.rmIdFor("MODEL"));
  eq(un3.nodes.sort(), [M.rmIdFor("MODEL"), full.nodes[1].id, again2.nodes[0].id].sort(), "«back to a document»: the RM and the transforms of this gesture (their id is their numbers and origins)");
  ok(full.nodes[1].data.scale_sensor === "measured_distance" && full.nodes[1].data.position_origin === "prior" && !("position_sensor" in full.nodes[1].data),
    "the transform carries the four origins and the sensor of a prior that has one");
  globalThis.__pt132 = { gg, DG, full };
}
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
  fs.writeFileSync(path.join(tmp, "page.json"), JSON.stringify({ delta: d, arb: arb.nodes[1], history: back3, twice, stamps, unst, same, naive, unknown: unknownG }));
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
RID = rgt["id"]
def build(rgt_data):
    g = Graph("pt113")
    g.add_node(EpochNode("EP-now", "Current state", 1950, 2026))
    g.add_node(ResourceNode("MODEL", "US 42 · photogrammetric model", url="sha256:" + "a" * 64))
    g.add_node(DocumentNode("DOC", "D.42 · series US 42"))
    g.add_node(StratigraphicUnit("US1", "US1"))
    r = api.hat_as_representation_model(g, "MODEL", rm_id="RM-1")
    t = api.registration_transform(RID, rotation=rgt_data["rotation"], translation=rgt_data["translation"],
        scale=rgt_data["scale"], rms=rgt_data["rms"], residuals=rgt_data["residuals"], scale_origin=rgt_data.get("scale_origin"))
    g.add_node(t)
    # the edges the page adds beyond the hat, with the datamodel's validation on
    g.add_edge("MODEL__has_registration_transform__" + RID, "MODEL", RID, "has_registration_transform")
    g.add_edge("DOC__has_representation_model__RM-1", "DOC", "RM-1", "has_representation_model")
    g.add_edge("US1__has_representation_model__RM-1", "US1", "RM-1", "has_representation_model")
    # MICRO-PT132 · the epoch as promote_model_to_rm writes it (the canonical edge), validated
    g.add_edge("EP-now__has_representation_model__RM-1", "EP-now", "RM-1", "has_representation_model")
    return g, r, t
g, r, t = build(rgt["data"])
ga, _, _ = build(page["arb"]["data"])
rm = g.find_node_by_id("RM-1")
out = {
  "rm_type": rm.node_type,
  "edges": sorted(f"{e.edge_source} -{e.edge_type}-> {e.edge_target}" for e in g.edges),
  "rgt_type": t.node_type,
  "rgt_keys": sorted(t.to_dict()["data"].keys()),
  "metric": is_metric(g, "MODEL"), "origin": scale_origin_of(g, RID),
  "metric_arb": is_metric(ga, "MODEL"),
}
# MICRO-PT116 · the history as the page writes it: registration_of takes the last added
from s3dgraphy.geometry.registration import registration_of
from s3dgraphy.photogrammetry import placement_origins_of
h = page["history"]
class HE:
    def __init__(s, e): s.edge_type, s.edge_source, s.edge_target = e["edge_type"], e["source"], e["target"]
class HN:
    def __init__(s, n): s.node_id, s.node_type, s.data, s.name = n["id"], n["node_type"], n.get("data") or {}, n.get("name")
class HG:
    def __init__(s, g): s.nodes = [HN(n) for n in g["nodes"]]; s.edges = [HE(e) for e in g["edges"]]
    def find_node_by_id(s, i): return next((n for n in s.nodes if n.node_id == i), None)
hg = HG(h)
t_, where = registration_of(hg, "MODEL")
out["reg_of"] = [getattr(t_, "node_id", None), where]
out["metric_hist"] = is_metric(hg, "MODEL")
out["origins_gcp"] = placement_origins_of(hg, "GCP-REG")
out["origins_last"] = placement_origins_of(hg, "RM-1-registration-3")
# MICRO-PT120 · s3Dgraphy 1.6.0.dev240: the placement in force (stamp, then file), is_metric / is_placed on it alone
from s3dgraphy.geometry.registration import registration_in_force
from s3dgraphy.photogrammetry import is_placed
for k in ("twice", "stamps", "unst", "same", "naive", "unknown"):
    out.setdefault("origins_inforce", {})
    gk = HG(page[k])
    out["inforce_" + k] = getattr(registration_in_force(gk, "MODEL"), "node_id", None)
    out["metric_" + k] = is_metric(gk, "MODEL")
    out["placed_" + k] = is_placed(gk, "MODEL")
    _t = registration_in_force(gk, "MODEL")
    out["origins_inforce"][k] = placement_origins_of(gk, _t.node_id) if _t is not None else None
json.dump(out, open(sys.argv[1] + "/py.json", "w"))
`);
  execFileSync(PY, [path.join(tmp, "make.py"), tmp], { env: { ...process.env, PYTHONPATH: path.join(S3D, "src") }, stdio: ["ignore", "ignore", "inherit"] });
  const py = JSON.parse(fs.readFileSync(path.join(tmp, "py.json"), "utf8"));
  eq(d.nodes[0].node_type, py.rm_type, "PARITY · the RM's type is hat_as_representation_model's");
  eq(d.nodes[1].node_type, py.rgt_type, "PARITY · the transform's type is registration_transform's");
  eq(d.edges.map((x) => `${x.source} -${x.edge_type}-> ${x.target}`).sort(), py.edges, "PARITY · the same edges (the hat's one, then four validated by the datamodel — the epoch as promote_model_to_rm writes it)");
  const pageKeys = Object.keys(d.nodes[1].data).filter((k) => !["created_by", "created_at"].includes(k)).sort();
  eq(pageKeys, py.rgt_keys, "PARITY · the transform's data has registration_transform's keys (plus who and when, as the photogrammetry's delta)");
  eq([M.isMetric(placed, "MODEL"), "prior"], [py.metric, py.origin], "PARITY · is_metric and scale_origin_of answer as the page reads them");
  eq(M.isMetric(placedArb, "MODEL"), py.metric_arb, "PARITY · an arbitrary scale is not metric there either");
  eq([M.registrationsOf(back3, "RM-1").at(-1).id, "MODEL"], py.reg_of, "PARITY · registration_of takes the last added, as the page's history says it is in force");
  eq(M.isMetric(back3, "MODEL"), py.metric_hist, "PARITY · is_metric on the history: the placement gone back to, in force");
  // MICRO-PT120 · the placement in force and what it says, as s3Dgraphy 1.6.0.dev240 reads it
  const cases = { twice, stamps, unst, same, naive, unknown: unknownG };
  for (const [k, gk] of Object.entries(cases)) {
    const res = M.registrationsOf(gk, "RM-1").find((r) => r.current)?.id ?? null;
    eq([res, M.isMetric(gk, "MODEL"), G4.isPlaced(gk, "MODEL")], [py["inforce_" + k], py["metric_" + k], py["placed_" + k]],
      `PARITY · ${k}: the placement in force (${res}), is_metric, is_placed`);
  }
  eq([M.isMetric(unknownG, "MODEL"), G4.placementOriginsOf(unknownG, unknownAgain.nodes[1].id)], [false, py.origins_inforce.unknown],
    "PARITY · scale not known after «Place again»: not metric there either, its four components read as unknowns");
  eq(G4.placementOriginsOf(back3, "GCP-REG"), py.origins_gcp, "PARITY · the four components of the control points' placement, untouched");
  eq(G4.placementOriginsOf(back3, "RM-1-registration-3"), py.origins_last, "PARITY · the four components of the placement gone back to");

  // MICRO-PT132 point 7 · the RM's id is rm_id_for, the transform's id promote_model_to_rm's: the node and the page converge
  {
    const { gg, DG, full } = globalThis.__pt132;
    fs.writeFileSync(path.join(tmp, "pt132.json"), JSON.stringify({ graph: gg, decl: DG, page: full,
      rot: full.nodes[1].data.rotation, tr: full.nodes[1].data.translation, sc: full.nodes[1].data.scale }));
    fs.writeFileSync(path.join(tmp, "pt132.py"), `
import json, sys
from s3dgraphy import api
from s3dgraphy.photogrammetry.delta import rm_id_for
x = json.load(open(sys.argv[1] + "/pt132.json"))
doc = {"header": {"format": "em.json", "version": "1.0"}, "graphs": {"g": {"graph_id": "g", "name": "g", "nodes": x["graph"]["nodes"], "edges": x["graph"]["edges"]}}}
g, _warn = api.load_emjson(doc)
d = x["decl"]
t = api.registration_transform("tmp", rotation=x["rot"], translation=x["tr"], scale=x["sc"],
    scale_origin=d["scale"]["origin"], levelling_origin=d["levelling"]["origin"], orientation_origin=d["orientation"]["origin"],
    position_origin=d["position"]["origin"], sensors={"scale": "measured_distance"})
r = api.promote_model_to_rm(g, transform=t, document_id="DOC", model_id="MODEL", author="E.D.", at="2026-12-27T10:00:00Z", epoch="EP-now")
json.dump({"ok": r["ok"], "msg": r["message"], "rm": r.get("rm_id"), "rm_for": rm_id_for("MODEL"), "t": r.get("transform_id"),
  "edges": sorted(f"{e['source']} -{e['edge_type']}-> {e['target']}" for e in (r.get("delta") or {}).get("edges", [])),
  "verdict": (r.get("admission") or {}).get("verdict")}, open(sys.argv[1] + "/pt132.out.json", "w"))
`);
    execFileSync(PY, [path.join(tmp, "pt132.py"), tmp], { env: { ...process.env, PYTHONPATH: path.join(S3D, "src") }, stdio: ["ignore", "ignore", "inherit"] });
    const o = JSON.parse(fs.readFileSync(path.join(tmp, "pt132.out.json"), "utf8"));
    ok(o.ok, `PARITY · promote_model_to_rm admits the same placement (${o.msg})`);
    eq(M.rmIdFor("MODEL"), o.rm_for, "PARITY · rmIdFor = s3Dgraphy rm_id_for");
    eq(full.nodes[0].id, o.rm, "PARITY · the RM the page writes is the one promote_model_to_rm writes");
    eq(full.nodes[1].id, o.t, "PARITY · the transform's id is promote_model_to_rm's (numbers, origins, sensors): written twice, one node");
    const mine = full.edges.map((x) => `${x.source} -${x.edge_type}-> ${x.target}`).sort();
    eq(o.edges.filter((e) => !mine.includes(e)), [], "PARITY · every edge promote_model_to_rm writes, the page writes too");
    globalThis.__pt132.extra = mine.filter((e) => !o.edges.includes(e));
  }
} else console.log("– parity with s3Dgraphy: no ../../s3Dgraphy/.venv: skipped");

if (globalThis.__pt132?.extra?.length) console.log(`  the page writes beyond promote_model_to_rm: ${globalThis.__pt132.extra.join(" · ")}`);
console.log(`place-model: ${checks} checks passed`);
