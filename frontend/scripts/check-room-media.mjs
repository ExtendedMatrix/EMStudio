// MICRO-PT109 · the photographs and the model of a room, the pure half:
//   · ONE way to the bytes (store-url.ts): `sha256:<hex>` and
//     `asset/sha256:<hex>`, with the checksum or without, to the store of the
//     room asked; offline, the address as written (no host invented); the
//     store base of a room; what the node's refusals mean (401, 403, 403 with
//     an embargo, 404); the type from the graph, never from the address;
//   · the fixture with the room's shape, state (a): US 1 has 3 photographs and
//     the model among its media (media.ts dropped them: «0 media»), its
//     unit images (unit-images.ts dropped them too); US 42 and US 25 are named
//     and absent — said (absent-units.ts: 24 photos and 1 model, 1 photo), their
//     files seen through mediaOf on the absent id, no unit invented;
//   · state (b): the RM in the epoch «current state», metric (prior), «not to
//     scale» only when the server's placement measured nothing; a model with no
//     registration at all says nothing;
//   · PARITY with s3Dgraphy (../../s3Dgraphy/.venv): the model node that
//     `build_photogrammetry_delta` writes from the server's record
//     (`url: asset/sha256:…`) is read by the page as the fixture's.
//
//   node scripts/check-room-media.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { roomBytes, stateA, stateB, opsAtoB } from "./pt109-fixture.mjs";

const SRC = new URL("../src/", import.meta.url).pathname;
const b = await esbuild.build({
  stdin: { contents: `export * from "./store-url"; export { mediaOf } from "./media"; export { unitImages, locatorOfNode } from "./unit-images";
    export { typeKeyOf } from "./file-type"; export { absentUnits } from "./absent-units"; export { notToScale, isMetric } from "./place-model";
    export { describeFile } from "./file-states";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, logLevel: "silent",
});
const M = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));

let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };

// ── 1 · one way to the bytes ────────────────────────────────────────────────
const HEX = "ab".repeat(32);
const BASE = "https://nodo.test/v1/rooms/prova-pt109/asset/";
eq(M.storeAddress({ url: `asset/sha256:${HEX}` }, BASE, "prova-pt109"), `${BASE}sha256:${HEX}`, "asset/sha256: WITHOUT a checksum → the room's store (it was a relative path looked for on the disk)");
eq(M.storeAddress({ url: `sha256:${HEX}` }, BASE, "prova-pt109"), `${BASE}sha256:${HEX}`, "sha256: without a checksum → the room's store");
eq(M.storeAddress({ url: `asset/sha256:${HEX.toUpperCase()}`, checksum: `sha256:${HEX}` }, BASE, "prova-pt109"), `${BASE}sha256:${HEX}`, "with the checksum: the same, lowercase");
eq(M.storeAddress({ url: `asset/sha256:${HEX}` }, null, null), `asset/sha256:${HEX}`, "offline: the address as written (no host invented)");
eq(M.storeAddress({ url: `https://elsewhere.example/x.jpg`, residency: "reference" }, BASE, "prova-pt109"), "https://elsewhere.example/x.jpg", "a reference keeps its url");
eq([M.isDigestOnly(`sha256:${HEX}`), M.isDigestOnly(`asset/sha256:${HEX}`), M.isDigestOnly("foto/T15.jpg"), M.isDigestOnly(`${BASE}sha256:${HEX}`)],
   [true, true, false, false], "isDigestOnly: the two short forms, not a path, not a full store URL");
eq(M.roomStoreBase("https://nodo.test/em/", "podere sette"), "https://nodo.test/em/v1/rooms/podere%20sette/asset/", "the store base of a room on a node");
eq(M.roomStoreBase("", "x"), null, "…no node, no base");
eq([M.assetWhy(401), M.assetWhy(403, "this asset is under embargo until 2027-06-30 — until then…"), M.assetWhy(403, "these bytes have no licence declared"),
    M.assetWhy(404), M.assetWhy(410), M.assetWhy(0)], ["expired", "embargo", "refused", "missing", "missing", "unreachable"], "the node's refusals, each its cause");
eq(M.embargoUntil("this asset is under embargo until 2027-06-30 — until then it is readable"), "2027-06-30", "…the embargo's date read");
eq(M.typeKeyOf({ name: "scatto-001", data: { url: `asset/sha256:${HEX}`, media_type: "image/jpeg" } }), "file.jpg", "the type from media_type, not from the address");
eq(M.typeKeyOf({ name: "x", data: { url: `asset/sha256:${HEX}` } }), "", "an address that is a digest says no type");
eq(M.describeFile({ nodes: [{ id: "r", name: "scatto-001", data: { url: `asset/sha256:${HEX}` } }], edges: [] }, "r").file, "scatto-001", "a digest is not a file name in the archive's rows");

// ── 2 · state (a): the room of today ────────────────────────────────────────
const bytes = roomBytes({ w: 40, h: 30 });
const A = stateA(bytes);
const gA = A.graph;
const m1 = M.mediaOf(gA, "US1");
eq([m1.filter((x) => x.medium === "image").length, m1.filter((x) => x.medium === "3d").length], [3, 1], "US 1: 3 photographs and the model among its media (it was «0 media»)");
ok(m1.every((x) => x.locator), "…each with its locator (the digest)");
eq(M.unitImages(gA, "US1").flatMap((g) => g.items).length, 3, "US 1's unit images: the 3 photographs (unit-images dropped sha256:)");
eq(M.locatorOfNode(gA.nodes.find((n) => n.id === "scatto-002")), `sha256:${bytes.photos[1]}`, "locatorOfNode keeps a digest locator");
const abs = M.absentUnits(gA);
eq(abs.map((a) => [a.id, a.photos.length, a.models.length, a.others.length]), [["US42", 24, 1, 0], ["US25", 1, 0, 0]],
   "named and absent: US42 by 24 photos and 1 model, US25 by 1 photo — US1 is not absent");
eq(M.mediaOf(gA, "US42").length, 25, "the media of the absent US 42: its 24 photographs and its model, seen from the row");
eq(M.mediaOf(gA, "US25").map((x) => x.id), ["US25.photo.1"], "…and US 25's photograph");
eq(gA.nodes.some((n) => n.id === "US42" || n.id === "US25"), false, "no unit invented");
eq(M.mediaOf(gA, "nobody").length, 0, "an id nobody names has no media");
{
  const gR = JSON.parse(JSON.stringify(gA));
  gR.nodes.push({ id: "US25", node_type: "US", name: "US25", data: { removed: true } });
  eq(M.absentUnits(gR).map((a) => a.id), ["US42"], "a unit removed on purpose is a trace, not an absence to report");
}
// the store addresses of every photograph and of the model, from the fixture's data
const addrs = gA.nodes.filter((n) => n.node_type === "resource").map((n) => M.storeAddress(n.data, BASE, "prova-pt109"));
ok(addrs.every((u) => /^https:\/\/nodo\.test\/v1\/rooms\/prova-pt109\/asset\/sha256:[0-9a-f]{64}$/.test(u)), "every resource of the room (both forms, with and without checksum) reaches the room's store");
eq(new Set(addrs).size, 26, "…26 distinct files: 25 photographs and the model");

// ── 3 · state (b): document + RM + epoch «current state» ────────────────────
const B = stateB(bytes);
ok(M.isMetric(B.graph, "RM42"), "(b) the RM is metric (scale_origin prior)");
eq(M.notToScale(B.graph, "RM42"), false, "…not «not to scale»");
eq(M.notToScale(stateB(bytes, "arbitrary").graph, "RM42"), true, "a server's placement declared arbitrary: «not to scale» said");
{
  const g = stateB(bytes).graph;
  for (const n of g.nodes) if (n.id === "REG42") delete n.data.scale_origin;
  eq(M.notToScale(g, "RM42"), true, "…an undeclared scale is «I don't know», never metric: said");
  g.edges = g.edges.filter((e) => e.edge_type !== "has_registration_transform");
  eq(M.notToScale(g, "RM42"), false, "a model with no registration at all (placed by hand) says nothing");
}
eq(M.mediaOf(B.graph, "US1").filter((x) => x.medium === "3d").length >= 1, true, "(b) US 1 still shows its model among its media");
const ops = opsAtoB(A.MODEL);
eq([ops.filter((o) => o.op === "add_node").length, ops.filter((o) => o.op === "add_edge").length], [3, 6], "(c) 3 nodes and 6 edges take (a) to (b)");

// ── 4 · parity with s3Dgraphy's photogrammetry delta ────────────────────────
const PY = process.env.PYTHON ?? new URL("../../../s3Dgraphy/.venv/bin/python", import.meta.url).pathname;
if (fs.existsSync(PY)) {
  const code = `
import json, sys
from s3dgraphy import api as em
hexd = sys.argv[1]
ref = "sha256:" + hexd
run = em.build_photogrammetry_delta(input_resources=["scatto-001"], output_model=em.produced_model(ref, url="asset/" + ref,
      media_type="model/gltf-binary", residency="resident", name="US 42 · NodeODM model"),
      author="0000-0002-1825-0097", mode="local", acquisition="ACQ42", subject="US42", at="2026-12-23T18:50:00Z")
d = dict(run) if not hasattr(run, "get") else run
nodes = d.get("nodes") or (d.get("delta") or {}).get("nodes") or []
edges = d.get("edges") or (d.get("delta") or {}).get("edges") or []
print(json.dumps({"ok": d.get("ok"), "nodes": nodes, "edges": edges}, default=str))
`;
  let out = null;
  try { out = JSON.parse(execFileSync(PY, ["-I", "-c", code, bytes.model], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim().split("\n").pop()); }
  catch (e) { console.log(`  · s3Dgraphy parity not run: ${String(e.stderr ?? e.message).split("\n").filter(Boolean).pop()}`); }
  if (out) {
    ok(out.ok, "s3Dgraphy builds the delta of the series");
    const mn = out.nodes.find((n) => n.node_type === "resource" && /model/i.test(String(n.data?.resource_type ?? n.data?.dtc_kind ?? n.name)));
    ok(mn, "…its model node");
    eq(mn.data.url, `asset/sha256:${bytes.model}`, "…addressed as the fixture's: asset/sha256:<hex>");
    eq(M.storeAddress(mn.data, BASE, "prova-pt109"), `${BASE}sha256:${bytes.model}`, "…the page reaches its bytes in the room's store");
    const g = { nodes: [{ id: "US1", node_type: "US", name: "US1" }, ...out.nodes],
      edges: [...out.edges, { id: "l", source: "US1", target: mn.id, edge_type: "has_linked_resource" }] };
    eq(M.mediaOf(g, "US1").filter((x) => x.medium === "3d").map((x) => x.id), [mn.id], "…and shows it among a unit's media as a 3D model (media_type)");
    const fixtureKeys = Object.keys(A.graph.nodes.find((n) => n.id === A.MODEL).data).sort();
    ok(["url", "checksum", "residency", "media_type", "resource_type"].every((k) => fixtureKeys.includes(k) && k in mn.data),
      "…the fixture's model carries the fields the delta writes (url, checksum, residency, media_type, resource_type)");
    const rmIn = out.nodes.some((n) => /representation_model/.test(n.node_type)) || out.edges.some((e) => e.edge_type === "has_representation_model");
    console.log(`  · today's delta writes ${rmIn ? "an RM" : "NO RM, no document, no epoch"}: state (b) is the shape of PT113 / hat_as_representation_model`);
  }
} else console.log("  · s3Dgraphy venv not found: parity skipped");

console.log(`check-room-media: ${checks} checks passed`);
