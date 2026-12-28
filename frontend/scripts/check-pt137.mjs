// MICRO-PT137 · the pure half, no browser:
//   p.6 the corner that flies away (handle-guard.ts); p.7 what somebody else
//   takes away of mine in the last 30 seconds (undone-by.ts); p.8 a person by
//   name (person-words.ts); p.9 no raw `wf.*` key on screen, «consegna
//   completa»; p.4 the seven points and the unit's measure, p.10 the two
//   writings of the placement — on graphs s3Dgraphy itself writes; p.3 the
//   sensor of the levelling.
//   node scripts/check-pt137.mjs
import * as esbuild from "esbuild"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { execFileSync } from "node:child_process";
import { part } from "./esito.mjs";
const FE = new URL("..", import.meta.url).pathname, SRC = path.join(FE, "src/"), S3D = path.join(FE, "../../s3Dgraphy"), PY = path.join(S3D, ".venv/bin/python");
globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };
globalThis.navigator ??= { language: "en" };
const load = async (contents) => {
  const b = await esbuild.build({ stdin: { contents, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", platform: "neutral",
    mainFields: ["module", "main"], define: { __EM_LAB__: "false", __APP_VERSION__: '"0"' }, loader: { ".json": "json", ".svg": "text", ".css": "text", ".png": "dataurl" } });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const H = await load(`export * from "./handle-guard"; export * from "./undone-by"; export * from "./person-words"; export * from "./space-admission"; export * from "./where-files"; export { SENSORS_FOR } from "./ingress-card";`);
const P = await load(`export * from "./place-model"; export { registrationInForce } from "./in-force";`);
const M = await load(`export * from "./proxy-measures"; export { ancestorsOf } from "./rules";`);
let n = 0, bad = 0;
const ok = (c, what, d) => { n++; if (!c) bad++; console.log(`  ${c ? "✓" : "✗"} ${what}${!c && d !== undefined ? ` — ${JSON.stringify(d).slice(0, 500)}` : ""}`); };
const eq = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), what, { got: a, want: b });

console.log("· p.6 the corner that flies away");
{
  const box = [[0, 0, 0], [3, 0.5, 2]], start = [1, 0, 1], eye = [1.5, -6, 1];
  const say = (dir, normal, point, o = {}) => H.landingRefused({ dir, normal, point, start, eye, box, ...o });
  eq(say([0, 1, 0], [0, 0, 1], [0, 1e9, 1]), "edge_on", "a front view, a horizontal plane: edge-on, refused");
  eq(say([0, 1, -0.08], [0, 0, 1], [1, 6, 1]), "edge_on", "4.6° over the plane: still edge-on");
  eq(say([0, 1, -0.5], [0, 0, 1], [1, 2, 1]), null, "the same plane from above: the corner lands");
  eq(say([0, 1, -0.2], [0, 0, 1], [1, 40, 1]), "far", "40 m away from a 3 m model: far, refused");
  eq(say([0, 1, 0], [0, 1, 0], [4, 0, 1]), null, "a metre outside the model, on a plane facing the camera: allowed");
  eq(say([0, 1, 0], [0, 1, 0], null), "edge_on", "no intersection at all: refused");
  eq(say([0, 1, 0], [0, 1, 0], [NaN, 0, 0]), "edge_on", "a number that is not one: refused");
  eq(say([0, 1, 0], [0, 1, 0], [200, 0, 1], { box: null }), "far", "no model drawn: measured on the camera's distance");
}

console.log("· p.7 somebody else takes away what I just did");
{
  const r = new H.RecentMine(), g = "g";
  r.note({ op: "add_node", id: "rm" }, g, 1000);
  r.note({ op: "add_edge", source: "ep", target: "rm", edge_type: "has_representation_model" }, g, 1000);
  r.note({ op: "update_field", node_id: "us1", field: "description" }, g, 1000);
  ok(r.hit({ op: "remove_node", id: "rm" }, g, 20_000), "my node, 19 seconds ago: mine");
  ok(r.hit({ op: "remove_node", node_id: "us1" }, g, 20_000), "a node I was writing on: mine");
  ok(r.hit({ op: "remove_edge", source: "ep", target: "rm", edge_type: "has_representation_model" }, g, 20_000), "my relation: mine");
  ok(!r.hit({ op: "remove_node", id: "rm" }, g, 31_001), "more than 30 seconds ago: not said");
  ok(!r.hit({ op: "remove_node", id: "other" }, g, 2000), "a node I did not touch: not said");
  ok(!r.hit({ op: "remove_node", id: "rm" }, "another graph", 2000), "…nor in another graph");
  ok(!r.hit({ op: "update_field", node_id: "us1", field: "name" }, g, 2000), "somebody changes the node I changed: an ordinary edit, not said");
  r.note({ op: "remove_node", id: "rm" }, g, 3000);
  ok(!r.hit({ op: "remove_node", id: "rm" }, g, 4000), "I removed it myself: not said");
  const plan = H.putBackPlan([{ mine: true, node: { id: "rm" }, pos: { x: 1 } }, { mine: false, node: { id: "theirs" } },
    { mine: false, edge: { id: "a", source: "ep", target: "rm" } }, { mine: false, edge: { id: "b", source: "ep", target: "us1" } },
    { mine: true, edge: { id: "c", source: "rm", target: "missing" } }], (id) => ["ep", "us1"].includes(id));
  eq([plan.nodes.map((x) => x.node.id), plan.edges.map((e) => e.id)], [["rm"], ["a"]], "«Put it back»: my node and what holds it; never theirs, never half a relation");
}

console.log("· p.8 a person by name");
{
  eq(H.personWords("0000-0002-1361-0014"), "0000-0002-1361-0014", "nobody known by it: the iD, never an invented name");
  eq(H.authorNameIn([{ node_type: "author", name: "Anna", data: { surname: "Prima", orcid: "https://orcid.org/0000-0002-1361-0014" } }], "0000-0002-1361-0014"), "Anna Prima", "the study's author with that iD, written as a URI");
  H.setPersonResolver((id) => (id === "0000-0002-1361-0014" ? "Anna Prima" : null));
  eq([H.personWords("https://orcid.org/0000-0002-1361-0014"), H.personWords(null)], ["Anna Prima", ""], "the name; nobody is «»");
}

console.log("· p.9 the words");
{
  const src = fs.readFileSync(path.join(SRC, "i18n.ts"), "utf8");
  const keys = [...src.matchAll(/^ {2}"(wf\.[^"]+)": /gm)].map((m) => m[1]);
  const twice = (k) => keys.filter((x) => x === k).length >= 2;
  // every family composed at run time, with every value the code can give it
  const roles = path.join(S3D, "src/s3dgraphy/places/roles.py");
  const engine = fs.existsSync(roles) ? /^KINDS = \(([^)]*)\)/m.exec(fs.readFileSync(roles, "utf8"))[1] : "";
  const kinds = new Set(["folder", "room", "cloud", "disk", "computer", "archive", "other", ...[...engine.matchAll(/"([a-z_]+)"/g)].map((m) => m[1])]);
  const missing = [...kinds].filter((k) => !twice(`wf.kind.${k}`));
  eq(missing, [], `every kind of place has its word, EN and IT (s3Dgraphy KINDS and the page's: ${[...kinds].join(", ")})`);
  for (const r of ["work", "other", "archive", "reference"]) ok(twice(`wf.role.${r}`), `the role ${r}`);
  const ui = fs.readFileSync(path.join(SRC, "where-files-ui.ts"), "utf8");
  ok(!/t\(`wf\.kind\.\$\{[^`]*`\)(?!;)/.test(ui.replace(/function placeKindWords[\s\S]*?\n\}/, "")), "the kind passes by placeKindWords everywhere: a kind nobody knows is «another place», not its key");
  ok(!/gir[oi] pien[oi]/i.test(src), "no «giro pieno» in any text");
  ok(/"wf\.g\.in_transit\.why": "[^"]*prossima consegna completa/.test(src) && /"pt136\.transit\.long": "[^"]*la consegna completa non è ancora passata/.test(src), "«consegna completa», with E.D.'s two sentences");
  ok(/"pt136\.transit\.long": "[^"]*full delivery/.test(src), "…and «full delivery» in English");
}

console.log("· p.3 the levelling's sensor");
{
  ok(H.SENSORS_FOR.levelling.includes("three_point_level") && Object.entries(H.SENSORS_FOR).every(([c, l]) => c === "levelling" || !l.includes("three_point_level")), "offered for the levelling only");
  const g = { nodes: [], edges: [] }, origins = { scale: "prior", levelling: "prior", orientation: "arbitrary", position: "arbitrary" };
  eq(H.spaceAdmission(g, { transform: { origins, sensors: { levelling: "three_point_level", scale: "measured_distance" } } }).signals, [], "on the levelling: no signal");
  eq(H.spaceAdmission(g, { transform: { origins, sensors: { scale: "three_point_level" } } }).signals, [{ code: "sensor_not_for_component", component: "scale", sensor: "three_point_level", measures: ["levelling"] }], "on the scale: signalled, the answer unchanged");
}

if (fs.existsSync(PY)) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pt137-"));
  try {
    execFileSync(PY, ["-c", `
import json, sys, itertools
sys.path.insert(0, sys.argv[2])
from s3dgraphy import api
from s3dgraphy.contract.connector import apply_delta_to_graph
from s3dgraphy.exporter.emjson_exporter import build_emjson
def graph_to_section(g):
    d = build_emjson(g)
    return d.get("graph") or list(d["graphs"].values())[0]
from s3dgraphy.api import promote_model_to_rm
import test_col3_rm_epoca_e_us_visibile as T
from s3dgraphy.nodes.georeferencing_node import RegistrationTransformNode as R
out = {}
# p.4 · a box of seven points, the unit's thickness 50 cm, kept
g = T._graph(); T._thickness(g, 50, "cm"); T._box(g)
out["box"] = {"g": graph_to_section(g), "diff": api.proxy_measure_differences(g)}
g = T._graph(); T._thickness(g, 60, "cm"); T._box(g)
out["agree"] = {"g": graph_to_section(g), "diff": api.proxy_measure_differences(g)}
# p.10b · an RM born of the node's route: no data.transform
g = T._load([{"id": "M", "node_type": "resource", "name": "M", "data": {"url": "m.glb", "resource_type": "3d_model"}},
  {"id": "DOC", "node_type": "document", "name": "D.1", "data": {}}, {"id": "US1", "node_type": "US", "name": "US1", "data": {}},
  {"id": "EP", "node_type": "EpochNode", "name": "now", "data": {"start_time": 2000, "end_time": 2026}}],
  [{"id": "d", "source": "DOC", "target": "M", "edge_type": "has_linked_resource"}, {"id": "u", "source": "US1", "target": "M", "edge_type": "has_linked_resource"}])
t = R("tmp", rotation=[[0, -1, 0], [1, 0, 0], [0, 0, 1]], scale=0.5, translation=[10.0, 20.0, 3.0], sensors={"scale": "measured_distance", "levelling": "three_point_level"}, **{f"{c}_origin": "prior" for c in R.COMPONENTS})
r = promote_model_to_rm(g, transform=t, document_id="DOC", model_id="M", author="E.D.", at="2026-12-27T10:00:00Z", epoch="EP")
sec = graph_to_section(g)
sec["nodes"] += [n if isinstance(n, dict) else n.to_dict() for n in r["delta"]["nodes"]]
sec["edges"] += list(r["delta"]["edges"])
out["promoted"] = {"ok": r["ok"], "msg": r["message"], "g": sec, "rm": r["rm_id"]}
json.dump(out, open(sys.argv[1] + "/out.json", "w"), default=str)
`, tmp, path.join(S3D, "tests")], { env: { ...process.env, PYTHONPATH: path.join(S3D, "src"), PYTHONDONTWRITEBYTECODE: "1" }, stdio: ["ignore", "ignore", "inherit"] });
    const o = JSON.parse(fs.readFileSync(path.join(tmp, "out.json"), "utf8"));
    console.log("· p.4 the seven points and the unit's measure");
    const isA = (t, cls) => M.ancestorsOf(t).includes(cls);
    eq(M.proxyMeasureDifferences(o.box.g, null, isA), o.box.diff, `the reading of s3Dgraphy proxy_measure_differences: ${o.box.diff.map((d) => `${d.quale} ${d.points_value} m / ${d.unit_value} ${d.unit_unit}`).join(", ")}`);
    eq([M.proxyMeasureDifferences(o.agree.g, null, isA), o.agree.diff], [[], []], "points and unit agree: nothing said");
    eq([M.roundToMm(0.60437, "m"), M.roundToMm(60.437, "cm"), M.roundToMm(0.6005, "m")], [0.604, 60.4, 0.601], "a measure from points, to the millimetre");
    console.log("· p.10 the two writings of the placement");
    ok(o.promoted.ok, `promote_model_to_rm admits it (${o.promoted.msg})`);
    const g = o.promoted.g, rm = g.nodes.find((x) => x.id === o.promoted.rm);
    ok(rm && !rm.data?.transform, "the RM the node writes has no data.transform");
    const xf = P.drawnXfOf(g, rm.id);
    ok(!!xf, "…and the Space still knows where it is");
    const p = P.xfToPlacement(xf);
    const near = (a, b) => Math.abs(a - b) < 1e-6;
    ok(near(p.s, 0.5) && [10, 20, 3].every((v, i) => near(p.t[i], v)) && near(p.R[0][1], -1) && near(p.R[1][0], 1), "drawn by the registration in force: scale 0.5, turned a quarter, at 10, 20, 3 — not at the origin", p);
    // T1 → T2 → T1
    const placeable = P.placeableOf(g, "M").placeable, decl = Object.fromEntries(["scale", "levelling", "orientation", "position"].map((c) => [c, { origin: "prior", sensor: c === "scale" ? "measured_distance" : c === "levelling" ? "three_point_level" : null, kept: true }]));
    const I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const commit = (s, t, at) => {
      const d0 = P.placementDelta({ placeable, rmId: rm.id, placement: { s, R: I, t }, decl, epochId: "EP", author: "a", at });
      const { delta, again } = P.chosenAgain(g, d0, "M", rm.id);
      for (const x of delta.nodes) if (!g.nodes.some((y) => y.id === x.id)) g.nodes.push(x);
      for (const x of delta.edges) if (!g.edges.some((y) => y.source === x.source && y.target === x.target && y.edge_type === x.edge_type)) g.edges.push(x);
      return { again, id: delta.nodes.find((x) => x.node_type === "registration_transform").id };
    };
    const t1 = commit(1, [1, 0, 0], "2026-12-27T11:00:00Z"), t2 = commit(1, [2, 0, 0], "2026-12-27T11:05:00Z");
    eq([P.registrationInForce(g, "M"), t2.again], [t2.id, false], "T1 then T2: T2 in force");
    const t3 = commit(1, [1, 0, 0], "2026-12-27T11:10:00Z");
    ok(t3.again && t3.id !== t1.id && P.registrationInForce(g, "M") === t3.id, "T1 chosen again: a new placement, equal to the first, in force", { t1, t3, inForce: P.registrationInForce(g, "M") });
    const of = (id) => { const d = g.nodes.find((x) => x.id === id).data; return [d.scale, d.translation, d.scale_origin, d.levelling_sensor]; };
    eq(of(t3.id), of(t1.id), "…the same numbers, origins and sensors");
    eq(commit(1, [1, 0, 0], "2026-12-27T11:15:00Z"), { again: false, id: t1.id }, "T1 while T1 is in force: nothing new to write") ;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
} else part("venv", "p.4 and p.10 against s3Dgraphy");
console.log(`check-pt137: ${n} checks, ${bad} FAILED`);
process.exit(bad ? 1 : 0);
