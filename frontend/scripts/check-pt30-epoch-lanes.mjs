// MICRO-PT30 (E.D. and Simone Berto, 9 Dec 2026) · an epoch made, dated,
// nested, freed, deleted by ONE client gives the OTHER client's Matrix the same
// lanes. Two clients simulated: two `DocumentStore`s, A's own operations
// translated as they leave for the room (`opsForLocalChange`) and applied to B
// by the room's algebra (`applyCrdtOp`), then B's lanes followed as the page
// does (`followRoomEpochs`, epoch-lanes.ts). Plus the sources: the remote path
// calls it, and the Matrix does not count a removed edge or epoch.
//
//   node scripts/check-pt30-epoch-lanes.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseHTML } from "linkedom";

const SRC = new URL("../src/", import.meta.url).pathname;
let checks = 0;
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };
const ok = (cond, what) => { assert.ok(cond, what); checks++; };
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { window: win, document: doc } = parseHTML("<!doctype html><html><body></body></html>");
globalThis.window = win; globalThis.document = doc;
const load = async (what) => {
  const b = await esbuild.build({ stdin: { contents: what, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const M = await load(`export { DocumentStore } from "./model"; export { opsForLocalChange } from "./hub";
  export { isRemoved } from "./crdt"; export * from "./epoch-lanes";`);

// ── 1 · pure pieces ─────────────────────────────────────────────────────────
const typeOf = (id) => ({ e1: "EpochNode", u1: "US" })[id];
ok(M.opTouchesEpochs({ op: "add_node", node: { id: "e9", node_type: "EpochNode" } }, typeOf), "an epoch born touches the epochs");
ok(M.opTouchesEpochs({ op: "remove_node", id: "e1" }, typeOf), "an epoch removed touches them");
ok(M.opTouchesEpochs({ op: "update_field", node_id: "e1", field: "data.start_time" }, typeOf), "an epoch dated touches them");
ok(M.opTouchesEpochs({ op: "add_edge", edge_type: "has_sub_epoch", source: "e1", target: "e2" }, typeOf), "a nesting touches them");
ok(M.opTouchesEpochs({ op: "remove_edge", edge_type: "has_first_epoch", source: "u1", target: "e1" }, typeOf), "a unit leaving an epoch touches them");
ok(!M.opTouchesEpochs({ op: "update_field", node_id: "u1", field: "name" }, typeOf), "a unit renamed does not");
ok(!M.opTouchesEpochs({ op: "add_edge", edge_type: "is_after", source: "u1", target: "u2" }, typeOf), "a stratigraphic edge does not");
ok(M.edgeRemoved({ attributes: { removed: { ts: "2026-12-11T03:14:47.798Z" } } }), "an edge's tombstone is in attributes.removed");
ok(!M.edgeRemoved({ attributes: { created_at: "x" } }), "…and an edge without it is alive");
ok(!M.isRemoved({ attributes: { removed: { ts: "2026-12-11T03:14:47.798Z" } } }),
   "crdt.isRemoved reads only data.removed (the nodes' rule): why the Matrix needs edgeRemoved");
{ // open / close keep the rest rigid
  const L = { swimlanes: [{ epoch_id: "a", y: 0, height: 100 }, { epoch_id: "b", y: 100, height: 100 }], positions: { u: { x: 0, y: 150, w: 10, h: 10 } } };
  M.openLane(L, "n", 1, () => true, 200);
  eq(L.swimlanes.map((l) => [l.epoch_id, l.y]).sort((p, q) => p[1] - q[1]), [["a", 0], ["n", 100], ["b", 300]], "a lane opened in the middle pushes the ones below");
  eq(L.positions.u.y, 350, "…and the units below by its height");
  ok(M.closeEmptyLane(L, "n"), "an empty lane closes");
  eq(L.swimlanes.map((l) => [l.epoch_id, l.y]), [["a", 0], ["b", 100]], "…and the stack closes up");
  eq(L.positions.u.y, 150, "…the units back where they were");
  ok(!M.closeEmptyLane(L, "b"), "a lane with a unit in it does not close by itself (a relayout does it)");
}

// ── 2 · two clients ─────────────────────────────────────────────────────────
const fresh = () => ({ version: "3", graph: { graph_id: "pt30", nodes: [], edges: [] }, layout: { swimlanes: [], positions: {} } });
const A = new M.DocumentStore(fresh());
const B = new M.DocumentStore(fresh());
const dead = (x) => M.isRemoved(x);
let relayouts = 0;
let tick = 0;
const T0 = Date.now();
const wire = (from, to) => from.onOp((op) => {
  for (const w of M.opsForLocalChange(op, null)) {
    const nesting = (w.op === "add_edge" || w.op === "remove_edge") && w.edge_type === "has_sub_epoch";
    const touches = M.opTouchesEpochs(w, (id) => to.node(id)?.node_type);
    // the relay stamps the author and the clock (ws.py); a clock that only
    // grows, as the room's does between two gestures
    // MICRO-PT49 · from NOW, not from a fixed day: the local stamps are the
    // real clock's, and a relay frozen at 2026-12-11T10:00Z lost every
    // last-writer-wins to them from the next day on (B's delete never reached A)
    to.applyCrdtOp(JSON.parse(JSON.stringify({ ...w, author: "0000-0000-0000-000A", ts: new Date(T0 + (++tick) * 10).toISOString() })));
    if (touches) { const r = M.followRoomEpochs(to.doc.graph, dead, to.doc.layout, null, nesting); if (r.relayout) relayouts++; }
  }
});
wire(A, B); wire(B, A);
// the lanes as the Matrix draws them: top-level, live, top to bottom
const lanes = (s) => {
  const live = new Set(s.liveNodes().filter((n) => n.node_type === "EpochNode").map((n) => n.id));
  return (s.doc.layout.swimlanes ?? []).filter((l) => live.has(l.epoch_id) && s.parentEpoch(l.epoch_id) == null)
    .sort((a, b) => a.y - b.y).map((l) => s.node(l.epoch_id)?.name);
};
const same = (what) => eq(lanes(B), lanes(A), `B's lanes = A's after «${what}»`);

const e1 = A.addEpochAt(0, "Epoch 1", 100, 200).id; same("A creates Epoch 1");
const e2 = A.addEpochAt(0, "Epoch 2", 200, 300).id; same("A creates Epoch 2 on top");
const e3 = A.addEpochAt(0, "Epoch 3").id; same("A creates an undated Epoch 3 (top)");
eq(lanes(B), ["Epoch 3", "Epoch 2", "Epoch 1"], "…in the order of A's screen");
A.setEpochBound(e3, "start", "300"); A.setEpochBound(e3, "end", "400"); same("A dates Epoch 3");
const before = relayouts;
A.makePhaseOf(e3, e2); same("A makes Epoch 3 a phase of Epoch 2");
ok(relayouts > before, "…and B's view is relaid (its units change band)");
eq(B.parentEpoch(e3), e2, "B sees the phase");
const before2 = relayouts;
A.makeTopEpoch(e3);
// (A's own lane comes from em-core on A's page — `restructureEpochs` — and
// reaches B as a whole layout frame; the model alone has none to compare)
ok(lanes(B).includes("Epoch 3"), "A makes it an epoch again: B opens its lane");
ok(relayouts > before2, "…and relays its view (the phase's units leave the band)");
eq(B.parentEpoch(e3), null, "B: the removed nesting is a tombstone, not a parent");
const e4 = B.addEpochAt(0, "Epoch 4", 400, 500).id; same("B creates Epoch 4 (the other way)");
B.deleteEpoch(e3); same("B deletes Epoch 3");
ok(!(A.doc.layout.swimlanes ?? []).some((l) => l.epoch_id === e3), "A's archive has no lane left for the dead epoch");
for (const id of [e4, e2, e1]) A.deleteEpoch(id);
same("A deletes every epoch");
eq(lanes(B), [], "B has no lane left");

// ── 3 · the sources ─────────────────────────────────────────────────────────
const main = readFileSync(`${SRC}main.ts`, "utf8");
const matrix = readFileSync(`${SRC}views/matrix.ts`, "utf8");
const model = readFileSync(`${SRC}model.ts`, "utf8");
const i18n = readFileSync(`${SRC}i18n.ts`, "utf8");
const hub = main.slice(main.indexOf("function hubApplyRemote("), main.indexOf("function structuralSubject("));
ok(/opTouchesEpochs\(message/.test(hub), "the remote path reads whether the op touches the epochs, before it lands");
ok(/if \(epochs\) followRemoteEpochs\(target/.test(hub), "…and follows the lanes when it does");
ok(/matrixViewSig = ""/.test(hub) && /matrixViewMaybeStale\(\)/.test(hub), "a relayout owed asks the view's layout again");
ok(!/edge_type === "has_sub_epoch"\) phaseIds/.test(matrix) && /has_sub_epoch" && !edgeRemoved\(e\)\) phaseIds/.test(matrix), "the Matrix: a removed nesting is not a phase");
ok(/if \(isRemoved\(epoch as unknown/.test(matrix), "the Matrix: no lane for a removed epoch");
ok(/e\.target === phaseId && !edgeRemoved\(e\)/.test(model), "parentEpoch skips a removed nesting");
ok(/classOf\(n\.node_type\) === "EpochNode"\s*\n\s*&& !isRemoved\(n/.test(main), "em-core's view input has no removed epoch");
const keys = [...i18n.matchAll(/"room\.epochLanes":/g)].length;
eq(keys, 2, "room.epochLanes in English and Italian");

console.log(`check-pt30-epoch-lanes: ${checks} checks passed`);
