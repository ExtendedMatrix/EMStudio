// P4.1 · executable check of src/crdt.ts — the algebra, and its PARITY with Python.
//
//   node scripts/check-crdt.mjs
//
// Two implementations that never meet must be comparable on something. That
// something is `testdata/crdt-parity.json` — the SAME file as
// `s3Dgraphy/tests/fixtures/crdt-parity.json` — and the canonical digest it
// carries. If either side changes its mind about a tie-break, a fallback or a
// field clock, the digests part company and this fails instead of two projects
// quietly diverging on somebody's disk.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (entry) => {
  const b = await esbuild.build({ entryPoints: [`${SRC}${entry}`], bundle: true,
                                  format: "esm", write: false });
  return import("data:text/javascript;base64," +
    Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const C = await load("crdt.ts");
const K = await load("container.ts");

let checks = 0;
const ok = (cond, what) => { assert.ok(cond, what); checks++; };
const eq = (got, want, what) => {
  assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`);
  checks++;
};

const ANNA = "0000-0000-0000-0028";   // Test editor B
const BRUNO = "0000-0000-0000-001X";  // Test editor A: the smaller iD, as before
const T1 = "2026-08-13T10:00:00Z";
const T2 = "2026-08-13T11:00:00Z";
const T3 = "2026-08-13T12:00:00Z";

const node = (id = "US1", data) => ({ id, node_type: "US", name: id,
                                      ...(data ? { data } : {}) });
const section = (...nodes) => ({ graph_id: "scavo", name: "Scavo",
                                 nodes: nodes.map((n) => structuredClone(n)), edges: [] });
const digest = (s) => K.contentDigest({ graphs: { [s.graph_id]: s },
                                        active_graph_id: s.graph_id });

// ── 1 · commutatività ───────────────────────────────────────────────────────
{
  const base = node("US1", { created_at: T1, created_by: ANNA });
  const l1 = [
    { op: "update_field", node_id: "US1", field: "description", value: "muro in opus",
      ts: T2, author: ANNA },
    { op: "update_field", node_id: "US1", field: "data.value", value: "1.20",
      ts: T2, author: ANNA },
  ];
  const l2 = [
    { op: "update_field", node_id: "US1", field: "description",
      value: "muro di fondazione", ts: T3, author: BRUNO },
    { op: "add_node", node: node("US2"), ts: T2, author: BRUNO },
  ];
  const a = section(base); C.applyOps(a, [...l1, ...l2]);
  const b = section(base); C.applyOps(b, [...l2, ...l1]);
  eq(digest(a), digest(b), "L1∘L2 and L2∘L1 converge");
  const us1 = a.nodes.find((n) => n.id === "US1");
  eq(us1.description, "muro di fondazione", "…on the more recent value");
  eq(us1.data.value, "1.20", "…keeping the field nobody contested");
}

// ── 2 · idempotenza ─────────────────────────────────────────────────────────
{
  const s = section(node("US1", { created_at: T1, created_by: ANNA }));
  const op = { op: "update_field", node_id: "US1", field: "description",
               value: "muro", ts: T2, author: ANNA };
  const first = C.applyOp(s, op);
  const after = digest(s);
  const second = C.applyOp(s, op);
  ok(first.applied && !second.applied, "the second application does nothing");
  eq(second.reason, "idempotent", "…and says why");
  eq(digest(s), after, "…the state is byte-identical");

  const late = C.applyOp(s, { op: "update_field", node_id: "US1",
                              field: "description", value: "vecchio",
                              ts: T1, author: BRUNO });
  eq(late.reason, "stale", "a late op is refused as stale, not applied");
  eq(s.nodes[0].description, "muro", "…and the newer value stands");
}

// ── 3 · delete vs edit ──────────────────────────────────────────────────────
{
  const s = section(node("US1", { created_at: T1, created_by: ANNA }));
  C.applyOp(s, { op: "update_field", node_id: "US1", field: "description",
                 value: "edit", ts: T1, author: ANNA });
  C.applyOp(s, { op: "remove_node", id: "US1", ts: T2, author: BRUNO });
  ok(C.isRemoved(s.nodes[0]), "a deletion later than the edit wins");
  eq(s.nodes.length, 1, "…the node stays in the RECORD (it is a tombstone)");
  eq(C.liveNodes(s).length, 0, "…and the VIEW hides it");

  C.applyOp(s, { op: "update_field", node_id: "US1", field: "description",
                 value: "ci ripenso", ts: T3, author: ANNA });
  ok(!C.isRemoved(s.nodes[0]), "an edit later than the deletion resurrects it");
  eq(C.liveNodes(s).length, 1, "…deliberately, and visibly");
}

// ── 4 · field-level ─────────────────────────────────────────────────────────
{
  const mine = node("US1", { created_at: T1, created_by: ANNA, modified_at: T2,
                             modified_by: ANNA,
                             field_clocks: { description: { ts: T2, by: ANNA } } });
  mine.description = "muro in opus";
  const theirs = node("US1", { created_at: T1, created_by: ANNA, modified_at: T3,
                               modified_by: BRUNO, dating: "II sec. d.C.",
                               field_clocks: { "data.dating": { ts: T3, by: BRUNO } } });
  theirs.description = "base";
  const out = C.mergePayloads(mine, theirs);
  eq(out.payload.description, "muro in opus", "the field A stamped is kept");
  eq(out.payload.data.dating, "II sec. d.C.", "…and the field B stamped too");
  eq(out.fields.length, 0, "nothing was lost, so nothing is reported");
}

// ── 5 · stesso campo, concorrenti ───────────────────────────────────────────
{
  const s = section(node("US1", { created_at: T1 }));
  C.applyOp(s, { op: "update_field", node_id: "US1", field: "description",
                 value: "di Anna", ts: T2, author: ANNA });
  C.applyOp(s, { op: "update_field", node_id: "US1", field: "description",
                 value: "di Bruno", ts: T2, author: BRUNO });
  eq(s.nodes[0].description, "di Bruno",
     "same instant → the smaller iD decides, stably and declared");
  eq(s.nodes[0].data.field_clocks.description.by, BRUNO, "…and the clock records it");

  const a = node("US1", { created_at: T1, modified_at: T2, modified_by: ANNA });
  a.description = "di Anna";
  const b = node("US1", { created_at: T1, modified_at: T3, modified_by: BRUNO });
  b.description = "di Bruno";
  eq(C.canonicalValue(C.mergePayloads(a, b).payload),
     C.canonicalValue(C.mergePayloads(b, a).payload),
     "merging is symmetric: A∪B and B∪A are the same payload");
  const lost = C.mergePayloads(a, b).fields[0];
  eq(lost.field, "description", "the contested field is named");
  eq(lost.loserValue, "di Anna", "…and the value that lost travels with it");
  eq(lost.winner.by, BRUNO, "…with who won");
}

// ── 6 · PARITÀ con Python ───────────────────────────────────────────────────
{
  const fixture = JSON.parse(
    readFileSync(new URL("../testdata/crdt-parity.json", import.meta.url), "utf8"));
  const s = structuredClone(fixture.section);
  C.applyOps(s, fixture.ops);
  eq(digest(s), fixture.expected_digest,
     "the TS algebra lands on the digest s3Dgraphy computes for the same op-log");
  const reversed = structuredClone(fixture.section);
  C.applyOps(reversed, [...fixture.ops].reverse());
  eq(digest(reversed), fixture.expected_digest,
     "…and so does the reverse order (convergence, measured across languages)");
}

// ── P4.1b · la timbratura è l'atto, e svuotare ha il suo tombstone ──────────
{
  // D1 · writing a field always stamps it — both doors into the algebra
  const s = section(node("US1", { created_at: T1, created_by: ANNA }));
  C.applyOp(s, { op: "update_field", node_id: "US1", field: "description",
                 value: "muro", ts: T2, author: ANNA });
  eq(s.nodes[0].data.field_clocks.description, { ts: T2, by: ANNA },
     "an update_field op writes the value AND its clock, in one act");
  ok(!C.unstampedFields(s.nodes[0]).includes("description"),
     "…so the guard has nothing to say about it");

  const sneaky = structuredClone(s.nodes[0]);
  sneaky.data.dating = "scritto di nascosto";       // the bug: no clock
  ok(C.unstampedFields(sneaky).includes("data.dating"),
     "a field written outside the act IS seen by the guard");
}

{
  // D2 · field tombstone, symmetric to the node's
  const a = node("US1", { created_at: T1 });
  C.writeField(a, "description", "muro", { ts: T1, by: ANNA });
  const b = structuredClone(a);
  C.clearField(b, "description", { ts: T2, by: BRUNO });

  const out = C.mergePayloads(a, b);
  eq(out.payload.description, undefined, "a removal later than the edit wins");
  ok(C.fieldTombstone(out.payload, "description") !== null,
     "…and the mark travels, so a third merge still knows");
  eq(out.fields[0].winner.removed, true, "…the report says what won was an emptying");

  const c = structuredClone(b);
  C.writeField(c, "description", "ci ripenso", { ts: T3, by: ANNA });
  const back = C.mergePayloads(b, c);
  eq(back.payload.description, "ci ripenso", "an edit later than the removal resurrects it");
  eq(back.fields[0].reason, "resurrected", "…deliberately, and it is reported");
}

{
  // D3 · emptying ≠ never having had — the two P4.1/P4.1b rules coexist
  const emptied = node("US1", { created_at: T1 });
  C.writeField(emptied, "description", "c'era", { ts: T1, by: ANNA });
  C.clearField(emptied, "description", { ts: T2, by: ANNA });
  const neverHad = node("US1", { created_at: T1 });
  const out = C.mergePayloads(emptied, neverHad);
  eq(out.payload.description, undefined, "a deliberate emptying stays empty");
  ok(C.fieldTombstone(out.payload, "description") !== null, "…because it left a mark");

  const hasIt = node("US1", { created_at: T1 });
  C.writeField(hasIt, "data.nota", "una nota", { ts: T1, by: ANNA });
  const plain = node("US1", { created_at: T2 });
  eq(C.mergePayloads(hasIt, plain).payload.data.nota, "una nota",
     "…while a field the other never had is still KEPT (absence is not deletion)");
}

{
  // D5 · parity on the NEW fixture: field clocks + field tombstones
  const fixture = JSON.parse(readFileSync(
    new URL("../testdata/crdt-parity-fields.json", import.meta.url), "utf8"));
  const s = structuredClone(fixture.section);
  C.applyOps(s, fixture.ops);
  eq(digest(s), fixture.expected_digest,
     "field clocks and field tombstones land on the digest s3Dgraphy computes");
  const reversed = structuredClone(fixture.section);
  C.applyOps(reversed, [...fixture.ops].reverse());
  eq(digest(reversed), fixture.expected_digest,
     "…and the reverse order lands there too");
}

{
  // CATENA · the declared attributes of an add_edge (an heir's `inherited`):
  // the SAME fixture as s3Dgraphy/tests/fixtures/crdt-parity-edge-attrs.json
  const fixture = JSON.parse(readFileSync(
    new URL("../testdata/crdt-parity-edge-attrs.json", import.meta.url), "utf8"));
  const s = structuredClone(fixture.section);
  C.applyOps(s, fixture.ops);
  const byId = Object.fromEntries(s.edges.map((e) => [e.id, e]));
  eq(byId["USV7__has_property__P1"].attributes.inherited, true,
     "an add_edge carries `inherited` to the other side");
  eq(byId["US5__has_property__P1"].attributes,
     { created_at: "2026-08-13T10:00:00Z", created_by: ANNA },
     "…and the clock keys an op sends (created_at, removed) are not the op's to set");
  eq(digest(s), fixture.expected_digest,
     "declared edge attributes land on the digest s3Dgraphy computes");
  const reversed = structuredClone(fixture.section);
  C.applyOps(reversed, [...fixture.ops].reverse());
  eq(digest(reversed), fixture.expected_digest, "…in either order");
}

// ── the WHOLE `data` map travels, not half of it ─────────────────────────────
//
// The bug this guards against, measured live: a rights edit changed a node's
// NAME through `updateNode` (which emits an operation) and then wrote the
// node's `data` with a bare `Object.assign` — silent. The room received the new
// name and kept the old `data.license_type`, and the server (which reads the
// data first) went on serving the licence nobody had chosen any more.
//
// The cure had to be at the ROOT, not on the licence: every content field —
// `name`, `description`, and every `data.*` key — is stamped and emitted, so a
// change to two of them at once arrives as two operations and neither sibling
// is left stale. That is what this checks, on an ordinary node, with no rights
// in sight.
{
  const M = await load("model.ts");
  const H = await load("hub.ts");

  const document = () => ({
    header: { format: "em.json", version: "1.0" },
    graph: { graph_id: "g", name: "g", nodes: [
      { id: "R1", node_type: "resource", name: "foto",
        data: { checksum: "sha256:aa", media_type: "image/png", size: 10 } },
    ], edges: [] },
  });
  const store = new M.DocumentStore(document());

  const sent = [];
  store.onOp((op) => sent.push(...H.opsForLocalChange(op)));

  // TWO data fields at once, plus the name — one act
  store.updateNode("R1", {
    name: "prospetto",
    data: { checksum: "sha256:aa", media_type: "image/tiff", size: 42 },
  });

  const byField = new Map(sent.filter((o) => o.op === "update_field")
                              .map((o) => [o.field, o.value]));
  eq(byField.get("name"), "prospetto", "data · the name travels");
  eq(byField.get("data.media_type"), "image/tiff",
     "data · …and so does the first data field");
  eq(byField.get("data.size"), 42,
     "data · …and the SECOND one, which is the half that used to be lost");
  ok(!byField.has("data.checksum"),
     "data · an untouched sibling is not re-sent: only what changed is news");

  // …and the receiving side lands on the same document. Applying the operations
  // to a fresh copy must reproduce every field, not just the one somebody
  // happened to test with.
  const far = new M.DocumentStore(document());
  // …through `applyCrdtOp`, which is the path a ROOM takes: the relay speaks
  // per-field CRDT operations and the store applies them as such.
  for (const op of sent) far.applyCrdtOp(op);
  const landed = far.node("R1");
  eq(landed.name, "prospetto", "data · the far side has the name");
  eq(landed.data.media_type, "image/tiff", "data · …and the first field");
  eq(landed.data.size, 42, "data · …and the second: no stale sibling");
  eq(landed.data.checksum, "sha256:aa",
     "data · …and what nobody touched is still there");
}

// ── MICRO-pareggio (12 Oct 2026) · under one clock the state decides ──────────
// The SAME files as s3Dgraphy/tests/fixtures/crdt-parity-tie.json and
// crdt-parity-ms.json, and the digests s3dgraphy wrote into them. Measured on
// the table that morning: a burst of renames in one millisecond left the room on
// the last and EMStudio on the first; a correction 300 ms after another lost to
// it at the second, five times out of five.
{
  // a deterministic shuffle: the same permutations every run
  let seed = 1012;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const shuffled = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  for (const name of ["crdt-parity-tie.json", "crdt-parity-ms.json"]) {
    const fixture = JSON.parse(readFileSync(
      new URL(`../testdata/${name}`, import.meta.url), "utf8"));
    const run = (ops) => {
      const s = structuredClone(fixture.section);
      C.applyOps(s, structuredClone(ops));
      return digest(s);
    };
    eq(run(fixture.ops), fixture.expected_digest,
       `pareggio · ${name}: the digest s3dgraphy wrote`);
    eq(run([...fixture.ops].reverse()), fixture.expected_digest,
       `pareggio · ${name}: …in the reverse order`);
    let same = 0;
    for (let k = 0; k < 200; k++) same += run(shuffled(fixture.ops)) === fixture.expected_digest;
    eq(same, 200, `pareggio · ${name}: …and in 200 shuffled orders`);
  }

  const P = "0000-0000-0000-001X";      // the smaller iD (Test editor A)
  const Q = "0000-0000-0000-0028";      // Test editor B
  const base = () => section(node("US6", { created_at: T1, created_by: P,
    field_clocks: { name: { ts: "2026-10-12T07:00:00.000Z", by: P } } }));
  const rename = (value, ts = "2026-10-12T07:12:47.455Z", author = Q) =>
    ({ op: "update_field", node_id: "US6", field: "name", value, ts, author });

  // tie-value: twenty renames in one millisecond, any order, one value
  const burst = Array.from({ length: 20 }, (_, i) => rename(`US 6 · R${String(i).padStart(2, "0")}`));
  const a = base(); C.applyOps(a, burst);
  const b = base(); C.applyOps(b, [...burst].reverse());
  eq(a.nodes[0].name, "US 6 · R19", "pareggio · 20 renames in one ms: the greater value");
  eq(b.nodes[0].name, "US 6 · R19", "pareggio · …whatever the order they arrive in");
  const lost = C.applyOp(a, rename("US 6 · R00"));
  eq([lost.applied, lost.reason], [false, "tie-value"],
     "pareggio · the smaller value under the same clock is refused as tie-value");

  // the code-point order, not UTF-16: an emoji ranks above "￿"
  eq(C.compareTieRank(C.tieRank("😀"), C.tieRank("￿")), 1,
     "pareggio · values rank by code point (UTF-8 bytes)");
  eq(C.compareTieRank(C.tieRank(null, true), C.tieRank("")), -1,
     "pareggio · an emptying ranks below every value");

  // prova 2: 300 ms later wins, even with the GREATER iD
  const p2 = base();
  C.applyOps(p2, [rename("US 6 · B", "2026-10-12T07:12:47.400Z", Q),
                  rename("US 6 · A", "2026-10-12T07:12:47.100Z", P)]);
  eq(p2.nodes[0].name, "US 6 · B", "ms · 300 ms later wins, even with the greater iD");
  eq(p2.nodes[0].data.modified_at, "2026-10-12T07:12:47Z",
     "ms · …and the editorial stamp it leaves stays at the second");
  eq(p2.nodes[0].data.field_clocks.name.ts, "2026-10-12T07:12:47.400Z",
     "ms · …while the field's clock keeps the millisecond");

  // one instant, two spellings
  eq(C.clockOrder({ ts: "2026-10-12T07:12:47Z" }, { ts: "2026-10-12T07:12:47.000Z" }), 0,
     "ms · «…:47Z» and «…:47.000Z» are the same instant");
  eq(C.clockOrder({ ts: "2026-10-12T07:12:47Z" }, { ts: "2026-10-12T07:12:47.300Z" }), -1,
     "ms · …earlier than «…:47.300Z»");
  eq(C.editorialClock({ ts: "2026-10-12T07:12:47.300Z", by: P }).ts, "2026-10-12T07:12:47Z",
     "ms · an editorial stamp is the op's clock at the second");
  ok(/\.\d{3}Z$/.test(C.nowOpIso()) && /:\d{2}Z$/.test(C.nowIso()),
     "ms · an op's clock now has its milliseconds, a stamp has none");
}

// ── MICRO-RIMOZIONE-SENZA-TIMBRO (15 Dec 2026, s3Dgraphy#47) ──────────────────
// An unstamped modification is never declared applied. Before: a remove_edge
// without `ts` answered `removed` and left an EMPTY mark, which `liveEdges`
// (stamped marks only) ignores — the relation stayed alive. The fixture is to be
// shared with s3Dgraphy/tests/fixtures/ by Enzo's PR; until it is merged the
// Python side still answers `removed`.
{
  const fixture = JSON.parse(readFileSync(
    new URL("../testdata/crdt-parity-unstamped-removal.json", import.meta.url), "utf8"));
  const before = digest(fixture.section);
  for (const ops of [fixture.ops, [...fixture.ops].reverse()]) {
    const s = structuredClone(fixture.section);
    const results = C.applyOps(s, structuredClone(ops));
    eq(results.map((r) => r.applied), fixture.expected_applied,
       "senza timbro · an unstamped removal is refused");
    ok(results.every((r) => r.reason === C.UNSTAMPED_REMOVAL),
       "senza timbro · …and the refusal says why: stamp it first");
    eq(digest(s), before, "senza timbro · …and nothing was written, in either order");
    eq(C.liveEdges(s).length, 1, "senza timbro · the relation is alive, as the answer says");
    eq(C.liveNodes(s).length, 2, "senza timbro · …and so is the node");
  }

  // the edge case of the issue, measured: on a node with no stamped field the
  // empty node mark USED to hide it (applied, and honoured); on one with a stamped
  // field it did not (applied, and not honoured). Refused in both now.
  const bare = { graph_id: "g", nodes: [{ id: "N", node_type: "US", name: "N" }], edges: [] };
  eq(C.applyOp(bare, { op: "remove_node", id: "N" }).applied, false,
     "senza timbro · remove_node is refused also where the empty mark would hide it");
  ok(!("removed" in (bare.nodes[0].data ?? {})), "senza timbro · …with no mark written");

  // the same removals, stamped, land as before
  const s = structuredClone(fixture.section);
  const T = "2026-12-15T10:00:00.000Z";
  const re = C.applyOp(s, { ...fixture.ops[0], ts: T, author: "0000-0000-0000-001X" });
  eq([re.applied, re.reason], [true, "removed"], "timbrata · a stamped remove_edge applies");
  eq(C.liveEdges(s).length, 0, "timbrata · …and the relation is gone from the view");
  const rn = C.applyOp(s, { ...fixture.ops[1], ts: T });
  eq([rn.applied, rn.reason], [true, "removed"], "timbrata · a stamped remove_node applies");
  eq(C.liveNodes(s).map((n) => n.id), ["US1"], "timbrata · …and the node is gone from the view");

  // a field edit without a clock stays what it was (crdt.py does the same):
  // it is really WRITTEN where no clock exists, so `applied` is true to the
  // state; against a stamped field it is `stale`
  const old = { graph_id: "g", nodes: [{ id: "N", node_type: "US", name: "N" }], edges: [] };
  const legacy = C.applyOp(old, { op: "update_field", node_id: "N", field: "description", value: "x" });
  eq([legacy.applied, old.nodes[0].description], [true, "x"],
     "campi · an unstamped write on a node with no clock at all is taken, and it IS there");
  const f = structuredClone(fixture.section);
  for (const id of ["US1", "US2"]) {   // a creation stamp, a field clock
    const stale = C.applyOp(f, { op: "update_field", node_id: id, field: "description", value: "y" });
    eq([stale.applied, stale.reason], [false, "stale"],
       `campi · …against a stamped ${id} it is stale, and nothing moves`);
  }
}

// ── MICRO-PT73 · la promozione va in un solo verso ─────────────────────────
{
  // an EM type wins over a CIDOC class whatever the clocks — in both orders,
  // under the same stamp, and against a newer stamp on the CIDOC side
  const cidoc = { id: "P1", node_type: "crm:E21_Person", name: "Mario Rossi",
                  data: { created_at: T1, created_by: ANNA, modified_at: T3, modified_by: BRUNO } };
  const em = { id: "P1", node_type: "author", name: "Mario Rossi",
               data: { created_at: T1, created_by: ANNA, modified_at: T2, modified_by: ANNA } };
  eq(C.mergePayloads(cidoc, em).payload.node_type, "author",
     "PT73 · an EM type beats a CIDOC class with a newer node stamp");
  eq(C.mergePayloads(em, cidoc).payload.node_type, "author", "PT73 · …in the other order too");
  const same = { ...structuredClone(em), data: { ...cidoc.data } };
  eq(C.mergePayloads(cidoc, same).payload.node_type, "author", "PT73 · …and under the same stamp");
  // between two EM types, or two classes, the rule of before: the newer stamp
  const usv = { ...structuredClone(em), node_type: "USV", data: { ...cidoc.data } };
  eq(C.mergePayloads(em, usv).payload.node_type, "USV", "PT73 · two EM types: the newer stamp, as before");
  const e74 = { ...structuredClone(cidoc), node_type: "crm:E74_Group", data: { ...em.data } };
  eq(C.mergePayloads(cidoc, e74).payload.node_type, "crm:E21_Person",
     "PT73 · two CIDOC classes: the newer stamp, as before");
}

// ── MICRO-PT78 · two promotions, two EM types: the signal (twin of s3Dgraphy
//    crdt.type_conflicts and test_pt73 test_3e_*) ───────────────────────────
{
  const ANNA = "0000-0000-0000-0028", BRUNO = "0000-0000-0000-001X", CARLA = "0000-0003-1415-9269";
  const prom = (ts, by, type) => ({ op: "add_node", id: "p1", node: { id: "p1", node_type: type },
                                    ts, author: by, [C.PROMOTED_FROM]: "crm:E21_Person" });
  const a = prom("2026-12-19T11:00:00Z", ANNA, "author");
  const b = prom("2026-12-19T11:00:00.200Z", BRUNO, "community");
  const edit = { op: "update_field", node_id: "p1", field: "description", value: "x",
                 ts: "2026-12-19T11:30:00Z", author: CARLA };
  const want = { p1: { types: ["author", "community"], by: [BRUNO, ANNA].sort(), from: "crm:E21_Person" } };
  for (const order of [[a, b, edit], [b, a, edit], [edit, b, a], [a, edit, b, a, b]])
    eq(C.typeConflicts(order), want, "PT78 · two EM types from two promotions: one signal, any order");
  eq(C.typeConflicts([a, prom("2026-12-19T11:00:01Z", BRUNO, "author")]), {},
     "PT78 · two promotions to ONE type: no conflict");
  const { [C.PROMOTED_FROM]: _m, ...choice } = { ...a, ts: "2026-12-19T12:00:00Z", author: CARLA };
  eq(C.typeConflicts([a, b, choice]), {}, "PT78 · a later deliberate choice resolves it");
  eq(Object.keys(C.typeConflicts([a, b, { ...choice, ts: "2026-12-19T10:00:00Z" }])), ["p1"],
     "PT78 · an older choice does not");
  const plain = [a, b].map(({ [C.PROMOTED_FROM]: _x, ...rest }) => rest);
  eq(C.typeConflicts(plain), {}, "PT78 · unmarked add_node (a retype, a replay): no conflict");
}

// ── MICRO-PT137 p.11 · the rebirth rule (s3Dgraphy dev248, MICRO-COL3 p.5): a
//    node or an edge born again after its removal lives, before or at it stays
//    dead — the SAME cases, applied in the given order, alive and digest ───────
{
  const F = JSON.parse(readFileSync(new URL("../testdata/crdt-parity-rebirth.json", import.meta.url), "utf8"));
  const id = "representation_model.a1b2c3";
  for (const c of F.cases) {
    const s = structuredClone(c.section);
    for (const op of structuredClone(c.ops)) C.applyOp(s, op);
    const alive = c.of === "node" ? !C.isRemoved(s.nodes.find((n) => n.id === id))
      : !((s.edges.find((e) => e.target === id).attributes ?? {}).removed);
    eq(alive, c.expect.alive, `PT137 · rebirth · ${c.name}: alive or dead as in s3Dgraphy`);
    eq(await K.contentDigest({ graphs: { [s.graph_id]: s }, active_graph_id: s.graph_id }), c.expect.digest, `PT137 · rebirth · ${c.name}: the same digest`);
  }
  eq(F.cases.length, 11, "PT137 · rebirth: the eleven shared cases");
}

console.log(`crdt: ${checks} checks passed`);
