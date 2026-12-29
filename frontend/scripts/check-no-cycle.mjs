// MICRO-PT124 · NO CYCLE IN TIME FROM A GESTURE — executable check.
//
//   node scripts/check-no-cycle.mjs            (pure + store + a big study)
//   npm run build && node scripts/check-no-cycle.mjs   (+ the built page, EN and IT)
//
//  1 · the relations that count are the datamodel's, the twin of s3Dgraphy's
//      `ordering_edges()` / `same_time_edges()` (+ has_same_time) — asked of
//      the Python next door when it is there; cuts, overlies, fills, abuts and
//      every reverse read the right way round;
//  2b · the parity cases shared with s3Dgraphy (testdata/no-cycle-parity.json,
//      one copy, proved identical to tests/fixtures/no-cycle-parity.json);
//  2 · the guardian (`checkRelations`): a unit with itself, a direct
//      contradiction, a long road, a contemporaneity between ordered units, an
//      order between contemporaries, the reverses, several relations together,
//      epochs left out, a knot already in the data left alone (only a NEW cycle
//      is refused); the probe of the connector agrees with it;
//  3 · the store: `addEdge` refused alone (nothing written, no op, no step, the
//      hook told), refused inside a batch (the gesture taken back WHOLE, ops
//      included in a room), `unguarded` and remote ops pass, Undo/Redo never
//      blocked, the index followed in place, `addSubgraph({guard})`, the sheet's
//      `applyPlan` answers false;
//  4 · the warning of a cycle from outside leads to its relations, one taken away;
//  5 · a big study made here (BASILICA=<a real copy>): times of the index,
//      of a check, of the probe, of 300 relations written in one batch;
//  6 · the built page (dist/index.html), EN and IT: the connector dragged on a
//      target that closes a cycle (⊘ before letting go, nothing written, the
//      sentence, «Show the road», «Turn it round» one Undo), the handle's
//      «↑ above», the edge menu, the «Add ▸ existing» list, the sheet, the
//      Issues fix, a retype, a copy into another graph, a script, the AI/host
//      delta that is NOT refused, a file with a cycle that opens, Undo/Redo.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { part, skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const SRC = path.join(FE, "src/");
const load = async (entry) => {
  const b = await esbuild.build({ entryPoints: [SRC + entry], bundle: true, format: "esm", write: false, logLevel: "silent", loader: { ".json": "json" } });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64") + `#${entry}`);
};
let checks = 0;
const ok = (c, what, info) => { assert.ok(c, `${what}${info !== undefined ? ` — ${JSON.stringify(info).slice(0, 800)}` : ""}`); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };

const N = await load("no-cycle.ts");
const I = await load("issues.ts");
const Mo = await load("model.ts");
const SH = await load("sheet.ts");

// ── 1 · the relations that count ─────────────────────────────────────────────
const ord = N.orderingEdges();
for (const [k, v] of Object.entries({ is_after: true, cuts: true, overlies: true, fills: true, abuts: true,
  is_before: false, is_cut_by: false, is_overlain_by: false, is_filled_by: false, is_abutted_by: false }))
  eq(ord[k], v, `order: ${k} (source newer = ${v})`);
eq(N.sameTimeEdges(), ["bonded_to", "equals", "has_same_time", "is_bonded_to", "is_physically_equal_to"], "contemporaneity");
for (const k of ["has_property", "is_part_of", "has_first_epoch", "contrasts_with", "changed_from", "is_in_activity", "extracted_from"])
  ok(!N.isTimeRelation(k), `${k} orders nothing in time`);
const S3D = path.resolve(FE, "../../s3Dgraphy/src");
if (fs.existsSync(path.join(S3D, "s3dgraphy"))) {
  try {
    const out = execFileSync("python3", ["-I", "-c", `import sys, json; sys.path.insert(0, ${JSON.stringify(S3D)})
from s3dgraphy.edges import get_connections_datamodel as g
dm = g(); print(json.dumps({"ord": dm.ordering_edges(), "same": sorted(dm.same_time_edges())}))`], { encoding: "utf8" });
    const py = JSON.parse(out.trim().split("\n").pop());
    eq(ord, py.ord, "parity with s3Dgraphy ordering_edges()");
    eq(N.sameTimeEdges().filter((x) => x !== "has_same_time"), py.same, "parity with s3Dgraphy same_time_edges() (+ has_same_time)");
  } catch (e) { part("venv", `parity with s3Dgraphy: ${String(e.message).split("\n")[0]}`); }
} else part("venv", "parity with s3Dgraphy");

// ── 2 · the guardian ─────────────────────────────────────────────────────────
const U = (id, t = "US") => ({ id, name: id, node_type: t });
const E = (s, t, et = "is_after", id = `${s}_${et}_${t}`) => ({ id, source: s, target: t, edge_type: et });
const units = ["A", "B", "C", "D", "X", "Y"].map((x) => U(x));
const ixOf = (edges, nodes = units) => new N.CycleIndex(nodes, edges);
const chk = (edges, rels, nodes) => N.checkRelations(ixOf(edges, nodes), rels.map(([s, t, et = "is_after"]) => ({ source: s, target: t, edge_type: et })));
// self
eq(chk([], [["A", "A"]])?.kind, "self", "a unit after itself");
eq(chk([], [["A", "A", "has_same_time"]])?.kind, "self", "a unit contemporary with itself");
// direct
{
  const r = chk([E("B", "A")], [["A", "B"]]);
  eq([r?.kind, r?.newer, r?.older, r?.road.length, r?.direct?.id], ["order", "A", "B", 1, "B_is_after_A"], "direct: A after B while B after A");
  eq(N.cycleWords(r, (x) => x, (k, p) => `${k}|${p.n}|${p.o}`), "cycle.order|A|B", "the sentence of a direct contradiction");
}
// a long road
{
  const r = chk([E("B", "C"), E("C", "D"), E("D", "A")], [["A", "B"]]);
  eq([r?.kind, N.roadUnits(r), r?.direct], ["order", ["B", "C", "D", "A"], null], "a road B → C → D → A, no single relation to turn");
  eq(N.roadWords(r, (x) => x), "B → C → D → A", "the road in words");
}
// no cycle: the same direction again, a parallel branch
ok(!chk([E("A", "B"), E("B", "C")], [["A", "C"]]), "A after C while A after B after C: no cycle");
ok(!chk([E("A", "B")], [["C", "B"]]), "a sibling: no cycle");
// contemporaneity between ordered units
eq(chk([E("A", "B"), E("B", "C")], [["C", "A", "has_same_time"]])?.kind, "same", "C contemporary with A while A after B after C");
eq(chk([E("A", "B")], [["A", "B", "bonded_to"]])?.kind, "same", "bonded_to (implies has_same_time) between ordered units");
ok(!chk([E("A", "B", "has_same_time")], [["A", "B", "equals"]]), "contemporary twice: no cycle");
// order between contemporaries, and across contemporaries
eq(chk([E("A", "B", "has_same_time")], [["A", "B"]])?.kind, "order", "A after B while A = B");
{
  const r = chk([E("B", "C"), E("C", "X", "has_same_time"), E("X", "A")], [["A", "B"]]);
  eq([r?.kind, N.roadWords(r, (x) => x)], ["order", "B → C = X → A"], "a road across a contemporaneity");
}
// the reverses, read the right way round
ok(!!chk([E("A", "B", "is_before")], [["A", "B", "is_after"]]), "A is_before B (B newer), then A after B: a cycle");
ok(!chk([E("A", "B", "is_before")], [["B", "A", "is_after"]]), "A is_before B and B after A: the same fact, no cycle");
ok(!!chk([E("A", "B", "cuts")], [["B", "A", "cuts"]]), "A cuts B, B cuts A: cycle");
ok(!!chk([E("A", "B", "is_cut_by")], [["A", "B", "cuts"]]), "A is cut by B, A cuts B: cycle");
ok(!chk([E("A", "B", "is_cut_by")], [["B", "A", "overlies"]]), "A is cut by B, B overlies A: no cycle");
ok(!!chk([E("A", "B", "fills")], [["A", "B", "is_filled_by"]]), "fills / is_filled_by");
ok(!!chk([E("A", "B", "abuts")], [["B", "A", "abuts"]]), "abuts both ways");
ok(!!chk([E("A", "B", "overlies")], [["A", "B", "is_overlain_by"]]), "overlies / is_overlain_by");
// several together
{
  const r = chk([], [["A", "B"], ["B", "C"], ["C", "A"]]);
  eq([r?.kind, r?.edge.source, r?.edge.target], ["order", "C", "A"], "three relations together: the third closes the cycle");
  ok(!chk([], [["A", "B"], ["B", "C"], ["A", "C"]]), "three relations together, no cycle");
  ok(!!chk([], [["A", "Z1"], ["Z1", "A"]]), "two relations through a unit not yet in the graph (a node of the same gesture)");
}
// epochs left out
{
  const nodes = [...units, U("EP", "EpochNode")];
  ok(!chk([E("A", "EP")], [["EP", "A"]], nodes), "relations touching an epoch are not time between units");
}
// a knot in the data is left alone; a NEW cycle is refused
{
  const k = [E("A", "B"), E("B", "A", "is_after", "BA")];
  const ix = ixOf(k);
  eq(ix.knots(), 1, "a knot in the data");
  ok(!N.checkRelations(ix, [{ source: "A", target: "B", edge_type: "cuts" }]), "inside the knot already there: passes");
  ok(!N.checkRelations(ix, [{ source: "C", target: "D", edge_type: "is_after" }]), "elsewhere: passes");
  ok(!!N.checkRelations(ix, [{ source: "B", target: "C", edge_type: "is_after" }, { source: "C", target: "A", edge_type: "is_after" }]), "a new cycle through the knot: refused");
}
// the probe agrees with the guardian (random graph)
{
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const ids = Array.from({ length: 40 }, (_, i) => `n${i}`);
  const edges = [];
  for (let i = 0; i < 70; i++) {
    const a = Math.floor(rnd() * 40), b = Math.floor(rnd() * 40);
    if (a === b) continue;
    const et = rnd() < 0.15 ? "has_same_time" : rnd() < 0.5 ? "is_after" : "is_before";
    edges.push(E(ids[a], ids[b], et, `e${i}`));
  }
  const ix = new N.CycleIndex(ids.map((x) => U(x)), edges);
  let agree = 0, refused = 0;
  for (const from of ids.slice(0, 10)) {
    const p = N.connectorProbe(ix, from);
    for (const to of ids) for (const et of ["is_after", "is_before", "has_same_time", "cuts"]) for (const asSource of [true, false]) {
      const [s, t] = asSource ? [from, to] : [to, from];
      const g = !!N.checkRelations(ix, [{ source: s, target: t, edge_type: et }]);
      eq(p.wouldClose(to, et, asSource), g, `probe ${s} —${et}→ ${t}`); agree++; if (g) refused++;
    }
  }
  ok(refused > 20, `the probe agrees with the guardian (${agree} pairs, ${refused} refused)`);
}

// ── 2b · MICRO-PT128 p.4 · the parity cases shared with s3Dgraphy ─────────────
// testdata/no-cycle-parity.json is ONE copy of s3Dgraphy's
// tests/fixtures/no-cycle-parity.json (written by its make_no_cycle_parity.py,
// checked there by test_rip4_guardiano_dei_cicli.py): proved byte-identical
// when s3Dgraphy is next door, then every case answered here as there.
{
  const { createHash } = await import("node:crypto");
  const mine = fs.readFileSync(path.join(FE, "testdata/no-cycle-parity.json"));
  const theirs = path.resolve(FE, "../../s3Dgraphy/tests/fixtures/no-cycle-parity.json");
  const sha = (b) => createHash("sha256").update(b).digest("hex");
  if (fs.existsSync(theirs)) eq(sha(mine), sha(fs.readFileSync(theirs)), "parity cases · the copy is byte-identical to s3Dgraphy's tests/fixtures/no-cycle-parity.json");
  else part("venv", "the shared cases are s3Dgraphy's, byte for byte");
  const fx = JSON.parse(String(mine));
  const answer = (r) => r === null ? null : { kind: r.kind, newer: r.newer, older: r.older,
    edge: [r.edge.source, r.edge.target, r.edge.edge_type],
    road: r.road.map((st) => [st.from, st.rel, st.to, st.edge.id ?? null]), direct: r.direct?.id ?? null };
  const asRel = ([s, t, et]) => ({ source: s, target: t, edge_type: et });
  for (const c of fx.cases) eq(answer(N.checkRelations(new N.CycleIndex(c.nodes, c.edges), c.relations.map(asRel))), c.expect, `parity case · ${c.name}`);
  const rc = fx.random, ixr = new N.CycleIndex(rc.nodes, rc.edges);
  let same = 0, refused = 0;
  const differ = [];
  rc.relations.forEach((r, i) => {
    const got = answer(N.checkRelations(ixr, [asRel(r)]));
    if (JSON.stringify(got) === JSON.stringify(rc.expect[i])) same++; else differ.push({ r, got, want: rc.expect[i] });
    if (got) refused++;
  });
  eq(differ.slice(0, 3), [], `parity random · ${same}/${rc.relations.length} relations answered as s3Dgraphy (${refused} refused)`);
  ok(fx.cases.length >= 20 && refused > 20, `parity · ${fx.cases.length} cases and ${refused} random refusals read`);
}

// ── 3 · the store ────────────────────────────────────────────────────────────
const mk = (edges = []) => new Mo.DocumentStore({ header: { id: "pt124", name: "pt124" },
  graph: { nodes: units.map((n) => ({ ...n })), edges: edges.map((e) => ({ ...e })) }, layout: { positions: {} } });
const said = [];
Mo.DocumentStore.onCycleRefused = (st, r) => said.push(r);
{
  const st = mk([E("B", "A")]);
  const ops = []; st.onOp((o) => ops.push(o));
  const n0 = st.doc.graph.edges.length;
  const got = st.addEdge("A", "B", "is_after");
  eq([st.doc.graph.edges.length, ops.length, st.canUndo, got.id, said.length, said[0]?.kind], [n0, 0, false, "", 1, "order"], "refused alone: nothing written, no op, no step, said");
  // inside a batch: the node and the relation before it go too
  said.length = 0;
  const res = st.batch(() => {
    st.addNode({ id: "N1", name: "N1", node_type: "US" });
    st.addEdge("N1", "A", "is_after");
    st.addEdge("A", "B", "is_after");
    return true;
  });
  eq([res, !!st.node("N1"), st.doc.graph.edges.length, said.length, st.canUndo], [undefined, false, n0, 1, false], "refused in a batch: the gesture taken back whole");
  // a relation that does not close anything
  st.addEdge("C", "D", "is_after");
  ok(st.doc.graph.edges.length === n0 + 1 && st.canUndo, "a good relation is written, one step");
}
{
  // in a room: the acts of the refused gesture go back as operations
  const st = mk([E("B", "A")]);
  Mo.DocumentStore.liveHistory = () => true;
  const ops = []; st.onOp((o) => ops.push(o));
  st.batch(() => { st.addEdge("C", "D", "is_after"); st.addEdge("A", "B", "is_after"); });
  Mo.DocumentStore.liveHistory = null;
  const kinds = ops.map((o) => o.op);
  eq([st.doc.graph.edges.filter((e) => e.source === "C").length, kinds.includes("add_edge"), kinds.includes("delete_edge")], [0, true, true], "in a room: what the gesture sent is taken back by operations", kinds);
}
{
  // unguarded (a file, an import, a host's delta) and remote ops pass
  const st = mk([E("B", "A")]);
  st.unguarded(() => st.addEdge("A", "B", "is_after"));
  ok(st.doc.graph.edges.some((e) => e.source === "A" && e.target === "B"), "unguarded: a cycle from outside goes in");
  const st2 = mk([E("B", "A")]);
  st2.applyRemoteOp({ op: "add_edge", edge: { id: "r1", source: "A", target: "B", edge_type: "is_after" } });
  ok(st2.doc.graph.edges.some((e) => e.id === "r1"), "a remote op with a cycle goes in");
  // work goes on beside the knot; a new cycle is still refused
  st2.addEdge("C", "D", "is_after");
  ok(st2.doc.graph.edges.some((e) => e.source === "C"), "beside a knot, work goes on");
  said.length = 0;
  st2.addEdge("D", "C", "is_after");
  ok(said.length === 1 && !st2.doc.graph.edges.some((e) => e.source === "D" && e.target === "C"), "a new cycle beside a knot: refused");
}
{
  // Undo and Redo are never blocked: a cycle made by undoing a removal comes back
  const st = mk([E("B", "A")]);
  st.unguarded(() => st.addEdge("A", "B", "is_after"));
  const e = st.doc.graph.edges.find((x) => x.source === "A" && x.target === "B");
  st.deleteEdge(e);
  st.undo();
  ok(st.doc.graph.edges.some((x) => x.source === "A" && x.target === "B"), "Undo brings back a relation of a cycle");
  st.redo(); st.undo();
  ok(st.doc.graph.edges.some((x) => x.source === "A" && x.target === "B"), "Redo / Undo again, never blocked");
}
{
  // the index followed in place: 3 relations in one batch, the third refused
  const st = mk();
  said.length = 0;
  st.batch(() => { st.addEdge("A", "B", "is_after"); st.addEdge("B", "C", "is_after"); st.addEdge("C", "A", "is_after"); });
  eq([st.doc.graph.edges.length, said.length, said[0] && N.roadUnits(said[0])], [0, 1, ["A", "B", "C"]], "a cycle made inside one gesture is seen (index followed in place)");
  // a deletion inside the gesture rebuilds it
  const st2 = mk([E("B", "A")]);
  const ok2 = st2.batch(() => { st2.deleteEdge(st2.doc.graph.edges[0]); st2.addEdge("A", "B", "is_after"); return true; });
  ok(ok2 === true && st2.doc.graph.edges.length === 1 && st2.doc.graph.edges[0].source === "A", "turned round in one step (delete + add): passes");
}
{
  // addSubgraph: guarded on request only
  const st = mk([E("B", "A")]);
  said.length = 0;
  eq(st.addSubgraph([], [E("A", "B", "is_after", "s1")], { share: true, guard: true }), { nodes: 0, edges: 0 }, "a section moved by hand with a cycle: refused");
  eq(st.addSubgraph([], [E("A", "B", "is_after", "s1")], { share: true }), { nodes: 0, edges: 1 }, "a host's delta with a cycle: not refused");
}
{
  // the sheet's plan: false when refused
  const st = mk([E("B", "A")]);
  const plan = { acts: [{ op: "addEdge", source: "A", target: "B", edgeType: "is_after" }], notes: [] };
  eq(SH.applyPlan(st, plan, () => null), false, "the sheet's applyPlan answers false when the guardian refuses");
}

// ── 4 · the warning of a cycle from outside ──────────────────────────────────
{
  const doc = { header: {}, graph: { nodes: units, edges: [E("A", "B"), E("B", "A", "is_after", "BA")] } };
  let removed = null;
  const iss = I.issues({ doc, nodes: units, t: (k, p) => `${k}${p ? JSON.stringify(p) : ""}`, isUnit: () => true,
    fixers: { removeRelation: { placeholder: "x", edgeLabel: (e) => e, run: (id) => { removed = id; } } } });
  const cyc = iss.find((i) => i.rule === "cycle");
  ok(cyc && cyc.fix?.kind === "pick" && cyc.fix.options.length === 2, "the cycle's warning offers its relations", cyc);
  cyc?.fix.run(cyc.fix.options[1].value);
  ok(removed === cyc?.fix.options[1].value, "…and one is taken away");
}

// ── 5 · a big study ──────────────────────────────────────────────────────────
// (it was a copy of the Basilica left in /tmp; MICRO-PT141: made here, invented —
// 3000 units on 60 levels, 9000 relations each from a newer level to an older one,
// and ONE knot already in the data. A real copy: BASILICA=<em.json>, its knot too)
const times = {};
{
  let d;
  if (process.env.BASILICA) d = JSON.parse(fs.readFileSync(process.env.BASILICA, "utf8"));
  else {
    const L = 60, W = 50, nodes = [], edges = [];
    const at = (l, i) => `u${l}_${((i % W) + W) % W}`;
    for (let l = 0; l < L; l++) for (let i = 0; i < W; i++) nodes.push({ id: at(l, i), node_type: "US", name: `US${l}-${i}`, data: {} });
    const rel = (s, t) => edges.push({ id: `e${edges.length}`, source: s, target: t, edge_type: "is_after" });
    for (let l = 1; l < L; l++) for (let i = 0; i < W; i++) { rel(at(l, i), at(l - 1, i)); rel(at(l, i), at(l - 1, i * 7 + 3)); if (l > 4) rel(at(l, i), at(l - 5, i * 13 + 1)); }
    rel(at(30, 1), at(30, 2)); rel(at(30, 2), at(30, 1));
    d = { header: { id: "big", name: "big" }, active_graph_id: "g", graphs: { g: { graph_id: "g", name: "big", nodes, edges } } };
  }
  const gid = d.active_graph_id ?? Object.keys(d.graphs)[0];
  const g = d.graphs[gid];
  const st = new Mo.DocumentStore({ header: d.header, graph: g, layout: d.layout });
  let t0 = performance.now(); const ix = st.timeIndex(); times.index = performance.now() - t0;
  eq(ix.knots(), 1, "a big study: one knot in the data");
  const ids = [...ix.idx.keys()];
  t0 = performance.now();
  let refusedB = 0;
  for (let i = 0; i < 2000; i++) if (N.checkRelations(ix, [{ source: ids[(i * 7919) % ids.length], target: ids[(i * 104729) % ids.length], edge_type: "is_after" }])) refusedB++;
  times.check = (performance.now() - t0) / 2000;
  t0 = performance.now(); const p = N.connectorProbe(ix, ids[100]); times.probe = performance.now() - t0;
  t0 = performance.now(); for (const x of ids) p.wouldClose(x, "is_after"); times.hover = (performance.now() - t0) / ids.length;
  // 300 relations in ONE gesture (a paste, a copy): the index followed in place
  const before = g.edges.length;
  t0 = performance.now();
  st.batch(() => { for (let i = 0; i < 300; i++) { const s = ids[(i * 31) % ids.length], tt = ids[(i * 31 + 1) % ids.length]; if (!st.checkTime([{ source: s, target: tt, edge_type: "is_after" }])) st.addEdge(s, tt, "is_after"); } });
  times.batch300 = performance.now() - t0;
  ok(st.doc.graph.edges.length > before, "a big study: relations written in one gesture");
  ok(times.index < 50 && times.check < 2 && times.probe < 20 && times.hover < 0.05, "a big study: fast (no stutter)", times);
  console.log(`  a big study: ${g.nodes.length} nodes, ${before} edges; index ${times.index.toFixed(1)} ms, a check ${(times.check * 1000).toFixed(1)} µs, probe ${times.probe.toFixed(2)} ms, hover ${(times.hover * 1000).toFixed(2)} µs, 300 in one gesture ${times.batch300.toFixed(0)} ms; ${refusedB}/2000 random relations refused`);
}

console.log(`check-no-cycle · pure + store: ${checks} checks ✓`);

// ── 6 · the built page ───────────────────────────────────────────────────────
const DIST = path.join(freshDist(), "index.html");
async function loadPw() {
  for (const t of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!t) continue;
    try { const m = await import(t); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const pw = await loadPw();
if (!pw || !fs.existsSync(DIST) || process.env.NO_PAGE) {
  part([!pw && "playwright", !fs.existsSync(DIST) && "build", process.env.NO_PAGE && "option"], "the page");
  console.log(`check-no-cycle · ${checks} checks ✓`);
  process.exit(0);
}
const { pageChecks } = await import("./check-no-cycle-page.mjs");
const n = await pageChecks({ pw, DIST, FE, ok, eq });
console.log(`check-no-cycle · ${checks} checks ✓ (page: ${n})`);
