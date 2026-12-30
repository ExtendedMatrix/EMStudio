// MICRO-PT156 (E.D., 29 Dec 2026) · the access renews by itself, and when it cannot, it is said. Two pages, two people,
// this check's own stratigraph-server and realm (tokens of 24 seconds; `--real`: of 15 minutes, 20 minutes still).
// Measured that day: log-in at 17:22:13, first edit after 17:37 refused; the bar said «no network», «Me» «logged in».
//   1 · still in the room longer than the access lasts: the next unit arrives, nothing asked, nothing reloaded;
//   2 · two tabs and twelve requests: one renewal at a time, never a spent one (the realm rotates them);
//   3 · the network goes and comes back after the end: unit and move arrive, once;   4 · the realm out of order;
//   5 · a computer that slept; a clock ten minutes behind, ahead, set back while working (4401);
//   6 · the renewal refused: «access expired · log in again» in the bar and in «Me», what waits leaves at the re-entry;
//   7 · somebody else logs in: the work does not become theirs; the browser refuses the small window.
// Screenshots: .claude/wip/reports/pt156/*.png
//
// The parts do not depend on each other: each has its own server, realm and room, and they run together.
//
//   npm run build && node scripts/check-pt156-access.mjs [--part=3] [--real]
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt156");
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


const PARTS = ["1", "2", "3", "4", "5a", "5b", "5c", "5d", "6", "7a", "7b"];
const LONG = process.argv.includes("--real") || process.env.PT156_REAL === "1";   // 15-minute tokens, 20 minutes still
const PART = LONG ? "1" : process.argv.find((a) => a.startsWith("--part="))?.slice(7);
if (!PART) {
  // six at a time: each is a browser and a server
  const queue = [...PARTS], out = {};
  let red = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let k = queue.shift(); k; k = queue.shift()) {
      const c = spawn(process.execPath, [new URL(import.meta.url).pathname, `--part=${k}`], { env: { ...process.env, EM_DIST: path.dirname(DIST) } });
      let text = "";
      for (const o of [c.stdout, c.stderr]) o.on("data", (d) => { text += d; });
      const code = await new Promise((r) => c.on("close", r));
      out[k] = text.split("\n").filter((l) => /^(·|  [✓✗])/.test(l)).join("\n") || text.slice(-1500);
      if (code !== 0) red++;
    }
  }));
  const all = PARTS.map((k) => out[k]).join("\n");
  console.log(all);
  console.log(`check-pt156-access: ${(all.match(/^  [✓✗]/gm) ?? []).length} checks in ${PARTS.length} parts, ${red} part(s) RED`);
  process.exit(red ? 1 : 0);
}
const html = fs.readFileSync(DIST);
const web = createServer((_q, res) => { res.writeHead(200, { "Content-Type": "text/html" }); res.end(html); });
await new Promise((r) => web.listen(0, "127.0.0.1", r));
const APP = `http://127.0.0.1:${web.address().port}/`;
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const PEOPLE = { A: { orcid: "0000-0002-1361-0014", name: "Anna", surname: "Prima" }, B: { orcid: "0000-0003-4477-2013", name: "Bruno", surname: "Secondo" } };

// ── the realm of this check: it logs in, renews (each refresh token once, the last of its log-in
//    only), refuses, is out of order, as told ─────────────────────────────────
const { generateKeyPairSync, createSign, randomUUID } = await import("node:crypto");
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const b64 = (x) => Buffer.from(x).toString("base64url");
const R = { life: LONG ? 900 : 18, mode: "ok", as: null, renewals: [], at: {}, most: 0, logins: 0, refused: 0, codes: new Map(), last: new Map(), sids: new Map() };
let ISS = "";
const tokenOf = (who, sid = "check", life = R.life) => {
  const p = PEOPLE[who], now = Math.floor(Date.now() / 1000);
  const body = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "pt156" }))}.${b64(JSON.stringify({ iss: ISS, aud: "em-check", sub: `sub-${p.orcid}`, sid, iat: now, exp: now + life, jti: randomUUID(),
    orcid: p.orcid, name: `${p.name} ${p.surname}`, given_name: p.name, family_name: p.surname, em_auth: "orcid" }))}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey).toString("base64url")}`;
};
const give = (who, sid) => { const refresh = randomUUID(); R.last.set(sid, refresh); R.codes.set(refresh, { who, sid });
  return { access_token: tokenOf(who, sid), refresh_token: refresh, expires_in: R.life, token_type: "Bearer" }; };
const realm = createServer((q, res) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
  const json = (code, o) => { res.writeHead(code, { ...cors, "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
  const u = new URL(q.url, "http://x");
  if (u.pathname.endsWith("/certs")) return json(200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid: "pt156", use: "sig", alg: "RS256" }] });
  if (u.pathname.endsWith("/auth")) {
    const who = R.as ?? (q.headers.cookie ?? "").match(/who=(\w)/)?.[1] ?? "A";
    const code = randomUUID(), sid = `${who}-sid`;
    R.codes.set(code, { who, sid }); R.logins++;
    const back = new URL(u.searchParams.get("redirect_uri"));
    back.searchParams.set("code", code); back.searchParams.set("state", u.searchParams.get("state"));
    res.writeHead(302, { Location: back.toString() }); return res.end();
  }
  if (u.pathname.endsWith("/token")) {
    if (q.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
    let raw = "";
    q.on("data", (x) => { raw += x; });
    q.on("end", async () => {
      const f = new URLSearchParams(raw);
      if (f.get("grant_type") === "authorization_code") { const c = R.codes.get(f.get("code")); R.codes.delete(f.get("code")); return c ? json(200, give(c.who, c.sid)) : json(400, { error: "invalid_grant" }); }
      const by = R.codes.get(f.get("refresh_token"))?.sid ?? "?";
      R.at[by] = (R.at[by] ?? 0) + 1; R.most = Math.max(R.most, R.at[by]);
      await sleep(120);
      R.at[by]--;
      if (R.mode === "down") return json(503, { error: "temporarily_unavailable" });
      const t = f.get("refresh_token"), c = R.codes.get(t);
      if (R.mode === "refuse" || !c || R.last.get(c.sid) !== t) { R.refused++; return json(400, { error: "invalid_grant", error_description: "Token is not active" }); }
      R.renewals.push({ who: c.who, at: Date.now() });
      json(200, give(c.who, c.sid));
    });
    return;
  }
  json(404, {});
});
await new Promise((r) => realm.listen(0, "127.0.0.1", r));
ISS = `http://127.0.0.1:${realm.address().port}/realms/pt156`;

const RD = fs.mkdtempSync(path.join(os.tmpdir(), "pt156-"));
const SP = await freePort();
const env = { HOME: process.env.HOME, PATH: "/usr/bin:/bin", OIDC_ISSUER: ISS, OIDC_JWKS_URI: `${ISS}/certs`, OIDC_AUDIENCE: "em-check", EM_CREATE_POLICY: "anyone",
  EM_SNAPSHOT_DIR: `${RD}/snap`, EM_ROOM_DIR: `${RD}/rooms`, EM_DATA_DIR: `${RD}/data`,
  EM_SCORTA_LOOP: "0", EM_SCORTA_AUTO: "0", EM_ROOM_SWEEP: "0", EM_PROBLEMS: "0", EM_STORE_CHECK: "0",
  EM_TRASH_SWEEP: "0", EM_SYNC_AUTO_LOOP: "0", PYTHONDONTWRITEBYTECODE: "1" };
const srv = spawn(SPY, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(SP)], { cwd: SRV, env, stdio: ["ignore", "ignore", "pipe"] });
let srvErr = "";
srv.stderr.on("data", (x) => { srvErr = (srvErr + String(x)).slice(-6000); });
const NODE = `http://127.0.0.1:${SP}`, STAMP = Date.now().toString(36);
// each person on a wire the check can cut (closed) or freeze (open, and nothing passes: a computer that slept)
const wires = {};
for (const who of ["A", "B"]) {
  const pairs = new Set(), w = { up: true };
  const srvW = net.createServer((c) => {
    if (!w.up) { c.destroy(); return; }
    const u = net.connect(SP, "127.0.0.1"), pair = { c, u, frozen: false };
    pairs.add(pair);
    c.on("data", (d) => { if (!pair.frozen) u.write(d); }); u.on("data", (d) => { if (!pair.frozen) c.write(d); });
    for (const s of [c, u]) { s.on("error", () => {}); s.on("close", () => { if (pair.frozen) return; pairs.delete(pair); c.destroy(); u.destroy(); }); }
  });
  await new Promise((r) => srvW.listen(0, "127.0.0.1", r));
  const kill = () => { for (const p of pairs) { p.frozen = false; p.c.destroy(); p.u.destroy(); } };
  wires[who] = { url: `http://127.0.0.1:${srvW.address().port}`, cut: () => { w.up = false; kill(); }, mend: () => { w.up = true; },
    freeze: () => { for (const p of pairs) p.frozen = true; }, close: () => { w.up = false; kill(); srvW.close(); } };
}
let browser = null;
const stopAll = async () => {
  try { await browser?.close(); } catch { /* */ }
  try { process.kill(srv.pid, "SIGTERM"); } catch { /* gone */ }
  await sleep(600);
  try { process.kill(srv.pid, 0); process.kill(srv.pid, "SIGKILL"); } catch { /* stopped */ }
  for (const w of Object.values(wires)) w.close();
  web.close(); realm.close(); realm.closeAllConnections?.();
  fs.rmSync(RD, { recursive: true, force: true });
};
try {
  let on = false;
  for (let i = 0; i < 160 && !on; i++) { try { on = (await fetch(`${NODE}/v1/health`)).ok; } catch { await sleep(250); } }
  if (!on) { console.log(srvErr); throw new Error("the check's server did not start"); }
  const api = (who, p, o = {}) => fetch(`${NODE}${p}`, { ...o, headers: { Authorization: `Bearer ${tokenOf(who, "check", 60)}`, "Content-Type": "application/json" } });
  const room = async (name) => {
    const id = `pt156-${name}-${STAMP}`;
    const r = await api("A", "/v1/rooms", { method: "POST", body: JSON.stringify({ room_id: id, title: id }) });
    if (!r.ok) throw new Error(`the room ${name} was not made: ${r.status} ${await r.text()}`);
    let gr = await api("A", `/v1/rooms/${id}/members`, { method: "POST", body: JSON.stringify({ orcid: PEOPLE.B.orcid, role: "editor" }) });
    if (!gr.ok) gr = await api("A", `/v1/rooms/${id}/members/${PEOPLE.B.orcid}`, { method: "PUT", body: JSON.stringify({ role: "editor" }) });
    if (!gr.ok) throw new Error(`Bruno is not in ${name}: ${gr.status}`);
    return id;
  };
  const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
  browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  let lines = 0;   // the sockets, numbered
  const pages = {}, frames = {}, errors = [], leaks = [];
  /** into a room by its link, logging in at the realm as a browser does. `o.beside`: another tab of that page's browser; `o.skew`: its clock, ms */
  const enter = async (key, who, lang, id, o = {}) => {
    if (!o.beside) await pages[key]?.context().close();
    const ctx = o.beside ? pages[o.beside].context() : await browser.newContext({ viewport: { width: 1440, height: 900 } });
    if (!o.beside) await ctx.addCookies([{ name: "who", value: who, url: ISS }]);
    const page = await ctx.newPage();
    pages[key] = page; frames[key] = [];
    page.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(String(e))) errors.push(`${key}: ${String(e).slice(0, 300)}`); });
    // (the browser itself writes the address of a socket that failed, `?token=` and all: the report's point 5)
    page.on("console", (m) => { if (/eyJ[A-Za-z0-9_-]{20,}/.test(m.text()) && !/^WebSocket connection to/.test(m.text())) leaks.push(m.text().slice(0, 80)); });
    page.on("websocket", (ws) => {
      frames[key].push({ dir: "new", type: "socket", at: Date.now() });
      const line = ++lines;
      const keep = (dir) => (f) => { try { const m = JSON.parse(String(f.payload)); frames[key].push({ line, dir, type: m.type, body: m.payload ?? m, at: Date.now() }); } catch { /* */ } };
      ws.on("framesent", keep("out")); ws.on("framereceived", keep("in"));
    });
    await page.route(/:(8765)\//, (r) => r.abort());
    const p = PEOPLE[who];
    await page.addInitScript(([orcid, name, surname, l, skew]) => {
      const D = Date; window.__skew = skew;
      window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + window.__skew); } static now() { return D.now() + window.__skew; } };
      if (sessionStorage.getItem("pt156")) return;
      localStorage.setItem("emstudio.locale", l);
      localStorage.setItem("emstudio.identities", JSON.stringify({ current: orcid, known: [{ orcid, name, surname, verified: false }] }));
      sessionStorage.setItem("pt156", "1");
    }, [p.orcid, p.name, p.surname, lang, o.skew ?? 0]);
    await page.goto(`${APP}?server=${encodeURIComponent(wires[who].url)}&room=${encodeURIComponent(id)}`);
    // nobody is logged in here: the page asks, and the realm lets in who the cookie says
    await page.locator('[data-act="enter-password"]').first().click({ timeout: 30000 });
    await inside(key);
    await page.evaluate(() => { window.__same = true; });
  };
  const inside = async (key) => {
    const inn = await pages[key].waitForFunction(() => { const D = window.__EM_DRAG__, r = D?.pt136?.room(); return r && r.connected && D.pt155.layout() !== null && D.pt155.settled(); }, null, { timeout: 60000 }).then(() => true, () => false);
    if (!inn) throw new Error(`${key} did not enter: ${JSON.stringify(await pages[key].evaluate(() => window.__EM_DRAG__?.logTail(14)))}`);
    await sleep(500);
  };
  const until = async (f, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await sleep(150); } return false; };
  const ev = (k, f, a) => pages[k].evaluate(f, a);
  const add = (k, x, y) => ev(k, ([a, b]) => window.__EM_DRAG__.pt155.add("US", a, b), [x, y]);
  const drawn = (k) => ev(k, () => window.__EM_DRAG__.pt155.drawn());
  const has = async (k, id) => (await drawn(k)).nodes.some((n) => n.id === id);
  const at = async (k, id) => { const n = (await drawn(k)).nodes.find((x) => x.id === id); return n && [Math.round(n.x), Math.round(n.y)].join(","); };
  const access = (k) => ev(k, () => window.__EM_DRAG__.access());
  const line = (k) => ev(k, () => window.__EM_DRAG__.statusLine());
  const waiting = (k) => ev(k, () => window.__EM_DRAG__.pt156.waiting());
  const connected = (k) => ev(k, () => window.__EM_DRAG__.pt136.room().connected);
  const log = (k, n = 10) => ev(k, (m) => window.__EM_DRAG__.logTail(m), n);
  const count = (k, dir, type, since = 0) => frames[k].filter((f) => f.dir === dir && f.type === type && f.at >= since).length;
  /** how many times a unit was created in the room, and by whom, as `k` heard it. While `k` itself
   *  renews its access it has TWO sockets open (`sync.handover`), and the relay says each operation
   *  on both: one creation heard twice (red now and then, MICRO-PT153). So the sockets are counted
   *  one by one, and the fullest one speaks: a creation SENT twice is twice on the same socket. */
  const births = (k, id) => {
    const by = new Map();
    for (const f of frames[k]) if (f.dir === "in" && f.type === "op" && f.body.op === "add_node" && f.body.id === id) by.set(f.line, [...(by.get(f.line) ?? []), f.body.author]);
    return [...by.values()].sort((a, b) => b.length - a.length)[0] ?? [];
  };
  const once = (k, id) => { const b = births(k, id); return b.length === 1 && String(b[0]).includes(PEOPLE.A.orcid); };
  const shot = (k, n) => pages[k].screenshot({ path: path.join(SHOTS, `${n}.png`) });
  const jump = (k, ms) => ev(k, (m) => { window.__skew += m; }, ms);
  const wake = (k) => ev(k, () => { document.dispatchEvent(new Event("visibilitychange")); });
  const drag = async (k, id, dx) => {
    const area = await ev(k, () => { const r = [...document.querySelectorAll("canvas")].map((c) => c.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return { x: r.right - 60, y: r.bottom - 60 }; });
    await pages[k].mouse.click(area.x, area.y);   // the hand in the drawing's window
    await ev(k, (x) => { window.__EM_DRAG__.select(x); window.__EM_DRAG__.pt155.center(x); }, id);
    await sleep(500);
    const p = await ev(k, (x) => window.__EM_DRAG__.pt155.screen(x), id);
    if (!p) throw new Error(`${id} is not on the screen of ${k}: ${JSON.stringify([await drawn(k), await log(k, 12)])}`);
    await pages[k].mouse.move(p.x, p.y); await pages[k].mouse.down();
    await pages[k].mouse.move(p.x + dx / 2, p.y, { steps: 4 }); await pages[k].mouse.move(p.x + dx, p.y, { steps: 4 }); await pages[k].mouse.up();
  };

  const it = ["6", "7a"].includes(PART) ? "it" : "en";
  const r1 = await room(`p${PART}`);
  await Promise.all([enter("A", "A", it, r1), enter("B", "B", "it", r1)]);
  const first = await add("A", 200, 200), us = await add("A", 420, 420);
  await until(async () => await has("B", first) && await has("B", us));
  let t0 = Date.now();
  const logins = R.logins;
  if (PART === "1") {
  console.log(`· 1 · still in the room, longer than the access lasts (${R.life} s)`);
  await sleep(LONG ? 20 * 60000 : R.life * 2500);
  const life = await access("A");
  ok(!life.expired && life.secondsLeft > 0, "1 · the access is good, nobody did anything", life);
  const next = await add("A", 420, 200);
  ok(await until(() => has("B", next)), "1 · a unit made now reaches Bruno", await log("A"));
  ok(await until(async () => await waiting("A") === 0) && once("B", next), "1 · once, Anna's", births("B", next));
  const copies = await ev("B", (x) => JSON.parse(window.__EM_DRAG__.graphJson()).nodes.filter((n) => n.id === x).length, next);
  ok(copies === 1, "1 · …and one in Bruno's document, also when it was heard on two sockets", copies);
  ok(R.renewals.some((x) => x.who === "A" && x.at > t0) && count("A", "new", "socket", t0) >= 1, "1 · renewed, and the room went over to it", R.renewals.length);
  ok(await ev("A", () => window.__same) && R.logins === logins, "1 · no log-in asked", R.logins - logins);
  ok(await ev("A", () => window.__EM_DRAG__.canUndo()), "1 · the document was not replaced: what Anna did can still be undone");
  ok(!frames.B.some((f) => f.type === "presence" && f.at > t0 && !(f.body.members ?? []).some((m) => String(m.author).includes(PEOPLE.A.orcid))), "1 · for Bruno, Anna was always there");
  if (LONG) { console.log(`  twenty minutes: ${R.renewals.length} renewals`); }
  }
  if (PART === "2") {
  console.log("· 2 · one renewal at a time: two tabs, and requests that are not the room");
  await enter("A2", "A", "en", r1, { beside: "A" });
  R.most = 0; R.refused = 0; t0 = Date.now();
  await sleep(R.life * 1500);
  for (const k of ["A", "A2"]) await ev(k, () => { window.__skew += 23000; });
  const codes = (await Promise.all(["A", "A2"].map((k) => ev(k, ([u]) => Promise.all(Array.from({ length: 6 }, () => window.__EM_DRAG__.pt128NodeFetch(u))), [`${wires.A.url}/v1/whoami`])))).flat();
  for (const k of ["A", "A2"]) await ev(k, () => { window.__skew -= 23000; });
  ok(codes.every((c) => c === 200), "2 · twelve requests at the end of the access: all answered", codes);
  ok(R.most === 1 && R.refused === 0, "2 · never two renewals together, never a spent one", { most: R.most, refused: R.refused });
  ok(await connected("A") && await connected("A2") && !(await access("A")).expired && !(await access("A2")).expired, "2 · both tabs are in");
  await pages.A2.close();
  }
  if (PART === "3") {
  console.log("· 3 · the network goes and comes back, after the access has ended");
  const c3 = pages.A.context();
  wires.A.cut(); await c3.setOffline(true);
  ok(await until(async () => /no network/.test(await line("A"))), "3 · no network: said", await line("A"));
  const dark = await add("A", 640, 200);
  await drag("A", first, 120);
  const moved = await at("A", first);
  ok(await until(async () => await waiting("A") >= 2), "3 · the unit and the move wait", await waiting("A"));
  await sleep((R.life + 3) * 1000);
  await shot("A", "3-no-network-en");
  await c3.setOffline(false);
  ok(await until(async () => /does not answer/.test(await line("A"))), "3 · the network is back and the node is not: another sentence", await line("A"));
  wires.A.mend();
  ok(await until(async () => await connected("A") && await has("B", dark), 40000), "3 · back by itself, the unit arrives", await log("A"));
  ok(await until(async () => await waiting("A") === 0) && once("B", dark), "3 · once, Anna's", births("B", dark));
  ok(await until(async () => await at("B", first) === moved && await at("A", first) === moved), "3 · and the move", { moved, a: await at("A", first), b: await at("B", first) });
  }
  if (PART === "4") {
  console.log("· 4 · the realm is out of order: not an expired access");
  R.mode = "down"; wires.A.cut(); await sleep((R.life + 2) * 1000); wires.A.mend();
  await sleep(4000);
  ok(!/expired/.test(await line("A")), "4 · it is not said to have expired", await line("A"));
  R.mode = "ok";
  ok(await until(() => connected("A"), 45000), "4 · in again when the realm is back", await log("A"));
  }
  if (PART === "5a") {
  console.log("· 5 · a computer that slept");
  await sleep(1500);
  t0 = Date.now();
  wires.A.freeze(); await jump("A", 20 * 60000);
  const slept = await add("B", 200, 420);
  await wake("A");
  ok(await until(() => has("A", slept), 40000), "5 · awake: what happened meanwhile is here", await log("A"));
  const awake = await add("A", 420, 420);
  ok(await until(() => has("B", awake), 30000) && once("B", awake), "5 · and what is made now leaves", births("B", awake));
  }
  if (PART === "5b" || PART === "5d") {
  const [skew, word] = PART === "5b" ? [-600000, "ten minutes behind"] : [600000, "ten minutes ahead"];
  console.log(`· 5 · a clock ${word}`);
    await enter("A", "A", "en", r1, { skew });
    const n = R.renewals.length;
    await sleep(R.life * 1500);
    const u = await add("A", 640 + skew / 6000, 420);
    ok(await until(() => has("B", u)) && !(await access("A")).expired, `5 · a clock ${word}: it works`, await log("A"));
    ok(R.renewals.length - n <= 8, `5 · …and is not renewed at every step`, R.renewals.length - n);
  }
  if (PART === "5c") {
  console.log("· 5 · the clock set back while working");
  await jump("A", -3600000);   // set back while working: the page believes the access good, the node says no (4401)
  await sleep((R.life + 4) * 1000);
  const late = await add("A", 200, 640);
  ok(await until(() => has("B", late), 30000) && await until(async () => await waiting("A") === 0) && once("B", late), "5 · refused by the node: renewed, and sent once", { b: births("B", late), log: await log("A") });
  }
  if (PART === "6") {
  console.log("· 6 · the renewal is refused");
  R.mode = "refuse";
  ok(await until(async () => /accesso scaduto/.test(await line("A")), 45000), "6 · said by itself, before any edit", await line("A"));
  const w6 = await add("A", 420, 640);
  await drag("A", us, 90);
  const m6 = await at("A", us);
  ok(await until(async () => await waiting("A") >= 2 && /accesso scaduto · \d+ modifiche in attesa/.test(await line("A"))), "6 · «accesso scaduto», and how many wait", await line("A"));
  ok(!/senza rete/.test(await line("A")) && await pages.A.locator("#btn-reenter").textContent() === "rientra", "6 · not «senza rete»; the button is there");
  await pages.A.click("#mode-indicator"); await sleep(300);
  await pages.A.evaluate(() => { document.querySelector('[data-who-tab="me"]')?.click(); }); await sleep(300);
  const me = await ev("A", () => document.getElementById("who-menu")?.textContent ?? "");
  ok(/accesso scaduto/.test(me) && !/accesso come/.test(me), "6 · «Io» says the same", me.slice(0, 500));
  await shot("A", "6-expired-it");
  await pages.A.keyboard.press("Escape");
  await sleep(4000);
  ok(!(await has("B", w6)), "6 · nothing has left");
  R.mode = "ok";
  await pages.A.click("#btn-reenter");
  ok(await until(() => has("B", w6), 30000), "6 · «rientra»: the unit arrives", await log("A"));
  ok(await until(async () => await waiting("A") === 0) && once("B", w6), "6 · once, Anna's", births("B", w6));
  ok(await until(async () => await at("B", us) === m6), "6 · and the move", { m6, b: await at("B", us) });
  ok(await ev("A", () => window.__same === true) && await until(async () => pages.A.context().pages().length === 1), "6 · the page never left, the small window closed", pages.A.context().pages().length);
  ok(await pages.A.locator("#btn-reenter").count() === 0 && !/scaduto/.test(await line("A")), "6 · the bar is as before", await line("A"));
  await shot("A", "6-in-again-it");
  }
  if (PART === "7a") {
  console.log("· 7 · somebody else logs in");
  R.mode = "refuse";
  await until(async () => /scaduto/.test(await line("A")), 45000);
  const w7 = await add("A", 640, 640);
  R.mode = "ok"; R.as = "B";
  const file = pages.A.waitForEvent("download", { timeout: 30000 }).then((d) => d.suggestedFilename(), () => null);
  await pages.A.click("#btn-reenter");
  const kept = await file;
  ok(!!kept && await until(async () => String(await ev("A", () => window.__EM_DRAG__.pt156.author())).includes(PEOPLE.B.orcid)), "7 · Bruno came in on Anna's page: her work is set aside in a file", kept);
  await sleep(1500);
  ok(births("B", w7).length === 0 && await waiting("A") === 0, "7 · and did not become his", births("B", w7));
  }
  if (PART === "7b") {
  console.log("· 7 · the browser refuses the small window");
  R.mode = "refuse";
  await until(async () => /access expired/.test(await line("A")), 45000);
  await shot("A", "7-expired-en");
  const w8 = await add("A", 860, 640);
  await ev("A", () => { window.open = () => null; });
  R.mode = "ok";
  await pages.A.click("#btn-reenter");
  await pages.A.waitForFunction(() => !window.__same, null, { timeout: 30000 });
  await inside("A");
  ok(await until(() => has("B", w8), 30000) && once("B", w8), "7 · window not allowed: the page goes and comes back, the unit arrives, once", { b: births("B", w8), log: await log("A") });
  }
  ok(!(await ev("A", () => window.__EM_DRAG__.pt156.roomTakes("https://another.example"))) && await ev("A", () => window.__EM_DRAG__.pt156.roomTakes(null)), "the access of another node is not for this room");
  ok(!leaks.length, "no token in the console", leaks);
  ok(!errors.length, "no page error in any page", errors);
} catch (e) { ok(false, "the check went to its end", String(e?.stack ?? e).slice(0, 1200)); }
finally { await stopAll(); }
console.log(`check-pt156-access: ${checks} checks, ${failures.length} FAILED`);
if (failures.length) { for (const f of failures) console.log(`  ✗ ${f}`); process.exit(1); }
process.exit(0);
