// MICRO-PT127 · the copy kept at each save, the repaired room, the site of a
// model, the repair note, EMStudio's errors to the node's register — check.
//
//   node scripts/check-pt127.mjs            (PT127_PURE=1: the pure part only)
//
// 1 · pure: save-keep.ts (one copy per file, a damaged file never replaces a
//     good copy, the index, delete), room-door.ts (words, the name of the work
//     set aside), sync.ts (the room's close codes), origin-site.ts (the field
//     read from the datamodel, declared since 1.6.92; PT128: written,
//     read by s3Dgraphy and read back), repair-file.ts (header.repairs — also on a file the real
//     s3Dgraphy repairer wrote), error-report.ts (tool_errors, the cleaning,
//     the exact message, the queue, the node's answers), the texts EN + IT.
// 2 · the built page (dist/index.html) with a fake node on the same localhost
//     port (its rooms through Playwright's WebSocket routing): the question at
//     the first access (Yes and No the same, nothing chosen, nothing sent before
//     the answer, «See what is sent»), an error sent with its case number in
//     the notice and nothing of the work in it, one kept without network and
//     sent later, «No» in the Settings takes it back; a node without the route
//     asks nothing; a room repaired (4409) with work not arrived — said, set
//     aside, opened again, never re-sent; a room that does not open (4503)
//     with and without the repair; a room that opens with a fault; a repaired
//     file says it (Log, graph's properties); a model of another site shows the
//     site's name out of any session. EN and IT; shots in .claude/wip/reports/pt127.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { part } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const SRC = path.join(FE, "src");
const S3D = process.env.S3DGRAPHY_DIR ?? new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const PY = process.env.PYTHON ?? "python3";

let checks = 0;
const fails = [];
const eq = (a, b, what) => { checks++; try { assert.deepStrictEqual(a, b); } catch { fails.push(`${what}\n      got ${JSON.stringify(a)?.slice(0, 500)}\n      want ${JSON.stringify(b)?.slice(0, 500)}`); } };
const ok = (c, what, got) => { checks++; if (!c) fails.push(`${what}${got !== undefined ? `\n      got ${JSON.stringify(got)?.slice(0, 500)}` : ""}`); };

const load = async (what) => {
  const b = await esbuild.build({ stdin: { contents: what, resolveDir: SRC, loader: "ts" },
    bundle: true, format: "esm", write: false, logLevel: "silent", define: { __EM_LAB__: "false" } });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};

// ── 1 · pure ─────────────────────────────────────────────────────────────────
const M = await load(`
  export * as KEEP from "./save-keep";
  export * as DOOR from "./room-door";
  export * as ERR from "./error-report";
  export * as RIP from "./repair-file";
  export * as SITE from "./origin-site";
  export { isDoorClose, ROOM_REPAIRED_CLOSE, ROOM_UNREADABLE_CLOSE } from "./sync";
  export { dictionaryOf, setLocale } from "./i18n";`);
const { KEEP, DOOR, ERR, RIP, SITE } = M;
// the language is set before setLocale touches the page (absent here)
const setLang = (l) => { try { M.setLocale(l); } catch { /* no document in node */ } };
const enc = (s) => new TextEncoder().encode(s);
const dec = (b) => new TextDecoder().decode(b);

// p.1 · the copy kept at each save — on a disk made of a Map
const disk = new Map();
const io = {
  dir: async () => "/app/save-keep",
  read: async (p) => disk.get(p) ?? null,
  write: async (p, b) => { disk.set(p, b); },
  remove: async (p) => { disk.delete(p); },
};
const doc1 = JSON.stringify({ header: { format: "em.json" }, graphs: { g: { graph_id: "g", nodes: [], edges: [] } } });
const doc2 = JSON.stringify({ graph: { graph_id: "g", nodes: [{ id: "a" }], edges: [] } });
eq(KEEP.looksSound(enc(doc1)), true, "keep · a container reads");
eq(KEEP.looksSound(enc("\ufeff" + doc2)), true, "keep · a single graph with a BOM reads");
eq(KEEP.looksSound(enc(doc1.slice(0, 40))), false, "keep · a file cut in half does not");
eq(KEEP.looksSound(new Uint8Array(64)), false, "keep · zeros do not");
eq(KEEP.looksSound(new Uint8Array([0xff, 0xfe, 0x7b, 0x00])), false, "keep · UTF-16 does not");
eq(KEEP.looksSound(enc("[1,2]")), false, "keep · JSON that is not an em.json does not");
eq(KEEP.keepKey("/a/b.em.json") === KEEP.keepKey("/a/b.em.json") && KEEP.keepKey("/a/b.em.json") !== KEEP.keepKey("/a/c.em.json"), true, "keep · one key per file, the same every time");
eq((await KEEP.keepBeforeSave(io, "/w/Scavo.em.json")).why, "new", "keep · a file not on the disk yet: nothing to keep");
disk.set("/w/Scavo.em.json", enc(doc1));
const k1 = await KEEP.keepBeforeSave(io, "/w/Scavo.em.json", new Date("2026-12-26T08:00:00Z"));
eq([k1.kept, k1.copy?.name, k1.copy?.size], [true, "Scavo.em.json", enc(doc1).length], "keep · BEFORE the write, what is on the disk is put away");
eq(dec(disk.get(`/app/save-keep/${KEEP.keepKey("/w/Scavo.em.json")}.em.json`)), doc1, "keep · …the bytes as they were, in EMStudio's folder");
disk.set("/w/Scavo.em.json", enc(doc2));
await KEEP.keepBeforeSave(io, "/w/Scavo.em.json", new Date("2026-12-26T09:00:00Z"));
eq((await KEEP.listKept(io)).length, 1, "keep · ONE copy per file (the second save replaces it)");
eq(dec(disk.get(`/app/save-keep/${KEEP.keepKey("/w/Scavo.em.json")}.em.json`)), doc2, "keep · …with the version before the last save");
disk.set("/w/Scavo.em.json", enc(doc2.slice(0, 30)));
const k3 = await KEEP.keepBeforeSave(io, "/w/Scavo.em.json", new Date("2026-12-26T10:00:00Z"));
eq([k3.kept, k3.why, k3.previous?.at], [false, "damaged", "2026-12-26T09:00:00.000Z"], "keep · a damaged file on the disk is NOT kept, and says which good copy stays");
eq(dec(disk.get(`/app/save-keep/${KEEP.keepKey("/w/Scavo.em.json")}.em.json`)), doc2, "keep · …the good copy untouched: a damaged file never replaces it");
disk.set("/w/Altro.em.json", enc(doc1));
await KEEP.keepBeforeSave(io, "/w/Altro.em.json", new Date("2026-12-26T11:00:00Z"));
const all = await KEEP.listKept(io);
eq(all.map((c) => c.name), ["Altro.em.json", "Scavo.em.json"], "keep · two files, two copies, the newest first");
eq(KEEP.keptTotal(all), enc(doc1).length + enc(doc2).length, "keep · the space they take");
eq((await KEEP.keptFor(io, "/w/Altro.em.json"))?.name, "Altro.em.json", "keep · the copy of a file found by its path («Repair the file…» proposes it)");
await KEEP.removeKept(io, all[0].key);
eq([(await KEEP.listKept(io)).length, disk.has(`/app/save-keep/${all[0].key}.em.json`)], [1, false], "keep · deleted from the Settings: the bytes and the line");
eq((await KEEP.keepBeforeSave({ ...io, dir: async () => null }, "/w/Scavo.em.json")).why, "no-folder", "keep · no folder (the web): nothing kept, nothing written");

// p.2–3 · the room's door
eq([M.isDoorClose(4409), M.isDoorClose(4503), M.isDoorClose(1006), M.isDoorClose(4403)], [true, true, false, false], "door · 4409 and 4503 are the room's word; 1006 (network) and 4403 (permission) are not");
eq(DOOR.setAsideName("Templum Mare", new Date("2026-12-26T09:41:07.123Z"), "not-arrived"), "Templum_Mare-not-arrived-2026-12-26T09-41-07.em.json", "door · the name of the work set aside: the room, what, when");
// MICRO-PT128 p.7 · the verbs translated (add, change, remove), the relation by the datamodel's label
{
  const nameOf = (id) => ({ u1: "US12", u2: "US13" })[id] ?? null;
  const OPS = [
    [{ op: "update_field", node_id: "u1", field: "name" }, "change the name · US12", "cambiare il nome · US12"],
    [{ op: "update_node", node_id: "u1", patch: { description: "x" }, fields: [{ field: "description", value: "x", ts: "t" }] }, "change the description · US12", "cambiare la descrizione · US12"],
    [{ op: "update_node", node_id: "u1", patch: { data: {} }, fields: [{ field: "data.dating", value: "x", ts: "t" }] }, "change data.dating · US12", "cambiare data.dating · US12"],
    [{ op: "add_node", node: { id: "u9", name: "US99", node_type: "US" } }, "add US99", "aggiungere US99"],
    [{ op: "delete_node", node_id: "u2" }, "remove US13", "togliere US13"],
    [{ op: "add_edge", edge: { id: "e1", source: "u1", target: "u2", edge_type: "is_after" } }, "add the relation US12 → US13 (", "aggiungere la relazione US12 → US13 ("],
    [{ op: "delete_edge", edge: { id: "e1", source: "u1", target: "u2", edge_type: "is_after" } }, "remove the relation US12 → US13 (", "togliere la relazione US12 → US13 ("],
  ];
  for (const lang of ["en", "it"]) {
    setLang(lang);
    for (const [op, en, it] of OPS) { const w = DOOR.opWords(op, nameOf); ok(w.startsWith(lang === "it" ? it : en), `door · ${lang} · «${w}»`, w); }
    ok(!/(update|add|delete)_(node|edge|field)/.test(OPS.map(([o]) => DOOR.opWords(o, nameOf)).join(" ")), `door · ${lang} · no wire verb left in the list`);
  }
  setLang("it");
  const relIt = DOOR.opWords(OPS[4][0], nameOf);
  setLang("en");
  const relEn = DOOR.opWords(OPS[4][0], nameOf);
  ok(relIt !== relEn, `door · the relation's label follows the language («${relEn}» / «${relIt}»)`);
}
eq(DOOR.readDoorFrame({ may_repair: "yes", method: "restore" }).may_repair, false, "door · may_repair only when the node says true");
for (const lang of ["en", "it"]) {
  setLang(lang);
  const W = (en, it) => (lang === "it" ? it : en);
  ok(DOOR.repairedWords("Scavo", { method: "restore" }).includes(W("earlier revision", "revisione precedente")), `door · ${lang} · restored, said as such`);
  ok(DOOR.repairedWords("Scavo", {}).includes(W("open it again", "riaprila")), `door · ${lang} · «The room has been repaired: open it again»`);
  const s2 = DOOR.pendingSummary([{ op: "add_node", node_id: "a" }, { op: "delete_edge", edge_id: "e4" }]);
  ok(s2.sentence.startsWith("2 ") && s2.list.length === 2, `door · ${lang} · what had not arrived: how many and which`, s2);
  ok(DOOR.unreadableWords("Scavo", { may_repair: true }).next.includes(W("You may repair it", "Puoi ripararla tu")), `door · ${lang} · 4503 to whoever may: the repair offered`);
  ok(DOOR.unreadableWords("Scavo", { may_repair: false }).next.includes(W("owner", "proprietario")), `door · ${lang} · …to the others: whom to ask`);
  ok(DOOR.faultWords("Scavo", { origin: "rights", may_repair: true }).includes(W("rights", "diritti")), `door · ${lang} · a room that opens with a fault says which`);
}
setLang("en");

// p.4 · the site's name: read from the datamodel
// MICRO-PT128 p.3 · the node's signals on HTTP, in the form DTC8 writes them
ok(DOOR.isRoomUnreadableAnswer(503, "true", null), "door · http · 503 + X-EM-Room-Unreadable: true");
ok(DOOR.isRoomUnreadableAnswer(503, null, { code: "room_unreadable", may_repair: false }), "door · http · 503 with only the body's code (the header not exposed to another origin): recognised");
ok(!DOOR.isRoomUnreadableAnswer(503, null, { detail: "cannot tell whether the room exists right now" }), "door · http · the stranger's 503 (no header, no code): not a broken room");
ok(!DOOR.isRoomUnreadableAnswer(500, "true", { code: "room_unreadable" }), "door · http · only a 503 says it");
eq(DOOR.problemCaseOf("P-1A2B3C4D", null), "P-1A2B3C4D", "case · X-EM-Problem read");
eq(DOOR.problemCaseOf(null, { detail: "Something went wrong…", problem: "P-00ff00aa" }), "P-00FF00AA", "case · a 500's body `problem` read (when the header is not exposed)");
eq([DOOR.problemCaseOf("1A2B3C4D", null), DOOR.problemCaseOf("P-XYZ", { problem: 7 }), DOOR.problemCaseOf(null, null)], [null, null, null], "case · nothing else is a case number");
eq(DOOR.routeOfUrl("https://nodo.example.org/v1/rooms/Scavo%202026/open?x=1"), "/v1/rooms/…/open", "case · the route without the room's name");
for (const lang of ["en", "it"]) {
  setLang(lang);
  const w = DOOR.problemCaseWords(503, "/v1/rooms/…/open", "P-1A2B3C4D", "127.0.0.1:8000");
  ok(w.includes("P-1A2B3C4D") && w.includes(lang === "en" ? "whoever looks after the node" : "chi si occupa del nodo"), `case · ${lang} · the line gives the number and whom to give it to`, w);
}
setLang("en");

// MICRO-PT128 p.1 · the vendored datamodel is s3Dgraphy 1.6.93 (1.6.0.dev245): the field is declared, the writing is on
eq(SITE.originSiteField(), "origin_site", "site · the vendored datamodel declares origin_site (data.origin_site): written");
const dm192 = path.join(S3D, "src/s3dgraphy/JSON_config/s3Dgraphy_node_datamodel.json");
if (fs.existsSync(dm192)) {
  const dm = JSON.parse(fs.readFileSync(dm192, "utf8"));
  eq(SITE.originSiteField(dm), "origin_site", `site · s3Dgraphy ${dm.s3Dgraphy_data_model_version} declares it: data.origin_site`);
} else part("venv", "s3Dgraphy's datamodel declares origin_site");
eq(SITE.originSiteData(" Sarmizegetusa ", true), { origin_site: "Sarmizegetusa" }, "site · written trimmed, for another site (vendored datamodel)");
eq(SITE.originSiteData("Sarmizegetusa", false), {}, "site · …never the own site");
eq(SITE.originSiteData("", true), {}, "site · …never a default when not known");
eq(SITE.originSiteData("Sarmizegetusa", true, { reference_nodes: { ResourceNode: { properties: {} } } }), {}, "site · a datamodel without the field: nothing written");
// …written by EMStudio, saved, read by s3Dgraphy (load_emjson → graph_to_emjson) and read back here
{
  const res = { id: "r-sarm", node_type: "resource", name: "Tempio_Sarmizegetusa.glb", description: "",
    data: { scope: "other-HDT", url: "https://altro.example/m.glb", ...SITE.originSiteData(" Sarmizegetusa ", true) } };
  const doc = { format: "em.json", version: "1.1", graphs: { g: { id: "g", name: "g", nodes: [res], edges: [] } } };
  let back = null;
  try {
    back = JSON.parse(String(execFileSync(PY, ["-I", "-c", `import sys, json; sys.path.insert(0, ${JSON.stringify(path.join(S3D, "src"))})
from s3dgraphy import api
g, w = api.load_emjson(json.loads(sys.stdin.read()))
out = api.graph_to_emjson(g)["graph"]
n = [x for x in out["nodes"] if x["id"] == "r-sarm"][0]
print(json.dumps({"data": n.get("data", {}), "type": n.get("node_type") or n.get("type"), "w": [x for x in w if "origin" in x]}))`], { input: JSON.stringify(doc), env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } })));
  } catch (e) { part("venv", `the round trip through s3Dgraphy: ${String(e.message).split("\n")[0]}`); }
  if (back) {
    eq(back.data.origin_site, "Sarmizegetusa", "site · s3Dgraphy reads data.origin_site and writes it again (round trip)");
    eq(SITE.originSiteOf(back.data), "Sarmizegetusa", "site · …and EMStudio reads it back from what s3Dgraphy wrote");
    eq(back.w, [], "site · …with no warning");
  }
}
eq(SITE.originSiteOf({ origin_site: " Sarmizegetusa " }), "Sarmizegetusa", "site · read back from the resource");

// p.5 · the repair note
const note = { at: "2026-12-26T09:00:00Z", tool: "s3dgraphy.repair", version: "1.6.0.dev243", ways: ["safe", "reference"], lost: 1, recovered: 12, set_aside: 1, note: "Repaired with s3dgraphy …" };
eq(RIP.repairNotesOf({ header: { repairs: [note] } }).length, 1, "note · header.repairs read");
eq(RIP.repairNotesOf({ header: { note: "v11: stucco coatings separated (E.D.)" } }), [], "note · a person's header.note is not a repair");
ok(/1 piece lost, 12 recovered from the good copy, 1 set aside/.test(RIP.repairNoteWords(RIP.repairNotesOf({ header: { repairs: [note] } })[0])), "note · en · the three counts", RIP.repairNoteWords(note));
setLang("it");
ok(/1 pezzo perso, 12 ripresi dalla copia buona, 1 messo da parte/.test(RIP.repairNoteWords(RIP.repairNotesOf({ header: { repairs: [note] } })[0], "it")), "note · it · i tre conti");
setLang("en");
let realRepaired = null;
try {
  const out = execFileSync(PY, ["-I", "-c", `import sys; sys.path.insert(0, ${JSON.stringify(path.join(S3D, "src"))})
from s3dgraphy.repair import repair
r = repair(open(${JSON.stringify(path.join(S3D, "tests/fixtures/repair/graph-dangling_edge.em.json"))}, "rb").read(), at="2026-12-26T09:00:00Z")
sys.stdout.buffer.write(r.data or b"")`]);
  if (out.length) realRepaired = out;
} catch { /* no s3Dgraphy beside: the page part skips the real file */ }
if (realRepaired) {
  const n = RIP.repairNotesOf(JSON.parse(dec(realRepaired)));
  ok(n.length === 1 && n[0].tool === "s3dgraphy.repair" && n[0].lost === 1, "note · on a file the real s3Dgraphy repairer wrote (RIP4)", n);
}

// p.6 · the errors to the node's register
eq(ERR.toolErrorsOf({ service: "stratigraph-server" }), null, "err · a node without tool_errors: nothing asked");
eq(ERR.toolErrorsOf({ tool_errors: { receives: false, why_not: "switched off" } }), null, "err · a node that does not receive: nothing asked");
const dtc9 = { tool_errors: { receives: true, keep_days: 30, report: "/v1/problems/report", withdraw: "/v1/problems/consent",
  fields: ["error", "trace", "version", "system", "gesture", "tool"], consent: "required", max_bytes: 65536, per_person: 30, per_node: 600, window_seconds: 600, why_not: "" } };
eq([ERR.toolErrorsOf(dtc9)?.keep_days, ERR.toolErrorsOf(dtc9)?.report], [30, "/v1/problems/report"], "err · DTC9's exact shape read");
const dirty = "TypeError: x is undefined at /Users/ed/Library/CloudStorage/OneDrive-CNR/Scavo 2026/US12_rilievo.graphml line 3 «US12» "
  + "C:\\Users\\ed\\Scavo\\pianta.tif \\\\server\\share\\a.glb https://nodo.example.org/v1/rooms/scavo/asset/abc?token=SECRET "
  + "Authorization: Bearer abc.def.ghi password=hunter2 token=SEGRETO eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJl ed@cnr.it 0000-0000-0000-0036 "
  + "file:///Applications/EMStudio.app/Contents/Resources/index.html:1:2345 Templum Mare "
  + "Unexpected token 'U', \"US12 strato di crollo\"... is not valid JSON aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const clean = ERR.scrub(dirty, ["Templum Mare", "US12", "Scavo"]);
for (const bad of ["/Users", "OneDrive", "US12", "rilievo", "pianta.tif", "a.glb", "SECRET", "hunter2", "SEGRETO", "nodo.example.org", "abc.def", "eyJhbGci", "ed@cnr.it", "0000-0000-0000-0036", "Templum Mare", "strato di crollo", "Applications", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"]) {
  ok(!clean.includes(bad), `err · scrub · «${bad}» does not leave`, clean);
}
ok(clean.includes("index.html:1:2345") && clean.includes("TypeError: x is undefined"), "err · scrub · the error and the code file stay (where it is)", clean);
const body = ERR.buildReport({ error: "Error: " + dirty, trace: "at f (" + "/Users/ed/x/US12.graphml" + ":1:2)\n".repeat(900), version: "1.6.0-dev.222", system: "macOS arm64 · Chromium 131 · desktop", gesture: "btn-save «US12»", consentAt: "2026-12-26T08:41:00+01:00" }, ["US12"]);
eq(Object.keys(body).sort(), ["consent", "error", "gesture", "system", "tool", "trace", "version"], "err · the exact message: only the fields the node admits, and the consent");
eq([body.consent, body.tool, body.gesture], [{ given: true, at: "2026-12-26T08:41:00+01:00" }, "EMStudio", "btn-save«…»"].map((x) => (typeof x === "string" ? ERR.gestureName(x) : x)), "err · consent given with its date; the tool; the gesture a name, no unit, no text");
ok(body.trace.length <= 8000 && body.error.length <= 1000 && !body.trace.includes("/Users"), "err · cut AFTER cleaning, within the node's lengths", [body.trace.length, body.error.length]);
eq(ERR.gestureName("btn-save «US12»"), "btn-saveUS12", "err · a gesture's name keeps only an id's characters");
eq(ERR.verdictOf(202, { problem: "P-1A2B3C4D" }), { kind: "kept", problem: "P-1A2B3C4D" }, "err · 202: kept, with the case number");
eq([ERR.verdictOf(0, null).kind, ERR.verdictOf(503, null).kind, ERR.verdictOf(429, null).kind, ERR.verdictOf(401, null).kind], ["wait", "wait", "wait", "wait"], "err · no network, node down, too many, sign-in: it waits");
eq([ERR.verdictOf(404, null).kind, ERR.verdictOf(403, null).kind, ERR.verdictOf(413, null).kind], ["drop", "drop", "drop"], "err · route gone, no consent there, too big: not sent again");
let st = { nodes: {}, queue: [] };
for (let i = 0; i < 25; i++) st = ERR.enqueue(st, { node: "n", body: { i }, at: "" });
eq([st.queue.length, st.queue[0].body.i], [ERR.QUEUE_MAX, 5], "err · without network a limited number waits, the oldest go first");
eq(ERR.dropNode(st, "n").queue.length, 0, "err · a «No»: nothing of that node waits");
const mem = new Map();
const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
ERR.saveState({ nodes: { "http://n": { choice: "yes", at: "x" } }, queue: [] }, storage);
eq(ERR.loadState(storage).nodes["http://n"].choice, "yes", "err · the choice per node, kept on this computer");
eq(ERR.systemOf({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" }, true), "macOS · Chromium 131 · desktop", "err · the system in a few words, no machine's name");

// the texts: every new key in English and in Italian
const EN = M.dictionaryOf("en"), IT = M.dictionaryOf("it");
const mine = Object.keys(EN).filter((k) => /^(keep\.|errrep\.|rdoor\.(aside|repaired|restored|pending|nothingPending|andMore|reopen|notNow|saveCopy|unreadable|repairRoom|understood|fault|problemCase|op\.|field\.)|rip\.note\.|rip\.ref\.kept)/.test(k));
ok(mine.length > 90, `texts · the new keys (${mine.length})`);
eq(mine.filter((k) => !IT[k]), [], "texts · every one in Italian too");
const pure = checks;

// ── 2 · the built page ───────────────────────────────────────────────────────
async function loadPw() {
  for (const x of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!x) continue;
    try { const m = await import(x); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const DIST = path.join(freshDist(), "index.html");
const pw = process.env.PT127_PURE ? null : await loadPw();
let pageChecks = 0;
if (pw && fs.existsSync(DIST)) {
  const SHOTS = path.join(FE, "../.claude/wip/reports/pt127");
  fs.mkdirSync(SHOTS, { recursive: true });
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pt127-")));
  // the files the page opens
  const repairedFile = path.join(tmp, "Scavo_repaired.em.json");
  fs.writeFileSync(repairedFile, realRepaired ?? JSON.stringify({ header: { format: "em.json", version: "1.1", repairs: [note] }, graphs: { g: { graph_id: "g", name: "Scavo", nodes: [{ id: "US1", node_type: "US", name: "US1" }], edges: [] } } }));
  const siteFile = path.join(tmp, "Confronti.em.json");
  fs.writeFileSync(siteFile, JSON.stringify({ header: { format: "em.json", version: "1.1" }, graphs: { gc: { graph_id: "gc", name: "Confronti", nodes: [
    { id: "US1", node_type: "US", name: "US1" },
    { id: "r-sarm", node_type: "resource", name: "Tempio_Sarmizegetusa.glb", data: { scope: "other-HDT", origin_site: "Sarmizegetusa", url: "https://altro.example/m.glb", residency: "reference" } }], edges: [] } } }));

  const node = { toolErrors: true, reportMode: "ok", reports: [], reportsOk: 0, withdrawn: 0, auth: [] };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    const json = (code, b) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(b)); };
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      const p = u.pathname;
      if (p === "/" || p === "/index.html") { res.writeHead(200, { "Content-Type": "text/html" }); res.end(fs.readFileSync(DIST)); return; }
      if (p === "/v1/health" || p === "/health") return json(200, { service: "stratigraph-server", version: "1.6.0.dev181", ...(node.toolErrors ? dtc9 : {}) });
      if (p === "/v1/whoami") return json(200, { orcid: "0000-0000-0000-0036", name: "Prova", enforcing: true });
      if (p === "/v1/problems/report" && req.method === "POST") {
        node.reports.push(JSON.parse(raw || "{}"));
        node.auth.push(req.headers.authorization ?? "");
        if (node.reportMode === "down") return json(503, { detail: "down" });
        node.reportsOk += 1;
        return json(202, { problem: "P-1A2B3C4D", kept: true, keep_days: 30 });
      }
      if (p === "/v1/problems/consent" && req.method === "DELETE") { node.withdrawn += 1; return json(200, { withdrawn: true, deleted: 2 }); }
      if (p === "/v1/rooms/rotta/repair") return json(200, { room: "rotta", title: "", current: { revision: 7, reads: false, error: "cut" }, findings: [{ code: "file.truncated", key: "file.truncated", severity: "does_not_open", message: "The file stops at line 37.", where: { line: 37 } }], needs_repair: true, methods: [{ method: "repair", available: true, saved: { g: { nodes: 3, edges: 2 } }, lost: [], held: [], sha256: "abc" }], recommended: "repair", proposal: { method: "repair", available: true, sha256: "abc" }, basis: { revision: 7 } });
      // MICRO-PT128 p.3 · a broken room seen from another origin (the body only), and the case numbers of DTC8
      if (p === "/v1/rooms/rotta-http/open") { res.writeHead(503, { "Content-Type": "application/json", "Retry-After": "300", "X-EM-Problem": "P-0BAD0503" });
        res.end(JSON.stringify({ detail: "This room does not open…", code: "room_unreadable", room: "rotta-http", may_repair: false, repair: null })); return; }
      if (p === "/v1/pt128/boom") return json(500, { detail: "Something went wrong on this node. The problem is recorded as P-0BAD0500…", problem: "P-0BAD0500" });
      if (p.startsWith("/v1/")) return json(404, { detail: "not here" });
      res.writeHead(404); res.end();
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const PAGE = `http://127.0.0.1:${server.address().port}`;
  const graphA = { graph_id: "gs", name: "Stanza", nodes: [{ id: "US1", node_type: "US", name: "US1" }, { id: "US2", node_type: "US", name: "US2" }], edges: [] };
  const graphB = { ...graphA, nodes: [{ id: "US1", node_type: "US", name: "US1 riparata" }, { id: "US2", node_type: "US", name: "US2" }] };
  const container = (g) => ({ header: { format: "em.json", version: "1.1" }, graphs: { [g.graph_id]: g } });
  const frame = (type, payload) => JSON.stringify({ v: 2, type, source: "em-server", payload });

  const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
  const browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const runs = [
    { name: "en-light", lang: "en", theme: "light", w: 1600, h: 1000 },
    { name: "it-dark", lang: "it", theme: "dark", w: 1180, h: 820 },
  ];
  const before0 = checks;
  for (const R of runs) {
    console.log(`· ${R.name}`);
    const W = (en, it) => (R.lang === "it" ? it : en);
    node.toolErrors = true; node.reportMode = "ok"; node.reports = []; node.reportsOk = 0; node.withdrawn = 0; node.auth = [];
    const rooms = { sockets: [], msgs: {}, ws: {} };
    const context = await browser.newContext({ viewport: { width: R.w, height: R.h }, acceptDownloads: true });
    await context.routeWebSocket(/\/v1\/rooms\/[^/]+\/ws/, (ws) => {
      const room = decodeURIComponent(/\/v1\/rooms\/([^/]+)\/ws/.exec(ws.url())[1]);
      const n = rooms.sockets.filter((s) => s === room).length;
      rooms.sockets.push(room);
      const key = `${room}#${n}`;
      rooms.msgs[key] = [];
      rooms.ws[room] = ws;
      ws.onMessage((m) => { try { rooms.msgs[key].push(JSON.parse(String(m))); } catch { /* */ } });
      const host = { tool: "stratigraph-server", file: room, room, connection_id: `c${n}`, author: "0000-0000-0000-0036", role: "editor", can_write: true, gc_watermark: null, room_fault: null };
      if (room === "rotta" || room === "chiusa") {
        ws.send(frame("room_unreadable", { room, code: "room_unreadable", detail: "This room does not open…", may_repair: room === "rotta", repair: room === "rotta" ? `/v1/rooms/${room}/repair` : null }));
        ws.close({ code: 4503, reason: "room does not open: it needs a repair" });
        return;
      }
      if (room === "guasto") host.room_fault = { origin: "rights", may_repair: true, repair: "/v1/rooms/guasto/repair" };
      ws.send(frame("host_info", host));
      ws.send(frame("snapshot", { doc: container(room === "stanza" && n > 0 ? graphB : graphA), host }));
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => { const s = String(e); if (!/pt127-boom/.test(s)) errors.push(s.slice(0, 300)); });
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_|net::|pt127-boom/.test(m.text())) errors.push(`console: ${m.text().slice(0, 200)}`); });
    await page.route(/:(8765)\//, (r) => r.abort());
    await page.addInitScript(([lang, theme, nodeUrl]) => {
      if (sessionStorage.getItem("pt127-init")) return;
      sessionStorage.setItem("pt127-init", "1");
      localStorage.clear();
      localStorage.setItem("emstudio.locale", lang);
      localStorage.setItem("emstudio.theme", theme);
      localStorage.setItem("emstudio.settings", JSON.stringify({ sync: { hubUrl: nodeUrl } }));
    }, [R.lang, R.theme, PAGE]);
    const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${R.name}-${n}.png`) });
    const toastText = () => page.locator("#toast").textContent().catch(() => "");
    const dialogText = (kind) => page.locator(`[data-app-dialog=${kind}] .app-dialog-msg`).textContent().catch(() => "");
    await page.goto(`${PAGE}/index.html?bridge=${encodeURIComponent("http://127.0.0.1:9")}`);
    await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });

    // E · the question at the first access
    await page.evaluate(() => window.__EM_DRAG__.useToken("tok-pt127"));
    await page.waitForSelector(".errrep-card[data-errrep=ask]", { timeout: 20000 });
    const ask = await page.evaluate(() => {
      const bs = [...document.querySelectorAll(".errrep-card .errrep-answer")];
      const r = bs.map((b) => b.getBoundingClientRect());
      return { n: bs.length, cls: bs.map((b) => b.className), labels: bs.map((b) => b.textContent), w: r.map((x) => Math.round(x.width)), h: r.map((x) => Math.round(x.height)),
        focus: document.activeElement?.classList.contains("errrep-card"), text: document.querySelector(".errrep-card").textContent };
    });
    ok(ask.n === 2 && ask.cls[0] === ask.cls[1] && Math.abs(ask.h[0] - ask.h[1]) <= 1 && Math.abs(ask.w[0] - ask.w[1]) <= 12, `${R.name} · E · «Yes» and «No»: the same button twice (${ask.labels.join(" / ")})`, ask);
    ok(ask.focus === true, `${R.name} · E · nothing chosen beforehand (the focus on the card, on no answer)`, ask.focus);
    ok(ask.text.includes(W("never", "mai").replace(/^./, (c) => c.toUpperCase())) && ask.text.includes("30") && ask.text.includes(W("To whom", "A chi")), `${R.name} · E · what is sent, never, to whom, for how long`, ask.text.slice(0, 400));
    await page.keyboard.press("Enter");
    ok(await page.locator(".errrep-card").count() === 1, `${R.name} · E · Enter answers nothing`);
    await page.evaluate(() => setTimeout(() => { throw new Error("pt127-boom-before /Users/ed/Scavo/US1.graphml"); }, 0));
    await page.waitForTimeout(500);
    eq(node.reports.length, 0, `${R.name} · E · until the answer nothing leaves (an error met meanwhile stays here)`);
    await page.click(".errrep-card [data-a=errrep-see]");
    const sample = JSON.parse(await page.locator(".errrep-card [data-errrep=sample]").textContent());
    eq(Object.keys(sample).sort(), ["consent", "error", "gesture", "system", "tool", "trace", "version"], `${R.name} · E · «See what is sent»: the exact message, the admitted fields`);
    ok(!JSON.stringify(sample).includes("/Users") && !JSON.stringify(sample).includes("US1.graphml"), `${R.name} · E · …with nothing of the work in it`, sample);
    await shot("1-question");
    await page.click(".errrep-card [data-errrep-answer=yes]");
    eq(await page.evaluate(() => JSON.parse(localStorage.getItem("emstudio.errorReport")).nodes[Object.keys(JSON.parse(localStorage.getItem("emstudio.errorReport")).nodes)[0]].choice), "yes", `${R.name} · E · the choice kept, for this node`);

    // an error with consent: sent, the case number in the notice
    await page.evaluate(() => setTimeout(() => { throw new Error("pt127-boom-1 at /Users/ed/Library/CloudStorage/OneDrive-CNR/Scavo/US1_rilievo.graphml token=SEGRETO «US1»"); }, 0));
    await page.waitForFunction(() => /P-1A2B3C4D/.test(document.getElementById("toast")?.textContent ?? ""), null, { timeout: 15000 }).catch(() => {});
    const sent = node.reports.at(-1) ?? {};
    ok(node.reportsOk === 1 && sent.consent?.given === true && sent.tool === "EMStudio" && typeof sent.version === "string" && typeof sent.system === "string", `${R.name} · E · the error sent, with the consent and its date`, sent);
    const sentS = JSON.stringify(sent);
    ok(!/\/Users|OneDrive|US1_rilievo|SEGRETO|«US1»/.test(sentS), `${R.name} · E · …no path, no file, no unit, no token`, sentS.slice(0, 400));
    eq(node.auth.at(-1), "Bearer tok-pt127", `${R.name} · E · …as the signed-in person`);
    ok((await toastText()).includes("P-1A2B3C4D"), `${R.name} · E · the case number in the error's notice`, await toastText());
    await shot("2-sent-notice");
    // without network: kept, sent later
    node.reportMode = "down";
    await page.evaluate(() => setTimeout(() => { throw new Error("pt127-boom-2 later"); }, 0));
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem("emstudio.errorReport") ?? "{}").queue ?? []).length === 1, null, { timeout: 15000 }).catch(() => {});
    eq(await page.evaluate(() => JSON.parse(localStorage.getItem("emstudio.errorReport")).queue.length), 1, `${R.name} · E · without the node: kept to send later`);
    ok((await toastText()).includes(W("when the node answers", "quando il nodo risponde")), `${R.name} · E · …and said`, await toastText());
    node.reportMode = "ok";
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.waitForFunction(() => (JSON.parse(localStorage.getItem("emstudio.errorReport") ?? "{}").queue ?? []).length === 0, null, { timeout: 15000 }).catch(() => {});
    eq([node.reportsOk, await page.evaluate(() => JSON.parse(localStorage.getItem("emstudio.errorReport")).queue.length)], [2, 0], `${R.name} · E · back online: sent, the queue empty`);
    // the Settings: the choice, and «No» takes back what was sent
    await page.evaluate(() => document.getElementById("btn-settings").click());
    await page.waitForSelector("#set-errrep-list li[data-errrep-node]", { state: "attached", timeout: 10000 });
    eq(await page.locator("#set-errrep-list [data-errrep-state]").first().getAttribute("data-errrep-state"), "yes", `${R.name} · E · the Settings show the node's choice`);
    ok(/[^\s]/.test(await page.locator("#set-keep-total").textContent()), `${R.name} · p.1 · the Settings' copies section says itself (the web: why there are none)`);
    await page.evaluate(() => { document.querySelector("#settings-tabs [data-tab-target=connections]")?.click(); document.querySelector("#settings-sect-errrep")?.scrollIntoView(); });
    await shot("3-settings");
    await page.click("#set-errrep-list [data-errrep-answer=no]");
    await page.waitForFunction(() => document.querySelector("#set-errrep-list [data-errrep-state]")?.getAttribute("data-errrep-state") === "no", null, { timeout: 10000 }).catch(() => {});
    ok(node.withdrawn === 1, `${R.name} · E · «No» after «Yes»: the reports taken back on the node (DELETE /v1/problems/consent)`, node.withdrawn);
    await page.evaluate(() => setTimeout(() => { throw new Error("pt127-boom-3 after no"); }, 0));
    await page.waitForTimeout(600);
    eq(node.reportsOk, 2, `${R.name} · E · after «No» nothing leaves`);
    await page.evaluate(() => document.getElementById("settings-cancel")?.click());

    // G · a repaired file says it; a model of another site shows the site out of any session
    await page.setInputFiles("#file-input", repairedFile);
    await page.waitForFunction(() => window.__EM_DRAG__.files().some((f) => /Scavo_repaired/.test(f.name)), null, { timeout: 20000 });
    await page.waitForFunction(() => window.__EM_DRAG__.log().some((e) => /Scavo_repaired/.test(e.message) && /s3Dgraphy/.test(e.message)), null, { timeout: 10000 }).catch(() => {});
    const logRep = await page.evaluate(() => window.__EM_DRAG__.log().map((e) => e.message).filter((m) => /Scavo_repaired/.test(m)));
    ok(logRep.some((m) => m.includes(W("is a repaired file", "è un file riparato")) && m.includes(W("1 piece lost", "1 pezzo perso"))), `${R.name} · G · the Log: a line for the repair`, logRep);
    await page.evaluate(() => { window.__EM_DRAG__.select(null); const ws = window.__EM_DRAG__.wins(); const w = ws.find((x) => x.type === "outliner") ?? ws.at(-1); if (w) window.__EM_DRAG__.retype(w.id, "study"); });
    await page.waitForSelector("[data-study-sect=repairs]", { timeout: 10000 }).catch(() => {});
    const rep = await page.evaluate(() => ({ head: document.querySelector("[data-study-sect=repairs]")?.textContent ?? "", lines: [...document.querySelectorAll(".insp-repairs li")].map((x) => x.textContent) }));
    ok(rep.head === W("Repairs", "Riparazioni") && rep.lines.length === 1 && /s3Dgraphy/.test(rep.lines[0]), `${R.name} · G · the graph's properties list the repair`, rep);
    await page.evaluate(() => document.querySelector("[data-study-sect=repairs]")?.scrollIntoView());
    await shot("4-repaired-file");
    await page.setInputFiles("#file-input", siteFile);
    await page.waitForFunction(() => window.__EM_DRAG__.files().some((f) => /Confronti/.test(f.name)), null, { timeout: 20000 });
    eq(await page.evaluate(() => window.__EM_DRAG__.otherSiteMark("r-sarm")), W("Of another site: Sarmizegetusa", "Di un altro sito: Sarmizegetusa"), `${R.name} · G · the site's name read from the graph (data.origin_site), with no node answer in this session`);

    // D · a room that opens with a fault
    await page.evaluate((u) => window.__EM_DRAG__.joinRoom(u, "guasto", "tok-pt127"), PAGE);
    await page.waitForFunction(() => /rights|diritti/.test(document.getElementById("toast")?.textContent ?? ""), null, { timeout: 20000 }).catch(() => {});
    ok(/guasto/.test(await toastText()) && (await page.locator("#toast .toast-action").allTextContents()).includes(W("Repair the room…", "Ripara la stanza…")), `${R.name} · D · a room that opens with a fault says it, with the repair for whoever may`, await toastText());

    // A · the room repaired, with work not arrived
    await page.evaluate((u) => window.__EM_DRAG__.joinRoom(u, "stanza", "tok-pt127"), PAGE);
    await page.waitForFunction(() => window.__EM_DRAG__.files().some((f) => f.room?.id === "stanza"), null, { timeout: 20000 });
    await page.waitForTimeout(400);
    await page.evaluate(() => window.__EM_DRAG__.renameNode("US1", "US1 cambiata qui"));
    await page.waitForFunction(() => true, null, { timeout: 500 });
    await page.waitForTimeout(600);
    const sentOps = (rooms.msgs["stanza#0"] ?? []).filter((m) => m.type === "op").length;
    ok(sentOps >= 1, `${R.name} · A · a change sent to the room and not confirmed (${sentOps} op)`, (rooms.msgs["stanza#0"] ?? []).map((m) => m.type));
    const dlP = page.waitForEvent("download", { timeout: 20000 }).catch(() => null);
    rooms.ws.stanza.send(frame("room_repaired", { room: "stanza", at: "2026-12-26T09:41:00Z", revision: 9, method: "repair", detail: "This room has been repaired…" }));
    rooms.ws.stanza.close({ code: 4409, reason: "room repaired: open it again" });
    await page.waitForSelector("[data-app-dialog=room-repaired]", { timeout: 20000 });
    const said = await dialogText("room-repaired");
    ok(said.includes(W("has been repaired: open it again", "è stata riparata: riaprila")), `${R.name} · A · 4409 recognised: «…repaired: open it again»`, said);
    ok(new RegExp(W("\\d+ changes? you had made", "\\d+ modific[ah]e? che avevi fatto")).test(said) && said.includes("US1"), `${R.name} · A · what had not arrived is said, by name`, said);
    // MICRO-PT128 p.7 · the verb in the reader's language, no wire word
    ok(said.includes(W("change the name · US1", "cambiare il nome · US1")) && !/update[ _]node|update[ _]field/.test(said), `${R.name} · A · the change named with a translated verb («${W("change", "cambiare")}…»)`, said);
    await shot("5b-room-repaired-verbs");
    const dl = await dlP;
    ok(!!dl && new RegExp(W("not-arrived", "non-arrivato")).test(dl.suggestedFilename()), `${R.name} · A · …and set aside (a download on the web: ${dl?.suggestedFilename()})`);
    if (dl) {
      const got = path.join(tmp, `aside-${R.name}.em.json`);
      await dl.saveAs(got);
      ok(fs.readFileSync(got, "utf8").includes("US1 cambiata qui"), `${R.name} · A · the copy set aside holds the work`);
    }
    await page.waitForTimeout(1200);
    eq(rooms.sockets.filter((s) => s === "stanza").length, 1, `${R.name} · A · not asked again by itself (no reconnect onto the repaired room)`);
    await shot("5-room-repaired");
    await page.click("[data-app-dialog=room-repaired] [data-dialog-ok]");
    await page.waitForFunction(() => window.__EM_DRAG__.files().some((f) => f.room?.id === "stanza"), null, { timeout: 20000 });
    await page.waitForTimeout(1200);
    eq(rooms.sockets.filter((s) => s === "stanza").length, 2, `${R.name} · A · «Open the room again»: entered afresh`);
    eq((rooms.msgs["stanza#1"] ?? []).filter((m) => m.type === "op").length, 0, `${R.name} · A · …and the work set aside is NOT re-sent onto the repaired room`);
    const names = await page.evaluate(() => [window.__EM_DRAG__.nodeName("US1")]);
    ok(names.includes("US1 riparata"), `${R.name} · A · the room's repaired document is what the window shows now`, names);

    // B · a room that does not open, for whoever may repair it
    await page.evaluate((u) => window.__EM_DRAG__.joinRoom(u, "rotta", "tok-pt127"), PAGE);
    await page.waitForSelector("[data-app-dialog=room-unreadable]", { timeout: 20000 });
    ok((await dialogText("room-unreadable")).includes(W("does not open", "non si apre")) && (await page.locator("[data-app-dialog=room-unreadable] [data-dialog-ok]").textContent()) === W("Repair the room…", "Ripara la stanza…"), `${R.name} · B · 4503: said, with «Repair the room…»`, await dialogText("room-unreadable"));
    await shot("6-room-unreadable");
    await page.click("[data-app-dialog=room-unreadable] [data-dialog-ok]");
    ok(await page.waitForSelector(".rip-card[data-rip=room]", { timeout: 20000 }).then(() => true, () => false), `${R.name} · B · …which opens the room's repair window`);
    await page.click(".rip-x").catch(() => {});
    await page.waitForTimeout(1200);
    eq(rooms.sockets.filter((s) => s === "rotta").length, 1, `${R.name} · B · a broken room is not knocked at again`);
    // C · …and for whoever may not
    await page.evaluate((u) => window.__EM_DRAG__.joinRoom(u, "chiusa", "tok-pt127"), PAGE);
    await page.waitForSelector("[data-app-dialog=room-unreadable]", { timeout: 20000 });
    ok((await dialogText("room-unreadable")).includes(W("owner", "proprietario")) && await page.locator("[data-app-dialog=room-unreadable] [data-dialog-cancel]").count() === 0, `${R.name} · C · whoever may not repair it: whom to ask, no repair offered`);
    await shot("7-room-unreadable-ask");
    await page.click("[data-app-dialog=room-unreadable] [data-dialog-ok]");
    // H · MICRO-PT128 p.3 · the door read from the body (a 503 without X-EM-Room-Unreadable,
    // as a page on another origin sees it), and the case numbers said once in the Log
    {
      const v = await page.evaluate((u) => window.__EM_DRAG__.pt128Door(u, "rotta-http"), PAGE);
      eq(v, "no-access", `${R.name} · H · a 503 with only the body's code: the door stays shut`);
      await page.waitForSelector("[data-app-dialog=room-unreadable]", { timeout: 20000 });
      ok((await dialogText("room-unreadable")).includes(W("does not open", "non si apre")), `${R.name} · H · …and says «does not open» (read from the body)`);
      await page.click("[data-app-dialog=room-unreadable] [data-dialog-ok]");
      eq(await page.evaluate((u) => window.__EM_DRAG__.pt128NodeFetch(`${u}/v1/pt128/boom`), PAGE), 500, `${R.name} · H · a 500 of the node`);
      await page.evaluate((u) => window.__EM_DRAG__.pt128NodeFetch(`${u}/v1/pt128/boom`), PAGE);
      await page.waitForTimeout(300);
      const logText = await page.evaluate(() => JSON.stringify(window.__EM_DRAG__.log().map((e) => e.message)));
      ok(logText.includes("P-0BAD0503") && logText.includes("/v1/rooms/…/open") && !logText.includes("rotta-http/open"), `${R.name} · H · the 503's case number in the Log, with the route and not the room's name`);
      ok(logText.includes("P-0BAD0500"), `${R.name} · H · the 500's case number (from X-EM-Problem or the body) in the Log`);
      eq((logText.match(/P-0BAD0500/g) ?? []).length, 1, `${R.name} · H · the same case said once`);
    }
    eq(errors, [], `${R.name} · no page error`);
    await context.close();

    // F · a node without the route asks nothing
    node.toolErrors = false;
    const c2 = await browser.newContext({ viewport: { width: R.w, height: R.h } });
    const p2 = await c2.newPage();
    await p2.route(/:(8765)\//, (r) => r.abort());
    await p2.addInitScript(([lang, nodeUrl]) => { localStorage.setItem("emstudio.locale", lang); localStorage.setItem("emstudio.settings", JSON.stringify({ sync: { hubUrl: nodeUrl } })); }, [R.lang, PAGE]);
    await p2.goto(`${PAGE}/index.html?bridge=${encodeURIComponent("http://127.0.0.1:9")}`);
    await p2.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
    await p2.evaluate(() => window.__EM_DRAG__.useToken("tok-pt127"));
    await p2.waitForTimeout(2000);
    eq(await p2.locator(".errrep-card").count(), 0, `${R.name} · F · a node without tool_errors: nothing asked`);
    await c2.close();
  }
  pageChecks = checks - before0;
  await browser.close();
  server.close();
}

if (!pageChecks) part(process.env.PT127_PURE ? "option" : [!pw && "playwright", !fs.existsSync(DIST) && "build"], "the page");
if (fails.length) {
  console.log(`check-pt127: ${fails.length} of ${checks} FAILED`);
  for (const f of fails) console.log(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`check-pt127: ${checks} checks OK (${pure} pure, ${pageChecks} page)`);
