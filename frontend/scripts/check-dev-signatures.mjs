// MICRO-PT117 · NO «DEV USER» IN A FILE (E.D., 25 Dec 2026, decisions I.5).
//
//   node scripts/check-dev-signatures.mjs
//
// The identities of the development stack (`TEST_ORCIDS`: «Dev User», the test
// editors, the former Editor Uno / Due) are nobody:
//   1 · signingIdentity() gives nobody for them; authorForIdentity() refuses
//       them — no AuthorNode created or reused;
//   2 · the file's border (dev-signatures.ts): a NEW test signature is not
//       written — `*_by` / `*_auth` go, the time stays; the ones the opened
//       file already carried are kept (E.D.'s open question, one constant);
//   3 · in a room the store keeps the hand (the relay's protocol unchanged), and
//       the file saved from it goes back into the room without losing or
//       duplicating a value (container.mergeGraphSections, crdt.mergePayloads);
//   4 · the sweep: no file of the repository carries their iDs as text, outside
//       a closed list (each entry with its reason); the testdata carry neither
//       their iDs nor their names.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url).pathname;
const REPO = new URL("../../", import.meta.url).pathname;
let checks = 0;
const ok = (cond, what) => { assert.ok(cond, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), clear: () => mem.clear() };
globalThis.navigator ??= { language: "en", platform: "MacIntel", userAgent: "node" };
const bundle = await esbuild.build({
  stdin: {
    contents: `export * as DS from "./dev-signatures"; export * as TI from "./test-identities";
               export * as I from "./identity"; export { DocumentStore, setRoomAuthor, editorHand } from "./model";
               export { authorForIdentity } from "./narrative-authorship";
               export { mergeGraphSections } from "./container";`,
    resolveDir: SRC, loader: "ts",
  },
  bundle: true, format: "esm", write: false, logLevel: "silent", define: { __EM_LAB__: "false" },
});
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const { DS, TI, I } = M;
const idOf = (name) => [...TI.TEST_ORCIDS].find(([, n]) => n === name)[0];
const DEV = idOf("Dev User"), A = idOf("Test editor A");
const PERSON = "0000-0000-0000-0036";   // a valid iD nobody holds, not a test identity: a person who signs

// ── 1 · nobody signs as a test identity ─────────────────────────────────────
console.log("1 · a test identity is somebody on the chip, nobody in a file");
{
  ok(!TI.isTestOrcid(PERSON) && I.isValidOrcid(PERSON), "the checks' person is a valid iD and not a test one");
  I.declareIdentity(DEV, { name: "Dev", surname: "User" });
  eq(I.currentIdentity()?.orcid, DEV, "the chip says who it is (currentIdentity)");
  eq(I.signingIdentity(), null, "…and nobody signs (signingIdentity)");
  eq(M.editorHand(), { orcid: null, auth: null }, "out of a room no hand either (MICRO-PT58, editorHand)");
  I.declareIdentity(PERSON, { name: "Test", surname: "person C" });
  eq(I.signingIdentity()?.orcid, PERSON, "a person signs as before");
  const st = new M.DocumentStore({ graph: { graph_id: "g", nodes: [], edges: [] } });
  assert.throws(() => M.authorForIdentity(st, { orcid: DEV, label: "Dev User" }), /not an author/);
  checks++;
  eq(st.doc.graph.nodes.length, 0, "authorForIdentity refuses a test iD: no AuthorNode created");
  const st2 = new M.DocumentStore({ graph: { graph_id: "g", nodes: [
    { id: "au", node_type: "author", name: "Dev User", data: { orcid: DEV } }], edges: [] } });
  assert.throws(() => M.authorForIdentity(st2, { orcid: DEV, label: "Dev User" }), /not an author/);
  checks++;
  const id = M.authorForIdentity(st2, { orcid: PERSON, label: "Test person C" });
  ok(id !== "au" && st2.doc.graph.nodes.length === 2, "…nor reused; a person gets an AuthorNode of their own");
  const main = readFileSync(`${SRC}main.ts`, "utf8");
  ok(/function identityForSigning\(\)[\s\S]{0,200}identityRef\(\)/.test(main) && /function identityRef\(\)[^\n]*\n\s*const me = signingIdentity\(\);/.test(main),
     "main.ts: identityForSigning reads signingIdentity (every authorForIdentity of the app goes through it)");
  ok(/function requireIdentity\(\): boolean \{\s*if \(signingIdentity\(\)\) return true;/.test(main) && /who\.testNoSign/.test(main),
     "…requireIdentity refuses a test identity and says why (who.testNoSign)");
  // the gestures that write the person into the graph or a stamp read the
  // signing identity, never the chip's (the chip, the door, the login keep it)
  const writers = ["commitPlacing", "gcpSave", "goBackToPlacement", "pt68Open", "openMappingStudio", "filesStampTab",
    "registerTilesetNow", "stampDerivedWhy", "registerVersionNow", "openDraft", "ingestDelivery", "stampOne",
    "gisContours", "stampPhotogrammetryChain", "openIngressOn"];
  const bodyOf = (name) => { const i = main.search(new RegExp(`\\n(?:async )?function ${name}\\(`)); const j = main.indexOf("\n}\n", i); return main.slice(i, j); };
  const bad = writers.filter((f) => { const b = bodyOf(f); return !b || !/signingIdentity\(\)/.test(b) || /currentIdentity\(\)/.test(b); });
  eq(bad, [], "placements, stamps, DTC, ingest, mapping notes read signingIdentity()");
}

// ── 2 · the file's border ───────────────────────────────────────────────────
console.log("2 · the border of the file: the new hands go, the times stay");
{
  eq(DS.KEEP_TEST_SIGNATURES_ALREADY_IN_THE_FILE, false, "the signatures already in a file go too (E.D., 25 Dec 2026, MICRO-PT119 §4)");
  const opened = { graph: { graph_id: "g", nodes: [
    { id: "old", node_type: "US", name: "US1", data: { created_by: DEV, created_at: "2026-10-28T10:00:00Z", created_auth: { mode: "node_password" } } },
  ], edges: [] } };
  const st = new M.DocumentStore(JSON.parse(JSON.stringify(opened)));
  eq(st.testSignatureBaseline.size, 1, "the store remembers the test signatures it was opened with");
  // in a room as a test identity: the relay's hand is the token's
  M.setRoomAuthor(A, { mode: "node_password", attested_by: "em.localhost:8443" });
  st.addNode({ id: "new", node_type: "US", name: "US2", description: "", data: {} });
  st.updateNode("old", { name: "US1 bis" });
  st.addEdge("new", "old", "is_after");
  M.setRoomAuthor(null);
  const live = JSON.parse(st.toJSON());
  const n = (doc, id) => doc.graph.nodes.find((x) => x.id === id);
  eq([n(live, "new").data.created_by, n(live, "old").data.modified_by], [A, A], "in the room the store keeps the hand (the protocol unchanged)");
  const { doc: file, dropped } = DS.withoutNewTestSignatures(live, st.testSignatureBaseline);
  ok(dropped >= 3, `the new hands are counted (${dropped})`);
  eq(JSON.parse(st.toJSON()), live, "…and the store is untouched");
  const nf = n(file, "new").data, of = n(file, "old").data;
  ok(!("created_by" in nf) && !("created_auth" in nf) && typeof nf.created_at === "string", "a node born here: no hand, its date");
  ok(!("modified_by" in of) && !("modified_auth" in of) && typeof of.modified_at === "string", "an edit made here: no hand, its date");
  const clocks = Object.values(of.field_clocks ?? {});
  ok(clocks.length > 0 && clocks.every((c) => !("by" in c) && typeof c.ts === "string"), "the field clocks keep their time, not the hand");
  ok(Object.values(n(live, "old").data.field_clocks).every((c) => c.by === A), "…which the store's clocks carry");
  ok(!("created_by" in of) && !("created_auth" in of) && of.created_at === "2026-10-28T10:00:00Z", "the signature the opened file carried goes too, its date stays (MICRO-PT119)");
  ok(!JSON.stringify(file.graph.edges).includes(A), "the edge drawn here carries no test hand");
  ok(!JSON.stringify(file).includes(A), "no new test signature anywhere in the file");
  // a person's signature is never touched
  const mine = { graph: { graph_id: "g", nodes: [{ id: "p", node_type: "US", name: "x", data: { created_by: PERSON, created_at: "t" } }], edges: [] } };
  const same = DS.withoutNewTestSignatures(mine, new Set());
  ok(same.doc === mine && same.dropped === 0, "a document with no test signature comes back as it is (the same object)");
  // a container
  const box = { header: {}, graphs: { g: live.graph } };
  eq(DS.withoutNewTestSignatures(box, st.testSignatureBaseline).dropped, dropped, "a container of graphs is read the same");
  // the wiring: Save / Save as / autosave / export a copy build through fileContainer
  const main = readFileSync(`${SRC}main.ts`, "utf8");
  ok(/function fileContainer[\s\S]{0,700}withoutNewTestSignatures\(JSON\.parse\(slot\.store\.toJSON\(\)\)/.test(main), "fileContainer: every graph of a file through the border");
  ok(/sayDevSignaturesDropped\(file, doc\)/.test(main) && /who\.devSignDropped/.test(main), "…a line in the Log once per save");
  ok((main.match(/\/export-ttl`[^;]*fileText\(store\)/gs) ?? []).length === 2, "the Turtle exports through the border");
  ok(/export-narrative[\s\S]{0,400}fileText\(store\)/.test(main), "the narrative export through the border");
  ok(/saveTrainingAttempt[\s\S]{0,300}withoutNewTestSignatures/.test(main), "a training attempt through the border");

  // ── 3 · back into the room: nothing lost, nothing doubled ─────────────────
  console.log("3 · the file saved so goes back into the room");
  const room = structuredClone(live.graph);
  const report = { mergedNodes: 0, addedNodes: 0, removedNodes: 0, resurrectedNodes: 0, addedEdges: 0, conflicts: [] };
  M.mergeGraphSections(room, structuredClone(file.graph), report);
  eq(room.nodes.length, live.graph.nodes.length, "no node doubled");
  eq(room.edges.length, live.graph.edges.length, "no edge doubled");
  for (const x of live.graph.nodes) eq(n({ graph: room }, x.id).name, x.name, `${x.id}: its value kept`);
  const back = structuredClone(file.graph);
  M.mergeGraphSections(back, structuredClone(live.graph), { ...report, conflicts: [] });
  eq(back.nodes.map((x) => [x.id, x.name]), live.graph.nodes.map((x) => [x.id, x.name]), "…and the other way round");
}

// ── 3b · MICRO-PT119 §4: the signatures already in a file ───────────────────
console.log("3b · a mixed file: the test hands and authors go, a person's stay");
{
  const mixed = { graph: { graph_id: "g", nodes: [
    { id: "a", node_type: "US", name: "US1", data: { created_by: DEV, created_at: "2026-10-28T10:00:00Z", created_auth: { mode: "node_password" },
      modified_by: PERSON, modified_at: "2026-11-02T09:00:00Z", modified_auth: { mode: "orcid" },
      field_clocks: { name: { ts: "2026-11-01T08:00:00Z", by: A }, description: { ts: "2026-11-02T09:00:00Z", by: PERSON } } } },
    { id: "b", node_type: "US", name: "US2", data: { created_by: PERSON, created_at: "2026-11-03T10:00:00Z" } },
    { id: "auDev", node_type: "author", name: "Dev User", data: { orcid: DEV } },
    { id: "auMe", node_type: "author", name: "Test person C", data: { orcid: PERSON } },
    { id: "nar", node_type: "narrative", name: "N", data: { chapters: [{ blocks: [{ text: "x", validated_by: "auDev" }, { text: "y", validated_by: "auMe" }] }] } },
  ], edges: [
    { id: "e1", source: "nar", target: "auDev", edge_type: "has_author" },
    { id: "e2", source: "nar", target: "auMe", edge_type: "has_author" },
    { id: "e3", source: "a", target: "b", edge_type: "is_after", created_by: A, created_at: "2026-11-01T08:00:00Z" },
  ] } };
  const text = JSON.stringify(mixed);
  const st = new M.DocumentStore(JSON.parse(text));
  ok(!st.dirty && !st.canUndo, "opening it changes nothing: not modified, nothing to undo");
  eq(JSON.parse(st.toJSON()).graph.nodes.find((x) => x.id === "a").data.created_by, DEV, "…and the store keeps what the file says");
  const r = DS.withoutNewTestSignatures(JSON.parse(st.toJSON()), st.testSignatureBaseline);
  const f = r.doc.graph, node = (id) => f.nodes.find((x) => x.id === id);
  const da = node("a").data;
  ok(!("created_by" in da) && !("created_auth" in da) && da.created_at === "2026-10-28T10:00:00Z", "created_by and its auth go, the date stays");
  eq([da.modified_by, da.modified_auth], [PERSON, { mode: "orcid" }], "a person's modified_by is never touched");
  ok(!("by" in da.field_clocks.name) && da.field_clocks.name.ts === "2026-11-01T08:00:00Z", "a test clock loses its hand, keeps its time");
  eq(da.field_clocks.description.by, PERSON, "…a person's clock keeps it");
  eq(node("b").data.created_by, PERSON, "a node a person made is as it was");
  ok(!node("auDev") && node("auMe"), "the test AuthorNode goes, the person's stays");
  eq(f.edges.map((e) => e.id), ["e2", "e3"], "its edges go with it, the others stay");
  ok(!("created_by" in f.edges.find((e) => e.id === "e3")), "an edge's test hand goes");
  const blocks = node("nar").data.chapters[0].blocks;
  ok(!("validated_by" in blocks[0]) && blocks[1].validated_by === "auMe", "what cited it as author loses that link, a person's endorsement stays");
  eq(r.dropped, 3, "three hands counted (created_by, a clock, an edge)");
  eq([...r.who.entries()], [["Dev User", 1], ["Test editor A", 2]], "…by whose");
  eq(r.authors, [{ id: "auDev", name: "Dev User" }], "the author said");
  eq(r.links.map((l) => `${l.owner}·${l.via}`).sort(), ["nar·data.chapters[0].blocks[0].validated_by", "nar·has_author"], "…and the two links that fell");
  eq(r.list.length, 3, "the Log gets one line per hand");
  const sum = DS.summarizeDropped(r);
  eq(sum.who, "Dev User (1), Test editor A (2)", "the save's line names how many and whose");
  ok(!JSON.stringify(r.doc).includes(DEV) && !JSON.stringify(r.doc).includes(A), "no test iD left in the file");
  ok(JSON.stringify(r.doc).includes(PERSON), "the person's iD is there");
  eq(st.toJSON(), new M.DocumentStore(JSON.parse(text)).toJSON(), "the store is untouched by the save (a room keeps its copy)");
  // undo still works after a save: the store's history is the one before
  st.updateNode("b", { name: "US2 bis" });
  DS.withoutNewTestSignatures(JSON.parse(st.toJSON()), st.testSignatureBaseline);
  st.undo();
  eq(JSON.parse(st.toJSON()).graph.nodes.find((x) => x.id === "b").name, "US2", "Undo after a save works as before");
  const main = readFileSync(`${SRC}main.ts`, "utf8");
  ok(/function sayDevSignaturesDropped[\s\S]{0,900}who\.devSignDropped[\s\S]{0,300}who\.devAuthorDropped[\s\S]{0,200}who\.devLinkDropped[\s\S]{0,200}toast\(line\)[\s\S]{0,200}who\.devSignItem/.test(main),
     "the save says one line (a toast and the Log) and the Log lists each one");
  const plain = { graph: { graph_id: "g", nodes: [{ id: "p", node_type: "author", name: "Me", data: { orcid: PERSON } }], edges: [] } };
  ok(DS.withoutNewTestSignatures(plain, null).doc === plain, "a file with only people's signatures comes back as it is");
}

// ── 4 · the sweep ───────────────────────────────────────────────────────────
console.log("4 · no file of the repository carries the dev stack's iDs");
{
  /** the closed list: path → why it may carry them */
  const ALLOWED = {
    "frontend/src/test-identities.ts": "the one place that keeps them, to recognise them",
    "frontend/scripts/check-bucket-door-live.mjs": "logs in to the live dev stack as its `dev` user, whose iD stratigraph-server's dev-stack seeds",
    "frontend/scripts/check-bucket-dtc-live.mjs": "the same: the live dev stack's `dev` user",
    "frontend/scripts/check-bucket-ingest-live.mjs": "the same: the live dev stack's `dev` user",
    "frontend/testdata/crdt-parity.json": "byte for byte s3Dgraphy/tests/fixtures/crdt-parity.json, digests by s3dgraphy: regenerated there first",
    "frontend/testdata/crdt-parity-fields.json": "the same, s3Dgraphy/tests/fixtures/crdt-parity-fields.json",
    "frontend/testdata/crdt-parity-edge-attrs.json": "the same, s3Dgraphy/tests/fixtures/crdt-parity-edge-attrs.json",
    "frontend/testdata/crdt-parity-tie.json": "the same, s3Dgraphy/tests/fixtures/crdt-parity-tie.json",
    "frontend/testdata/crdt-parity-ms.json": "the same, s3Dgraphy/tests/fixtures/crdt-parity-ms.json",
  };
  const ids = [DEV, idOf("Editor Uno"), idOf("Editor Due")];
  let out = "";
  try {
    out = execFileSync("git", ["-C", REPO, "grep", "-l", "-F", ...ids.flatMap((x) => ["-e", x])], { encoding: "utf8" });
  } catch (e) { if (e.status !== 1) throw e; }
  const found = out.split("\n").filter(Boolean);
  const stray = found.filter((f) => !ALLOWED[f]);
  eq(stray, [], "no file outside the closed list carries their iDs");
  const stale = Object.keys(ALLOWED).filter((f) => !found.includes(f));
  eq(stale, [], "every entry of the list is still needed (else it goes)");
  let names = "";
  try {
    names = execFileSync("git", ["-C", REPO, "grep", "-l", "-E", "Dev User|Editor Uno|Editor Due", "--", "frontend/testdata"], { encoding: "utf8" });
  } catch (e) { if (e.status !== 1) throw e; }
  eq(names.split("\n").filter(Boolean), [], "the testdata carry none of their names");
}

console.log(`check-dev-signatures: ${checks} checks passed`);
