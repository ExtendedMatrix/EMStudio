// MICRO-PT137 p.7, 8 · two RECOGNISED people in the same room: like check-pt136-room, but the
// stratigraph-server of this check runs with its authentication ON. The realm is this check's
// own: an RSA key born here, its JWKS served on localhost, one token for each person signed by
// it (no Keycloak, no real credential; the clone in /private/tmp is not modified). Each page
// enters by the node's own door: its person asks an entry ticket with the token, the page spends it.
//   1 · A places a model: B's card says «Anna Prima», not her iD; so does B's Log;
//       `created_by` in the room is A's iD;
//   2 · A undoes and places again: `created_by` still A's; a node of A removed by A is not «taken»;
//   3 · B removes the RM A has just placed: A reads who did it and «Put it back»; B does not;
//   4 · A puts it back: the RM is there in both, still A's, the two graphs equal;
//   5 · an ordinary edit (B changes a description A has just written): no notice;
//   6 · B undoes a removal of its own: `created_by` of what comes back is its author's.
// Screenshots: .claude/wip/reports/pt137/people-*.png
//
//   npm run build && node scripts/check-pt137-people.mjs
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(FE, "dist/index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt137");
fs.mkdirSync(SHOTS, { recursive: true });
const SRV = process.env.STRATIGRAPH_SERVER_DIR ?? "/private/tmp/em-srv3/stratigraph-server/";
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
if (!pw || !fs.existsSync(DIST)) { console.log("– check-pt137-people: no playwright-core or no dist: skipped"); process.exit(0); }
if (!fs.existsSync(SPY)) { console.log(`– check-pt137-people: no stratigraph-server with its .venv at ${SRV}: skipped`); process.exit(0); }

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
  return { header: { format: "em.json", version: "1.0" }, graph: { graph_id: "pt137p", name: "PT137 · two people", nodes, edges } };
}
// the four components as the bar writes them when the person says them
const DECL = {
  scale: { origin: "prior", sensor: "measured_distance", how: "two points on the model, 1.000 m apart" },
  levelling: { origin: "prior", how: "three points of a horizontal plane" },
  orientation: { origin: "arbitrary" },
  position: { origin: "arbitrary" },
};


// ── the realm of this check: a key, its JWKS, a token each ───────────────────
const { generateKeyPairSync, createSign } = await import("node:crypto");
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const realm = createServer((_q, res) => { res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "pt137", use: "sig", alg: "RS256" }] })); });
await new Promise((r) => realm.listen(0, "127.0.0.1", r));
const ISS = `http://127.0.0.1:${realm.address().port}/realms/pt137`;
const b64 = (x) => Buffer.from(x).toString("base64url");
const tokenOf = (p) => {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "pt137" }))}.${b64(JSON.stringify({ iss: ISS, aud: "em-check", sub: `sub-${p.orcid}`, iat: now, exp: now + 1800,
    orcid: p.orcid, name: `${p.name} ${p.surname}`, given_name: p.name, family_name: p.surname, em_auth: "orcid" }))}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey).toString("base64url")}`;
};

const RD = fs.mkdtempSync(path.join(os.tmpdir(), "pt137-people-"));
const SP = await freePort();
const env = { HOME: process.env.HOME, PATH: "/usr/bin:/bin", OIDC_ISSUER: ISS, OIDC_JWKS_URI: `${ISS}/certs`, OIDC_AUDIENCE: "em-check", EM_CREATE_POLICY: "anyone",
  EM_SNAPSHOT_DIR: `${RD}/snap`, EM_ROOM_DIR: `${RD}/rooms`, EM_DATA_DIR: `${RD}/data`,
  EM_SCORTA_LOOP: "0", EM_SCORTA_AUTO: "0", EM_ROOM_SWEEP: "0", EM_PROBLEMS: "0", EM_STORE_CHECK: "0",
  EM_TRASH_SWEEP: "0", EM_SYNC_AUTO_LOOP: "0", PYTHONDONTWRITEBYTECODE: "1" };
const srv = spawn(SPY, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(SP)], { cwd: SRV, env, stdio: ["ignore", "ignore", "pipe"] });
let srvErr = "";
srv.stderr.on("data", (x) => { srvErr = (srvErr + String(x)).slice(-6000); });
const NODE = `http://127.0.0.1:${SP}`, ROOM = `pt137-test-${Date.now().toString(36)}`;
let browser = null;
const stopAll = async () => {
  try { await browser?.close(); } catch { /* */ }
  try { process.kill(srv.pid, "SIGTERM"); } catch { /* gone */ }
  await sleep(600);
  try { process.kill(srv.pid, 0); process.kill(srv.pid, "SIGKILL"); } catch { /* stopped */ }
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
  const work = path.join(RD, "seat"); fs.mkdirSync(work, { recursive: true });
  const src = path.join(work, "pt137.em.json"); fs.writeFileSync(src, JSON.stringify(fixture()));
  const seat = spawnSync(SPY, ["-m", "s3dgraphy", "room-import", src, "--node", NODE, "--room", ROOM, "--title", ROOM,
    "--token", tok.A, "--journal", `${work}/journal.json`, "--report-dir", work, "--work-dir", `${work}/packs`, "--json"],
    { env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" }, encoding: "utf-8", maxBuffer: 1 << 26 });
  let seated = null; try { seated = JSON.parse(seat.stdout); } catch { console.log(seat.stderr.slice(-2000)); }
  ok(seated?.seeded?.applied > 0, `the room seated by Anna (${seated?.seeded?.applied} operations)`);
  let gr = await api("A", `/v1/rooms/${ROOM}/members`, { method: "POST", body: JSON.stringify({ orcid: PEOPLE.B.orcid, role: "editor" }) });
  if (!gr.ok) gr = await api("A", `/v1/rooms/${ROOM}/members/${PEOPLE.B.orcid}`, { method: "PUT", body: JSON.stringify({ role: "editor" }) });
  ok(gr.ok, `Bruno is given the editor's role in it (${gr.status})`, await gr.text().catch(() => ""));

  const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
  browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const pages = {}, errors = { A: [], B: [] };
  const enter = async (who, lang) => {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    page.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(String(e))) errors[who].push(String(e).slice(0, 300)); });
    await page.route(/:(8765)\//, (r) => r.abort());
    const p = PEOPLE[who];
    await page.addInitScript(([orcid, name, surname, l]) => {
      if (sessionStorage.getItem("pt137")) return;
      localStorage.clear(); localStorage.setItem("emstudio.locale", l);
      localStorage.setItem("emstudio.identities", JSON.stringify({ current: orcid, known: [{ orcid, name, surname, verified: false }] }));
      sessionStorage.setItem("pt137", "1");
    }, [p.orcid, p.name, p.surname, lang]);
    const tk = await (await api(who, `/v1/rooms/${ROOM}/handoff-ticket`, { method: "POST" })).json();
    ok(!!tk.ticket, `${p.name}'s entry ticket from the node`, tk);
    await page.goto(`${APP}?server=${encodeURIComponent(NODE)}&room=${encodeURIComponent(ROOM)}&ticket=${encodeURIComponent(tk.ticket)}`);
    pages[who] = page;
    return page.waitForFunction(() => { const r = window.__EM_DRAG__?.pt136?.room(); return r && r.connected && JSON.parse(window.__EM_DRAG__.graphJson()).nodes.some((n) => n.id === "MODEL"); }, null, { timeout: 60000 }).then(() => true, () => false);
  };
  const inn = await Promise.all([enter("A", "en"), enter("B", "it")]);
  const { A, B } = pages;
  const log = (page, n = 12) => page.evaluate((k) => window.__EM_DRAG__.logTail(k), n);
  ok(inn.every(Boolean), "both pages in the room, each with its own person", { inn, a: await log(A), b: await log(B) });
  if (!inn.every(Boolean)) throw new Error("the pages did not enter the room");
  const G = async (page) => JSON.parse(await page.evaluate(() => window.__EM_DRAG__.pt136.liveGraph()));
  const rmOf = (g) => g.nodes.find((n) => n.node_type === "representation_model");
  const sig = (g) => JSON.stringify({ n: g.nodes.map((n) => n.id).sort(), e: g.edges.map((e) => `${e.source}|${e.edge_type}|${e.target}`).sort() });
  const until = async (f, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await sleep(200); } return false; };
  const converge = () => until(async () => sig(await G(A)) === sig(await G(B)));
  const place = async (page) => {
    await page.evaluate(() => window.__EM_DRAG__.pmStart("DOC"));
    await page.waitForFunction(() => !!window.__EM_DRAG__.pmState(), null, { timeout: 20000 });
    await page.evaluate((d) => window.__EM_DRAG__.pt136.declare(d, { confirmEpoch: true }), DECL);
    await page.evaluate(() => window.__EM_DRAG__.pt114.commitPlacing()); await sleep(300);
  };
  const toast = (page) => page.evaluate(() => { const t = document.getElementById("toast"); return t && !t.classList.contains("hidden") ? t.textContent.trim() : ""; });
  const remove = (page, id) => page.evaluate((x) => { window.__EM_DRAG__.select(x); window.__EM_DRAG__.pt136.deleteSelected(); }, id);
  const shot = (page, n) => page.screenshot({ path: path.join(SHOTS, `people-${n}.png`) });
  const ID = PEOPLE.A.orcid, bare = (x) => String(x ?? "").replace("https://orcid.org/", "");

  console.log("· 1 · Anna places, Bruno reads who");
  await place(A);
  ok(await until(async () => !!rmOf(await G(B))) && await converge(), "1 · the model placed is in Bruno's page");
  const rm = rmOf(await G(B));
  await B.evaluate((x) => window.__EM_DRAG__.select(x), rm.id);
  await B.waitForSelector(`[data-placed="${rm.id}"]`, { timeout: 15000 });
  const card = (await B.locator(`[data-placed="${rm.id}"]`).first().innerText()).replace(/\s+/g, " ");
  ok(card.includes("Anna Prima") && !card.includes(ID), `1 · Bruno's card: «${card}»`);
  const stamps = (await B.locator(".insp-stamps").first().innerText().catch(() => "")).replace(/\s+/g, " ");
  ok(stamps.includes("Anna Prima") && !stamps.includes(ID), `1 · the last hand: «${stamps}»`);
  const lb = (await log(B, 30)).filter((x) => /ha creato|ha collegato/.test(x));
  ok(lb.some((x) => x.includes("Anna Prima")) && !lb.some((x) => x.includes(ID)), `1 · Bruno's Log: «${lb[0] ?? ""}»`, lb);
  ok(bare(rm.data?.created_by) === ID, `1 · created_by is Anna's iD (${rm.data?.created_by})`);
  await shot(B, "1-B-reads-anna");

  console.log("· 2 · Undo, and again");
  await A.evaluate(() => window.__EM_DRAG__.undo());
  ok(await until(async () => !rmOf(await G(B))) && await converge(), "2 · Anna undoes: the RM goes in both");
  await sleep(700);
  ok(!/Rimetti|Put it back/.test(await toast(A) + await toast(B)), "2 · her own undo takes nothing of somebody else's: no notice");
  await place(A);
  ok(await until(async () => !!rmOf(await G(B))) && await converge(), "2 · placed again");
  ok([await G(A), await G(B)].every((g) => bare(rmOf(g).data?.created_by) === ID), "2 · created_by still Anna's after an Undo, in both pages");

  console.log("· 3 · Bruno removes what Anna has just placed");
  await remove(B, rm.id);
  const saw = await until(async () => /Put it back/.test(await toast(A)), 8000);
  const said = await toast(A);
  ok(saw && said.includes("Bruno Secondo") && !said.includes(PEOPLE.B.orcid), `3 · Anna reads: «${said}»`, { said, log: await log(A, 6) });
  await shot(A, "3-A-put-it-back");
  ok(!/Rimetti/.test(await toast(B)), "3 · Bruno, whose gesture it was, reads no such notice");

  console.log("· 4 · Put it back");
  const trace = await A.evaluate(() => document.querySelector("[data-trace] p")?.textContent ?? "");
  ok(!trace || (trace.includes("Bruno Secondo") && !/\d{4}-\d{4}-\d{4}-/.test(trace)), `3 · the trace says the name: «${trace}»`, trace);
  if (saw) await A.locator("#toast .toast-action", { hasText: "Put it back" }).click();
  ok(await until(async () => !!rmOf(await G(A)) && !!rmOf(await G(B))) && await converge(), "4 · the RM is back in both, the two graphs equal", { a: sig(await G(A)).length, b: sig(await G(B)).length });
  const back = rmOf(await G(B));
  const ed = (await G(B)).edges.filter((e) => e.source === back?.id || e.target === back?.id).map((e) => `${e.source}|${e.edge_type}`).sort();
  ok(ed.length === 3, `4 · with its relations (${ed.join(", ")})`, ed);
  ok(bare(back?.data?.created_by) === ID, `4 · still Anna's (${back?.data?.created_by})`);
  await shot(B, "4-B-back");

  console.log("· 5 · an ordinary edit is not a removal");
  await sleep(9000 - 4000);
  await A.evaluate(() => window.__EM_DRAG__.pt130SetData("US1", { note: "anna" })); await sleep(500);
  await B.evaluate(() => window.__EM_DRAG__.pt130SetData("US1", { note: "bruno" })); await sleep(1500);
  ok(!/Put it back/.test(await toast(A)), `5 · Bruno changes what Anna has just written: no notice`, await toast(A));

  console.log("· 6 · created_by after an Undo of somebody else");
  const allHers = async () => [await G(A), await G(B)].every((g) => bare(rmOf(g)?.data?.created_by) === ID);
  const noteOf = async (page) => rmOf(await G(page))?.data?.note ?? null;
  await B.evaluate((id) => window.__EM_DRAG__.pt130SetData(id, { note: "bruno was here" }), back.id);
  ok(await until(async () => (await noteOf(A)) === "bruno was here"), "6 · Bruno writes on Anna's RM, Anna reads it");
  await B.evaluate(() => window.__EM_DRAG__.undo());
  ok(await until(async () => !(await noteOf(A)) && !(await noteOf(B))) && await converge(), "6 · Bruno undoes: the words are gone in both", { a: await noteOf(A), b: await noteOf(B) });
  ok(await allHers(), "6 · created_by is Anna's, not the hand of the Undo", { a: rmOf(await G(A))?.data, b: rmOf(await G(B))?.data });
  // a removal is not undone by its own hand in a room (check-room-history): it is SAID, and Anna can put it back
  await remove(B, back.id);
  await until(async () => !rmOf(await G(A)));
  await B.evaluate(() => window.__EM_DRAG__.undo()); await sleep(800);
  const undoSaid = await log(B, 4);
  ok(!rmOf(await G(B)) && undoSaid.some((x) => /eliminat|annull|undo|undone/i.test(String(x))), "6 · Bruno's Undo of the removal is refused, and the Log says so", undoSaid);
  ok(await until(async () => /Put it back/.test(await toast(A))), "6 · Anna, who has just put it back, is told", await toast(A));
  await A.locator("#toast .toast-action", { hasText: "Put it back" }).click();
  ok(await until(async () => !!rmOf(await G(A)) && !!rmOf(await G(B))) && await converge() && await allHers(), "6 · put back by Anna: in both, still hers");
  ok(!errors.A.length && !errors.B.length, "no page error in either page", errors);
} catch (e) { ok(false, "the check went to its end", String(e?.stack ?? e).slice(0, 700)); }
finally { await stopAll(); }
console.log(`check-pt137-people: ${checks} checks, ${failures.length} FAILED`);
if (failures.length) { for (const f of failures) console.log(`  ✗ ${f}`); process.exit(1); }
process.exit(0);
