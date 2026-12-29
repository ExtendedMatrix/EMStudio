// MICRO-PT138 §2 (E.D., 27 Dec 2026, 18:21) · in a room, whoever deletes can undo their own deletion. Two pages,
// two RECOGNISED people, this check's own stratigraph-server with its authentication on (the bench of
// check-pt138-undo: a realm born here, no real credential, no room of anybody):
//   1 · B deletes A's unit; «Undo» of the message puts it back: node, relations, place; the two graphs equal,
//       `created_by` still A's; B's Log says it; nobody is told that B took something away for good;
//   2 · the same from Ctrl+Z, and Ctrl+Y does it again, and Ctrl+Z again;
//   3 · A puts it back first: B's undo writes nothing, and says who;
//   4 · A writes on it while B's page is deleting it (the network of A held): B's undo brings it back with A's words;
//   5 · two nodes at once with the relation between them; a relation whose other end is gone does not come back.
//   6 · a page that enters afterwards reads the same from the server.
// Screenshots: .claude/wip/reports/pt138/undo-*.png
//
//   npm run build && node scripts/check-pt138-undo.mjs
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt138");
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

// ── the room's document: three units of Anna's and an epoch ───────
const BY_ANNA = `https://orcid.org/${PEOPLE.A.orcid}`;
function fixture() {
  const nodes = [
    { id: "US1", node_type: "US", name: "US1", description: "the unit", data: { created_by: BY_ANNA } },
    { id: "US2", node_type: "US", name: "US2", description: "cut by US1", data: { created_by: BY_ANNA } },
    { id: "US3", node_type: "US", name: "US3", description: "under US2", data: { created_by: BY_ANNA } },
    { id: "EP-now", node_type: "EpochNode", name: "Current state", description: "", data: { start_time: 1950, end_time: 2026 } },
  ];
  const edges = [];
  const e = (s, t, ty) => edges.push({ id: `${s}__${ty}__${t}`, source: s, target: t, edge_type: ty });
  for (const u of ["US1", "US2", "US3"]) e(u, "EP-now", "has_first_epoch");
  e("US1", "US2", "cuts");
  e("US2", "US3", "is_after");
  return { header: { format: "em.json", version: "1.0" }, graph: { graph_id: "pt138u", name: "PT138 · two people", nodes, edges } };
}
// ── the realm of this check: a key, its JWKS, a token each ───────────────────
const { generateKeyPairSync, createSign } = await import("node:crypto");
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const realm = createServer((_q, res) => { res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "pt138", use: "sig", alg: "RS256" }] })); });
await new Promise((r) => realm.listen(0, "127.0.0.1", r));
const ISS = `http://127.0.0.1:${realm.address().port}/realms/pt138`;
const b64 = (x) => Buffer.from(x).toString("base64url");
const tokenOf = (p) => {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "pt138" }))}.${b64(JSON.stringify({ iss: ISS, aud: "em-check", sub: `sub-${p.orcid}`, iat: now, exp: now + 1800,
    orcid: p.orcid, name: `${p.name} ${p.surname}`, given_name: p.name, family_name: p.surname, em_auth: "orcid" }))}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey).toString("base64url")}`;
};

const RD = fs.mkdtempSync(path.join(os.tmpdir(), "pt138-undo-"));
const SP = await freePort();
const env = { HOME: process.env.HOME, PATH: "/usr/bin:/bin", OIDC_ISSUER: ISS, OIDC_JWKS_URI: `${ISS}/certs`, OIDC_AUDIENCE: "em-check", EM_CREATE_POLICY: "anyone",
  EM_SNAPSHOT_DIR: `${RD}/snap`, EM_ROOM_DIR: `${RD}/rooms`, EM_DATA_DIR: `${RD}/data`,
  EM_SCORTA_LOOP: "0", EM_SCORTA_AUTO: "0", EM_ROOM_SWEEP: "0", EM_PROBLEMS: "0", EM_STORE_CHECK: "0",
  EM_TRASH_SWEEP: "0", EM_SYNC_AUTO_LOOP: "0", PYTHONDONTWRITEBYTECODE: "1" };
const srv = spawn(SPY, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(SP)], { cwd: SRV, env, stdio: ["ignore", "ignore", "pipe"] });
let srvErr = "";
srv.stderr.on("data", (x) => { srvErr = (srvErr + String(x)).slice(-6000); });
const NODE = `http://127.0.0.1:${SP}`, ROOM = `pt138-test-${Date.now().toString(36)}`;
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
  const src = path.join(work, "pt138.em.json"); fs.writeFileSync(src, JSON.stringify(fixture()));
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
    // nobody leans on these units: the question of the deletion is the bridge's, and here there is none
    await page.route("**/property-source", (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ ok: true, result: [] }) }));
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
    return page.waitForFunction(() => { const r = window.__EM_DRAG__?.pt136?.room(); return r && r.connected && JSON.parse(window.__EM_DRAG__.graphJson()).nodes.some((n) => n.id === "EP-now"); }, null, { timeout: 60000 }).then(() => true, () => false);
  };
  const inn = await Promise.all([enter("A", "en"), enter("B", "it")]);
  const { A, B } = pages;
  const log = (page, n = 12) => page.evaluate((k) => window.__EM_DRAG__.logTail(k), n);
  ok(inn.every(Boolean), "both pages in the room, each with its own person", { inn, a: await log(A), b: await log(B) });
  if (!inn.every(Boolean)) throw new Error("the pages did not enter the room");
  const G = async (page) => JSON.parse(await page.evaluate(() => window.__EM_DRAG__.pt136.liveGraph()));
  const sig = (g) => JSON.stringify({ n: g.nodes.map((n) => n.id).sort(), e: g.edges.map((e) => `${e.source}|${e.edge_type}|${e.target}`).sort() });
  const until = async (f, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await sleep(200); } return false; };
  const converge = () => until(async () => sig(await G(A)) === sig(await G(B)));
  const toast = (page) => page.evaluate(() => { const t = document.getElementById("toast"); return t && !t.classList.contains("hidden") ? t.textContent.trim() : ""; });
  const remove = (page, id) => page.evaluate((x) => { window.__EM_DRAG__.select(x); window.__EM_DRAG__.pt136.deleteSelected(); }, id);
  const shot = (page, n) => page.screenshot({ path: path.join(SHOTS, `undo-${n}.png`) });
  const ID = PEOPLE.A.orcid, bare = (x) => String(x ?? "").replace("https://orcid.org/", "");

  const nodeIn = (g, id) => g.nodes.find((n) => n.id === id);
  const edgesOf = (g, id) => g.edges.filter((e) => e.source === id || e.target === id).map((e) => `${e.source}|${e.edge_type}|${e.target}`).sort();
  const both = async (id) => !!nodeIn(await G(A), id) && !!nodeIn(await G(B), id);
  const neither = async (id) => !nodeIn(await G(A), id) && !nodeIn(await G(B), id);
  const posOf = (page, id) => page.evaluate((x) => window.__EM_DRAG__.pt138.pos(x), id);
  // every unit of the seat is Anna's: she seated the room
  await until(async () => (await both("US2")) && await converge());
  const author0 = bare(nodeIn(await G(B), "US2").data?.created_by);
  ok(author0 === ID, `the units are Anna's (${author0})`, nodeIn(await G(B), "US2").data);
  const edges0 = edgesOf(await G(B), "US2"), pos0 = await posOf(B, "US2");
  ok(edges0.length === 3, `US2 has its three relations (${edges0.join(", ")})`);

  console.log("· 1 · Bruno deletes Anna's US2, and takes it back from the message");
  const removeB = async (id) => { await remove(B, id); await until(async () => /Annulla/.test(await toast(B)), 10000); };
  await removeB("US2");
  ok(await until(() => neither("US2")), "1 · US2 is gone in both pages");
  ok(/US2/.test(await toast(B)) && /Annulla/.test(await toast(B)), `1 · Bruno reads: «${await toast(B)}»`);
  await shot(B, "1-B-deleted-1440-it");
  await B.setViewportSize({ width: 1180, height: 820 }); await sleep(300); await shot(B, "1-B-deleted-ipad-it");
  await B.locator("#toast .toast-action", { hasText: "Annulla" }).click();
  ok(await until(() => both("US2")) && await converge(), "1 · «Annulla»: US2 is back in both, the two graphs equal", { a: await log(A, 5), b: await log(B, 5) });
  ok(JSON.stringify(edgesOf(await G(A), "US2")) === JSON.stringify(edges0), "1 · with its three relations", edgesOf(await G(A), "US2"));
  ok([await G(A), await G(B)].every((g) => bare(nodeIn(g, "US2").data?.created_by) === ID), "1 · still Anna's, in both", nodeIn(await G(A), "US2")?.data);
  ok(JSON.stringify(await posOf(B, "US2")) === JSON.stringify(pos0), "1 · where it was", [pos0, await posOf(B, "US2")]);
  const l1 = await log(B, 8);
  ok(l1.some((x) => /Rimesso: US2/.test(x)) && !l1.some((x) => /tomba|non può ancora/.test(x)), "1 · Bruno's Log: «Rimesso: US2»", l1);
  await sleep(500); await shot(A, "1-A-back-1440-en"); await shot(B, "1-B-back-ipad-it");

  console.log("· 2 · Ctrl+Z, Ctrl+Y, Ctrl+Z");
  await remove(B, "US2"); ok(await until(() => neither("US2")), "2 · deleted again");
  await B.evaluate(() => window.__EM_DRAG__.undo());
  ok(await until(() => both("US2")) && await converge(), "2 · undone");
  await B.evaluate(() => window.__EM_DRAG__.redo());
  ok(await until(() => neither("US2")) && await converge(), "2 · redone: gone in both");
  await B.evaluate(() => window.__EM_DRAG__.undo());
  ok(await until(() => both("US2")) && await converge() && edgesOf(await G(A), "US2").length === 3, "2 · undone again, with its relations", edgesOf(await G(A), "US2"));
  ok([await G(A), await G(B)].every((g) => bare(nodeIn(g, "US2").data?.created_by) === ID), "2 · still Anna's");

  console.log("· 3 · Anna puts it back first");
  await A.evaluate(() => window.__EM_DRAG__.pt130SetData("US2", { note: "anna" }));
  await until(async () => nodeIn(await G(B), "US2")?.data?.note === "anna");
  await remove(B, "US2");
  ok(await until(async () => /Put it back/.test(await toast(A))), "3 · Anna, who had just worked on it, is told");
  await A.locator("#toast .toast-action", { hasText: "Put it back" }).click();
  ok(await until(() => both("US2")) && await converge(), "3 · Anna puts it back: in both");
  await A.evaluate(() => window.__EM_DRAG__.pt130SetData("US2", { note: "anna, after" }));
  await until(async () => nodeIn(await G(B), "US2")?.data?.note === "anna, after");
  const sig3 = sig(await G(B));
  await B.evaluate(() => window.__EM_DRAG__.undo()); await sleep(1200);
  const said3 = await toast(B);
  ok(/US2 è già tornato, rimesso da Anna Prima/.test(said3), `3 · Bruno's undo says: «${said3}»`, await log(B, 5));
  ok(sig(await G(B)) === sig3 && [await G(A), await G(B)].every((g) => nodeIn(g, "US2").data?.note === "anna, after") && await converge(), "3 · and nothing of Anna's is touched");
  await shot(B, "3-B-already-back-ipad-it");

  console.log("· 4 · Anna writes while Bruno deletes");
  await A.evaluate(() => window.__EM_DRAG__.pt130SetData("US3", { note: "before" }));
  await until(async () => nodeIn(await G(B), "US3")?.data?.note === "before");
  // both hands at once: Anna's words leave before Bruno's deletion reaches her page
  await Promise.all([A.evaluate(() => window.__EM_DRAG__.pt130SetData("US3", { note: "Anna's words" })),
    B.evaluate(() => { window.__EM_DRAG__.pt138.removeNow("US3"); })]);
  await sleep(2000);
  await B.evaluate(() => window.__EM_DRAG__.undo());
  ok(await until(async () => await both("US3") && [await G(A), await G(B)].every((g) => nodeIn(g, "US3")?.data?.note === "Anna's words")) && await converge(),
    "4 · US3 is back in both with Anna's words", { a: nodeIn(await G(A), "US3")?.data?.note, b: nodeIn(await G(B), "US3")?.data?.note, log: await log(B, 5) });

  console.log("· 5 · two at once; an end that is gone");
  await B.evaluate(() => window.__EM_DRAG__.pt138.removeMany(["US1", "US2"]));
  ok(await until(async () => await neither("US1") && await neither("US2")), "5 · US1 and US2 deleted in one gesture");
  await A.evaluate(() => window.__EM_DRAG__.pt138.removeNow("US3"));
  ok(await until(() => neither("US3")), "5 · Anna deletes US3 meanwhile");
  await B.evaluate(() => window.__EM_DRAG__.undo());
  ok(await until(async () => await both("US1") && await both("US2")) && await converge(), "5 · one undo: both back, the graphs equal");
  const g5 = await G(A);
  ok(edgesOf(g5, "US1").includes("US1|cuts|US2") && !g5.edges.some((e) => e.source === "US3" || e.target === "US3") && await neither("US3"),
    "5 · the relation between them is back; the one towards US3, gone by Anna's hand, is not", edgesOf(g5, "US2"));

  console.log("· 6 · who enters afterwards reads the server's copy");
  await A.close();
  ok(await enter("A", "en"), "6 · Anna enters again");
  const g6 = await G(pages.A);
  ok(sig(g6) === sig(await G(B)) && ["US1", "US2"].every((id) => bare(nodeIn(g6, id)?.data?.created_by) === ID), "6 · the same graph, the units Anna's in the server's copy too", nodeIn(g6, "US2")?.data);
  ok(!errors.A.length && !errors.B.length, "no page error in either page", errors);
} catch (e) { ok(false, "the check went to its end", String(e?.stack ?? e).slice(0, 700)); }
finally { await stopAll(); }
console.log(`check-pt138-undo: ${checks} checks, ${failures.length} FAILED`);
if (failures.length) { for (const f of failures) console.log(`  ✗ ${f}`); process.exit(1); }
process.exit(0);
