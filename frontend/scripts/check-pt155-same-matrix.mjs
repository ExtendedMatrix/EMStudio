// MICRO-PT155 (E.D., 29 Dec 2026) · two people see the same Matrix. Two pages, two RECOGNISED people, this check's own
// stratigraph-server and rooms (the bench of check-pt154-restore), each person on a wire the check can cut.
// Measured that day: a unit made with the log-in expired reached the room without its place (a place is not an
// operation, and was not kept for later); its author saw it, because their own view had laid it out, and nobody else did.
//   1 · the tester's story: made while cut off, out of the room and in again, an epoch, a second unit, a relation;
//   2 · the same without leaving: the network drops and comes back; an epoch made in the dark has its lane;
//   3 · the orders of arrival, from a window that never sends a place: the node before any layout, the relation
//       before the node, the epoch after; nobody else's place moves;
//   4 · a unit this screen placed: dragged, it travels;
//   5 · an op of the room during a drag does not swallow the drop;
//   6 · a room already in that state (a whole layout without the unit): right at the entry, for both, the same;
//   7 · a unit still without a place is SAID, in one line, and the click finds it.
//   8 · a file outside a room: the unit is drawn, the file untouched until a hand moves it.
// Screenshots: .claude/wip/reports/pt155/*.png
//
//   npm run build && node scripts/check-pt155-same-matrix.mjs
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt155");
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

const html = fs.readFileSync(DIST);
const web = createServer((req, res) => {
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
/** whose hand each page is: C is a second window of Anna's, that sends operations and never a place */
const OF = { A: "A", B: "B", C: "A" };

// ── the documents of the rooms ──────────────────────────────────────────────
const BY_ANNA = `https://orcid.org/${PEOPLE.A.orcid}`;
const unit = (id, name = id) => ({ id, node_type: "US", name, description: "", data: { created_by: BY_ANNA } });
const edge = (s, ty, t) => ({ id: `${s}__${ty}__${t}`, source: s, target: t, edge_type: ty });
const docOf = (id, nodes, edges, layout) => ({ header: { format: "em.json", version: "1.0" }, graph: { graph_id: id, name: `PT155 · ${id}`, nodes, edges }, ...(layout ? { layout } : {}) });
// ── the realm of this check: a key, its JWKS, a token each ───────────────────
const { generateKeyPairSync, createSign } = await import("node:crypto");
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const realm = createServer((_q, res) => { res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "pt155", use: "sig", alg: "RS256" }] })); });
await new Promise((r) => realm.listen(0, "127.0.0.1", r));
const ISS = `http://127.0.0.1:${realm.address().port}/realms/pt155`;
const b64 = (x) => Buffer.from(x).toString("base64url");
const tokenOf = (p) => {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "pt155" }))}.${b64(JSON.stringify({ iss: ISS, aud: "em-check", sub: `sub-${p.orcid}`, iat: now, exp: now + 1800,
    orcid: p.orcid, name: `${p.name} ${p.surname}`, given_name: p.name, family_name: p.surname, em_auth: "orcid" }))}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey).toString("base64url")}`;
};

const RD = fs.mkdtempSync(path.join(os.tmpdir(), "pt155-"));
const SP = await freePort();
const env = { HOME: process.env.HOME, PATH: "/usr/bin:/bin", OIDC_ISSUER: ISS, OIDC_JWKS_URI: `${ISS}/certs`, OIDC_AUDIENCE: "em-check", EM_CREATE_POLICY: "anyone",
  EM_SNAPSHOT_DIR: `${RD}/snap`, EM_ROOM_DIR: `${RD}/rooms`, EM_DATA_DIR: `${RD}/data`,
  EM_SCORTA_LOOP: "0", EM_SCORTA_AUTO: "0", EM_ROOM_SWEEP: "0", EM_PROBLEMS: "0", EM_STORE_CHECK: "0",
  EM_TRASH_SWEEP: "0", EM_SYNC_AUTO_LOOP: "0", PYTHONDONTWRITEBYTECODE: "1" };
const srv = spawn(SPY, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(SP)], { cwd: SRV, env, stdio: ["ignore", "ignore", "pipe"] });
let srvErr = "";
srv.stderr.on("data", (x) => { srvErr = (srvErr + String(x)).slice(-6000); });
const NODE = `http://127.0.0.1:${SP}`, STAMP = Date.now().toString(36);
// each person reaches the node through a wire of their own, that the check can cut
const wires = {};
for (const who of ["A", "B"]) {
  const socks = new Set(), w = { up: true };
  const srvW = net.createServer((c) => {
    if (!w.up) { c.destroy(); return; }
    const u = net.connect(SP, "127.0.0.1");
    for (const s of [c, u]) { socks.add(s); s.on("error", () => {}); s.on("close", () => { socks.delete(s); c.destroy(); u.destroy(); }); }
    c.pipe(u); u.pipe(c);
  });
  await new Promise((r) => srvW.listen(0, "127.0.0.1", r));
  wires[who] = { url: `http://127.0.0.1:${srvW.address().port}`, cut: () => { w.up = false; for (const s of socks) s.destroy(); }, mend: () => { w.up = true; }, close: () => { w.up = false; for (const s of socks) s.destroy(); srvW.close(); } };
}
let browser = null;
const stopAll = async () => {
  try { await browser?.close(); } catch { /* */ }
  try { process.kill(srv.pid, "SIGTERM"); } catch { /* gone */ }
  await sleep(600);
  try { process.kill(srv.pid, 0); process.kill(srv.pid, "SIGKILL"); } catch { /* stopped */ }
  for (const w of Object.values(wires)) w.close();
  web.close(); realm.close();
  fs.rmSync(RD, { recursive: true, force: true });
};
try {
  let on = false;
  for (let i = 0; i < 160 && !on; i++) { try { on = (await fetch(`${NODE}/v1/health`)).ok; } catch { await sleep(250); } }
  if (!on) { console.log(srvErr); throw new Error("the check's server did not start"); }
  const tok = { A: tokenOf(PEOPLE.A), B: tokenOf(PEOPLE.B) };
  const api = (who, p, o = {}) => fetch(`${NODE}${p}`, { ...o, headers: { ...(who ? { Authorization: `Bearer ${tok[who]}` } : {}), "Content-Type": "application/json", ...(o.headers ?? {}) } });
  const health = await (await fetch(`${NODE}/v1/health`)).json();
  ok(health.auth !== "dev-no-auth" && (await api(null, "/v1/whoami")).status === 401, `the server of this check asks who you are (auth ${JSON.stringify(health.auth)}; with no token 401)`);
  const whoA = await (await api("A", "/v1/whoami")).json();
  ok(whoA.orcid === PEOPLE.A.orcid && whoA.name === "Anna Prima", `the node recognises Anna (${whoA.name}, ${whoA.auth_mode})`, whoA);

  const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
  browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const errors = { A: [], B: [], C: [] };
  /** a room of this check: empty, or seated with a document; Bruno an editor in it */
  const room = async (name, doc) => {
    const id = `pt155-${name}-${STAMP}`;
    if (doc) {
      const work = path.join(RD, name); fs.mkdirSync(work, { recursive: true });
      const src = path.join(work, "in.em.json"); fs.writeFileSync(src, JSON.stringify(doc));
      const seat = spawnSync(SPY, ["-m", "s3dgraphy", "room-import", src, "--node", NODE, "--room", id, "--title", id,
        "--token", tok.A, "--journal", `${work}/journal.json`, "--report-dir", work, "--work-dir", `${work}/packs`, "--json"],
        { env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" }, encoding: "utf-8", maxBuffer: 1 << 26 });
      if (seat.status !== 0) throw new Error(`the room ${name} was not seated: ${seat.stderr.slice(-1200)}`);
    } else {
      const r = await api("A", "/v1/rooms", { method: "POST", body: JSON.stringify({ room_id: id, title: id }) });
      if (!r.ok) throw new Error(`the room ${name} was not made: ${r.status} ${await r.text()}`);
    }
    let gr = await api("A", `/v1/rooms/${id}/members`, { method: "POST", body: JSON.stringify({ orcid: PEOPLE.B.orcid, role: "editor" }) });
    if (!gr.ok) gr = await api("A", `/v1/rooms/${id}/members/${PEOPLE.B.orcid}`, { method: "PUT", body: JSON.stringify({ role: "editor" }) });
    if (!gr.ok) throw new Error(`Bruno is not in ${name}: ${gr.status}`);
    return id;
  };
  const pages = {}, frames = { A: [], B: [], C: [] };
  const enter = async (who, lang, id) => {
    await pages[who]?.context().close();
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    pages[who] = page;
    page.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(String(e))) errors[who].push(String(e).slice(0, 300)); });
    page.on("websocket", (ws) => {
      const keep = (dir) => (f) => { try { const m = JSON.parse(String(f.payload)); if (["layout", "op", "snapshot"].includes(m.type)) frames[who].push({ dir, type: m.type, body: m.payload ?? m }); } catch { /* */ } };
      ws.on("framesent", keep("out")); ws.on("framereceived", keep("in"));
    });
    await page.route(/:(8765)\//, (r) => r.abort());
    const p = PEOPLE[OF[who]];
    await page.addInitScript(([orcid, name, surname, l]) => {
      if (sessionStorage.getItem("pt155")) return;
      localStorage.clear(); localStorage.setItem("emstudio.locale", l);
      localStorage.setItem("emstudio.identities", JSON.stringify({ current: orcid, known: [{ orcid, name, surname, verified: false }] }));
      sessionStorage.setItem("pt155", "1");
    }, [p.orcid, p.name, p.surname, lang]);
    const tk = await (await api(OF[who], `/v1/rooms/${id}/handoff-ticket`, { method: "POST" })).json();
    await page.goto(`${APP}?server=${encodeURIComponent(wires[OF[who]].url)}&room=${encodeURIComponent(id)}&ticket=${encodeURIComponent(tk.ticket)}`);
    const inn = await page.waitForFunction(() => { const D = window.__EM_DRAG__, r = D?.pt136?.room(); return r && r.connected && D.pt155.layout() !== null && D.pt155.settled(); }, null, { timeout: 60000 }).then(() => true, () => false);
    if (!inn) throw new Error(`${p.name} did not enter ${id}: ${JSON.stringify(await page.evaluate(() => window.__EM_DRAG__?.logTail(12)))}`);
    await sleep(700);
  };
  const enterBoth = (id) => Promise.all([enter("A", "en", id), enter("B", "it", id)]);
  const until = async (f, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await sleep(200); } return false; };
  const G = async (who) => JSON.parse(await pages[who].evaluate(() => window.__EM_DRAG__.pt136.liveGraph()));
  const drawn = (who) => pages[who].evaluate(() => window.__EM_DRAG__.pt155.drawn());
  const layout = (who) => pages[who].evaluate(() => window.__EM_DRAG__.pt155.layout());
  const idOf = async (who, name) => (await G(who)).nodes.find((n) => n.name === name)?.id;
  const add = (who, x, y) => pages[who].evaluate(([a, b]) => window.__EM_DRAG__.pt155.add("US", a, b), [x, y]);
  const shot = (who, n) => pages[who].screenshot({ path: path.join(SHOTS, `${n}.png`) });
  const log = (who, n = 6) => pages[who].evaluate((k) => window.__EM_DRAG__.logTail(k), n);
  const connected = (who) => pages[who].evaluate(() => window.__EM_DRAG__.pt136.room().connected);
  /** the units and the relations each page draws, by id */
  const picture = async (who) => { const d = await drawn(who); return { units: d.nodes.map((n) => n.id).sort(), edges: d.edges.slice().sort() }; };
  const pos = async (who, id) => (await drawn(who)).nodes.find((n) => n.id === id);
  const has = async (who, ids) => { const u = new Set((await drawn(who)).nodes.map((n) => n.id)); return ids.every((i) => u.has(i)); };
  const both = async (ids) => await has("A", ids) && await has("B", ids);
  const same = async () => JSON.stringify(await picture("A")) === JSON.stringify(await picture("B"));
  const xy = (r) => r && [Math.round(r.x), Math.round(r.y)].join(",");
  const samePlaces = async (ids) => { for (const i of ids) if (xy(await pos("A", i)) !== xy(await pos("B", i))) return false; return true; };
  const where = async () => ({ a: (await drawn("A")).nodes.map((n) => [n.name, xy(n)]), b: (await drawn("B")).nodes.map((n) => [n.name, xy(n)]) });
  const apart = (d) => d.nodes.every((n, i) => d.nodes.slice(i + 1).every((m) => n.x >= m.x + m.w || m.x >= n.x + n.w || n.y >= m.y + m.h || m.y >= n.y + n.h));
  const inLane = async (who, id, ep) => { const d = await drawn(who), n = d.nodes.find((x) => x.id === id), l = d.lanes.find((x) => x.id === ep); return !!n && !!l && n.y + n.h / 2 >= l.y && n.y + n.h / 2 <= l.y + l.h; };
  const cutA = async () => { wires.A.cut(); if (!await until(async () => !(await connected("A")))) throw new Error("the wire was not cut"); };
  const link = (who, a, b) => pages[who].evaluate(([x, y]) => window.__EM_DRAG__.pt155.link(x, y), [a, b]);
  /** from Anna's other window: a frame with no place beside it */
  const raw = (type, body) => pages.C.evaluate(([k, b]) => window.__EM_DRAG__.pt155.raw(k, b), [type, body]);
  const addNode = (n) => raw("op", { op: "add_node", id: n.id, node: n, ts: new Date().toISOString() });
  const addEdge = (s, ty, t) => raw("op", { op: "add_edge", ...edge(s, ty, t), ts: new Date().toISOString() });
  const epoch = (id, a, b) => ({ id, node_type: "EpochNode", name: id, description: "", data: { start_time: a, end_time: b } });

  console.log("· 1 · made while cut off, out and in again");
  const [r1, r3] = [await room("story"), await room("orders")];
  await enterBoth(r1);
  await cutA();
  const us1 = await add("A", 200, 200);
  await sleep(300);
  await pages.A.evaluate(() => window.__EM_DRAG__.pt155.leave());
  wires.A.mend();
  await pages.A.evaluate((r) => { void window.__EM_DRAG__.pt155.enter(r); }, r1);
  ok(await until(() => connected("A"), 30000), "1 · Anna is in the room again");
  ok(await until(() => has("B", [us1])), "1 · Bruno's empty drawing has US_01", await where());
  ok(await until(() => samePlaces([us1])), "1 · where Anna sees it", await where());
  await pages.A.evaluate(() => window.__EM_DRAG__.pt30.add(0));
  await until(async () => (await drawn("B")).lanes.length === 1);
  const us2 = await add("B", 300, 100);
  await until(() => has("A", [us2]));
  await link("A", us2, us1);
  ok(await until(async () => (await picture("B")).edges.length === 1 && await same()), "1 · the relation US_02 → US_01 is in both drawings", { a: await picture("A"), b: await picture("B") });
  ok(await until(() => samePlaces([us1, us2])), "1 · the two units in the same places", await where());
  await sleep(500); await shot("A", "1-A-en"); await shot("B", "1-B-it");
  const kept = JSON.stringify(await picture("A"));
  await enterBoth(r1);
  ok(await until(async () => await same() && JSON.stringify(await picture("A")) === kept), "1 · both out and in: the same units, the same relation", { a: await picture("A"), b: await picture("B") });
  ok(await until(() => samePlaces([us1, us2])), "1 · …in the same places", await where());
  await shot("B", "1-B-in-again-it");

  console.log("· 2 · the network drops and comes back, nobody leaves");
  await cutA();
  const us3 = await add("A", 500, 260);
  const ep2 = await pages.A.evaluate(() => window.__EM_DRAG__.pt30.add(0));
  await sleep(300); wires.A.mend();
  ok(await until(async () => await connected("A") && await both([us3]), 40000), "2 · US_03 is drawn in both", await where());
  ok(await until(async () => (await drawn("A")).lanes.some((l) => l.id === ep2) && (await drawn("B")).lanes.some((l) => l.id === ep2)), "2 · the epoch made in the dark has its lane in both", [(await drawn("A")).lanes, (await drawn("B")).lanes]);
  ok(await until(same), "2 · the same picture");
  ok(await until(async () => apart(await drawn("A")) && apart(await drawn("B"))), "2 · no unit over another", await where());

  console.log("· 3 · the orders of arrival");
  await Promise.all([enterBoth(r3), enter("C", "en", r3)]);
  await addNode(unit("N1"));
  ok(await until(() => both(["N1"])), "3 · a node with no layout at all is drawn", await where());
  ok(await samePlaces(["N1"]), "3 · in the same place", await where());
  await addEdge("N2", "is_after", "N1"); await addNode(unit("N2"));
  ok(await until(() => both(["N1", "N2"])), "3 · a node announced by its relation first is drawn", await where());
  await addEdge("N2", "is_after", "N1");
  ok(await until(async () => (await picture("A")).edges.length === 1 && await same()), "3 · and so is the relation", { a: await picture("A"), b: await picture("B") });
  ok(apart(await drawn("A")) && apart(await drawn("B")), "3 · one beside the other", await where());
  await addNode(epoch("E1", 1, 100)); await addNode(epoch("E2", 100, 200));
  await until(async () => (await drawn("A")).lanes.length === 2 && (await drawn("B")).lanes.length === 2);
  await addEdge("N1", "has_first_epoch", "E1");
  ok(await until(async () => await inLane("A", "N1", "E1") && await inLane("B", "N1", "E1")), "3 · the epoch that comes after takes its unit into the lane", [await drawn("A"), await drawn("B")]);
  await sleep(900);
  const before = [xy(await pos("A", "N1")), xy(await pos("B", "N1"))];
  await addNode(unit("N3")); await addEdge("N3", "has_first_epoch", "E2");
  ok(await until(async () => await inLane("A", "N3", "E2") && await inLane("B", "N3", "E2")), "3 · a unit with its epoch is in its lane", [await drawn("A"), await drawn("B")]);
  ok(await until(() => samePlaces(["N1", "N2", "N3"])), "3 · whatever came first on each screen, one place for both", await where());
  ok(xy(await pos("A", "N1")) === before[0] && xy(await pos("B", "N1")) === before[1], "3 · nobody else moved", [before, await where()]);
  ok(apart(await drawn("A")) && apart(await drawn("B")), "3 · no unit over another", await where());
  ok(!(await pages.A.evaluate(() => window.__EM_DRAG__.canUndo())), "3 · a place given is not a step of anybody's Undo");
  ok(!["A", "B"].some((w) => frames[w].some((f) => f.dir === "out" && f.type === "layout" && JSON.stringify(f.body).includes('"N1"'))), "3 · and nobody sent it as their own", frames.A.concat(frames.B).filter((f) => f.type === "layout").slice(-4));

  console.log("· 4 · the hand on a unit this screen placed");
  const dragBy = async (who, id, dx, during) => {
    const page = pages[who];
    await page.evaluate((x) => { window.__EM_DRAG__.select(x); window.__EM_DRAG__.pt155.center(x); }, id);
    await sleep(500);
    const at = await page.evaluate((x) => window.__EM_DRAG__.pt155.screen(x), id);
    await page.mouse.move(at.x, at.y); await page.mouse.down();
    await page.mouse.move(at.x + dx / 2, at.y, { steps: 4 });
    if (during) { await during(); await sleep(700); }
    await page.mouse.move(at.x + dx, at.y, { steps: 4 }); await page.mouse.up();
  };
  let was = xy(await pos("B", "N3"));
  await dragBy("B", "N3", 160);
  ok(await until(async () => xy(await pos("B", "N3")) !== was && await samePlaces(["N3"]) && await inLane("A", "N3", "E2")), "4 · Bruno drags it: Anna sees it there", { was, ...(await where()) });

  console.log("· 5 · an op of the room during a drag");
  was = xy(await pos("B", "N3"));
  await dragBy("B", "N3", 120, () => addNode(unit("N4")));
  ok(await until(async () => xy(await pos("B", "N3")) !== was && await samePlaces(["N3"])), "5 · the drop reached Anna all the same", { was, ...(await where()) });
  ok(await until(async () => await both(["N4"]) && await same()), "5 · and N4 is drawn in both", await where());

  await sleep(600);
  const n3 = xy(await pos("A", "N3"));
  await raw("layout", { space: "", positions: { N4: { x: 900, y: 40, w: 90, h: 32 } } });
  ok(await until(async () => (await pos("A", "N4")).x === 900 && await samePlaces(["N4"])), "5 · the author's place, when it comes, takes over in both", await where());
  ok(xy(await pos("A", "N3")) === n3, "5 · and moves nobody else", [n3, await where()]);

  await enterBoth(r3);
  ok(await until(async () => await same() && await samePlaces(["N1", "N2", "N3", "N4"])), "5 · both out and in: every unit in one place for both", await where());

  console.log("· 6 · a room already in that state");
  const lay = { canvas: { width: 900, height: 420 }, swimlanes: [{ epoch_id: "E", y: 0, height: 400, order: 0 }],
    positions: { E: { x: 0, y: 0, w: 140, h: 30 }, U2: { x: 300, y: 80, w: 90, h: 32 }, U3: { x: 520, y: 200, w: 90, h: 32 } } };
  const r4 = await room("damaged", docOf(`pt155d-${STAMP}`, [{ id: "E", node_type: "EpochNode", name: "Epoch 1", description: "", data: {} }, unit("U1", "US_01"), unit("U2", "US_02"), unit("U3", "US_03")],
    [edge("U2", "is_after", "U1"), edge("U2", "has_first_epoch", "E"), edge("U3", "has_first_epoch", "E")]));
  await enter("C", "en", r4);
  await raw("layout", { space: "", whole: true, ...lay });   // somebody's whole layout, that does not know US_01
  await sleep(600);
  await enterBoth(r4);
  const got = frames.B.filter((f) => f.type === "snapshot").at(-1)?.body;
  const L4 = Object.values((got?.document ?? got?.doc ?? got)?.graphs ?? {}).find((g) => (g.nodes ?? []).length)?.layout;
  ok(L4?.swimlanes?.length === 1 && !!L4.positions.U2 && !L4.positions.U1, "6 · the room's layout has its lanes and not US_01", L4 ?? Object.keys(got ?? {}));
  ok(await until(() => both(["U1", "U2", "U3"])), "6 · right at the entry US_01 is drawn in both", await where());
  ok(await same() && await samePlaces(["U1", "U2", "U3"]) && (await picture("A")).edges.length === 1, "6 · the same picture, the same places", await where());
  const l4 = (await layout("A")).positions;
  ok(["U2", "U3"].every((u) => l4[u].x === lay.positions[u].x && l4[u].y === lay.positions[u].y), "6 · the places somebody chose are untouched", l4);
  await shot("B", "6-B-damaged-room-it");

  console.log("· 7 · said, when it is not drawn");
  const line = (who) => pages[who].evaluate(() => document.querySelector(".undrawn-row:not(.hidden)")?.textContent ?? null);
  ok(await line("A") === null && await line("B") === null, "7 · nothing said when everything is drawn");
  for (const w of ["A", "B"]) await pages[w].evaluate(() => { window.__EM_DRAG__.pt155.seatOff(true); window.__EM_DRAG__.pt155.forget("U1"); });
  ok(await until(async () => await line("A") === "1 unit not drawn" && await line("B") === "1 unità non disegnata"), "7 · one line, in each language", [await line("A"), await line("B")]);
  await shot("A", "7-A-said-en"); await shot("B", "7-B-said-it");
  await pages.B.evaluate(() => window.__EM_DRAG__.pt155.seatOff(false));
  await pages.B.locator(".undrawn-row:not(.hidden)").first().click();
  ok(await until(async () => await has("B", ["U1"]) && await line("B") === null), "7 · the click gives it a place, and the line goes", await where());
  ok(await pages.B.evaluate(() => window.__EM_DRAG__.pt155.selected()) === "U1", "7 · and it is selected");
  await sleep(400); await shot("B", "7-B-found-it");
  console.log("· 8 · a file, outside any room");
  const file = docOf("pt155f", [epoch("E", 1, 100), unit("U1", "US_01"), unit("U2", "US_02")], [edge("U2", "is_after", "U1"), edge("U1", "has_first_epoch", "E"), edge("U2", "has_first_epoch", "E")],
    { ...lay, positions: { E: lay.positions.E, U2: lay.positions.U2 } });
  await pages.B.context().close();
  pages.B = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await pages.B.route(/:(8765)\//, (r) => r.abort());
  await pages.B.addInitScript((d) => { window.__EM_TEST_DATA__ = d; }, file);
  await pages.B.goto(APP);
  ok(await until(async () => await pages.B.evaluate(() => !!window.__EM_DRAG__?.pt155?.layout()) && await has("B", ["U1", "U2"])), "8 · the unit its layout does not know is drawn");
  await sleep(800);
  const l8 = (await layout("B")).positions;
  ok(!l8.U1 && l8.U2.x === 300 && l8.U2.y === 80, "8 · the file's layout is not touched by it", l8);
  was = xy(await pos("B", "U1"));
  await dragBy("B", "U1", 200);
  ok(await until(async () => xy(await pos("B", "U1")) !== was && !!(await layout("B")).positions.U1), "8 · moved by hand, its place is written", { was, now: xy(await pos("B", "U1")), l: (await layout("B")).positions });
  await pages.B.evaluate(() => window.__EM_DRAG__.undo());
  ok(await until(async () => xy(await pos("B", "U1")) === was && !(await layout("B")).positions.U1), "8 · …and one Undo takes it back", { was, now: xy(await pos("B", "U1")) });
  ok(!errors.A.length && !errors.B.length && !errors.C.length, "no page error in any page", errors);
} catch (e) { ok(false, "the check went to its end", String(e?.stack ?? e).slice(0, 900)); }
finally { await stopAll(); }
console.log(`check-pt155-same-matrix: ${checks} checks, ${failures.length} FAILED`);
if (failures.length) { for (const f of failures) console.log(`  ✗ ${f}`); process.exit(1); }
process.exit(0);
