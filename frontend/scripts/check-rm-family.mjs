// MICRO-RS1 (E.D., 4 Dec 2026, «il master è un padre senza autorità») · the TS
// twin of s3Dgraphy `resources.rm_addresses` and `resources.family`.
//
//   node scripts/check-rm-family.mjs
//
// 1 · an RM's own address is read away at load: a duplicate of its resource's
//     dropped, a missing resource made with the SAME id s3Dgraphy mints (checked
//     against the library when its venv is beside), idempotent;
// 2 · the density rule on its edges (999, 1 000, 1 001, 10 000, 20 000, 50 000 m²);
// 3 · the family: the master proposed (the most resolved WITH COLOUR), a
//     tileset never, the geometry without colour for print, «no master» with
//     its head; a container's tiles; the two gestures' writes;
// 4 · with RS1_DATA (a folder of COPIES, never OneDrive): Templu Mare and the
//     Basilica open with no RM address and lose none.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const bundle = await esbuild.build({
  stdin: { contents: `export * from "./rm-family";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, loader: { ".json": "json" },
});
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
let n = 0;
const eq = (g, e, w) => { assert.deepEqual(g, e, `${w} — got ${JSON.stringify(g)}`); n++; };
const ok = (c, w) => { assert.ok(c, w); n++; };

const vg = (doc) => {
  const by = new Map(doc.graph.nodes.map((x) => [x.id, x]));
  return {
    node: (id) => by.get(id),
    out: (id, t) => doc.graph.edges.filter((e) => e.source === id && e.edge_type === t).map((e) => e.target),
    into: (id, t) => doc.graph.edges.filter((e) => e.target === id && e.edge_type === t).map((e) => e.source),
  };
};

// 1 · the migration
{
  const doc = { graph: { nodes: [
    { id: "rm", node_type: "representation_model", name: "Survey_2015_egm2008", data: { url: "../RB/cesium/Survey_2015_egm2008.3tz", tileset_path: "../RB/cesium/Survey_2015_egm2008.3tz", is_tileset: true } },
    { id: "r1", node_type: "resource", name: "Survey_2015_egm2008", data: { url: "../RB/cesium/Survey_2015_egm2008.3tz", packaging: "archive" } },
    { id: "m2", node_type: "representation_model", name: "Podio", data: { url: "models/podio.glb" } },
  ], edges: [{ id: "l", source: "rm", target: "r1", edge_type: "has_linked_resource" }] } };
  const r = M.migrateRmAddresses(doc);
  eq(r, { hats: 2, duplicates: 1, moved: 1 }, "two hats read: one duplicate dropped, one resource made");
  const rm = doc.graph.nodes.find((x) => x.id === "rm");
  ok(rm.data.url === undefined && rm.data.tileset_path === undefined && rm.data.is_tileset === true, "the RM keeps is_tileset, not the address");
  const rid = M.rmAddressResourceId("m2", "models/podio.glb");
  const made = doc.graph.nodes.find((x) => x.id === rid);
  ok(made && made.data.url === "models/podio.glb" && made.data.tier === "distribution" && made.data.packaging === "file", "the resource made: a distribution with the address");
  ok(doc.graph.edges.some((e) => e.source === "m2" && e.target === rid && e.edge_type === "has_linked_resource"), "…linked");
  eq(M.migrateRmAddresses(doc), { hats: 0, duplicates: 0, moved: 0 }, "idempotent");
  eq(M.normLocator("..\\RB/./cesium//X.3tz"), "rb/cesium/x.3tz", "the locator as compared");
  // the same id as s3Dgraphy
  const PY = new URL("../../../s3Dgraphy/.venv/bin/python", import.meta.url).pathname;
  if (existsSync(PY)) {
    const py = execFileSync(PY, ["-c", "import sys;from s3dgraphy.resources.rm_addresses import resource_id_for as f;print(f(sys.argv[1],sys.argv[2]))", "m2", "models/podio.glb"]).toString().trim();
    eq(rid, py, "the resource id is s3Dgraphy's");
  } else console.log("· s3Dgraphy's venv not beside: the id cross-check skipped");
}

// 2 · the density rule
for (const [area, regime, polygons, tiles] of [[999, "full", 9990000, 1], [1000, "full", 10000000, 1], [1001, "descending", 10000000, 1],
  [10000, "descending", 10000000, 1], [20000, "descending", 10000000, 1], [50000, "tiles", 8333333, 3]]) {
  const r = M.masterDensity(area);
  eq([r.regime, r.polygons, r.tiles_needed, r.territory], [regime, polygons, tiles, regime === "tiles"], `${area} m²`);
}
eq(M.masterDensity(10000).density, 1000, "10 000 m² → 1 000 / m²");
eq(M.masterDensity(20000).density, 500, "20 000 m² → the floor");
eq(M.densityCheck(12000000, 800).split, true, "over the cap: split");

// 3 · the family
{
  const lod = (id, input, output, level) => [
    { id, node_type: "DTCProcessNode", name: id, data: { dtc_kind: "lod_generation", parameters: { level } } },
    [{ id: `${id}i`, source: id, target: input, edge_type: "dtc_had_input" }, { id: `${id}o`, source: id, target: output, edge_type: "dtc_had_output" }]];
  const [p0, e0] = lod("p0", "vhr", "l0", "LOD0");
  const [p1, e1] = lod("p1", "l0", "l1", "LOD1");
  const doc = { graph: { nodes: [
    { id: "rm", node_type: "representation_model", name: "Podio", data: {} },
    { id: "vhr", node_type: "resource", name: "Podio VHR", data: { url: "vhr.ply", tier: "master", master_kind: "very_high_resolution", primitives: { faces: 40000000 } } },
    { id: "l0", node_type: "resource", name: "Podio LOD0", data: { url: "", packaging: "file_set", primitives: { faces: 6000000 } } },
    { id: "f1", node_type: "resource_file", name: "podio.obj", data: { url: "podio.obj" } },
    { id: "f2", node_type: "resource_file", name: "podio_T.png", data: { url: "podio_T.png", media_type: "image/png" } },
    { id: "l1", node_type: "resource", name: "Podio LOD1", data: { url: "podio_l1.glb", use: ["web"], primitives: { faces: 1500000 } } },
    { id: "ts", node_type: "resource", name: "Podio tileset", data: { url: "podio.3tz", tier: "master", packaging: "archive" } },
    { id: "c", node_type: "RepresentationModelNodeGroup", name: "Survey2015", data: {} },
    p0, p1,
  ], edges: [
    { id: "a", source: "rm", target: "vhr", edge_type: "has_linked_resource" },
    { id: "b", source: "rm", target: "ts", edge_type: "has_linked_resource" },
    { id: "h1", source: "l0", target: "f1", edge_type: "has_file" }, { id: "h2", source: "l0", target: "f2", edge_type: "has_file" },
    { id: "m", source: "rm", target: "c", edge_type: "is_in_representation_model_group" },
    ...e0, ...e1] } };
  const g = vg(doc);
  const f = M.familyOf(g, "rm");
  eq([f.master.state, f.master.id, f.master.color_verified], ["proposed", "l0", true], "the master proposed: the most resolved with colour");
  eq(f.alternatives.map((r) => r.id), ["ts"], "the tileset is an alternative, whatever tier it says");
  eq(f.print_candidates, ["vhr"], "the geometry without colour, denser: for print");
  eq(f.versions.find((r) => r.id === "l1").lod_level, "lod1", "a distribution with its level");
  eq(f.master.density.within_cap, true, "the master within the cap");
  const c = M.familyOf(g, "c");
  eq([c.kind, c.master.state, c.tiles[0].id, c.tiles[0].master_state], ["container", "absent", "rm", "proposed"], "the container: its tiles");
  ok(c.tiles[0].levels.includes("lod0") && c.tiles[0].levels.includes("lod1"), "…with their levels");
  eq(M.planConfirmMaster(g, "ts", "x", "t"), { refused: "tileset" }, "a tileset cannot be confirmed");
  eq(M.planConfirmMaster(g, "vhr", "x", "t"), { refused: "no_colour" }, "nor a geometry without colour");
  const w = M.planConfirmMaster(g, "l0", "0000-0002-1825-0097", "2026-12-04T10:00:00Z").writes;
  eq(w.at(-1), { id: "l0", set: { tier: "master", master_kind: "complete", master_confirmed: { by: "0000-0002-1825-0097", at: "2026-12-04T10:00:00Z" } }, clear: [] }, "«Confirm as master» writes");
  Object.assign(doc.graph.nodes.find((x) => x.id === "l0").data, w.at(-1).set);
  eq(M.familyOf(g, "rm").master.state, "confirmed", "…and the master is confirmed");
  eq(M.planMarkAsPrint(g, "vhr").writes[0], { id: "vhr", set: { tier: "distribution", use: ["print"] }, clear: ["master_kind"] }, "«Mark as print» writes");
  const solo = { graph: { nodes: [
    { id: "rm", node_type: "representation_model", name: "Survey_2015_egm2008", data: { is_tileset: true } },
    { id: "r", node_type: "resource", name: "Survey_2015_egm2008", data: { url: "S.3tz", packaging: "archive" } }],
    edges: [{ id: "l", source: "rm", target: "r", edge_type: "has_linked_resource" }] } };
  const sf = M.familyOf(vg(solo), "rm");
  eq([sf.master.state, sf.head?.name], ["absent", "Survey_2015_egm2008"], "no master: a legitimate state, with its head");
}

// 4 · the copies of the datasets
const DATA = process.env.RS1_DATA;
if (DATA) {
  for (const name of ["TempluMare_v13.em.json", "Basilica.em.json"]) {
    const p = `${DATA}/${name}`;
    if (!existsSync(p)) { console.log(`· ${p}: not here`); continue; }
    assert.ok(!p.includes("OneDrive"), "copies only");
    const raw = JSON.parse(readFileSync(p, "utf8"));
    for (const g of Object.values(raw.graphs)) {
      const before = new Set(g.nodes.filter((x) => M.HAT_TYPES.includes(x.node_type)).flatMap((x) => [x.data?.url, x.data?.tileset_path]).filter(Boolean).map(M.normLocator));
      const res0 = new Set(g.nodes.filter((x) => x.node_type === "resource").map((x) => M.normLocator(x.data?.url)).filter(Boolean));
      const r = M.migrateRmAddresses({ graph: g });
      const after = new Set(g.nodes.filter((x) => x.node_type === "resource" || x.node_type === "resource_file").map((x) => M.normLocator(x.data?.url)).filter(Boolean));
      ok(!g.nodes.some((x) => M.HAT_TYPES.includes(x.node_type) && (x.data?.url || x.data?.tileset_path)), `${name}: no RM address left`);
      ok([...before].every((u) => after.has(u)) && [...res0].every((u) => after.has(u)), `${name}: nothing lost`);
      if (before.size) console.log(`· ${name}: ${JSON.stringify(r)}`);
    }
  }
}
console.log(`check-rm-family: ${n} checks passed`);
