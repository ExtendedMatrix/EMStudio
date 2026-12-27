// MICRO-PT114 · executable check of src/gcp-desk.ts — the ground control
// points at the desk, on GENERATED data whose solution is known:
//   · the survey's file read as s3Dgraphy reads it (header, `;` with the
//     decimal comma, tabs, a name twice, a line that is no point);
//   · the registration by points: a known similarity (rotation, translation,
//     scale) recovered from noisy pairs, the residual of every point, a point
//     WRONG by 40 cm found by its residual, excluded, the fit recomputed —
//     its residual still said; fewer than three, three on one line: refused
//     with the sentence;
//   · the four components (control for what was solved, the scale only when
//     fitted), is_placed, is_metric, a transform written before;
//   · the photographs of the series, the request for the engine (refused
//     without a room, a CRS, three points seen), the ODM gcp_list;
//   · the precision: zoom about the pointer, the arrows a pixel at a time, the
//     finger's point above the fingertip, the lens beside the pointer; the
//     desk's history, ONE undo per gesture;
//   · PARITY with s3Dgraphy (../../s3Dgraphy/.venv): parse_points,
//     gcp_set_from_survey, fit_points, registration_nodes, GCPSetNode
//     (add_observation, solvable, gcp_list), placement_origins_of, is_placed,
//     is_metric — the same answers on the same inputs; the edges added with the
//     datamodel's validation on (has_linked_resource gcp_set → resource).
//
//   node scripts/check-gcp-desk.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SRC = new URL("../src/", import.meta.url).pathname;
const b = await esbuild.build({
  stdin: { contents: `export * from "./gcp-desk";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, logLevel: "silent",
});
const M = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));

let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };
const near = (a, b, tol, what) => {
  const A = [a].flat(3), B = [b].flat(3);
  assert.ok(A.length === B.length && A.every((x, i) => Math.abs(x - B[i]) <= tol), `${what} — got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
  checks++;
};
const throws = (f, rx, what) => { let m = null; try { f(); } catch (e) { m = e.message; } ok(m && rx.test(m), `${what} — got ${m}`); };

// a reproducible random
let seed = 114;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const gauss = () => { const u = rnd() || 1e-9, v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

// ── 1 · the survey's file ───────────────────────────────────────────────────
const TEXTS = {
  header: "Name,E,N,H\nGCP1,500012.345,4640010.120,101.250\nGCP2,500030.001,4640012.500,101.900\n# a note\nGCP3,500021.500,4640031.250,102.400\nGCP4,500008.100,4640027.900,101.100\n",
  italian: "punto;nord;est;quota\nA;4640010,12;500012,345;101,25\nB;4640012,5;500030,001;101,9\nB;4640000;500000;100\nC;4640031,25;500021,5;102,4\nnon un punto;x\n",
  tabs: "1\t10.5\t20.25\t3.0\n2\t11.5\t21.25\t3.5\n3\t12\t25\t2,5\n",
  plain: "10 20 30\n11 21 31 code\n12 22 32\n",
};
const pA = M.parsePoints(TEXTS.header);
eq(pA.points.map((p) => p.id), ["GCP1", "GCP2", "GCP3", "GCP4"], "a header followed, a note skipped");
eq(pA.columns, { id: 0, x: 1, y: 2, z: 3 }, "…the columns named");
const pB = M.parsePoints(TEXTS.italian);
eq(pB.points[0].xyz, [500012.345, 4640010.12, 101.25], "punto;nord;est;quota: the easting first, the decimal comma");
eq(pB.skipped.map((s) => s.line), [4, 6], "a name twice and a line that is no point said in skipped");
ok(/again/.test(pB.skipped[0].why), "…the name twice says which line was kept");

// ── 2 · the registration by points, known solution ──────────────────────────
const rot = (ax, ay, az) => {
  const X = [[1, 0, 0], [0, Math.cos(ax), -Math.sin(ax)], [0, Math.sin(ax), Math.cos(ax)]];
  const Y = [[Math.cos(ay), 0, Math.sin(ay)], [0, 1, 0], [-Math.sin(ay), 0, Math.cos(ay)]];
  const Z = [[Math.cos(az), -Math.sin(az), 0], [Math.sin(az), Math.cos(az), 0], [0, 0, 1]];
  const mm = (A, B) => A.map((r) => B[0].map((_, j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  return mm(Z, mm(Y, X));
};
const TRUE = { R: rot(0.04, -0.03, 1.1), t: [500020.0, 4640020.0, 100.0], s: 0.512 };   // the model in an arbitrary unit ≈ 2 m
const applyTrue = (p) => M.applyParts(TRUE.R, TRUE.t, TRUE.s, p);
// eight points on the model (its own frame), spread in 3D; the world = the truth + 3 mm of survey noise
const LOCAL = Array.from({ length: 8 }, () => [rnd() * 40 - 20, rnd() * 40 - 20, rnd() * 6 - 3]);
const NOISE = 0.003;
const WORLD = LOCAL.map((l) => applyTrue(l).map((c) => c + gauss() * NOISE));
const IDS = LOCAL.map((_, i) => `GCP${i + 1}`);
const f1 = M.fitPoints(LOCAL, WORLD, { scale: true, ids: IDS });
near(f1.scale, TRUE.s, 2e-4, "the scale recovered (true 0.512)");
near(f1.rotation, TRUE.R, 2e-4, "the rotation recovered");
near(f1.translation, TRUE.t, 0.02, "the translation recovered (half a million metres, no precision lost)");
ok(f1.rms < 3 * NOISE && f1.rms > 0, `the RMS of the survey's noise (${(f1.rms * 1000).toFixed(1)} mm)`);
eq(Object.keys(f1.residuals), IDS, "a residual for every point");
ok(Math.abs(f1.rms - Math.sqrt(Object.values(f1.residuals).reduce((a, r) => a + r * r, 0) / 8)) < 1e-12, "the RMS is the residuals'");
// one point wrong by 40 cm: its residual shows it; excluded, the fit is the truth again and its residual still said
const WRONG = WORLD.map((w, i) => (i === 4 ? [w[0] + 0.4, w[1], w[2]] : w));
const f2 = M.fitPoints(LOCAL, WRONG, { scale: true, ids: IDS });
const worst = Object.entries(f2.residuals).sort((a, b) => b[1] - a[1])[0][0];
eq(worst, "GCP5", "a point wrong by 40 cm has the largest residual");
const sus = M.suspects(IDS.map((id, i) => ({ id, world: WRONG[i], observations: [], local: LOCAL[i] })), { scale: true });
eq(Object.keys(sus), ["GCP5"], "left out one at a time: only the wrong point is doubted");
near(sus.GCP5, 0.4, 0.02, "…and it lands 40 cm from its survey coordinates");
eq(Object.keys(M.suspects(IDS.map((id, i) => ({ id, world: WORLD[i], observations: [], local: LOCAL[i] })), { scale: true })), [], "a good survey: nobody doubted");
const f3 = M.fitPoints(LOCAL, WRONG, { scale: true, ids: IDS, use: IDS.map((id) => id !== "GCP5") });
eq([f3.used.length, f3.excluded], [7, ["GCP5"]], "excluded: seven used, the doubtful one named");
near(f3.residuals.GCP5, 0.4, 0.02, "…its residual against the fitted transform still said (≈ 40 cm)");
ok(f3.rms < 3 * NOISE, "…and the fit is the truth again");
// refusals
throws(() => M.fitPoints(LOCAL.slice(0, 2), WORLD.slice(0, 2)), /2 pairs.*at least 3/, "two pairs: refused with the sentence");
const LINE = [[0, 0, 0], [1, 1, 1], [2, 2, 2], [3, 3, 3]];
throws(() => M.fitPoints(LINE, LINE.map(applyTrue)), /one line/, "four points on one line: refused");
// the desk's fit
let pts = IDS.map((id, i) => ({ id, world: WRONG[i], observations: [], ...(i < 2 ? { local: LOCAL[i] } : {}) }));
const d0 = M.fitDesk(pts, { scale: true });
eq([d0.ok, d0.why, d0.n], [false, "few", 2], "the desk with two points on the model: said, not computed");
pts = IDS.map((id, i) => ({ id, world: WRONG[i], observations: [], local: LOCAL[i] }));
pts = M.setExcluded(pts, "GCP5", true);
const d1 = M.fitDesk(pts, { scale: true });
ok(d1.ok && d1.fit.excluded[0] === "GCP5" && d1.fit.rms < 3 * NOISE, "the desk: GCP5 excluded, recomputed");
const d2 = M.fitDesk(pts.map((p, i) => ({ ...p, local: i < 3 ? LINE[i] : undefined })), { scale: false });
eq([d2.ok, d2.why], [false, "line"], "three on one line at the desk: said");

// ── 3 · the nodes and the four components ───────────────────────────────────
const set = M.gcpSetFromSurvey(TEXTS.header, "GCP-SET", { crs: "epsg:32633", survey: "SURVEY" });
eq(set.gcp_set.data.crs, "EPSG:32633", "the CRS normalised as s3Dgraphy does");
eq(set.edges, [{ source: "GCP-SET", target: "SURVEY", edge_type: "has_linked_resource" }], "set → survey's file, has_linked_resource");
throws(() => M.gcpSetFromSurvey("nothing here\n", "X"), /no point in this survey/, "a survey with no point: refused");
let sp = set.gcp_set.data.points;
sp = M.addObservation(sp, "GCP1", "IMG_0001.JPG", [1012.5, 733.25]);
sp = M.addObservation(sp, "GCP1", "IMG_0001.JPG", [1012.5, 733.25]);
eq(sp[0].observations.length, 1, "the same observation twice is one");
throws(() => M.addObservation(sp, "GCP9", "IMG", [1, 2]), /no control point 'GCP9'/, "an observation of a point not surveyed: refused");
throws(() => M.addObservation(sp, "GCP1", " ", [1, 2]), /names no image/, "…with no image: refused");
sp = M.setObservation(sp, "GCP1", "IMG_0001.JPG", [1013, 734]);
eq(sp[0].observations, [{ image: "IMG_0001.JPG", pixel: [1013, 734] }], "a point moved on one photograph: one observation there");
const rn = M.registrationNodes(f3, pts, { crs: "32633", transformId: "RGT-1", gcpId: "GCP-1" });
const rgt = rn.nodes[0];
eq([rgt.data.scale_origin, rgt.data.levelling_origin, rgt.data.orientation_origin, rgt.data.position_origin], ["control", "control", "control", "control"], "scaled: the four components control");
const rnNoScale = M.registrationNodes(M.fitPoints(LOCAL, WORLD, { ids: IDS }), pts, { crs: null, transformId: "RGT-2", gcpId: "GCP-2" });
eq(rnNoScale.nodes[0].data.scale_origin, undefined, "not scaled: the scale not said (the model's own)");
eq(rn.nodes[1].data.points.find((p) => p.id === "GCP5").excluded, true, "the excluded point kept in the set, marked");
const G1 = {
  nodes: [{ id: "MODEL", node_type: "resource", name: "m" }, ...rn.nodes, ...rnNoScale.nodes,
    { id: "OLD", node_type: "registration_transform", data: { scaled: false } }, { id: "OLDSET", node_type: "gcp_set", data: { points: [] } },
    { id: "LIDAR", node_type: "registration_transform", data: { scale_origin: "prior", scale_sensor: "lidar", levelling_origin: "arbitrary" } },
    { id: "RM", node_type: "representation_model" }],
  edges: [...rn.edges, ...rnNoScale.edges, { source: "OLD", target: "OLDSET", edge_type: "has_gcp_set" },
    { source: "MODEL", target: "LIDAR", edge_type: "has_registration_transform" },
    { source: "RM", target: "MODEL", edge_type: "has_linked_resource" }],
};
eq(M.placementOriginsOf(G1, "RGT-2"), { scale: null, levelling: "control", orientation: "control", position: "control" }, "a registration that kept the model's scale: the scale «I don't know»");
eq(M.placementOriginsOf(G1, "OLD"), { scale: null, levelling: "control", orientation: "control", position: "control" }, "a transform written before with a control set: deduced, scaled false not");
eq([M.isPlaced(G1, "MODEL"), M.isMetric4(G1, "MODEL")], [false, true], "a LiDAR alone: metric, not placed");
const st1 = M.placementStateOf(G1, "RM");
eq([st1.resourceId, st1.transformId, st1.sensors.scale, st1.placed], ["MODEL", "LIDAR", "lidar", false], "the state of a model read from its RM");
G1.edges.push({ source: "MODEL", target: "RGT-1", edge_type: "has_registration_transform" });
const st2 = M.placementStateOf(G1, "RM");
eq([st2.transformId, st2.placed, Object.values(st2.origins)], ["RGT-1", true, ["control", "control", "control", "control"]], "the registration by GCP added: in force, placed");

// ── 4 · the photographs, the engine, gcp_list ───────────────────────────────
const G2 = {
  nodes: [{ id: "MODEL", node_type: "resource", data: { url: "asset/sha256:" + "a".repeat(64), media_type: "model/gltf-binary" } },
    { id: "D7", node_type: "dtc_process" }, { id: "ACQ", node_type: "dtc_acquisition" },
    ...[1, 2, 3].map((i) => ({ id: `PH${i}`, node_type: "resource", name: `IMG_000${i}.JPG`, data: { url: `sha256:${String(i).repeat(64)}`, media_type: "image/jpeg" } })),
    { id: "NOTE", node_type: "resource", name: "notes.pdf", data: { media_type: "application/pdf" } }],
  edges: [{ source: "D7", target: "MODEL", edge_type: "dtc_had_output" }, { source: "D7", target: "ACQ", edge_type: "dtc_had_input" },
    ...[1, 2, 3].map((i) => ({ source: "D7", target: `PH${i}`, edge_type: "dtc_had_input" })), { source: "D7", target: "NOTE", edge_type: "dtc_had_input" }],
};
eq(M.photosOfSeries(G2, "MODEL").map((p) => p.name), ["IMG_0001.JPG", "IMG_0002.JPG", "IMG_0003.JPG"], "the photographs of the series: the act's inputs that are images");
eq(M.clusterOf(G2, "MODEL", ["US42"]), "ACQ", "the engine reconstructs the act's acquisition");
const G3 = { nodes: [{ id: "MODEL", node_type: "resource", data: { url: "m.glb" } }, { id: "US1", node_type: "US" },
  { id: "P", node_type: "resource", name: "a.jpg", data: { url: "a.jpg" } }],
  edges: [{ source: "US1", target: "MODEL", edge_type: "has_linked_resource" }, { source: "US1", target: "P", edge_type: "has_linked_resource" }] };
eq(M.photosOfSeries(G3, "MODEL").map((p) => p.id), ["P"], "no act: the photographs of the same unit");
let ep = set.gcp_set.data.points;
for (const [i, id] of ["GCP1", "GCP2"].entries()) ep = M.addObservation(ep, id, "IMG_0001.JPG", [100 + i, 200]);
eq(M.photogrammetryRequest({ room: null, cluster: "ACQ", crs: "EPSG:32633", points: ep }).why, "room", "no room: said");
eq(M.photogrammetryRequest({ room: "r", cluster: "ACQ", crs: null, points: ep }).why, "crs", "no CRS: absolute refused, as the node refuses it");
const v2 = M.photogrammetryRequest({ room: "r", cluster: "ACQ", crs: "EPSG:32633", points: ep });
eq([v2.why, v2.seen], ["seen", 2], "two points seen: three are needed");
ep = M.addObservation(ep, "GCP3", "IMG_0002.JPG", [5, 6]);
const v3 = M.photogrammetryRequest({ room: "r", cluster: "ACQ", subject: ["US42"], crs: "32633", points: ep, setId: "GCP-SET" });
ok(v3.ok && v3.body.mode === "absolute" && v3.body.gcps.points.length === 3 && v3.body.gcps.crs === "EPSG:32633" && v3.body.subject === "US42",
  "three seen: the body of POST /v1/photogrammetry (mode absolute, the set, its CRS, the subject)");
eq(Object.keys(v3.body.gcps.points[0]).sort(), ["id", "observations", "world"], "…each point the fields of the node's GCPPoint");
throws(() => M.gcpList(ep, null), /needs a CRS/, "gcp_list without a CRS: refused");

const epX = M.setExcluded(ep, "GCP2", true);

// ── 5 · the precision of the click, the history ─────────────────────────────
let V = M.fitView(4000, 3000, 800, 600);
eq([V.k, V.x, V.y], [0.2, 0, 0], "the photograph fitted to the box");
const under = M.toImage(V, [312, 207]);
V = M.zoomAt(V, 8, [312, 207]);
near(M.toImage(V, [312, 207]), under, 1e-9, "zoom ×8: the image point under the pointer stays under it");
near(M.toScreen(V, M.toImage(V, [10, 20])), [10, 20], 1e-9, "toScreen undoes toImage");
eq(M.nudge([10, 10], 1, 0, 4000, 3000), [11, 10], "→ moves the point by one pixel of the photograph");
eq(M.nudge([0.5, 2999.5], -10, 10, 4000, 3000), [0, 3000], "Shift + arrow ten, never out of the photograph");
eq(M.fingerTarget([100, 300], "touch"), [100, 300 - M.FINGER_OFFSET], "a finger: the point above the fingertip");
eq(M.fingerTarget([100, 300], "mouse"), [100, 300], "the mouse and the pen: where they are");
const L1 = M.lensRect([2000, 1500], [790, 10], { w: 800, h: 600 }, V, 140, 4, "mouse");
ok(L1.left >= 0 && L1.left + 140 <= 800 && L1.top >= 0 && L1.top + 140 <= 600, "the lens inside the box");
ok(!(790 >= L1.left && 790 <= L1.left + 140 && 10 >= L1.top && 10 <= L1.top + 140), "…never under the pointer");
near(L1.src[2], 140 / (V.k * 4), 1e-9, "…showing ×4 what the view shows");
const H = new M.DeskHistory({ n: 0 });
H.push({ n: 1 }, null);              // a click
H.push({ n: 2 }, "nudge:GCP1:IMG1"); // arrows on one point…
H.push({ n: 3 }, "nudge:GCP1:IMG1");
H.push({ n: 4 }, "nudge:GCP1:IMG1");
eq(H.gestures, 2, "a click and a run of arrows: two gestures");
H.undo(); eq(H.now, { n: 1 }, "one undo takes the whole run of arrows back");
H.undo(); eq(H.now, { n: 0 }, "…a second the click");
H.redo(); H.redo(); eq(H.now, { n: 4 }, "redo, twice");
H.seal(); H.push({ n: 5 }, "nudge:GCP1:IMG1"); eq(H.gestures, 3, "sealed (another key, a click): the next arrow is a new gesture");
eq(M.residualWords(0.0031), "3.1 mm", "a residual in millimetres under a metre");

// ── 6 · PARITY with s3Dgraphy ───────────────────────────────────────────────
const S3D = path.resolve(SRC, "../../../s3Dgraphy");
const PY = path.join(S3D, ".venv/bin/python");
if (fs.existsSync(PY) && fs.existsSync(path.join(S3D, "src/s3dgraphy/geometry/registration.py"))) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pt114-"));
  fs.writeFileSync(path.join(tmp, "page.json"), JSON.stringify({ texts: TEXTS, LOCAL, WORLD, WRONG, IDS, f3, pts, ep, epX, G1, rnNoScaleFit: M.fitPoints(LOCAL, WORLD, { ids: IDS }) }));
  fs.writeFileSync(path.join(tmp, "make.py"), `
import json, sys
from s3dgraphy import Graph, api
from s3dgraphy.geometry.registration import parse_points, fit_points, registration_nodes
from s3dgraphy.nodes.georeferencing_node import GCPSetNode, RegistrationTransformNode
from s3dgraphy.nodes.resource_node import ResourceNode
from s3dgraphy.photogrammetry import placement_origins_of, is_placed, is_metric
page = json.load(open(sys.argv[1] + "/page.json"))
out = {"parse": {k: parse_points(t) for k, t in page["texts"].items()}}
ids = page["IDS"]
f = fit_points(page["LOCAL"], page["WRONG"], scale=True, ids=ids, use=[i != "GCP5" for i in ids])
out["fit"] = {k: f[k] for k in ("rotation", "translation", "scale", "residuals", "used", "excluded", "mean", "rms", "max", "n", "warnings", "quaternion")}
out["fit_noscale"] = fit_points(page["LOCAL"], page["WORLD"], ids=ids)["residuals"]
errs = []
for local, world in (([[0,0,0],[1,0,0]], [[0,0,0],[1,0,0]]), ([[0,0,0],[1,1,1],[2,2,2],[3,3,3]], [[0,0,0],[1,1,1],[2,2,2],[3,3,3]])):
    try: fit_points(local, world)
    except ValueError as e: errs.append(str(e))
out["errs"] = errs
rn = registration_nodes(f, page["pts"], crs="32633", transform_id="RGT-1", gcp_id="GCP-1")
out["rn"] = rn
# the page's set keeps observations: GCPSetNode validates them
s = api.gcp_set_from_survey(page["texts"]["header"], "GCP-SET", crs="epsg:32633", survey="SURVEY")
out["survey"] = {"data": s["gcp_set"].to_dict()["data"], "edges": s["edges"], "skipped": s["skipped"]}
g = GCPSetNode("X", points=page["ep"], crs="EPSG:32633")
out["ep_valid"] = g.to_dict()["data"]["points"]
out["solvable"] = g.solvable
out["gcp_list"] = g.gcp_list()
# MICRO-PT139 · an excluded point seen on the photographs (MICRO-CAP1): not counted, not written
gx = GCPSetNode("Y", points=page["epX"], crs="EPSG:32633")
out["solvable_x"] = gx.solvable
out["gcp_list_x"] = gx.gcp_list()
g.add_observation("GCP1", "IMG_0001.JPG", [100, 200])
out["dup_obs"] = len([p for p in g.points if p["id"] == "GCP1"][0]["observations"])
# the four components on the page's graph G1
G = Graph("pt114")
for n in page["G1"]["nodes"]:
    t = n["node_type"]; d = n.get("data") or {}
    if t == "resource": G.add_node(ResourceNode(n["id"], n.get("name") or n["id"]))
    elif t == "registration_transform":
        r = RegistrationTransformNode(n["id"], data={k: v for k, v in d.items() if k.endswith("_origin") or k.endswith("_sensor") or k == "scaled"},
            rotation=d.get("rotation"), translation=d.get("translation"), scale=d.get("scale") or 1.0)
        G.add_node(r)
    elif t == "gcp_set": G.add_node(GCPSetNode(n["id"], points=d.get("points") or [], crs=d.get("crs")))
for i, e in enumerate(page["G1"]["edges"]):
    if e["edge_type"] == "has_linked_resource": continue
    G.add_edge(f"e{i}", e["source"], e["target"], e["edge_type"])
G.add_node(ResourceNode("SURVEY", "survey.csv"))
G.add_edge("eS", "GCP-1", "SURVEY", "has_linked_resource")   # validated by the datamodel (1.6.82)
out["origins"] = {t: placement_origins_of(G, t) for t in ("RGT-1", "RGT-2", "OLD", "LIDAR")}
out["placed"] = is_placed(G, "MODEL"); out["metric"] = is_metric(G, "MODEL")
out["surveys"] = api.surveys_of(G, "GCP-1")
json.dump(out, open(sys.argv[1] + "/py.json", "w"))
`);
  execFileSync(PY, [path.join(tmp, "make.py"), tmp], { env: { ...process.env, PYTHONPATH: path.join(S3D, "src") }, stdio: ["ignore", "ignore", "inherit"] });
  const py = JSON.parse(fs.readFileSync(path.join(tmp, "py.json"), "utf8"));
  for (const k of Object.keys(TEXTS)) {
    const mine = M.parsePoints(TEXTS[k]);
    eq({ ...mine, points: mine.points.map((p) => ({ id: p.id, xyz: p.xyz, line: p.line })) }, py.parse[k], `PARITY · parse_points («${k}»)`);
  }
  for (const k of ["used", "excluded", "n", "warnings"]) eq(f3[k], py.fit[k], `PARITY · fit_points ${k}`);
  near([f3.rotation, f3.translation, f3.scale, f3.quaternion], [py.fit.rotation, py.fit.translation, py.fit.scale, py.fit.quaternion], 1e-9, "PARITY · fit_points rotation, translation, scale, quaternion");
  near(IDS.map((i) => f3.residuals[i]), IDS.map((i) => py.fit.residuals[i]), 1e-9, "PARITY · fit_points residuals, point by point (the excluded too)");
  near([f3.mean, f3.rms, f3.max], [py.fit.mean, py.fit.rms, py.fit.max], 1e-12, "PARITY · fit_points mean, RMS, max");
  const nos = M.fitPoints(LOCAL, WORLD, { ids: IDS });
  near(IDS.map((i) => nos.residuals[i]), IDS.map((i) => py.fit_noscale[i]), 1e-9, "PARITY · fit_points without the scale");
  const myErrs = [];
  for (const [l, w] of [[[[0, 0, 0], [1, 0, 0]], [[0, 0, 0], [1, 0, 0]]], [LINE, LINE]]) { try { M.fitPoints(l, w); } catch (e) { myErrs.push(e.message); } }
  eq(myErrs, py.errs, "PARITY · the refusals, word for word");
  // registration_nodes: the same nodes (the page's set keeps the observations — none here)
  const mine = M.registrationNodes(f3, pts, { crs: "32633", transformId: "RGT-1", gcpId: "GCP-1" });
  eq(mine.edges, py.rn.edges, "PARITY · registration_nodes' edge");
  eq(mine.nodes.map((n) => [n.id, n.node_type, n.name]), py.rn.nodes.map((n) => [n.id, n.node_type, n.name]), "PARITY · registration_nodes' two nodes");
  eq(Object.keys(mine.nodes[0].data).sort(), Object.keys(py.rn.nodes[0].data).sort(), "PARITY · the transform's data keys");
  for (const k of ["scale_origin", "levelling_origin", "orientation_origin", "position_origin", "crs", "scaled", "method"])
    eq(mine.nodes[0].data[k], py.rn.nodes[0].data[k], `PARITY · the transform's ${k}`);
  eq(mine.nodes[1].data, py.rn.nodes[1].data, "PARITY · the control set's points (world, local, excluded, observations)");
  eq({ data: set.gcp_set.data, edges: set.edges, skipped: set.skipped }, py.survey, "PARITY · gcp_set_from_survey");
  eq(ep, py.ep_valid, "PARITY · the page's points with observations pass GCPSetNode's validation unchanged");
  eq(M.solvable(ep), py.solvable, "PARITY · solvable");
  eq(M.gcpList(ep, "EPSG:32633"), py.gcp_list, "PARITY · gcp_list, the ODM file");
  eq([M.solvable(epX), py.solvable_x], [false, false], "PT139 · three seen, one excluded: two count, as in s3Dgraphy");
  eq(M.gcpList(epX, "EPSG:32633"), py.gcp_list_x, "PT139 · gcp_list: the excluded point is not written, as in s3Dgraphy");
  ok(!/GCP2/.test(M.gcpList(epX, "EPSG:32633")) && M.seenOnPhotos(epX).length === 2, "PT139 · …neither in the file nor among the points for the engine");
  eq(py.dup_obs, 1, "PARITY · add_observation: the same one twice is one there too");
  for (const t of ["RGT-1", "RGT-2", "OLD", "LIDAR"]) eq(M.placementOriginsOf(G1, t), py.origins[t], `PARITY · placement_origins_of(${t})`);
  eq([M.isPlaced(G1, "MODEL"), M.isMetric4(G1, "MODEL")], [py.placed, py.metric], "PARITY · is_placed, is_metric");
  eq(py.surveys, ["SURVEY"], "PARITY · has_linked_resource gcp_set → resource accepted by the datamodel, surveys_of reads it");
} else console.log("– parity with s3Dgraphy: no ../../s3Dgraphy/.venv: skipped");

console.log(`gcp-desk: ${checks} checks passed`);
