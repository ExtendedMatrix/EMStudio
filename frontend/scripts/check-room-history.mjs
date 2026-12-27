// TAVOLO 2 · the history of a ROOM's document: an undo is an operation.
//
//   node scripts/check-room-history.mjs
//
// Measured on the table of 12 Oct 2026 (prova 2): `undo()` put US6 back on A's
// screen only — no frame left, B and the room kept the value A had abandoned —
// and entering a room left `dirty: true` with one undo step that undid nothing.
// This holds the store's half of the cure, with no socket: the operations an
// undo emits are what `hubSendLocal` sends, through the app's own translation
// (`hub.opsForLocalChange`).
import * as esbuild from "esbuild";
import assert from "node:assert/strict";

const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (entry) => {
  const b = await esbuild.build({ entryPoints: [`${SRC}${entry}`], bundle: true,
                                  format: "esm", write: false });
  return import("data:text/javascript;base64," +
    Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const M = await load("model.ts");
const H = await load("hub.ts");

let checks = 0;
const ok = (cond, what) => { assert.ok(cond, what); checks++; };
const eq = (got, want, what) => {
  assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`);
  checks++;
};

// MICRO-PT63 · the test editors are nobody: Test editor A and B (not real people's iDs)
const { applyOp: crdtApply } = await load("crdt.ts");
const ME = "0000-0000-0000-001X";
const OTHER = "0000-0000-0000-0028";
const document = () => ({
  header: { format: "em.json", version: "1.0" },
  graph: { graph_id: "tavolo", name: "Tavolo", nodes: [
    { id: "US6", node_type: "US", name: "US 6", description: "prima",
      data: { created_at: "2026-10-12T07:00:00Z", created_by: OTHER } },
    { id: "US7", node_type: "US", name: "US 7",
      data: { created_at: "2026-10-12T07:00:00Z", created_by: OTHER } },
  ], edges: [] },
});

const room = new M.DocumentStore(document());
M.DocumentStore.liveHistory = (st) => st === room;
M.setRoomAuthor(ME);
const sent = [];
const notes = [];
room.onOp((op) => sent.push(...H.opsForLocalChange(op)));
room.onHistory((n) => notes.push(n));

// ── entering: the layout computed for a document that came without one ──────
room.setLayout({ positions: { US6: { x: 0, y: 0, w: 10, h: 10 } } }, { initial: true });
eq([room.undoDepth, room.dirty], [0, false],
   "entry · the computed layout is not a step and does not dirty the document");

// ── an edit, then its undo: an OPERATION, with the old value and a new clock ─
room.updateNode("US6", { name: "US 6 · prima dell'undo" });
const edit = sent.at(-1);
eq([edit.op, edit.field, edit.value], ["update_field", "name", "US 6 · prima dell'undo"],
   "undo · the edit leaves as an update_field");
ok(/\.\d{3}Z$/.test(edit.ts), "undo · …with the clock of an operation (milliseconds)");
eq(room.node("US6").data.field_clocks.name.by, ME,
   "undo · …and the local clock carries the room's identity for this session");
await new Promise((r) => setTimeout(r, 3));
room.undo();
const back = sent.at(-1);
eq([back.op, back.field, back.value], ["update_field", "name", "US 6"],
   "undo · the undo LEAVES: the previous value, as an update_field");
ok(back.ts > edit.ts, "undo · …under a NEW clock, later than the edit it takes back");
eq(room.node("US6").name, "US 6", "undo · …and this screen shows the previous value");
eq(notes.at(-1), { kind: "undo", fields: 1, acts: 0, skipped: [] },
   "undo · the Log is told what left");

room.redo();
eq([sent.at(-1).field, sent.at(-1).value], ["name", "US 6 · prima dell'undo"],
   "redo · the redo leaves too, with the value the undo took back");
eq(room.node("US6").name, "US 6 · prima dell'undo", "redo · …and shows it");

// ── somebody else's operation is not a step of my history ───────────────────
const depth = room.undoDepth;
room.applyRemoteOp({ op: "update_node", node_id: "US7", patch: { name: "US 7 · di B" } });
eq(room.undoDepth, depth, "remote · an operation from somebody else pushes no step");

// ── a field somebody wrote after me is theirs: the undo leaves it alone ─────
room.updateNode("US6", { description: "mia" });
const n = sent.length;
const theirs = { ts: new Date(Date.now() + 1000).toISOString(), by: OTHER };
room.adoptRoomField("US6", "description", "di B, dopo", theirs, false);
room.undo();
eq(sent.length, n, "skip · nothing leaves for a field somebody wrote after me");
eq(room.node("US6").description, "di B, dopo", "skip · …their value stays");
eq(notes.at(-1).skipped, [{ nodeId: "US6", field: "description" }],
   "skip · …and the Log is told which field was not undone");

// ── structure: a node made by the step is removed, an edge put back ─────────
room.addNode({ id: "US8", node_type: "US", name: "US 8" });
room.undo();
eq(sent.at(-1).op, "remove_node", "structure · undoing a creation sends remove_node");
ok(!room.node("US8"), "structure · …and the node is gone here");
room.addEdge("US6", "US7", "is_after");
room.deleteEdge(room.doc.graph.edges.find((e) => e.source === "US6"));
room.undo();
eq(sent.at(-1).op, "add_edge", "structure · undoing an edge's removal sends add_edge");
ok(room.doc.graph.edges.some((e) => e.source === "US6" && e.target === "US7"),
   "structure · …and the relation is back here");

// ── a deletion of one's own comes back: an operation too ────────────────────
// THE DECISION CHANGED (E.D., 27 Dec 2026, 18:21 — MICRO-PT138): until dev.223 an
// undo of a deletion in a room was refused and said («the room keeps its
// tombstone»); since the rebirth of a stable id (MICRO-PT136/137, s3dgraphy
// dev248) whoever deletes can undo their own deletion.
const under7 = JSON.parse(JSON.stringify(room.node("US7")));
const by7 = room.node("US7").data.created_by;
room.setLayout({ positions: { US6: { x: 0, y: 0, w: 10, h: 10 }, US7: { x: 40, y: 80, w: 10, h: 10 } } }, { initial: true });
room.deleteNode("US7");
const tomb = sent.at(-1);
eq([tomb.op, room.node("US7") === undefined], ["remove_node", true], "delete · the deletion leaves as remove_node");
let before = sent.length;
room.undo();
const came = sent.slice(before);
eq(came.map((o) => o.op), ["add_node", "add_edge"], "delete · its undo LEAVES: the node, then the relation that went with it");
eq([came[0].id, room.node("US7").data.created_by], ["US7", by7], "delete · …the same node, still of who made it");
// the relay signs a DECLARED birth with the hand that sends it: the op declares none, and is dated by the undo
eq([came[0].node.data.created_by, came[0].node.data.created_at, came[0].ts > tomb.ts], [undefined, undefined, true], "delete · …and the operation declares no birth, dated by the undo");
{ // the room's copy (the node under its tombstone) after the two operations, signed by the relay
  const copy = { nodes: [JSON.parse(JSON.stringify(under7))], edges: [] };
  crdtApply(copy, { ...tomb, author: ME }); crdtApply(copy, { ...came[0], author: ME });
  const d = copy.nodes[0].data;
  eq([d.created_by, !!d.removed && !(Object.values(d.field_clocks).some((c) => c.ts > d.removed.ts))], [by7, false], "delete · …in the room's copy it is alive, of who made it");
}
ok(Object.values(came[0].node.data.field_clocks).some((c) => c.ts > tomb.ts), "delete · …later than its removal, so the room's tombstone gives way");
eq(room.doc.layout.positions.US7, { x: 40, y: 80, w: 10, h: 10 }, "delete · …where it was");
eq([notes.at(-1).back, notes.at(-1).acts, notes.at(-1).left], [["US 7"], 2, undefined], "delete · the Log is told what came back");
ok(room.doc.graph.edges.some((e) => e.source === "US6" && e.target === "US7"), "delete · …the relation too, here");

// the ROOM's side, the same algebra (crdt.ts = s3dgraphy crdt.py): a copy that had the tombstone
const C = await load("crdt.ts");
const copy = { nodes: JSON.parse(JSON.stringify(document().graph.nodes)), edges: [] };
C.applyOp(copy, { ...tomb, author: ME });
ok(C.isRemoved(copy.nodes.find((n) => n.id === "US7")), "room · the other copy holds the tombstone");
for (const o of came) C.applyOp(copy, { ...o, author: ME });
ok(!C.isRemoved(copy.nodes.find((n) => n.id === "US7")) && C.liveEdges(copy).length === 1, "room · …and the undo brings node and relation back there");

room.redo();
ok(!room.node("US7") && sent.at(-1).op === "remove_node", "redo · the deletion is done again, as an operation");
room.undo();
ok(!!room.node("US7"), "redo · …and undone again");

// somebody puts it back first: theirs stands, said, nothing sent
room.deleteNode("US7");
const hers = JSON.parse(JSON.stringify(came[0].node));
hers.description = "rimesso da un altro";
const LATER = new Date(Date.now() + 1000).toISOString();
hers.data.field_clocks = { name: { ts: LATER, by: OTHER }, description: { ts: LATER, by: OTHER } };
room.applyCrdtOp({ op: "add_node", id: "US7", node: hers, ts: LATER, author: OTHER });
before = sent.length;
room.undo();
eq(sent.length, before, "theirs · somebody has put it back already: the undo sends nothing");
eq([room.node("US7").description, notes.at(-1).left], ["rimesso da un altro", [{ nodeId: "US7", name: "US 7", by: OTHER, why: "back" }]],
   "theirs · …their node stands, and the Log is told whose it is");

// somebody wrote on it meanwhile: it comes back with THEIR value
const pause = () => new Promise((r) => setTimeout(r, 5));
room.updateNode("US6", { data: { ...room.node("US6").data, note: "mia" } });
await pause();
const meanwhile = new Date().toISOString();      // after my note, BEFORE my deletion: it reaches this page late
await pause();
room.deleteNode("US6");
room.noteMissed({ op: "update_field", node_id: "US6", field: "data.note", value: "scritto intanto", ts: meanwhile, author: OTHER });
before = sent.length;
room.undo();
eq(room.node("US6").data.note, "scritto intanto", "meanwhile · the undo does not cover what another hand wrote");
eq(notes.at(-1).kept, [{ nodeId: "US6", name: room.node("US6").name, field: "data.note", by: OTHER }], "meanwhile · …and says it");
eq(sent[before].node.data.field_clocks["data.note"].by, OTHER, "meanwhile · …under their clock, on the wire too");

// a relation whose other end is gone does not come back hanging
room.addNode({ id: "US9", node_type: "US", name: "US 9" });
room.addEdge("US9", "US7", "is_after");
room.deleteNode("US9");
room.applyCrdtOp({ op: "remove_node", id: "US7", ts: new Date(Date.now() + 5000).toISOString(), author: OTHER });
before = sent.length;
room.undo();
eq(sent.slice(before).map((o) => o.op), ["add_node"], "ends · the node is back, the relation towards a node somebody removed is not");

// ── outside a room nothing changed: a snapshot, and no operation ────────────
const file = new M.DocumentStore(document());
const fileSent = [];
file.onOp((op) => fileSent.push(op));
file.updateNode("US6", { name: "x" });
file.undo();
eq([file.node("US6").name, fileSent.length], ["US 6", 1],
   "file · outside a room an undo restores the snapshot and sends nothing");
M.setRoomAuthor(null);
M.DocumentStore.liveHistory = null;

console.log(`room-history: ${checks} checks passed`);
