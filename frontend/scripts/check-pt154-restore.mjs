// MICRO-PT154 (E.D., 29 Dec 2026) · «Restore» on the card of a trace reaches everybody. Two pages, two RECOGNISED
// people, this check's own stratigraph-server (the bench of check-pt138-undo: a realm born here, no real credential,
// a room of its own that goes at the end). Measured that day: Bruno's «Restore» sent `update_field name` alone, and
// Anna, whose page no longer had the unit, never saw it again.
//   1 · Anna deletes a linked unit Bruno has just written on; Bruno's «Restore»: unit, words, relations and place in
//       both pages, still Anna's; one step of Undo, and Redo;
//   2 · the same from «Put it back» of the notice: the unit stays Anna's, in the server's copy too;
//   3 · Anna undoes and Bruno restores at the same moment: one unit, its relations once;
//   4 · a relation whose other end is gone is said, not invented;
//   5 · a field written on a trace (an older EMStudio's «Restore» is that) brings it back to who deleted it;
//   6 · a trace kept on purpose («remove leaving its trace»): restored in both, its relations untouched;
//   7 · both leave and enter again: the server's copy says the same.
// Screenshots: .claude/wip/reports/pt154/*.png
//
//   npm run build && node scripts/check-pt154-restore.mjs
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt154");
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
  return { header: { format: "em.json", version: "1.0" }, graph: { graph_id: "pt154u", name: "PT154 · two people", nodes, edges } };
}
// ── the realm of this check: a key, its JWKS, a token each ───────────────────
const { generateKeyPairSync, createSign } = await import("node:crypto");
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const realm = createServer((_q, res) => { res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "pt154", use: "sig", alg: "RS256" }] })); });
await new Promise((r) => realm.listen(0, "127.0.0.1", r));
const ISS = `http://127.0.0.1:${realm.address().port}/realms/pt154`;
const b64 = (x) => Buffer.from(x).toString("base64url");
const tokenOf = (p) => {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "pt154" }))}.${b64(JSON.stringify({ iss: ISS, aud: "em-check", sub: `sub-${p.orcid}`, iat: now, exp: now + 1800,
    orcid: p.orcid, name: `${p.name} ${p.surname}`, given_name: p.name, family_name: p.surname, em_auth: "orcid" }))}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey).toString("base64url")}`;
};

const RD = fs.mkdtempSync(path.join(os.tmpdir(), "pt154-undo-"));
const SP = await freePort();
const env = { HOME: process.env.HOME, PATH: "/usr/bin:/bin", OIDC_ISSUER: ISS, OIDC_JWKS_URI: `${ISS}/certs`, OIDC_AUDIENCE: "em-check", EM_CREATE_POLICY: "anyone",
  EM_SNAPSHOT_DIR: `${RD}/snap`, EM_ROOM_DIR: `${RD}/rooms`, EM_DATA_DIR: `${RD}/data`,
  EM_SCORTA_LOOP: "0", EM_SCORTA_AUTO: "0", EM_ROOM_SWEEP: "0", EM_PROBLEMS: "0", EM_STORE_CHECK: "0",
  EM_TRASH_SWEEP: "0", EM_SYNC_AUTO_LOOP: "0", PYTHONDONTWRITEBYTECODE: "1" };
const srv = spawn(SPY, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(SP)], { cwd: SRV, env, stdio: ["ignore", "ignore", "pipe"] });
let srvErr = "";
srv.stderr.on("data", (x) => { srvErr = (srvErr + String(x)).slice(-6000); });
const NODE = `http://127.0.0.1:${SP}`, ROOM = `pt154-test-${Date.now().toString(36)}`;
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
  const src = path.join(work, "pt154.em.json"); fs.writeFileSync(src, JSON.stringify(fixture()));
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
      if (sessionStorage.getItem("pt154")) return;
      localStorage.clear(); localStorage.setItem("emstudio.locale", l);
      localStorage.setItem("emstudio.identities", JSON.stringify({ current: orcid, known: [{ orcid, name, surname, verified: false }] }));
      sessionStorage.setItem("pt154", "1");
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
  const shot = (page, n) => page.screenshot({ path: path.join(SHOTS, `${n}.png`) });
  const ID = PEOPLE.A.orcid, bare = (x) => String(x ?? "").replace("https://orcid.org/", "");

  const nodeIn = (g, id) => g.nodes.find((n) => n.id === id);
  const edgesOf = (g, id) => g.edges.filter((e) => e.source === id || e.target === id).map((e) => `${e.source}|${e.edge_type}|${e.target}`).sort();
  const both = async (id) => !!nodeIn(await G(A), id) && !!nodeIn(await G(B), id);
  const neither = async (id) => !nodeIn(await G(A), id) && !nodeIn(await G(B), id);
  const posOf = (page, id) => page.evaluate((x) => window.__EM_DRAG__.pt138.pos(x), id);
  await until(async () => (await both("US2")) && await converge());
  const anna = (g, id) => bare(nodeIn(g, id)?.data?.created_by) === ID;
  const words = (g, id) => nodeIn(g, id)?.description;
  const write = (page, id, text) => page.evaluate(([x, v]) => window.__EM_DRAG__.pt154.describe(x, v), [id, text]);
  const removeNow = (page, id) => page.evaluate((x) => { window.__EM_DRAG__.pt138.removeNow(x); }, id);
  /** the card of a trace, and its button: the person's own gesture */
  const restore = async (page, id) => {
    await page.evaluate((x) => window.__EM_DRAG__.select(x), id);
    const b = page.locator(`[data-trace="${id}"] [data-action="restore"]`).first();
    await b.waitFor({ timeout: 10000 }); await b.click();
  };
  const edges0 = edgesOf(await G(B), "US2");
  ok(edges0.length === 3, `US2 has its three relations (${edges0.join(", ")})`);
  const same = (g, id, want) => JSON.stringify(edgesOf(g, id)) === JSON.stringify(want);
  const whole = async (id, want) => { const g = [await G(A), await G(B)]; return g.every((x) => nodeIn(x, id) && same(x, id, want)); };
  const state = async (id) => ({ a: [!!nodeIn(await G(A), id), edgesOf(await G(A), id)], b: [!!nodeIn(await G(B), id), edgesOf(await G(B), id)], logA: await log(A, 4), logB: await log(B, 4) });

  console.log("· 1 · Anna deletes US2, Bruno presses «Ripristina» on its card");
  const posA = await posOf(A, "US2");
  await B.evaluate(() => window.__EM_DRAG__.select("US2"));
  await write(B, "US2", "scritto da B");
  ok(await until(async () => words(await G(A), "US2") === "scritto da B"), "1 · Bruno's words are in Anna's page");
  await removeNow(A, "US2");
  ok(await until(() => neither("US2")), "1 · deleted: gone in both");
  await B.waitForSelector('[data-trace="US2"]', { timeout: 10000 }).catch(() => null);
  await shot(B, "1-B-trace-it");
  const depth = await B.evaluate(() => window.__EM_DRAG__.pt154.depth());
  await restore(B, "US2");
  ok(await until(() => whole("US2", edges0)) && await converge(), "1 · US2 is back in both with its three relations, the two graphs equal", await state("US2"));
  ok([await G(A), await G(B)].every((g) => words(g, "US2") === "scritto da B"), "1 · with Bruno's words", [words(await G(A), "US2"), words(await G(B), "US2")]);
  ok(anna(await G(A), "US2") && anna(await G(B), "US2"), "1 · still Anna's, in both", { a: nodeIn(await G(A), "US2")?.data, b: nodeIn(await G(B), "US2")?.data });
  ok(JSON.stringify(await posOf(A, "US2")) === JSON.stringify(posA), "1 · in Anna's page, where it was", [posA, await posOf(A, "US2")]);
  const bornE = (g) => g.edges.filter((e) => e.source === "US2" || e.target === "US2").map((e) => `${e.id}|${e.attributes?.created_at}|${bare(e.attributes?.created_by)}`).sort();
  ok(JSON.stringify(bornE(await G(A))) === JSON.stringify(bornE(await G(B))), "1 · the relations carry the same birth in both", [bornE(await G(A)), bornE(await G(B))]);
  await sleep(500); await shot(A, "1-A-back-en"); await shot(B, "1-B-back-it");
  ok(await B.evaluate(() => window.__EM_DRAG__.pt154.depth()) === depth + 1, "1 · one step of Undo");
  await B.evaluate(() => window.__EM_DRAG__.undo());
  ok(await until(() => neither("US2")) && await converge(), "1 · Undo: gone again in both", await state("US2"));
  await B.evaluate(() => window.__EM_DRAG__.redo());
  ok(await until(() => whole("US2", edges0)) && await converge(), "1 · Redo: back in both, whole", await state("US2"));
  ok(anna(await G(A), "US2") && anna(await G(B), "US2") && words(await G(A), "US2") === "scritto da B", "1 · still Anna's, still with the words");

  console.log("· 2 · «Rimetti» of the notice, on a unit of somebody else");
  await write(B, "US2", "scritto da B, 2");
  await until(async () => words(await G(A), "US2") === "scritto da B, 2");
  await removeNow(A, "US2");
  ok(await until(async () => /Rimetti/.test(await toast(B)), 10000), `2 · Bruno reads: «${await toast(B)}»`);
  await B.locator("#toast .toast-action", { hasText: "Rimetti" }).click();
  ok(await until(() => whole("US2", edges0)) && await converge(), "2 · back in both, whole", await state("US2"));
  ok(anna(await G(A), "US2") && anna(await G(B), "US2"), "2 · still Anna's: putting back is not making", { a: nodeIn(await G(A), "US2")?.data, b: nodeIn(await G(B), "US2")?.data });

  console.log("· 3 · both at the same moment");
  await removeNow(A, "US2");
  await until(() => neither("US2"));
  await B.evaluate(() => window.__EM_DRAG__.select("US2"));
  await B.waitForSelector('[data-trace="US2"] [data-action="restore"]', { timeout: 10000 });
  // the button is there already: the two hands act before either hears of the other
  await Promise.all([B.evaluate(() => { document.querySelector('[data-trace="US2"] [data-action="restore"]').click(); }), A.evaluate(() => window.__EM_DRAG__.undo())]);
  ok(await until(() => whole("US2", edges0)) && await converge(), "3 · back once in both, its relations once", await state("US2"));
  ok([await G(A), await G(B)].every((g) => g.nodes.filter((n) => n.id === "US2").length === 1 && new Set(g.edges.map((e) => e.id)).size === g.edges.length), "3 · no double");
  ok(anna(await G(A), "US2") && anna(await G(B), "US2"), "3 · still Anna's");

  console.log("· 4 · an end that is gone");
  await A.evaluate(() => window.__EM_DRAG__.pt138.removeMany(["US2", "US3"]));
  ok(await until(async () => await neither("US2") && await neither("US3")), "4 · Anna deletes US2 and US3 in one gesture");
  const toUS3 = edges0.filter((x) => x.includes("US3"));
  await restore(B, "US2");
  const said4 = await toast(B);
  await shot(B, "4-B-an-end-gone-it");
  ok(await until(() => whole("US2", edges0.filter((x) => !x.includes("US3")))) && await converge() && await neither("US3"), "4 · US2 is back without the relation to US3", await state("US2"));
  ok(toUS3.length === 1 && /ripristinato · Non torna, perché l'altro capo non c'è più: US2 → US3/.test(said4), `4 · and Bruno reads it: «${said4}»`);
  await restore(B, "US3");
  ok(await until(() => whole("US2", edges0)) && await converge(), "4 · US3 restored too: the relation between them comes with it", await state("US2"));

  console.log("· 5 · a field written on the trace");
  await removeNow(A, "US2"); await until(() => neither("US2"));
  await write(B, "US2", "written after the deletion");
  ok(await until(async () => [await G(A), await G(B)].every((g) => words(g, "US2") === "written after the deletion")) && await converge(), "5 · who writes on a trace brings it back, to who deleted it too", await state("US2"));
  ok(anna(await G(A), "US2") && JSON.stringify(await posOf(A, "US2")) === JSON.stringify(posA), "5 · Anna's, and where it was", [nodeIn(await G(A), "US2")?.data, await posOf(A, "US2")]);

  console.log("· 6 · a trace kept on purpose");
  await sleep(500);   // a second gesture, as a hand makes it: US1 did not go with US2
  const edges1 = edgesOf(await G(B), "US1");
  await A.evaluate(() => window.__EM_DRAG__.pt154.keepTrace("US1"));
  ok(await until(async () => !nodeIn(await G(A), "US1") && !nodeIn(await G(B), "US1")), "6 · US1 is a trace in both");
  await restore(B, "US1");
  ok(await until(() => whole("US1", edges1)) && await converge(), "6 · restored in both, the relations as they were", await state("US1"));

  console.log("· 7 · out and in again");
  await removeNow(A, "US3"); await until(() => neither("US3"));
  await restore(B, "US3"); await until(() => both("US3")); await converge(); await sleep(800);
  const last = sig(await G(B));
  await A.close(); await B.close();
  ok((await Promise.all([enter("A", "en"), enter("B", "it")])).every(Boolean), "7 · both enter again");
  const g7 = [await G(pages.A), await G(pages.B)];
  ok(g7.every((g) => sig(g) === last), "7 · the same graph as before leaving");
  ok(g7.every((g) => ["US1", "US2", "US3"].every((id) => anna(g, id)) && words(g, "US2") === "written after the deletion"), "7 · the units Anna's, the words Bruno's, in the server's copy", g7.map((g) => nodeIn(g, "US2")));
  await shot(pages.A, "7-A-in-again-en");
  ok(!errors.A.length && !errors.B.length, "no page error in either page", errors);
} catch (e) { ok(false, "the check went to its end", String(e?.stack ?? e).slice(0, 700)); }
finally { await stopAll(); }
console.log(`check-pt154-restore: ${checks} checks, ${failures.length} FAILED`);
if (failures.length) { for (const f of failures) console.log(`  ✗ ${f}`); process.exit(1); }
process.exit(0);
