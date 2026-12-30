// MICRO-PYA4 (E.D., 29 Dec 2026) · the data nobody declared: seen, chosen, taken out.
//   1  the store: the keys go in ONE step of undo (alone, linked over two graphs, in a room
//      as operations), each with its tombstone;
//   2  the bridge: /undeclared/list and /undeclared/remove answer what s3Dgraphy's own
//      functions answer; 501 with the pinned release that has none;
//   3  the page, IT and EN: one notice at the opening, with the way to the window; the list by
//      type and key with the number of the nodes; nothing goes without a choice and a
//      confirmation; one undo; what EMStudio itself reads is no alarm; without the module, or
//      without a bridge, the command says so and changes nothing;
//   4  MICRO-PYA8 · a key the library can move is never proposed for deletion: /undeclared/remove
//      does not take it, /undeclared/move answers the delta, and the window moves it into nodes
//      and relations, beside what is taken out, in one step of undo.
//
//   node scripts/check-undeclared.mjs     (SHOTS=<folder> keeps the screenshots)
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer as webServer } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bench } from "./page-bench.mjs";
import { part } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

let checks = 0;
const ok = (c, what, got) => { assert.ok(c, `${what}${got === undefined ? "" : ` — got ${JSON.stringify(got)}`}`); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };
const url = (p) => new URL(p, import.meta.url);
const S3D = url("../../../s3Dgraphy/").pathname, PY = `${S3D}.venv/bin/python`, VENV = existsSync(PY);
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), "pya4-"));
const kids = [];
process.on("exit", () => { for (const k of kids) k.kill(); rmSync(dir, { recursive: true, force: true }); });

// ── the study: what add_unit_records of pyArchInit left in node.data, in two graphs ─────
const N = (id, node_type, data = {}) => ({ id, node_type, name: id, description: "", data });
const graph = (id, nodes) => ({ graph_id: id, name: id, nodes, edges: [] });
const EP = N("EP", "EpochNode", { start_time: 0, end_time: 300 });
const GA = () => graph("ga", [EP, N("US1", "US", { saggio: "A", "scheda.localita": "Forum", "simx:mass": 3 }), N("US2", "US", { saggio: "B", vuoto: "" }),
  N("US3", "US"), N("USV4", "USVs", { saggio: "C" }), N("D1", "document", { is_master: true, url: "d1.pdf" })]);
const GB = () => graph("gb", [{ ...EP, id: "EP2" }, N("US9", "US", { saggio: "Z", quota_rel: 12 })]);
const project = () => ({ header: { format: "em.json", version: "1.1" }, active_graph_id: "ga", graphs: { ga: GA(), gb: GB() } });
// what older versions of the library kept in node.data, and one key of nobody
const ADA = "Ada Rossi";   // a name: the page drops the signatures of the trial ORCID on purpose
const E = (a, edge_type, b) => ({ id: `${a}_${edge_type}_${b}`, source: a, target: b, edge_type });
const old = () => ({ header: { format: "em.json", version: "1.1" }, graph: { graph_id: "gm", name: "gm",
  // …and an author, a date and a licence on a type of node with no place for them (MICRO-PT153)
  nodes: [EP, N("EPX", "EpochNode", { start_time: 300, end_time: 600, authors: ADA, date: "2025", license: "CC0-1.0" }), N("US1", "US", { saggio: "A" }), N("P1", "property", { property_type: "height", value: "2", author: ADA }), N("X1", "extractor", { author: ADA, note: "read twice" }),
    N("D1", "document", { url: "d1.pdf" }), N("A1", "dtc_acquisition", { dtc_kind: "photo", operator: { label: ADA }, date_first: "2026-03-01" })],
  edges: [E("US1", "has_property", "P1"), E("P1", "has_data_provenance", "X1"), E("X1", "extracted_from", "D1")] } });
const quiet = () => { const g = GA(); for (const n of g.nodes) if (n.node_type.startsWith("US")) n.data = {}; return { header: { format: "em.json", version: "1.1" }, graph: g }; };

// ── 1 · the store ───────────────────────────────────────────────────────────
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.document ??= { documentElement: { setAttribute() {}, removeAttribute() {}, style: {} }, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, addEventListener() {} };
const b = await esbuild.build({ stdin: { contents: `export { DocumentStore } from "./model"; export * from "./undeclared";`, resolveDir: url("../src/").pathname, loader: "ts" },
  bundle: true, format: "esm", write: false, logLevel: "silent", loader: { ".svg": "text", ".png": "dataurl" }, define: { __EM_LAB__: "false" } });
const M = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
const CLOCKS = "field_clocks";
const dataOf = (st, id) => { const { [CLOCKS]: _c, removed: _r, modified_at: _m, modified_by: _b, ...d } = st.node(id).data ?? {}; return d; };
for (const live of [false, true]) {
  const how = live ? "in a room" : "alone";
  M.DocumentStore.liveHistory = live ? () => ({}) : null;   // a room's undo answers with operations
  const A = new M.DocumentStore({ graph: GA() }), B = new M.DocumentStore({ graph: GB() });
  const ops = [];
  A.onOp((o) => ops.push(o));
  const before = ["US1", "US2"].map((x) => dataOf(A, x));
  let redraws = 0;
  A.onChange(() => redraws++);
  let n = 0;
  M.DocumentStore.linked([A, B], () => {
    n += A.clearDataKeys(new Map([["US1", ["saggio", "scheda.localita"]], ["US2", ["saggio", "not_there"]], ["nobody", ["saggio"]]]));
    n += B.clearDataKeys(new Map([["US9", ["saggio"]]]));
  });
  eq([n, redraws, A.undoDepth, B.undoDepth], [4, 1, 1, 1], `${how} · four values, one redraw, one step in each graph`);
  eq([dataOf(A, "US1"), dataOf(A, "US2"), dataOf(B, "US9")], [{ "simx:mass": 3 }, { vuoto: "" }, { quota_rel: 12 }], `${how} · only those keys`);
  eq(ops.map((o) => [o.node_id, o.fields.map((f) => [f.field, f.removed])]),
    [["US1", [["data.saggio", true], ["data.scheda.localita", true]]], ["US2", [["data.saggio", true]]]], `${how} · an operation per node, each key emptied by an act`);
  B.undo();
  eq([["US1", "US2"].map((x) => dataOf(A, x)), dataOf(B, "US9").saggio], [before, "Z"], `${how} · one undo, in either graph, puts everything back`);
  A.redo();
  eq([dataOf(A, "US1"), dataOf(B, "US9")], [{ "simx:mass": 3 }, { quota_rel: 12 }], `${how} · …and one redo takes it out again`);
  eq(A.clearDataKeys(new Map([["US3", ["saggio"]]])), 0, `${how} · nothing there: no step`);
}

// ── 2 · the bridge ──────────────────────────────────────────────────────────
const port = () => new Promise((r) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const bridge = async (src) => {
  const p = await port(), at = `http://127.0.0.1:${p}`;
  kids.push(spawn(PY, [url("../../tools/em_bridge.py").pathname, "--port", String(p), "--fs-root", dir, "--s3dgraphy", src],
    { env: { ...process.env, EM_BRIDGE_STATE_DIR: join(dir, `state-${p}`), PYTHONDONTWRITEBYTECODE: "1" }, stdio: "ignore" }));
  for (let i = 0; i < 240; i++) { try { if ((await fetch(`${at}/health`)).ok) return at; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 250)); }
  throw new Error("the bridge did not start");
};
const post = async (at, route, body) => { const r = await fetch(`${at}${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); return [r.status, await r.json()]; };
const python = (code, value) => {
  const f = join(dir, `in-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(f, JSON.stringify(value));
  return JSON.parse(execFileSync(PY, ["-c", `import json,sys; sys.path.insert(0, ${JSON.stringify(`${S3D}src`)}); doc=json.load(open(sys.argv[1], encoding="utf-8"))\n${code}`, f], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 }).split("@@").pop());
};
const LIB = VENV && existsSync(`${S3D}src/s3dgraphy/undeclared.py`);
let NEW = null, OLD = null;
if (!LIB) part("venv", "the bridge and the page: s3dgraphy.undeclared (MICRO-PYA1) is not beside this repository");
else {
  NEW = await bridge(`${S3D}src`);
  const TM = JSON.parse(readFileSync(url("../testdata/TempluMare.em.json"), "utf8"));
  for (const [what, g] of [["the study", GA()], ["TempluMare", TM.graph ?? Object.values(TM.graphs)[0]]]) {
    const body = { graphs: { g: g.nodes } };
    const theirs = python(`from s3dgraphy import undeclared as U
print("@@"+json.dumps(U.undeclared_in_payloads(doc)))`, g.nodes);
    const [st, got] = await post(NEW, "/undeclared/list", body);
    eq([st, got.rows.map(({ graph: _g, movable: _m, held: _h, ...r }) => r)], [200, theirs], `${what} · the list is the library's`);
    const mine = python(`from s3dgraphy.data_to_nodes import movable as M
print("@@"+json.dumps([M(*e) for e in doc]))`, theirs.map((r) => [r.node_type, r.key]));
    eq(got.rows.map((r) => r.movable), mine, `${what} · which ones can be moved is the library's too`);
    ok(theirs.length > 0, `${what} · …and there is something in it`);
    const entries = theirs.map((r) => [r.node_type, r.key]);
    eq((await post(NEW, "/undeclared/remove", { ...body, entries }))[1].rows, got.rows.filter((r) => !r.movable && !r.held).map(({ movable: _m, held: _h, ...r }) => r), `${what} · all of them asked: out go the ones with no place in the graph, and only those`);
  }
  const some = (await post(NEW, "/undeclared/remove", { graphs: { ga: GA().nodes, gb: GB().nodes }, entries: [["US", "saggio"], ["document", "url"], ["US", "simx:mass"]] }))[1].rows;
  eq(some.map((r) => [r.graph, r.node_type, r.key, r.nodes]), [["ga", "US", "saggio", ["US1", "US2"]], ["gb", "US", "saggio", ["US9"]]],
    "a key of ONE type; a declared key and an extension's are never taken out");
  // MICRO-PT153 · whatever the type of node and whoever asks, nothing takes out an author, a date or a licence
  const types = [...new Set(Object.values(JSON.parse(readFileSync(url("../src/assets/node_registry.generated.json"), "utf8")).node_types).map((x) => x.node_type).filter(Boolean))];
  const facts = { author: ADA, authors: ADA, operator: ADA, rights_holder: ADA, date: "2025", date_first: "2025", year: 2025, absolute_time_start: "2025", performed_at: "2025", license: "CC0-1.0", note: "x", notes: "x" };
  const all = (await post(NEW, "/undeclared/remove", { graphs: { g: types.map((ty, i) => N(`n${i}`, ty, { ...facts })) }, entries: types.flatMap((ty) => Object.keys(facts).map((k) => [ty, k])) }))[1].rows;
  eq([types.length > 60, all], [true, []], `${types.length} types of node × ${Object.keys(facts).length} keys of authors, dates, licences and notes: the bridge takes none of them out`);
  eq((await post(NEW, "/undeclared/list", { nodes: [] }))[0], 400, "a wrong body is refused");
  const G = old().graph, ask = [["extractor", "note"], ["extractor", "author"], ["property", "author"], ["US", "saggio"]];
  const [mst, mv] = await post(NEW, "/undeclared/move", { graphs: { gm: { nodes: G.nodes, edges: G.edges } }, entries: ask });
  eq([mst, mv.rows.map((r) => [r.node_type, r.key, r.nodes]), mv.noted], [200, [["extractor", "author", ["X1"]], ["extractor", "note", ["X1"]], ["property", "author", ["P1"]]], 0], "the move · the keys asked that have a place, and not the others");
  const D = mv.deltas.gm;
  eq([D.add_nodes.map((n) => n.node_type).sort(), D.add_edges.map((e) => [e.source, e.edge_type]).filter(([, k]) => k === "has_author").map(([a]) => a).sort(), D.remove_nodes, D.remove_edges],
    [["author", "comment"], ["P1", "X1"], [], []], "the move · one author for one person, a note, nothing removed");
  eq(D.set_fields.filter((f) => f.value === null).map((f) => `${f.node}.${f.field}`).sort(), ["P1.data.author", "X1.data.author", "X1.data.note"], "the move · the keys asked go, the acquisition's stay");
  eq((await post(NEW, "/undeclared/move", { graphs: { gm: [] }, entries: ask }))[0], 400, "the move · a wrong body is refused");
  // the last release that has none of this (the one of the pin does: MICRO-PT153)
  const PIN = "1.6.0.dev251";
  try {
    execFileSync("sh", ["-c", 'git -C "$1" archive "v$2" src | tar -x -C "$3"', "sh", S3D, PIN, dir], { stdio: "pipe" });
    const has = existsSync(join(dir, "src/s3dgraphy/undeclared.py")), at = await bridge(join(dir, "src"));
    eq((await post(at, "/undeclared/list", { graphs: {} }))[0], has ? 200 : 501, `the older ${PIN} · ${has ? "it answers" : "501, in words"}`);
    if (!has) OLD = at;
  } catch (e) { if (e instanceof assert.AssertionError) throw e; part("venv", `the pinned s3dgraphy ${PIN}: its tag is not here`); }

  // ── 3 · the page ──────────────────────────────────────────────────────────
  if (!process.env.PORT) {
    const html = readFileSync(join(freshDist(), "index.html"));
    const web = webServer((_q, a) => { a.writeHead(200, { "Content-Type": "text/html" }); a.end(html); });
    await new Promise((go) => web.listen(0, "localhost", go));
    web.unref();
    process.env.PORT = String(web.address().port);
  }
  const P = await bench("undeclared", { only: "the page" });
  if (P) {
    const errors = [];
    const open = async (lang, at) => {
      const page = await (await P.browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true })).newPage();
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
      await page.addInitScript((lang) => { localStorage.clear(); localStorage.setItem("emstudio.locale", lang); }, lang);
      await page.goto(`${P.url}${P.url.includes("?") ? "&" : "?"}bridge=${encodeURIComponent(at)}`);
      await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
      return page;
    };
    // as a person opens it: a file given to the page's own picker
    const give = async (page, doc, name) => {
      await page.setInputFiles("#file-input", { name, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(doc)) });
      await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes ?? []).includes("US1"), null, { timeout: 60000 });
    };
    const node = (page, g, id) => page.evaluate(([g, id]) => { const d = JSON.parse(window.__EM_DRAG__.docJson()); return (d.graphs?.[g] ?? d.graph).nodes.find((n) => n.id === id)?.data ?? {}; }, [g, id]);
    const command = (page) => page.evaluate(() => document.getElementById("btn-undeclared").click());
    const W = '.modal[data-app-dialog="undeclared"]', C = '.modal[data-app-dialog="undeclared-confirm"]', NOTE = '#notices .notice[data-notice^="undeclared:"]';
    const until = async (read, want, what) => { let got; for (let i = 0; i < 80; i++) { got = await read(); if (JSON.stringify(got) === JSON.stringify(want)) break; await new Promise((r) => setTimeout(r, 150)); } eq(got, want, what); };
    const SAY = { it: ["nessun altro strumento legge questi dati", "potrebbero non tornare indietro", "la usa EMStudio"], en: ["no other tool reads this data", "may not come back", "EMStudio uses it"] };
    const run = async (lang) => {
      const page = await open(lang, NEW);
      const shot = (n) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${n}-${lang}.png` }) : null);
      await give(page, project(), "scavo.em.json");
      await page.locator(NOTE).waitFor({ timeout: 20000 });
      const said = await page.locator(NOTE).innerText();
      ok(SAY[lang].slice(0, 2).every((w) => said.toLowerCase().includes(w)) && /US · saggio \(3 /.test(said) && /\b3 (chiavi|keys)/.test(said) && !/is_master/.test(said), `${lang} · the notice, strong, with the keys and the nodes`, said);
      eq(await page.locator(NOTE).count(), 1, `${lang} · one notice, not one per node`);
      await page.waitForTimeout(600);
      await shot("1-notice");
      await page.locator(`${NOTE} [data-notice-action]`).click();
      await page.locator(W).waitFor();
      eq(await page.locator(NOTE).count(), 0, `${lang} · the notice led to the window: it is gone`);
      const rows = await page.locator(`${W} tbody tr`).evaluateAll((t) => t.map((r) => [r.dataset.undType, r.dataset.undKey, r.querySelector(".und-n").textContent, r.querySelector("input").checked, !!r.querySelector(".und-ours")]));
      eq(rows, [["US", "quota_rel", "1", false, false], ["US", "saggio", "3", false, false], ["US", "scheda.localita", "1", false, false], ["USVs", "saggio", "1", false, false], ["document", "is_master", "1", false, true]],
        `${lang} · type, key, nodes over the graphs of the file; nothing ticked; EMStudio's own apart`);
      // MICRO-PT153 · nothing here can be moved: «all» has nothing to tick, each is a choice
      eq(await page.locator(`${W} [data-und-all]`).isDisabled(), true, `${lang} · «all» never ticks a key that would be lost`);
      await page.locator(`${W} [data-dialog-ok]`).click();
      ok(await page.locator(`${W} .app-dialog-err`).textContent(), `${lang} · nothing chosen: it says so and stays`);
      for (const [ty, k] of [["US", "saggio"], ["US", "scheda.localita"], ["USVs", "saggio"]]) await page.locator(`${W} tr[data-und-type="${ty}"][data-und-key="${k}"] input`).check();
      eq([await page.locator(`${W} .tt-filter`).count(), await page.locator(`${W} .app-dialog-err`).textContent()], [0, ""], `${lang} · no filter can hide a ticked row; the refusal goes with the choice`);
      await shot("2-window");
      await page.locator(`${W} [data-dialog-ok]`).click();
      await page.locator(C).waitFor();
      ok(/\b5 val/.test(await page.locator(C).innerText()) && /\b4 nod/.test(await page.locator(C).innerText()), `${lang} · the confirmation counts the values and the nodes`, await page.locator(C).innerText());
      ok(/US · saggio \(3 [^)]*\): «A», «B», «Z»/.test(await page.locator(C).innerText()) && /«Forum»/.test(await page.locator(C).innerText()), `${lang} · …and shows the first values that would go`, await page.locator(C).innerText());
      await shot("3-confirm");
      await page.locator(`${C} [data-dialog-cancel]`).click();
      await page.locator(W).waitFor();
      eq([(await node(page, "ga", "US1")).saggio, await page.locator(`${W} tr[data-und-type="US"][data-und-key="saggio"] input`).isChecked()], ["A", true], `${lang} · «Cancel»: nothing gone, back to the list with the choice`);
      await page.locator(`${W} [data-dialog-ok]`).click();
      await page.locator(`${C} [data-dialog-ok]`).click();
      const state = async () => { const [a, u, v, z, d] = await Promise.all([["ga", "US1"], ["ga", "US2"], ["ga", "USV4"], ["gb", "US9"], ["ga", "D1"]].map(([g, i]) => node(page, g, i)));
        return [a.saggio ?? null, a["scheda.localita"] ?? null, a["simx:mass"], u.saggio ?? null, v.saggio ?? null, z.saggio ?? null, z.quota_rel, d.is_master]; };
      const gone = [null, null, 3, null, null, null, 12, true], there = ["A", "Forum", 3, "B", "C", "Z", 12, true];
      await until(state, gone, `${lang} · the chosen ones are out of both graphs, the rest is there`);
      await shot("4-after");
      await page.evaluate(() => document.getElementById("btn-undo").click());
      await until(state, there, `${lang} · one undo puts everything back`);
      // the toolbar follows on the next frame: a click on a button still off does nothing
      await until(() => page.evaluate(() => document.getElementById("btn-redo").disabled), false, `${lang} · Redo is offered`);
      await page.evaluate(() => document.getElementById("btn-redo").click());
      await until(state, gone, `${lang} · one redo`);
      await command(page);
      await page.locator(W).waitFor();
      eq(await page.locator(`${W} tbody tr`).evaluateAll((t) => t.map((r) => r.dataset.undKey)), ["quota_rel", "is_master"], `${lang} · from the menu: the list as it is now`);
      eq(await page.locator(NOTE).count(), 0, `${lang} · the notice does not come back`);
      await page.context().close();
      if (lang !== "it") return;
      // only what EMStudio itself reads: no alarm
      const calm = await open("it", NEW);
      const answered = calm.waitForResponse((r) => r.url().endsWith("/undeclared/list"));
      await give(calm, quiet(), "quieto.em.json");
      await answered;
      await calm.waitForTimeout(800);
      eq(await calm.locator(NOTE).count(), 0, "a file with only the keys EMStudio reads: no notice");
      await calm.context().close();
    };
    // MICRO-PYA8 · the keys with a place in the graph are moved, beside the one that goes
    const moves = async (lang) => {
      const page = await open(lang, NEW);
      const shot = (n) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${n}-${lang}.png` }) : null);
      await give(page, old(), "vecchio.em.json");
      await page.locator(NOTE).waitFor({ timeout: 20000 });
      ok(/nodi: non si perde nulla|into nodes: nothing is lost/.test(await page.locator(NOTE).innerText()), `${lang} · the notice says that they can be moved`, await page.locator(NOTE).innerText());
      await page.locator(`${NOTE} [data-notice-action]`).click();
      await page.locator(W).waitFor();
      const rows = await page.locator(`${W} tbody tr`).evaluateAll((t) => t.map((r) => [r.dataset.undType, r.dataset.undKey, r.querySelector("[data-und-act]").dataset.undAct, !!r.querySelector(".und-ours")]));
      eq(rows, [["dtc_acquisition", "date_first", "move", false], ["dtc_acquisition", "operator", "move", false], ["extractor", "author", "move", false], ["extractor", "note", "move", false], ["property", "author", "move", false],
        ["EpochNode", "authors", "stays", false], ["EpochNode", "date", "stays", false], ["EpochNode", "license", "stays", false], ["US", "saggio", "remove", false]], `${lang} · each key with what can be done: never «take out» where it can be moved`);
      await shot("5-move-window");
      const before = await page.evaluate(() => JSON.parse(window.__EM_DRAG__.docJson()).graph ?? Object.values(JSON.parse(window.__EM_DRAG__.docJson()).graphs)[0]);
      await page.locator(`${W} [data-und-all]`).check();
      eq(await page.locator(`${W} tr[data-und-key="saggio"] input`).isChecked(), false, `${lang} · «all» ticks what is moved, never what would be lost`);
      // everything a person can click, ticked: the author, the date and the licence of EPX cannot be
      for (const cb of await page.locator(`${W} tbody input:not([disabled])`).all()) await cb.check();
      eq(await page.locator(`${W} tr[data-und-type="EpochNode"] input:not([disabled])`).count(), 0, `${lang} · an author, a date, a licence with no place on that node: no click takes them`);
      await page.locator(`${W} [data-dialog-ok]`).click();
      await page.locator(C).waitFor();
      const words = await page.locator(C).innerText();
      ok((lang === "it" ? /Spostare 5 valori[\s\S]*Togliere 1 valore/ : /Move 5 values[\s\S]*Take 1 value/).test(words), `${lang} · the confirmation says what is moved and what goes, apart`, words);
      await shot("6-move-confirm");
      await page.locator(`${C} [data-dialog-ok]`).click();
      const graphOf = () => page.evaluate(() => { const d = JSON.parse(window.__EM_DRAG__.docJson()); return d.graph ?? Object.values(d.graphs)[0]; });
      const state = async () => { const g = await graphOf(), at = (i) => g.nodes.find((n) => n.id === i)?.data ?? {};
        return [at("P1").author ?? null, at("X1").author ?? null, at("X1").note ?? null, at("US1").saggio ?? null, at("A1").date_first ?? null, at("A1").act_start ?? null, !!at("A1").operator, at("EPX").authors, at("EPX").date, at("EPX").license,
          g.edges.filter((e) => e.edge_type === "has_author").map((e) => e.source).sort(), g.nodes.filter((n) => n.node_type === "author").length, g.nodes.filter((n) => n.node_type === "comment").length]; };
      const done = [null, null, null, null, null, "2026-03-01", false, ADA, "2025", "CC0-1.0", ["A1", "P1", "X1"], 1, 1], was = [ADA, ADA, "read twice", "A", "2026-03-01", null, true, ADA, "2025", "CC0-1.0", [], 0, 0];
      await until(state, done, `${lang} · moved: the author, the note and the date are in the graph, the operator too, the key of nobody is out, what has no place stays`);
      await shot("7-move-after");
      await until(() => page.evaluate(() => document.getElementById("btn-undo").disabled), false, `${lang} · Undo is offered after the move`);
      await page.evaluate(() => document.getElementById("btn-undo").click());
      await until(state, was, `${lang} · one undo puts everything back`);
      eq((await graphOf()).nodes.length, before.nodes.length, `${lang} · …with no node left behind`);
      await until(() => page.evaluate(() => document.getElementById("btn-redo").disabled), false, `${lang} · Redo is offered after the move`);
      await page.evaluate(() => document.getElementById("btn-redo").click());
      await until(state, done, `${lang} · one redo`);
      await page.context().close();
    };
    // a bridge that cannot answer: the opening is as before, the command says why
    const cannot = async (at, rx, what) => {
      const page = await open("it", at);
      await give(page, project(), "scavo.em.json");
      await page.waitForTimeout(1500);
      eq(await page.locator(NOTE).count(), 0, `${what} · the opening says nothing wrong`);
      await command(page);
      // read where every message stays: the toast lasts 2.6 s and then gives the place back to the
      // question of the opening («2 studi… Apri Outliner»), and a busy machine looked too late
      await page.waitForFunction((s) => window.__EM_DRAG__.logTail(12).some((l) => new RegExp(s).test(l)), rx.source, { timeout: 15000 });
      eq([await page.locator(W).count(), (await node(page, "ga", "US1")).saggio], [0, "A"], `${what} · the command says why, nothing changed`);
      await page.context().close();
    };
    await Promise.all([run("it"), run("en"), moves("it"), moves("en"), OLD && cannot(OLD, /non sa ancora elencarli/, "the pinned library"),
      cannot(`http://127.0.0.1:${await port()}`, /il bridge\), che conosce/, "no bridge")]);
    eq(errors, [], "no error of the page");
    await P.close();
  }
}
console.log(`undeclared: ${checks} checks passed`);
process.exit();   // the bridges and the page's server end with it
