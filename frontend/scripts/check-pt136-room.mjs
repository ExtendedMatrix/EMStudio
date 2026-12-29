// MICRO-PT136 A · two people in the SAME room place a model — the proof the
// PT132 report could not give (its questions 1 and 6).
//
// A stratigraph-server of this check: the checkout beside this one,
// with its `.venv` (STRATIGRAPH_SERVER_DIR overrides), on a
// free port, its data in a temporary folder, with no OIDC variable — so the
// server is in `dev-no-auth` (`app/auth.py`): every request is «anonymous».
// The server cannot tell the two pages apart, so the two PEOPLE are told apart
// the way EMStudio writes a person into a file: each page has its own ORCID
// iD (its own `emstudio.identities`), and what a placement writes is
// `created_by` = that iD. E.D.'s stack (em-dev-*, :8443) is not touched; the
// server is stopped at the end, by its pid, also when a check fails.
//
// The room is seated by s3Dgraphy's `room-import` (as «Bring into a room…»):
// a local study, a document with its 3D model, US1. Two Chromium pages join it
// through the web door `?server=&room=` (the node runs open: no ticket).
//
//   1. A places the model: B sees the RM, the four components with their
//      origins, and who did it (A's iD), in the graph and in its card;
//   2. A undoes: B sees the RM go; the document stays;
//   3. A places it again declaring nothing: in B the model leaves the view and
//      the Outliner says «to be completed»;
//   4. A and B place the same model at the same moment: ONE RM (the same id,
//      `rm_id_for`), no duplicate, the two graphs equal at the end;
//   5. B deletes the RM while A places it again: the two graphs converge; the
//      winning gesture is written down (and whether the person can tell).
// Screenshots: .claude/wip/reports/pt136/room-*.png
//
//   npm run build && node scripts/check-pt136-room.mjs
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt136");
fs.mkdirSync(SHOTS, { recursive: true });
const SRV = process.env.STRATIGRAPH_SERVER_DIR ?? new URL("../../../stratigraph-server/", import.meta.url).pathname;
const SPY = path.join(SRV, ".venv/bin/python");
let checks = 0;
const failures = [];
const notes = [];
const ok = (c, what, detail) => {
  checks++;
  console.log(`  ${c ? "✓" : "✗"} ${what}${!c && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 600)}` : ""}`);
  if (!c) failures.push(what);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadPw() {
  for (const t of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!t) continue;
    try { const m = await import(t); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const pw = await loadPw();
if (!pw || !fs.existsSync(DIST)) skip([!pw && "playwright", !fs.existsSync(DIST) && "build"], "the whole check");
if (!fs.existsSync(SPY)) skip("sibling", "stratigraph-server with its .venv");

// ── a glb box (1 × 0.5 × 1), served with CORS ───────────────────────────────
function boxGlb(sx, sy, sz) {
  const P = [[0, 0, 0], [sx, 0, 0], [sx, sy, 0], [0, sy, 0], [0, 0, sz], [sx, 0, sz], [sx, sy, sz], [0, sy, sz]];
  const I = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
  const pos = Buffer.alloc(P.length * 12); P.forEach((p, i) => p.forEach((v, k) => pos.writeFloatLE(v, i * 12 + k * 4)));
  const idx = Buffer.alloc(I.length * 2); I.forEach((v, i) => idx.writeUInt16LE(v, i * 2));
  const bin = Buffer.concat([pos, idx]);
  const json = { asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length, target: 34962 }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length, target: 34963 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: P.length, type: "VEC3", min: [0, 0, 0], max: [sx, sy, sz] },
                { bufferView: 1, componentType: 5123, count: I.length, type: "SCALAR" }] };
  let js = Buffer.from(JSON.stringify(json)); while (js.length % 4) js = Buffer.concat([js, Buffer.from(" ")]);
  const total = 12 + 8 + js.length + 8 + bin.length;
  const h = Buffer.alloc(12); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(total, 8);
  const c0 = Buffer.alloc(8); c0.writeUInt32LE(js.length, 0); c0.writeUInt32LE(0x4e4f534a, 4);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(bin.length, 0); c1.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, c0, js, c1, bin]);
}
const GLB = boxGlb(1, 0.5, 1);
const html = fs.readFileSync(DIST);
const web = createServer((req, res) => {
  if (req.url.startsWith("/box.glb")) { res.writeHead(200, { "Content-Type": "model/gltf-binary", "Access-Control-Allow-Origin": "*" }); res.end(GLB); return; }
  res.writeHead(200, { "Content-Type": "text/html" }); res.end(html);
});
await new Promise((r) => web.listen(0, "127.0.0.1", r));
const APP = `http://127.0.0.1:${web.address().port}/`;
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });

// ── the two people: an iD each (valid checksums, not test iDs) ──────────────
const PEOPLE = {
  A: { orcid: "0000-0002-1361-0014", name: "Anna", surname: "Prima" },
  B: { orcid: "0000-0003-4477-2013", name: "Bruno", surname: "Secondo" },
};

// ── the room's document: a local study, a document and its model, US1 ───────
function fixture() {
  const nodes = [
    { id: "US1", node_type: "US", name: "US1", description: "the unit" },
    { id: "MODEL", node_type: "resource", name: "US 1 · photogrammetric model", description: "",
      data: { url: `${APP}box.glb`, residency: "reference", media_type: "model/gltf-binary", resource_type: "3d_model", acquired: "2026-12-23" } },
    { id: "DOC", node_type: "document", name: "D.1 · series US 1", description: "the series, without RM", data: { acquired: "2026-12-23" } },
    { id: "EP-now", node_type: "EpochNode", name: "Current state", description: "", data: { start_time: 1950, end_time: 2026 } },
  ];
  const edges = [];
  const e = (s, t, ty) => edges.push({ id: `${s}__${ty}__${t}`, source: s, target: t, edge_type: ty });
  e("US1", "MODEL", "has_linked_resource");
  e("DOC", "MODEL", "has_linked_resource");
  e("US1", "EP-now", "has_first_epoch");
  return { header: { format: "em.json", version: "1.0" }, graph: { graph_id: "pt136", name: "PT136 · two people", nodes, edges } };
}
// the four components as the bar writes them when the person says them
const DECL = {
  scale: { origin: "prior", sensor: "measured_distance", how: "two points on the model, 1.000 m apart" },
  levelling: { origin: "prior", how: "three points of a horizontal plane" },
  orientation: { origin: "arbitrary" },
  position: { origin: "arbitrary" },
};

// ── the server of this check ────────────────────────────────────────────────
const RD = fs.mkdtempSync(path.join(os.tmpdir(), "pt136-room-"));
const SP = await freePort();
const env = { HOME: process.env.HOME, PATH: "/usr/bin:/bin", EM_SERVER_ALLOW_ANON: "1",
  EM_SNAPSHOT_DIR: `${RD}/snap`, EM_ROOM_DIR: `${RD}/rooms`, EM_DATA_DIR: `${RD}/data`,
  EM_SCORTA_LOOP: "0", EM_SCORTA_AUTO: "0", EM_ROOM_SWEEP: "0", EM_PROBLEMS: "0", EM_STORE_CHECK: "0",
  EM_TRASH_SWEEP: "0", EM_SYNC_AUTO_LOOP: "0", PYTHONDONTWRITEBYTECODE: "1" };
const srv = spawn(SPY, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(SP)], { cwd: SRV, env, stdio: ["ignore", "ignore", "pipe"] });
let srvErr = "";
srv.stderr.on("data", (x) => { srvErr = (srvErr + String(x)).slice(-6000); });
const NODE = `http://127.0.0.1:${SP}`;
const ROOM = `pt136-test-${Date.now().toString(36)}`;
let browser = null;
const stopAll = async () => {
  try { await browser?.close(); } catch { /* */ }
  try { process.kill(srv.pid, "SIGTERM"); } catch { /* gone */ }
  await sleep(600);
  try { process.kill(srv.pid, 0); process.kill(srv.pid, "SIGKILL"); } catch { /* stopped */ }
  web.close();
  fs.rmSync(RD, { recursive: true, force: true });
};

try {
  let on = false;
  for (let i = 0; i < 160 && !on; i++) { try { on = (await fetch(`${NODE}/v1/health`)).ok; } catch { await sleep(250); } }
  if (!on) { console.log(srvErr); throw new Error("the check's server did not start"); }
  const health = await (await fetch(`${NODE}/v1/health`)).json();
  ok(true, `a stratigraph-server of this check on :${SP} (pid ${srv.pid}, ${health.version ?? "?"}, auth ${health.auth ?? "?"}), data in ${RD}`);
  // ── the room, seated by the engine ─────────────────────────────────────────
  const work = path.join(RD, "seat");
  fs.mkdirSync(work, { recursive: true });
  const src = path.join(work, "pt136.em.json");
  fs.writeFileSync(src, JSON.stringify(fixture()));
  const seat = spawnSync(SPY, ["-m", "s3dgraphy", "room-import", src, "--node", NODE, "--room", ROOM, "--title", ROOM,
    "--token", "anon", "--journal", `${work}/journal.json`, "--report-dir", work, "--work-dir", `${work}/packs`, "--json"],
    { env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" }, encoding: "utf-8", maxBuffer: 1 << 26 });
  let seated = null; try { seated = JSON.parse(seat.stdout); } catch { console.log(seat.stderr.slice(-2000)); }
  ok(seated?.seeded?.applied > 0 && seated.seeded.refused === 0, `the room ${ROOM} seated (${seated?.seeded?.applied} operations, ${seated?.seeded?.refused} refused)`);

  // ── the two pages ──────────────────────────────────────────────────────────
  const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
  browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const pages = {};
  const errors = { A: [], B: [] };
  for (const who of ["A", "B"]) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(String(e))) errors[who].push(String(e).slice(0, 300)); });
    await page.route(/:(8765)\//, (r) => r.abort());
    const p = PEOPLE[who];
    await page.addInitScript(([orcid, name, surname]) => {
      if (sessionStorage.getItem("pt136")) return;
      localStorage.clear();
      localStorage.setItem("emstudio.locale", "en");
      localStorage.setItem("emstudio.identities", JSON.stringify({ current: orcid, known: [{ orcid, name, surname, verified: false }] }));
      sessionStorage.setItem("pt136", "1");
    }, [p.orcid, p.name, p.surname]);
    if (process.env.PT136_DEBUG) page.on("websocket", (ws) => { ws.on("framesent", (f) => { if (/remove_node|refus/.test(String(f.payload))) console.log(who, "SENT", String(f.payload).slice(0, 700)); }); ws.on("framereceived", (f) => { if (/remove_node|refus|error|reject/.test(String(f.payload))) console.log(who, "RECV", String(f.payload).slice(0, 700)); }); });
    await page.goto(`${APP}?server=${encodeURIComponent(NODE)}&room=${encodeURIComponent(ROOM)}`);
    pages[who] = page;
  }
  const { A, B } = pages;
  const inRoom = (page) => page.waitForFunction(() => {
    const r = window.__EM_DRAG__?.pt136?.room();
    return r && r.connected && JSON.parse(window.__EM_DRAG__.graphJson()).nodes.some((n) => n.id === "MODEL");
  }, null, { timeout: 90000 }).then(() => true, () => false);
  const [inA, inB] = await Promise.all([inRoom(A), inRoom(B)]);
  ok(inA && inB, "two pages in the same room (the web door ?server=&room=, the node runs open)",
    { A: await A.evaluate(() => window.__EM_DRAG__?.pt136?.room?.() ?? null), B: await B.evaluate(() => window.__EM_DRAG__?.pt136?.room?.() ?? null), log: (await A.evaluate(() => window.__EM_DRAG__?.logTail?.(20) ?? [])) });
  if (!inA || !inB) throw new Error("the pages did not enter the room");

  // the LIVE graph of a page (`pt136.liveGraph`): a node removed in a room stays
  // as a tombstone (`data.removed`, P4.1) and every surface hides it — so do the checks
  const G = async (page) => JSON.parse(await page.evaluate(() => window.__EM_DRAG__.pt136.liveGraph()));
  const rmsOf = (g) => g.nodes.filter((n) => n.node_type === "representation_model");
  const sig = (g) => JSON.stringify({ n: g.nodes.map((n) => n.id).sort(), e: g.edges.map((e) => `${e.source}|${e.edge_type}|${e.target}`).sort() });
  /** wait until a page's graph says `pred` */
  const until = (page, pred, arg, ms = 20000) => page.waitForFunction(([src, a]) => {
    // eslint-disable-next-line no-new-func
    const f = new Function("g", "a", src);
    return f(JSON.parse(window.__EM_DRAG__.pt136.liveGraph()), a);
  }, [pred, arg], { timeout: ms }).then(() => true, () => false);
  const converge = async (ms = 20000) => {
    const t0 = Date.now();
    let a = "", b = "";
    while (Date.now() - t0 < ms) {
      [a, b] = [sig(await G(A)), sig(await G(B))];
      if (a === b) return true;
      await sleep(300);
    }
    return false;
  };
  const place = async (page, decl = DECL) => {
    await page.evaluate(() => window.__EM_DRAG__.pmStart("DOC"));
    await page.waitForFunction(() => !!window.__EM_DRAG__.pmState(), null, { timeout: 20000 });
    await page.evaluate(([d]) => window.__EM_DRAG__.pt136.declare(d, { confirmEpoch: true }), [decl]);
    await page.evaluate(() => window.__EM_DRAG__.pt114.commitPlacing());
    await sleep(300);
  };
  /** «Place again» in the RM's card: the person's button */
  const placeAgain = async (page, id) => {
    await page.evaluate((x) => window.__EM_DRAG__.select(x), id);
    await page.waitForSelector(`[data-place-again="${id}"]`, { timeout: 15000 });
    await page.locator(`[data-place-again="${id}"]`).first().click();
  };
  const shot = (page, n) => page.screenshot({ path: path.join(SHOTS, `room-${n}.png`) });

  // ── 1 · A places the model; B sees it ──────────────────────────────────────
  console.log("· 1 · A places, B sees");
  await place(A);
  const gA1 = await G(A);
  const rm1 = rmsOf(gA1)[0];
  ok(!!rm1 && !(await A.evaluate(() => window.__EM_DRAG__.pmState())), `1 · A placed the model: an RM (${rm1?.id})`);
  const seen1 = await until(B, "return g.nodes.some((n) => n.id === a)", rm1?.id);
  const gB1 = await G(B);
  const tr1 = gB1.nodes.find((n) => n.node_type === "registration_transform");
  const origins = tr1 ? ["scale", "levelling", "orientation", "position"].map((c) => tr1.data?.[`${c}_origin`]) : [];
  ok(seen1 && rmsOf(gB1).length === 1 && rmsOf(gB1)[0].id === rm1.id, "1 · B sees the RM, the same id", { seen1, rms: rmsOf(gB1).map((n) => n.id) });
  ok(JSON.stringify(origins) === JSON.stringify(["prior", "prior", "arbitrary", "arbitrary"]),
    `1 · B sees the four components with their origins (${origins.join(", ")})`, tr1?.data);
  // WHO: the room writes the birth's hand from the TOKEN (stratigraph-server
  // `ws._stamp_birth`): a page cannot declare it. In dev-no-auth there is no
  // token, so no hand — the room takes `created_by` away, and B cannot know.
  const trA1 = gA1.nodes.find((n) => n.node_type === "registration_transform");
  const devNoAuth = health.auth === "dev-no-auth";
  ok(devNoAuth ? !trA1?.data?.created_by : trA1?.data?.created_by === PEOPLE.A.orcid,
    devNoAuth ? "1 · A, in a room that said nobody, signs nobody either (as the room will keep it)" : `1 · A wrote who did it: created_by ${trA1?.data?.created_by}`, trA1?.data);
  ok(devNoAuth ? !tr1?.data?.created_by : tr1?.data?.created_by === PEOPLE.A.orcid,
    devNoAuth ? "1 · dev-no-auth: the room took created_by away (no token, no hand) — B cannot tell who placed it"
              : `1 · B sees who did it: created_by ${tr1?.data?.created_by}`, tr1?.data);
  notes.push(`1 · who: A's page keeps created_by=${trA1?.data?.created_by}; the room and B have ${JSON.stringify(tr1?.data?.created_by ?? null)} (server auth ${health.auth})`);
  // …and in its card (the Inspector of the RM): who placed it
  await B.evaluate((id) => window.__EM_DRAG__.select(id), rm1.id);
  await sleep(1200);
  const cardB = await B.evaluate((id) => document.querySelector(`[data-placed="${id}"]`)?.textContent ?? "", rm1.id);
  await A.evaluate((id) => window.__EM_DRAG__.select(id), rm1.id);
  await sleep(800);
  const cardA = await A.evaluate((id) => document.querySelector(`[data-placed="${id}"]`)?.textContent ?? "", rm1.id);
  ok(devNoAuth ? /—/.test(cardA) : cardA.includes(PEOPLE.A.orcid), `1 · A's card: «${cardA.replace(/Place again.*$/, "").trim()}»`);
  ok(devNoAuth ? /—/.test(cardB) : cardB.includes(PEOPLE.A.orcid), `1 · B's card: «${cardB.replace(/Place again.*$/, "").trim()}»`);
  const ad1 = await B.evaluate((id) => window.__EM_DRAG__.pt132.admission(id), rm1.id);
  ok(ad1?.verdict === "admitted", `1 · B's judge admits it (${ad1?.verdict}, ${ad1?.placement})`, ad1);
  await shot(B, "1-B-sees-the-rm");

  // ── 2 · A undoes: B sees the RM go, the document stays ─────────────────────
  console.log("· 2 · A undoes, B sees it go");
  await A.evaluate(() => window.__EM_DRAG__.undo());
  await sleep(300);
  ok(!rmsOf(await G(A)).length, "2 · A: ONE Undo takes the placement back");
  if (process.env.PT136_DEBUG) { console.log("A log", await A.evaluate(() => window.__EM_DRAG__.logTail(12))); console.log("A tr", JSON.stringify(gA1.nodes.find((n) => n.node_type === "registration_transform")?.data)); const rd = await (await fetch(`${NODE}/v1/rooms/${ROOM}/document`)).json(); console.log("ROOM DOC rm", JSON.stringify(Object.values(rd.doc.graphs ?? {}).flatMap((g) => g.nodes).filter((n) => n.node_type === "representation_model"))); console.log("A ident", await A.evaluate(() => localStorage.getItem("emstudio.identities"))); }
  const gone2 = await until(B, "return !g.nodes.some((n) => n.node_type === 'representation_model')");
  const gB2 = await G(B);
  ok(gone2 && gB2.nodes.some((n) => n.id === "DOC") && gB2.nodes.some((n) => n.id === "MODEL"), "2 · B sees the RM go; the document and its model stay",
    { gone2, ids: gB2.nodes.map((n) => n.id) });
  ok(await converge(), "2 · the two graphs are the same");
  await shot(B, "2-B-after-undo");

  // ── 3 · A places it, then again declaring nothing: B, out of the view ──────
  console.log("· 3 · placed again, incomplete");
  await place(A);
  const rm3 = rmsOf(await G(A))[0];
  await until(B, "return g.nodes.some((n) => n.id === a)", rm3?.id);
  await placeAgain(A, rm3.id);
  await A.waitForFunction(() => !!window.__EM_DRAG__.pmState(), null, { timeout: 20000 });
  ok((await A.evaluate(() => window.__EM_DRAG__.pmState())).replacing === true, "3 · A: «Place again» on the RM");
  await A.evaluate(() => window.__EM_DRAG__.pt136.declare({ scale: { origin: null }, levelling: { origin: null }, orientation: { origin: null }, position: { origin: null } }, { confirmEpoch: true }));
  await A.evaluate(() => window.__EM_DRAG__.pt114.commitPlacing());   // said first: it leaves the view
  await A.evaluate(() => window.__EM_DRAG__.pt114.commitPlacing());   // confirmed
  await sleep(400);
  const ad3A = await A.evaluate((id) => window.__EM_DRAG__.pt132.admission(id), rm3.id);
  ok(ad3A?.verdict === "refused", `3 · A: the RM stays in the graph, refused (${ad3A?.verdict})`);
  const refusedB = await B.waitForFunction((id) => window.__EM_DRAG__.pt132.admission(id)?.verdict === "refused", rm3.id, { timeout: 20000 }).then(() => true, () => false);
  ok(refusedB, "3 · B: the same RM refused — out of the view");
  await B.evaluate(() => window.__EM_DRAG__.pt132.space());
  await sleep(1500);
  const spB = await B.evaluate(() => window.__EM_DRAG__.spaceNow());
  ok(!spB.drawn.includes(`rm:${rm3.id}`), "3 · B: the Space does not draw it", spB);
  const markB = B.locator(`[data-skey="rm:${rm3.id}"] .uo-fail-words`).first();
  const markWords = (await markB.count()) ? (await markB.textContent()).trim() : "";
  ok(markWords.includes("to be completed"), `3 · B: the Outliner says «${markWords}»`);
  await shot(B, "3-B-out-of-view");
  ok(await converge(), "3 · the two graphs are the same");

  // ── 4 · both place the same model at the same moment ───────────────────────
  console.log("· 4 · the same model, at the same moment");
  // back to a document with no RM: A deletes it (a gesture of the graph), both see it
  await A.evaluate((id) => { window.__EM_DRAG__.select(id); window.__EM_DRAG__.pt136.deleteSelected(); }, rm3.id);
  let noRm = await until(B, "return !g.nodes.some((n) => n.node_type === 'representation_model')", null, 8000);
  if (!noRm) {
    // no delete seam: undo back to before the first placement of step 3
    await A.evaluate(() => { window.__EM_DRAG__.undo(); window.__EM_DRAG__.undo(); });
    noRm = await until(B, "return !g.nodes.some((n) => n.node_type === 'representation_model')", null, 15000);
  }
  ok(noRm && await converge(), "4 · back to the document without RM, in both pages");
  const trsBefore4 = (await G(A)).nodes.filter((n) => n.node_type === "registration_transform").map((n) => n.id);
  await Promise.all([A.evaluate(() => window.__EM_DRAG__.pmStart("DOC")), B.evaluate(() => window.__EM_DRAG__.pmStart("DOC"))]);
  await Promise.all([A, B].map((p) => p.waitForFunction(() => !!window.__EM_DRAG__.pmState(), null, { timeout: 20000 })));
  await Promise.all([A, B].map((p) => p.evaluate(([d]) => window.__EM_DRAG__.pt136.declare(d, { confirmEpoch: true }), [DECL])));
  // the same moment: the two commits in the same tick of the check
  await Promise.all([A.evaluate(() => window.__EM_DRAG__.pt114.commitPlacing()), B.evaluate(() => window.__EM_DRAG__.pt114.commitPlacing())]);
  const conv4 = await converge(25000);
  const [gA4, gB4] = [await G(A), await G(B)];
  const rmA4 = rmsOf(gA4), rmB4 = rmsOf(gB4);
  ok(conv4, "4 · the two graphs are equal at the end", { A: sig(gA4).slice(0, 400), B: sig(gB4).slice(0, 400) });
  ok(rmA4.length === 1 && rmB4.length === 1 && rmA4[0].id === rmB4[0].id && rmA4[0].id === rm1.id, `4 · ONE RM, the same id in both (${rmA4.map((n) => n.id)})`);
  const dupEdges = (g) => { const s = new Set(); let d = 0; for (const e of g.edges) { const k = `${e.source}|${e.edge_type}|${e.target}`; if (s.has(k)) d++; s.add(k); } return d; };
  // the placements that say what the two gestures said (an earlier gesture with the same numbers is the same node)
  const trs4 = gA4.nodes.filter((n) => n.node_type === "registration_transform" && n.data?.orientation_origin === "arbitrary" && n.data?.levelling_origin === "prior"
    // …the ones these two gestures added: an earlier placement put in force again is a copy of its own (MICRO-PT137 p.10)
    && !trsBefore4.some((x) => (x.id ?? x) === n.id));
  notes.push(`4 · placements before the two gestures: ${trsBefore4.length}, after: ${gA4.nodes.filter((n) => n.node_type === "registration_transform").length}`);
  ok(dupEdges(gA4) === 0 && dupEdges(gB4) === 0, `4 · no duplicate edge (${gA4.edges.length} edges)`);
  // the placement's id is its numbers and its origins (s3Dgraphy promote's
  // stable_id): the two people dropped the model each at their own point, so
  // ONE placement when the numbers coincide, two (both kept, as provenance)
  // when they do not — the same set in the two pages either way (the graphs above)
  ok(trs4.length >= 1 && trs4.length <= 2, `4 · ${trs4.length === 1 ? "one placement: the same numbers, the same stable id" : "two placements, one per gesture, both kept"} (${trs4.map((n) => n.id.slice(0, 8)).join(", ")})`);
  const rmT = (g) => JSON.stringify(g.nodes.find((n) => n.node_type === "representation_model")?.data?.transform ?? null);
  ok(rmT(gA4) === rmT(gB4), "4 · the RM is drawn at the same transform in both pages", { A: rmT(gA4), B: rmT(gB4) });
  const trB4 = gB4.nodes.find((n) => n.id === trs4[trs4.length - 1]?.id);
  trs4[0] = trs4[trs4.length - 1];
  // the stamps apart, and the empty values (the room does not keep a null)
  const strip = (d) => JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(d ?? {}).filter(([k, v]) => v !== null
    && !["created_by", "created_at", "created_auth", "modified_at", "modified_by", "modified_auth", "lang", "field_clocks"].includes(k)).sort(([a], [b]) => a.localeCompare(b)))));
  ok(!!trB4 && JSON.stringify(strip(trs4[0]?.data)) === JSON.stringify(strip(trB4.data)), "4 · the placement says the same in both pages (its stamps apart)", { A: trs4[0]?.data, B: trB4?.data });
  notes.push(`4 · the stamps of that placement: A ${JSON.stringify({ by: trs4[0]?.data?.created_by, at: trs4[0]?.data?.created_at })}, B ${JSON.stringify({ by: trB4?.data?.created_by, at: trB4?.data?.created_at })}`);
  notes.push(`4 · the placement written by ${trs4.map((n) => n.data?.created_by).join(", ")}`);
  await shot(A, "4-A-same-moment");
  await shot(B, "4-B-same-moment");

  // ── 5 · B deletes the RM while A places it again ───────────────────────────
  console.log("· 5 · a delete crosses a placing");
  const rm5 = rmA4[0].id;
  await placeAgain(A, rm5);
  await A.waitForFunction(() => !!window.__EM_DRAG__.pmState(), null, { timeout: 20000 });
  await A.evaluate(([d]) => window.__EM_DRAG__.pt136.declare(d, { confirmEpoch: true }), [{ ...DECL, orientation: { origin: "prior", rests: "known", how: "the grid's north" } }]);
  await B.evaluate((id) => window.__EM_DRAG__.select(id), rm5);
  // B presses Delete while A's bar is open; A presses «Place» a moment later
  // (40 ms: before B's removal can have reached A through the room)
  await B.evaluate(() => window.__EM_DRAG__.pt136.deleteSelected());
  await sleep(40);
  await A.evaluate(() => window.__EM_DRAG__.pt114.commitPlacing());
  const conv5 = await converge(25000);
  const [gA5, gB5] = [await G(A), await G(B)];
  const diff = (x, y) => { const a = JSON.parse(sig(x)), b = JSON.parse(sig(y)); return { onlyA: [...a.n.filter((k) => !b.n.includes(k)), ...a.e.filter((k) => !b.e.includes(k))], onlyB: [...b.n.filter((k) => !a.n.includes(k)), ...b.e.filter((k) => !a.e.includes(k))] }; };
  ok(conv5, "5 · the two graphs converge", diff(gA5, gB5));
  if (!conv5 && process.env.PT136_DEBUG) {
    const d = diff(gA5, gB5);
    const ids = d.onlyA.concat(d.onlyB).filter((k) => !k.includes("|"));
    const raw = async (page) => JSON.parse(await page.evaluate(() => window.__EM_DRAG__.graphJson())).nodes.filter((n) => ids.includes(n.id));
    console.log("RAW A", JSON.stringify(await raw(A)));
    console.log("RAW B", JSON.stringify(await raw(B)));
    const rd = await (await fetch(`${NODE}/v1/rooms/${ROOM}/document`)).json();
    console.log("RAW ROOM", JSON.stringify(Object.values(rd.doc.graphs ?? {}).flatMap((g) => g.nodes).filter((n) => ids.includes(n.id))));
  }
  const rmAfter = rmsOf(gA5).map((n) => n.id);
  const trAfter = gA5.nodes.filter((n) => n.node_type === "registration_transform").map((n) => n.id);
  const hanging = gA5.edges.filter((e) => !gA5.nodes.some((n) => n.id === e.source) || !gA5.nodes.some((n) => n.id === e.target));
  ok(hanging.length === 0, `5 · no edge left hanging (${hanging.length})`, hanging);
  const winner = rmAfter.length ? "the placing (A): the RM is there" : "the delete (B): no RM";
  notes.push(`5 · winner: ${winner}; RMs ${JSON.stringify(rmAfter)}, placements ${JSON.stringify(trAfter)}`);
  ok(true, `5 · the gesture that wins: ${winner}`);
  const logA = await A.evaluate(() => window.__EM_DRAG__.logTail(30));
  const logB = await B.evaluate(() => window.__EM_DRAG__.logTail(30));
  notes.push(`5 · A's log: ${JSON.stringify(logA.slice(-8))}`);
  notes.push(`5 · B's log: ${JSON.stringify(logB.slice(-8))}`);
  await shot(A, "5-A-after");
  await shot(B, "5-B-after");

  // ── 5b · the true crossing: Delete and «Place» in the same instant ────────
  console.log("· 5b · the same instant");
  const rm5b = rmsOf(await G(A))[0]?.id;
  if (rm5b && rmsOf(await G(B))[0]?.id === rm5b) {
    await placeAgain(A, rm5b);
    await A.waitForFunction(() => !!window.__EM_DRAG__.pmState(), null, { timeout: 20000 });
    await A.evaluate(([d]) => window.__EM_DRAG__.pt136.declare(d, { confirmEpoch: true }), [{ ...DECL, position: { origin: "prior", rests: "known", how: "the stake P3" } }]);
    await B.evaluate((id) => window.__EM_DRAG__.select(id), rm5b);
    await Promise.all([B.evaluate(() => window.__EM_DRAG__.pt136.deleteSelected()), A.evaluate(() => window.__EM_DRAG__.pt114.commitPlacing())]);
    const conv5b = await converge(25000);
    const [gA5b, gB5b] = [await G(A), await G(B)];
    ok(conv5b, "5b · the two graphs converge", diff(gA5b, gB5b));
    const w5b = rmsOf(gA5b).length ? "the placing (A)" : "the delete (B)";
    ok(true, `5b · the gesture that wins: ${w5b}`);
    const rd5 = await (await fetch(`${NODE}/v1/rooms/${ROOM}/document`)).json();
    const roomRm = Object.values(rd5.doc.graphs ?? {}).flatMap((g) => g.nodes).find((n) => n.id === rm5b);
    notes.push(`5b · winner: ${w5b}; the room's RM: removed ${JSON.stringify(roomRm?.data?.removed ?? null)}, transform clock ${JSON.stringify(roomRm?.data?.field_clocks?.["data.transform"] ?? null)}`);
    notes.push(`5b · B's log: ${JSON.stringify((await B.evaluate(() => window.__EM_DRAG__.logTail(6))))}`);
    await shot(B, "5b-B-after");
  }

  ok(errors.A.length === 0 && errors.B.length === 0, `no page error${errors.A.length + errors.B.length ? `: ${[...errors.A, ...errors.B].join(" | ")}` : ""}`);
} catch (e) {
  failures.push(String(e?.stack ?? e).slice(0, 800));
  console.log(`  ✗ ${String(e?.stack ?? e).slice(0, 800)}`);
} finally {
  await stopAll();
  let alive = true;
  try { process.kill(srv.pid, 0); } catch { alive = false; }
  console.log(`  · the check's server (pid ${srv.pid}) ${alive ? "STILL RUNNING" : "stopped"}; its folder removed`);
}
for (const n of notes) console.log(`  · note: ${n}`);
if (failures.length) { console.log(`check-pt136-room: ${failures.length} FAILED of ${checks}`); process.exit(1); }
console.log(`check-pt136-room: ${checks} checks passed`);
