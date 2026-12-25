// MICRO «l'import di un modello chiede la sua carta d'identità» · executable
// check of src/model-card.ts — s3Dgraphy's model_card (1.6.0.dev243) in the
// page, PARITY WORD FOR WORD on the same inputs:
//   · read_model_card: glb (asset, extras, scenes, nodes, copyright, floats
//     written 2.0, a heading with a decimal comma, out of range), ply (header
//     comments, created by, obj_info), usdz (stored and deflated, metersPerUnit
//     1 · 0.01 · 0.0254, customLayerData), bytes that are none of the three,
//     a zip that does not say usdz;
//   · build_model_card_delta: every method, the device (make+model, serial),
//     the maker (ORCID iD, name only, the graph's own reused), the four
//     components with their sensors, the units (checked against the graph),
//     the refusals sentence for sentence (no checksum, an unknown method,
//     component, origin, sensor, a sensor on a non-prior, control on a card, a
//     unit the graph has not);
//   · model_card_of: graphs made of those deltas (Python parse_emjson and the
//     page read the SAME em.json), a second placement in force, a document and
//     an RM between the model and its units, a model of the photogrammetric
//     landing (build_photogrammetry_delta);
//   · 1.6.0.dev243 (MICRO «la carta ritira la collocazione»): a correction to
//     «arbitrary» and to «I don't know» WITHDRAWS the measured placement in
//     force (who, when, why; the old one untouched), said once, refused when
//     not later, warned without the graph; placing again as before is a new
//     act («after»); the unit on the resource, with no registration too; a
//     dev242 graph (the unit in raw_values) read, and read after a withdrawal.
//
//   node scripts/check-model-card.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SRC = new URL("../src/", import.meta.url).pathname;
const b = await esbuild.build({
  stdin: { contents: `export * from "./model-card";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, logLevel: "silent",
});
const M = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));

let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const canon = (v) => JSON.parse(JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x)));
const eq = (got, want, what) => { assert.deepEqual(canon(got), canon(want), `${what}\n  got  ${JSON.stringify(canon(got))}\n  want ${JSON.stringify(canon(want))}`); checks++; };

// ── the pure half, without Python ───────────────────────────────────────────
eq([M.pyFloatRepr(2), M.pyFloatRepr(0.0254), M.pyFloatRepr(1e-5), M.pyFloatRepr(1e16), M.pyFloatRepr(123.5), M.pyFloatRepr(1e15)],
  ["2.0", "0.0254", "1e-05", "1e+16", "123.5", "1000000000000000.0"], "Python's repr of a float");
eq([M.pyRepr("prior"), M.pyRepr("l'x"), M.pyRepr(null)], ["'prior'", `"l'x"`, "None"], "Python's repr of a string, of None");
eq(M.normalizeOrcidPy("https://orcid.org/0000-0000-0000-001x"), "0000-0000-0000-001X", "normalize_orcid: the URL and the lower-case x");
eq(M.normalizeOrcidPy("0000-0002-1825"), null, "normalize_orcid: twelve digits are not an iD");
ok(M.deviceIdentity({}) === null, "device_identity: nothing to identify, no id");
eq(M.deviceIdentity({ make: "Apple ", model: "iPad  Pro" }).id, M.deviceIdentity({ make: "apple", model: "IPAD PRO" }).id, "device_identity: typing is not a difference between machines");

// ── PARITY with s3Dgraphy ───────────────────────────────────────────────────
const S3D = path.resolve(SRC, "../../../s3Dgraphy");
const PY = path.join(S3D, ".venv/bin/python");
if (!(fs.existsSync(PY) && fs.existsSync(path.join(S3D, "src/s3dgraphy/model_card.py")))) {
  console.log("– parity with s3Dgraphy: no ../../s3Dgraphy/.venv with model_card: skipped");
  console.log(`model-card: ${checks} checks passed`);
  process.exit(0);
}

const DIGEST = "sha256:" + "ab".repeat(32);
const STAMP = { author: "0000-0000-0000-001X", at: "2026-12-25T10:00:00Z" };
const FULL = { scale: { origin: "prior", sensor: "lidar" }, levelling: { origin: "prior", sensor: "imu_gravity" },
  orientation: { origin: "arbitrary" }, position: { origin: "arbitrary" } };
const CARDS = {
  lidar: [{ method: "lidar", made_by: { name: "Anna B", orcid: "https://orcid.org/0000-0000-0000-0036" }, date: "2026-12-20",
    device: { make: "Apple", model: "iPad Pro" }, app: { name: "Polycam", version: "3.2" }, placement: FULL, represents: ["US1", "US2", "US1"] },
    { checksum: DIGEST, filename: "scan.glb", ...STAMP }],
  photo: [{ method: "photogrammetry", made_by: "Bruno Neri", date: "2026-11-02", device: { make: "Nikon", model: "D850", serial: "60012" },
    app: { name: "Lightroom" }, software: { name: "Agisoft Metashape", version: "2.1.3" },
    placement: { orientation: { origin: "prior", sensor: "compass" } }, represents: ["US2"] },
    { checksum: "sha256:" + "cd".repeat(32), filename: "rilievo.v2.ply", media_type: "application/ply", ...STAMP }],
  existing: [{ method: "existing", made_by: { name: "Carla  Bianchi" }, date: "2019", device: { model: "Leica BLK360" } },
    { checksum: "sha256:" + "ef".repeat(32), name: "the old survey", ...STAMP }],
  other: [{ method: "other", process_kind: "transformation", software: "Blender 4.2" },
    { checksum: "sha256:" + "12".repeat(32), node_id: "res:already-stamped", url: "../RB/model.glb", ...STAMP }],
  bare: [{}, { checksum: "sha256:" + "34".repeat(32) }],
  deviceOnly: [{ device: { make: "Apple" }, method: "other" }, { checksum: "sha256:" + "56".repeat(32) }],
  noStepDevice: [{ method: "other", device: { make: "Apple" }, made_by: { orcid: "0000000000000036" } },
    { checksum: "sha256:" + "57".repeat(32), filename: "x" }],
  noChecksum: [{ method: "lidar" }, { checksum: "  " }],
  badMethod: [{ method: "laser" }, { checksum: DIGEST }],
  badComponent: [{ placement: { tilt: { origin: "prior" } } }, { checksum: DIGEST }],
  badOrigin: [{ placement: { scale: { origin: "measured" } } }, { checksum: DIGEST }],
  control: [{ placement: { position: { origin: "control" } } }, { checksum: DIGEST }],
  badSensor: [{ placement: { scale: { origin: "prior", sensor: "tape" } } }, { checksum: DIGEST }],
  sensorNotPrior: [{ placement: { position: { origin: "arbitrary", sensor: "gnss" } } }, { checksum: DIGEST }],
  sensorUndeclared: [{ placement: { position: { sensor: "gnss" } } }, { checksum: DIGEST }],
  unitMissing: [{ represents: ["US9"] }, { checksum: DIGEST, graph: true }],
  // the five refinements (s3Dgraphy 1.6.0.dev242): nothing measured → no registration; raw values and
  // the source of every field kept in the graph
  arbitraryOnly: [{ method: "photogrammetry", software: { name: "Agisoft Metashape" }, placement: { orientation: { origin: "arbitrary" }, position: { origin: "arbitrary" } } },
    { checksum: "sha256:" + "78".repeat(32), ...STAMP }],
  fromFile: [{ method: "lidar", made_by: { name: "Ada Rossi" }, date: "2026-12-20", unit: "cm", represents: ["US1"],
    file_hints: { heading: 187.5, latitude: 41.89, longitude: 12.49, altitude: 30 },
    device: { make: "Apple", model: "iPad Pro" }, app: { name: "Scaniverse", version: "3.2.1" },
    placement: { scale: { origin: "prior", sensor: "lidar" }, levelling: { origin: "prior", sensor: "imu_gravity" },
      orientation: { origin: "prior", sensor: "compass" }, position: { origin: "arbitrary" } },
    sources: { made_by: "file", date: "declared", method: "file", device: "file", app: "file", unit: "file", represents: "declared",
      "placement.scale": "file", "placement.levelling": "file", "placement.orientation": "file", "placement.position": "ask" } },
    { checksum: "sha256:" + "79".repeat(32), filename: "scan.glb", ...STAMP }],
  reuseAuthor: [{ method: "lidar", made_by: { name: "Anyone", orcid: "0000 0000 0000 0036" }, device: { make: "Apple", model: "iPad Pro" } },
    { checksum: DIGEST, graph: true, ...STAMP }],
};
// the graph some cases are checked against: two units, an author with an iD, the iPad already a device
const ROOM = {
  nodes: [
    { id: "US1", node_type: "US", name: "US1", data: {} }, { id: "US2", node_type: "US", name: "US2", data: {} },
    { id: "AUTH-1", node_type: "author", name: "Anna", data: { orcid: "0000-0000-0000-0036", name: "Anna", surname: "B" } },
    { id: M.deviceIdentity({ make: "Apple", model: "iPad Pro" }).id, node_type: "dtc_device", name: "Apple iPad Pro", data: { make: "Apple", model: "iPad Pro" } },
  ],
  edges: [],
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "model-card-"));
// 1.6.0.dev243 · the cards of the withdrawal sequence (model.W), and a graph written by dev242
const FOUR = { scale: { origin: "prior", sensor: "lidar" }, levelling: { origin: "prior", sensor: "imu_gravity" },
  orientation: { origin: "prior", sensor: "compass" }, position: { origin: "prior", sensor: "gnss" } };
const SEQ = {
  placed: { method: "lidar", unit: "m", placement: FOUR, sources: { unit: "file", "placement.scale": "file" } },
  arbitrary: { method: "lidar", unit: "m", placement: { scale: { origin: "arbitrary" }, levelling: { origin: "arbitrary" },
    orientation: { origin: "arbitrary" }, position: { origin: "arbitrary" } } },
  dontKnow: { method: "lidar" },
  scaleOnly: { method: "lidar", placement: { scale: { origin: "prior", sensor: "lidar" }, position: { origin: "arbitrary" } } },
  unitOnly: { unit: "cm", sources: { unit: "file" } },
};
const DEV242 = {
  nodes: [{ id: "model.W", node_type: "resource", name: "old scan", data: { url: "sha256:" + "aa".repeat(32), checksum: "sha256:" + "aa".repeat(32),
      residency: "resident", resource_type: "3d_model", dtc_kind: "mesh", created_at: "2026-12-20T10:00:00Z" } },
    { id: "RT.old", node_type: "registration_transform", name: "Registration (identity card)", data: { scale_origin: "prior", scale_sensor: "lidar",
      rotation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], translation: [0, 0, 0], scale: 1, crs: null, rms: null, residuals: {},
      raw_values: { unit: "cm", heading: 12.5 }, field_sources: { unit: "file", "placement.scale": "declared" }, created_at: "2026-12-20T10:00:00Z" } }],
  edges: [{ id: "model.W__has_registration_transform__RT.old", source: "model.W", target: "RT.old", edge_type: "has_registration_transform" }],
};
fs.writeFileSync(path.join(tmp, "page.json"), JSON.stringify({ CARDS, ROOM, SEQ, DEV242 }));
fs.writeFileSync(path.join(tmp, "make.py"), String.raw`
import base64, json, struct, sys, zipfile
from io import BytesIO
from s3dgraphy import api
from s3dgraphy.importer.emjson_importer import parse_emjson
from s3dgraphy.model_card import read_model_card, build_model_card_delta, model_card_of
from s3dgraphy.photogrammetry import ProducedModel, build_photogrammetry_delta
page = json.load(open(sys.argv[1] + "/page.json"))

def glb_raw(text):
    chunk = text.encode("utf-8"); chunk += b" " * (-len(chunk) % 4)
    body = struct.pack("<I4s", len(chunk), b"JSON") + chunk
    return struct.pack("<4sII", b"glTF", 2, 12 + len(body)) + body
def glb(doc): return glb_raw(json.dumps(doc))
def ply(comments):
    head = ["ply", "format ascii 1.0", *comments, "element vertex 1", "property float x", "property float y", "property float z", "end_header", "0 0 0"]
    return ("\n".join(head) + "\n").encode("latin-1")
def usdz(usda, method=zipfile.ZIP_STORED, extra=()):
    buf = BytesIO()
    with zipfile.ZipFile(buf, "w", method) as z:
        for name, text in extra: z.writestr(name, text)
        z.writestr("scan.usda", usda)
    return buf.getvalue()

USDA = ('#usda 1.0\n(\n    metersPerUnit = 0.01\n    upAxis = "Y"\n    customLayerData = {\n        string creator = "3d Scanner App 2.1"\n'
        '        string author = "Carla Bianchi"\n        double latitude = 45.1\n        double longitude = 9.2\n    }\n)\n')
FILES = {
  "lidar.glb": (glb({"asset": {"version": "2.0", "generator": "Scaniverse 3.2.1", "extras": {"author": "Ada Rossi", "captureDate": "2026-12-20",
     "deviceModel": "iPad Pro", "make": "Apple", "geolocation": {"latitude": 41.89, "longitude": 12.49}, "trueHeading": 187.5}}, "scenes": [{"nodes": []}]}), ""),
  "bare.glb": (glb({"asset": {"version": "2.0"}}), ""),
  "floats.glb": (glb_raw('{"asset": {"version": "2.0", "generator": "RealityScan v2.0.1", "copyright": "Studio X", "extras": {"version": 2.0, "heading": "187,5", "orcid": "0000-0000-0000-0036"}},'
     ' "extras": {"Author": "Uno", "author": "Due", "latitude": 95, "longitude": 12}, "nodes": [{"extras": {"device": "Pixel 8", "date": 2026}}, 3, {"extras": {"technique": "LiDAR-ish"}}]}'), ""),
  "copyright.glb": (glb({"asset": {"version": "2.0", "copyright": "Museo", "generator": "Blender/v4.2.1"}, "scenes": [{"extras": {"heading": 400, "lat": "41,5", "lon": "12,25", "alt": 30}}]}), ""),
  "broken.glb": (b"glTF\x02\x00\x00\x00" + b"\x00" * 4 + struct.pack("<I4s", 50, b"JSON") + b"{not json", ""),
  "polycam.ply": (ply(["comment Created by Polycam 4.0", "comment author Bruno Neri", "comment date 2026-11-02", "comment heading 90", "comment unit m"]), ""),
  "odd.ply": (ply(["comment generated with MeshLab", "obj_info device_model: Leica BLK360", "comment   make = Leica", "comment note 12", "comment x"]), ""),
  "crlf.ply": (b"ply\r\nformat ascii 1.0\r\ncomment exported by CloudCompare v2.13\r\ncomment latitude 41.1\r\ncomment longitude 12.2\r\nend_header\r\n", ""),
  "room.usdz": (usdz(USDA), ""),
  "deflated.usdz": (usdz(USDA.replace("0.01", "0.0254"), zipfile.ZIP_DEFLATED, [("textures/a.png", "x" * 50)]), ""),
  "metre.usdz": (usdz('#usda 1.0\n(\n    metersPerUnit = 1\n    doc = "Record3D export"\n)\n'), ""),
  "binary.usdz": (usdz("PXR-USDC binary"), "model/vnd.usdz+zip"),
  "x.zip": (usdz("#usda 1.0\n"), ""),
  "x.bin": (b"not a model at all", ""),
}
out = {"files": {k: base64.b64encode(raw).decode() for k, (raw, _) in FILES.items()},
       "media": {k: m for k, (_, m) in FILES.items()}}
out["read"] = {k: read_model_card(raw, k.replace("binary.usdz", "binary.bin"), m).as_dict() for k, (raw, m) in FILES.items()}

def room_graph(extra_nodes=(), extra_edges=()):
    doc = {"header": {"format": "em.json", "version": "1.0"},
           "graphs": {"g": {"graph_id": "g", "name": "g", "nodes": page["ROOM"]["nodes"] + list(extra_nodes), "edges": list(extra_edges)}}}
    return parse_emjson(doc)[0]

out["build"] = {}
for key, (card, opts) in page["CARDS"].items():
    opts = dict(opts)
    if opts.pop("graph", False): opts["graph"] = room_graph()
    out["build"][key] = build_model_card_delta(card, **opts).as_dict()

# read back: graphs the page writes too
def em(nodes, edges): return {"header": {"format": "em.json", "version": "1.0"}, "graphs": {"g": {"graph_id": "g", "name": "g", "nodes": nodes, "edges": edges}}}
graphs = {}
for key in ("lidar", "photo", "existing", "other", "bare", "arbitraryOnly", "fromFile"):
    d = out["build"][key]["delta"]
    graphs[key] = em(page["ROOM"]["nodes"] + d["nodes"], d["edges"])
# a correction: a second card on the same model, the placement in force changed
lid = out["build"]["lidar"]["delta"]
fix = build_model_card_delta({"method": "lidar", "placement": {"scale": {"origin": "prior", "sensor": "lidar"}, "levelling": {"origin": "prior", "sensor": "imu_gravity"},
      "orientation": {"origin": "prior", "sensor": "compass"}, "position": {"origin": "prior", "sensor": "gnss"}}},
      checksum="sha256:" + "ab" * 32, author="0000-0000-0000-0028", at="2026-12-26T09:00:00Z").as_dict()["delta"]
ids = {n["id"] for n in lid["nodes"]}
graphs["corrected"] = em(page["ROOM"]["nodes"] + lid["nodes"] + [n for n in fix["nodes"] if n["id"] not in ids],
                         lid["edges"] + [e for e in fix["edges"] if e["id"] not in {x["id"] for x in lid["edges"]}])
# a document and an RM between the model and its units
ex = out["build"]["existing"]["delta"]
mid = out["build"]["existing"]["model_id"]
graphs["via"] = em(page["ROOM"]["nodes"] + ex["nodes"] + [
    {"id": "D.01", "node_type": "document", "name": "D.01", "data": {}},
    {"id": "RM.1", "node_type": "representation_model", "name": "RM.1", "data": {}},
    {"id": "EP1", "node_type": "epoch", "name": "Epoch", "data": {"start_time": 0, "end_time": 100}}],
    ex["edges"] + [{"id": "a", "source": "US1", "target": "D.01", "edge_type": "has_documentation"},
                   {"id": "b", "source": "D.01", "target": mid, "edge_type": "has_linked_resource"},
                   {"id": "c", "source": "US2", "target": "RM.1", "edge_type": "has_representation_model"},
                   {"id": "d", "source": "RM.1", "target": mid, "edge_type": "has_linked_resource"}])
# the photogrammetric landing's own model
out["pm_error"] = None
try:
    run = build_photogrammetry_delta(input_resources=["photo.1", "photo.2", "photo.3"],
        output_model=ProducedModel(checksum="sha256:" + "99" * 32, media_type="model/gltf-binary"),
        author="0000-0000-0000-001X", at="2026-12-25T10:00:00Z", subjects=["US1"], acquired="2026-12-01",
        tool={"name": "engine", "version": "3.5"}, origins={"scale": "prior"}, sensors={"scale": "lidar"})
    nodes = [{"id": p, "node_type": "resource", "name": p, "data": {}} for p in ("photo.1", "photo.2", "photo.3")]
    graphs["landing"] = em(page["ROOM"]["nodes"] + nodes + list(run.delta.nodes) + [run.delta.process], list(run.delta.edges))
    out["landing_model"] = run.model_id
except Exception as exc:
    out["pm_error"] = repr(exc)
out["graphs"] = graphs
out["back"] = {}
for key, doc in graphs.items():
    g = parse_emjson(doc)[0]
    mid = out.get("landing_model") if key == "landing" else (out["build"]["existing"]["model_id"] if key == "via" else out["build"]["lidar" if key == "corrected" else key]["model_id"])
    c = model_card_of(g, mid)
    out["back"][key] = {"model": mid, "card": c.as_dict() if c else None}
out["back_missing"] = model_card_of(parse_emjson(graphs["bare"])[0], "nobody")

# 1.6.0.dev243 · the withdrawal, the unit on the resource
def merge(nodes, edges, d):
    have = {n["id"] for n in nodes}; hide = {e["id"] for e in edges}
    return nodes + [n for n in d["nodes"] if n["id"] not in have], edges + [e for e in d["edges"] if e["id"] not in hide]
seq = {"steps": {}, "cards": {}}
def step(key, card, at, nodes, edges, graph=True, **kw):
    g = parse_emjson(em(nodes, edges))[0] if graph else None
    r = build_model_card_delta(card, checksum="sha256:" + "aa" * 32, node_id="model.W", author="0000-0000-0000-0036", at=at, graph=g, **kw).as_dict()
    seq["steps"][key] = r
    return r
def read(key, nodes, edges, mid="model.W"):
    c = model_card_of(parse_emjson(em(nodes, edges))[0], mid)
    seq["cards"][key] = c.as_dict() if c else None
S = page["SEQ"]
n0, e0 = list(page["ROOM"]["nodes"]), []
r = step("placed", S["placed"], "2026-12-25T10:00:00Z", n0, e0); n1, e1 = merge(n0, e0, r["delta"]); read("placed", n1, e1)
r = step("arbitrary", S["arbitrary"], "2026-12-26T10:00:00Z", n1, e1); n2, e2 = merge(n1, e1, r["delta"]); read("withdrawn", n2, e2)
step("again", S["arbitrary"], "2026-12-27T10:00:00Z", n2, e2)
r = step("placeAgain", S["placed"], "2026-12-28T10:00:00Z", n2, e2); n3, e3 = merge(n2, e2, r["delta"]); read("placedAgain", n3, e3)
r = step("dontKnow", S["dontKnow"], "2026-12-29T10:00:00Z", n3, e3); n4, e4 = merge(n3, e3, r["delta"]); read("dontKnow", n4, e4)
step("notLater", S["arbitrary"], "2026-12-25T09:00:00Z", n1, e1)
step("badAt", S["arbitrary"], "yesterday", n1, e1)
step("noGraph", S["arbitrary"], "2026-12-26T10:00:00Z", n1, e1, graph=False)
step("reason", S["arbitrary"], "2026-12-26T10:00:00Z", n1, e1, reason="the scan was of the wrong room")
step("stillMeasured", S["scaleOnly"], "2026-12-26T10:00:00Z", n1, e1)
r = step("unitOnly", S["unitOnly"], "2026-12-25T10:00:00Z", n0, e0); nu, eu = merge(n0, e0, r["delta"]); read("unitOnly", nu, eu)
D = page["DEV242"]
read("dev242", n0 + D["nodes"], D["edges"])
r = step("dev242withdraw", S["arbitrary"], "2026-12-26T10:00:00Z", n0 + D["nodes"], D["edges"]); nd, ed = merge(n0 + D["nodes"], D["edges"], r["delta"]); read("dev242withdrawn", nd, ed)
out["seq"] = seq
json.dump(out, open(sys.argv[1] + "/py.json", "w"))
`);
try {
  execFileSync(PY, [path.join(tmp, "make.py"), tmp], { env: { ...process.env, PYTHONPATH: path.join(S3D, "src") }, stdio: ["ignore", "ignore", "inherit"] });
} catch (e) { console.error("the Python side failed"); throw e; }
const py = JSON.parse(fs.readFileSync(path.join(tmp, "py.json"), "utf8"));

// 1 · read_model_card
for (const [name, b64] of Object.entries(py.files)) {
  const raw = new Uint8Array(Buffer.from(b64, "base64"));
  const mine = await M.readModelCard(raw, name.replace("binary.usdz", "binary.bin"), py.media[name]);
  eq(M.plainCard(mine), py.read[name], `PARITY · read_model_card(${name})`);
}
ok(py.read["lidar.glb"].method === "lidar" && py.read["lidar.glb"].placement.position.sensor === "gnss", "…the LiDAR glb is a LiDAR, placed by its GNSS (a real case, not an empty one)");
ok(py.read["deflated.usdz"].unit === "0.0254 m" && py.read["room.usdz"].unit === "cm", "…the usdz units: cm, and an inch said as Python says it");
eq(M.toAsk(await M.readModelCard(new Uint8Array(Buffer.from(py.files["lidar.glb"], "base64")), "scan.glb")), ["software", "represents"], "to_ask: what the LiDAR glb leaves to ask");

// 2 · build_model_card_delta
for (const [key, [card, opts]] of Object.entries(CARDS)) {
  const o = { ...opts };
  if (o.graph) o.graph = ROOM;
  eq(M.buildModelCardDelta(card, o), py.build[key], `PARITY · build_model_card_delta(${key})`);
}
ok(!py.build.control.ok && /control/.test(py.build.control.message), "…a card refuses «control»");
ok(!py.build.arbitraryOnly.transform_id && !py.build.arbitraryOnly.delta.nodes.some((n) => n.node_type === "registration_transform")
  && py.build.arbitraryOnly.warnings.some((w) => /nothing is measured/.test(w)), "…nothing measured: no registration, and the card says so");
ok(!py.build.sensorNotPrior.ok && /sensor/.test(py.build.sensorNotPrior.message), "…a sensor on a non-prior refused by the card itself");
{
  const ff = py.build.fromFile.delta.nodes;
  const rt = ff.find((n) => n.node_type === "registration_transform"), res = ff.find((n) => n.id === py.build.fromFile.model_id);
  eq(rt.data.raw_values, { heading: 187.5, latitude: 41.89, longitude: 12.49, altitude: 30 }, "…the raw values on the registration, no unit (dev243)");
  eq(rt.data.field_sources, { "placement.scale": "file", "placement.levelling": "file", "placement.orientation": "file", "placement.position": "declared" },
    "…the placement's sources on the registration (a value nobody read is declared)");
  eq(res.data.field_sources, { made_by: "file", date: "declared", method: "file", device: "file", app: "file", unit: "file", represents: "declared" }, "…the card's sources on the model, the unit's with them");
  eq(res.data.unit, "cm", "…the unit on the model's resource (a property of the file)");
}
ok(py.build.reuseAuthor.author_id === "AUTH-1" && !py.build.reuseAuthor.delta.nodes.some((n) => n.node_type === "dtc_device"), "…the graph's author (same iD) and device reused, not doubled");

// 3 · model_card_of
for (const [key, doc] of Object.entries(py.graphs)) {
  const g = doc.graphs.g;
  const got = M.modelCardOf(g, py.back[key].model);
  eq(got && M.plainCard(got), py.back[key].card, `PARITY · model_card_of(${key})`);
}
ok(py.back.corrected.card.placement.position.sensor === "gnss", "…the placement IN FORCE is the correction's");
eq([py.back.fromFile.card.unit, py.back.fromFile.card.sources.made_by, py.back.fromFile.card.sources["placement.position"], py.back.fromFile.card.file_hints.heading],
  ["cm", "file", "declared", 187.5], "…read back: the unit, the kept sources, the raw values");
eq(py.back.arbitraryOnly.card.placement, {}, "…read back: an arbitrary placement is the absence of one");
eq(py.back.via.card.represents, ["US1", "US2"], "…units through a document and an RM");
if (py.pm_error) console.log(`– the photogrammetric landing not built on the Python side: ${py.pm_error}`);
else ok("landing" in py.back, "…a model of the photogrammetric landing read back");
eq(M.modelCardOf(py.graphs.bare.graphs.g, "nobody"), py.back_missing, "PARITY · model_card_of of a node that is not there");

// 4 · 1.6.0.dev243 · the withdrawal, step by step: the page builds on its OWN deltas, Python on its own
{
  const merge = (g, d) => {
    const have = new Set(g.nodes.map((n) => n.id)), hide = new Set(g.edges.map((e) => e.id));
    return { nodes: [...g.nodes, ...d.nodes.filter((n) => !have.has(n.id))], edges: [...g.edges, ...d.edges.filter((e) => !hide.has(e.id))] };
  };
  const step = (key, card, at, g, o = {}) => {
    const r = M.buildModelCardDelta(card, { checksum: "sha256:" + "aa".repeat(32), node_id: "model.W", author: "0000-0000-0000-0036", at,
      graph: o.noGraph ? null : g, ...(o.reason ? { reason: o.reason } : {}) });
    eq(r, py.seq.steps[key], `PARITY · build_model_card_delta(withdrawal: ${key})`);
    return r;
  };
  const read = (key, g, mid = "model.W") => { const c = M.modelCardOf(g, mid); eq(c && M.plainCard(c), py.seq.cards[key], `PARITY · model_card_of(withdrawal: ${key})`); return c; };
  const g0 = { nodes: [...ROOM.nodes], edges: [] };
  const placed = step("placed", SEQ.placed, "2026-12-25T10:00:00Z", g0);
  const g1 = merge(g0, placed.delta); read("placed", g1);
  const w = step("arbitrary", SEQ.arbitrary, "2026-12-26T10:00:00Z", g1);
  const g2 = merge(g1, w.delta); const c2 = read("withdrawn", g2);
  const again = step("again", SEQ.arbitrary, "2026-12-27T10:00:00Z", g2);
  const pa = step("placeAgain", SEQ.placed, "2026-12-28T10:00:00Z", g2);
  const g3 = merge(g2, pa.delta); const c3 = read("placedAgain", g3);
  const dk = step("dontKnow", SEQ.dontKnow, "2026-12-29T10:00:00Z", g3);
  const g4 = merge(g3, dk.delta); const c4 = read("dontKnow", g4);
  const notLater = step("notLater", SEQ.arbitrary, "2026-12-25T09:00:00Z", g1);
  const badAt = step("badAt", SEQ.arbitrary, "yesterday", g1);
  const noGraph = step("noGraph", SEQ.arbitrary, "2026-12-26T10:00:00Z", g1, { noGraph: true });
  const why = step("reason", SEQ.arbitrary, "2026-12-26T10:00:00Z", g1, { reason: "the scan was of the wrong room" });
  const still = step("stillMeasured", SEQ.scaleOnly, "2026-12-26T10:00:00Z", g1);
  const uo = step("unitOnly", SEQ.unitOnly, "2026-12-25T10:00:00Z", g0);
  const cu = read("unitOnly", merge(g0, uo.delta));
  const gd = { nodes: [...ROOM.nodes, ...DEV242.nodes], edges: [...DEV242.edges] };
  const cd = read("dev242", gd);
  const dw = step("dev242withdraw", SEQ.arbitrary, "2026-12-26T10:00:00Z", gd);
  const cdw = read("dev242withdrawn", merge(gd, dw.delta));

  const act = w.delta.nodes.find((n) => n.id === w.transform_id);
  ok(w.withdrawn_id === placed.transform_id && act && act.data.created_at === "2026-12-26T10:00:00Z" && act.data.created_by === "0000-0000-0000-0036"
    && /withdraws the placement/.test(act.description) && !Object.keys(act.data).some((k) => k.endsWith("_sensor"))
    && w.delta.edges.some((e) => e.source === "model.W" && e.target === act.id && e.edge_type === "has_registration_transform"),
    "…«arbitrary» withdraws: a new registration, who, when, why, no sensor, from the model");
  ok(!w.delta.nodes.some((n) => n.id === placed.transform_id), "…the withdrawn placement is not touched (provenance)");
  ok(c2.placed === false && c2.withdrawn && c2.withdrawn.placement === placed.transform_id && c2.withdrawn.act === w.transform_id
    && c2.withdrawn.at === "2026-12-26T10:00:00Z" && c2.unit === "m", "…read back: to be placed, the withdrawal, the unit kept");
  ok(!again.withdrawn_id && !again.transform_id && again.warnings.some((w2) => /measures nothing already/.test(w2)), "…said again: nothing written");
  ok(pa.transform_id !== placed.transform_id && c3.placed === true && !c3.withdrawn, "…placing again as before: a new act, in force");
  ok(dk.withdrawn_id === pa.transform_id && c4.placed === false && Object.keys(c4.placement).length === 0, "…«I don't know» withdraws too, and the card asks");
  ok(!notLater.ok && /not later/.test(notLater.message) && !badAt.ok && /ISO 8601/.test(badAt.message), "…a withdrawal not later, or with no instant, refused");
  ok(!noGraph.withdrawn_id && noGraph.warnings.some((w2) => /without the graph/.test(w2)), "…without the graph: no withdrawal, said");
  ok(/wrong room/.test(why.delta.nodes.find((n) => n.id === why.transform_id).description), "…the reason in the description");
  ok(!still.withdrawn_id && still.transform_id, "…a correction still measured does not withdraw");
  ok(!uo.transform_id && uo.delta.nodes[0].data.unit === "cm" && cu.unit === "cm" && cu.sources.unit === "file", "…the unit with no registration, kept and read back");
  ok(cd.unit === "cm" && cd.sources.unit === "file" && cdw.unit === "cm" && cdw.placed === false && cdw.withdrawn?.placement === "RT.old",
    "…a dev242 graph: the unit from the raw values, and still after a withdrawal");
  const mw = M.buildModelCardDelta(SEQ.arbitrary, { checksum: "sha256:" + "aa".repeat(32), node_id: "model.W", graph: g1 });
  ok(mw.ok && mw.withdrawn_id && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(mw.delta.nodes.find((n) => n.id === mw.transform_id).data.created_at),
    "…a withdrawal with no instant is stamped now (seconds, Z), as Python");
  ok(M.placementWithdrawnOf(g2, "model.W")?.placement === placed.transform_id && M.placementWithdrawnOf(g3, "model.W") === null, "…placementWithdrawnOf");
}

console.log(`model-card: ${checks} checks passed`);
