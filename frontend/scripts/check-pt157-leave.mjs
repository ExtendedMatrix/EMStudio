// MICRO-PT157 (E.D., 29 Dec 2026) · leaving a room says what stays, and closes that room only. Two pages, two people,
// this check's own stratigraph-server, realm and rooms (the bench of check-pt156-access).
// Measured that day: with six changes waiting «Leave the room» said nothing, and closed the other room open here too.
//   1 · «Leave» with work waiting: how many, «Stay» stays, «Leave» leaves; back in: they arrive, once, and a line says how many;
//   2 · two rooms open: the other stays open, with its connection, its queue and its hand; nothing of one goes to the other;
//   3 · the tab closed: the browser asks; a new tab, the same person: they arrive;   the window of the desktop asks too;
//   4 · «Log out of the node»: said; somebody else on this computer does not send them, their author does;
//   5 · a computer that refuses to keep them: said as it is;   nothing waiting: nobody is asked.
// Screenshots: .claude/wip/reports/pt157/*.png
//
//   node scripts/check-pt157-leave.mjs [--part=2]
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
const SHOTS = path.join(FE, "../.claude/wip/reports/pt157");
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


const PARTS = ["1", "2", "3", "4", "5"];
const PART = process.argv.find((a) => a.startsWith("--part="))?.slice(7);
if (!PART) {
  // together: each is a browser and a server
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
  console.log(`check-pt157-leave: ${(all.match(/^  [✓✗]/gm) ?? []).length} checks in ${PARTS.length} parts, ${red} part(s) RED`);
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
const R = { life: 900, mode: "ok", as: null, renewals: [], at: {}, most: 0, logins: 0, refused: 0, codes: new Map(), last: new Map(), sids: new Map() };
let ISS = "";
const tokenOf = (who, sid = "check", life = R.life) => {
  const p = PEOPLE[who], now = Math.floor(Date.now() / 1000);
  const body = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "pt157" }))}.${b64(JSON.stringify({ iss: ISS, aud: "em-check", sub: `sub-${p.orcid}`, sid, iat: now, exp: now + life, jti: randomUUID(),
    orcid: p.orcid, name: `${p.name} ${p.surname}`, given_name: p.name, family_name: p.surname, em_auth: "orcid" }))}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey).toString("base64url")}`;
};
const give = (who, sid) => { const refresh = randomUUID(); R.last.set(sid, refresh); R.codes.set(refresh, { who, sid });
  return { access_token: tokenOf(who, sid), refresh_token: refresh, expires_in: R.life, token_type: "Bearer" }; };
const realm = createServer((q, res) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
  const json = (code, o) => { res.writeHead(code, { ...cors, "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
  const u = new URL(q.url, "http://x");
  if (u.pathname.endsWith("/certs")) return json(200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid: "pt157", use: "sig", alg: "RS256" }] });
  if (u.pathname.endsWith("/auth")) {
    const who = R.as ?? (q.headers.cookie ?? "").match(/who=(\w)/)?.[1] ?? "A";
    const code = randomUUID(), sid = `${who}-sid`;
    R.codes.set(code, { who, sid }); R.logins++;
    const back = new URL(u.searchParams.get("redirect_uri"));
    back.searchParams.set("code", code); back.searchParams.set("state", u.searchParams.get("state"));
    res.writeHead(302, { Location: back.toString() }); return res.end();
  }
  if (u.pathname.endsWith("/logout")) { res.writeHead(302, { Location: u.searchParams.get("post_logout_redirect_uri") }); return res.end(); }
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
ISS = `http://127.0.0.1:${realm.address().port}/realms/pt157`;

const RD = fs.mkdtempSync(path.join(os.tmpdir(), "pt157-"));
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
    const id = `pt157-${name}-${STAMP}`;
    const r = await api("A", "/v1/rooms", { method: "POST", body: JSON.stringify({ room_id: id, title: id }) });
    if (!r.ok) throw new Error(`the room ${name} was not made: ${r.status} ${await r.text()}`);
    let gr = await api("A", `/v1/rooms/${id}/members`, { method: "POST", body: JSON.stringify({ orcid: PEOPLE.B.orcid, role: "editor" }) });
    if (!gr.ok) gr = await api("A", `/v1/rooms/${id}/members/${PEOPLE.B.orcid}`, { method: "PUT", body: JSON.stringify({ role: "editor" }) });
    if (!gr.ok) throw new Error(`Bruno is not in ${name}: ${gr.status}`);
    return id;
  };
  const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
  browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const asked = [], stayOnce = new Set();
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
      const keep = (dir) => (f) => { try { const m = JSON.parse(String(f.payload)); frames[key].push({ dir, type: m.type, body: m.payload ?? m, at: Date.now() }); } catch { /* */ } };
      ws.on("framesent", keep("out")); ws.on("framereceived", keep("in"));
    });
    await page.route(/:(8765)\//, (r) => r.abort());
    const p = PEOPLE[o.self ?? who];   // `o.self`: who EMStudio signs as, when the log-in is another person's
    page.on("dialog", (d) => { asked.push({ key, type: d.type() }); void (stayOnce.delete(key) ? d.dismiss() : d.accept()); });
    if (o.refuseStorage) await page.addInitScript(() => { const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (String(k).startsWith("emstudio.room.kept.")) throw new Error("full"); return set.call(this, k, v); }; });
    await page.addInitScript(([orcid, name, surname, l, skew]) => {
      const D = Date; window.__skew = skew;
      window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + window.__skew); } static now() { return D.now() + window.__skew; } };
      if (sessionStorage.getItem("pt157")) return;
      localStorage.setItem("emstudio.locale", l);
      localStorage.setItem("emstudio.identities", JSON.stringify({ current: orcid, known: [{ orcid, name, surname, verified: false }] }));
      sessionStorage.setItem("pt157", "1");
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
  /** how many times a unit was created in the room, and by whom, as `k` heard it */
  const births = (k, id) => frames[k].filter((f) => f.dir === "in" && f.type === "op" && f.body.op === "add_node" && f.body.id === id).map((f) => f.body.author);
  const once = (k, id) => { const b = births(k, id); return b.length === 1 && String(b[0]).includes(PEOPLE.A.orcid); };
  const shot = (k, n) => pages[k].screenshot({ path: path.join(SHOTS, `${n}.png`) });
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

  const it = ["1", "4"].includes(PART) ? "it" : "en";
  const r1 = await room(`p${PART}`);
  await Promise.all([enter("A", "A", it, r1, { refuseStorage: PART === "5" }), enter("B", "B", "it", r1)]);
  const D = (k, f, a) => ev(k, ([n, x]) => window.__EM_DRAG__.pt156[n](...(x ?? [])), [f, a]);
  const rooms = (k) => D(k, "rooms");
  const dlg = (k) => pages[k].locator('[data-app-dialog="leave-waiting"]');
  const words = async (k) => { await dlg(k).waitFor({ timeout: 15000 }); return (await dlg(k).locator(".app-dialog-msg").textContent()) ?? ""; };
  const press = (k, yes) => dlg(k).locator(yes ? "[data-dialog-ok]" : "[data-dialog-cancel]").click();
  const logHas = async (k, re) => re.test(JSON.stringify(await log(k, 40)));
  /** «Leave the room», with the hand: the bar, «Where I work», the button */
  const leaveByHand = async (k) => {
    await pages[k].click("#mode-indicator");
    const b = pages[k].locator('#who-menu [data-act="leave-room"]');
    if (!(await b.isVisible().catch(() => false))) await pages[k].evaluate(() => document.querySelector('[data-who-tab="where"]')?.click());
    await b.click({ timeout: 10000 });
  };
  const dark = async (k) => { wires.A.cut(); await until(async () => !(await connected(k))); };
  const ctxA = pages.A.context();
  const first = await add("A", 200, 200);
  ok(await until(async () => await has("B", first) && await waiting("A") === 0), "in the room: a unit arrives, nothing waits", await log("A"));

  if (PART === "1") {
  console.log("· 1 · «Leave the room» with work waiting");
  await dark("A");
  const u = [await add("A", 420, 200), await add("A", 640, 200)];
  await drag("A", first, 120);
  const moved = await at("A", first);
  await until(async () => await waiting("A") >= 3);
  const n = await waiting("A");
  ok(n === 3, "1 · two units and a move wait", n);
  await leaveByHand("A");
  const w = await words("A");
  ok(w === `Hai ${n} modifiche non ancora consegnate: le tengo qui e partono quando rientri.`, "1 · it says how many, and what becomes of them", w);
  ok((await dlg("A").locator("[data-dialog-ok]").textContent()) === "Esci" && (await dlg("A").locator("[data-dialog-cancel]").textContent()) === "Resta", "1 · «Esci» and «Resta»");
  await shot("A", "1-leave-it");
  await press("A", false); await sleep(300);
  ok((await rooms("A")).some((r) => r.room === r1 && r.here) && await waiting("A") === n, "1 · «Resta»: in the room, with them", await rooms("A"));
  await leaveByHand("A"); await words("A"); await press("A", true);
  ok(await until(async () => (await rooms("A")).length === 0), "1 · «Esci»: out", await rooms("A"));
  ok(await waiting("A") === 0 && !(await has("B", u[0])), "1 · nothing has left, nothing hangs on the page");
  wires.A.mend();
  await ev("A", (r) => window.__EM_DRAG__.pt155.enter(r), r1);
  await inside("A");
  ok(await until(async () => await has("B", u[0]) && await has("B", u[1])), "1 · back in: they arrive", await log("A", 20));
  ok(await until(async () => await waiting("A") === 0) && once("B", u[0]) && once("B", u[1]), "1 · once, Anna's", u.map((x) => births("B", x)));
  ok(await until(async () => await at("B", first) === moved), "1 · and the move", { moved, b: await at("B", first) });
  ok(await logHas("A", new RegExp(`${n} modifiche rimaste in attesa sono partite per la stanza`)), "1 · a line says how many have left", await log("A", 20));
  await shot("A", "1-back-it");
  await add("A", 860, 200);   // delivered at once: nobody is asked
  await leaveByHand("A");
  ok(await until(async () => (await rooms("A")).length === 0) && await dlg("A").count() === 0, "1 · nothing left to deliver: out with no question");
  }
  if (PART === "2") {
  console.log("· 2 · two rooms open");
  const r2 = await room("p2-other");
  await enter("B2", "B", "it", r2);
  await D("A", "also", [wires.A.url, r2]);
  ok(await until(async () => (await rooms("A")).some((r) => r.room === r2 && r.here) && await connected("A"), 30000), "2 · the second room is in, the first still open", await rooms("A"));
  ok((await rooms("A")).some((r) => r.room === r1 && !r.here), "2 · …both in the list", await rooms("A"));
  await D("A", "front", [r1]); await sleep(600);
  const away = await add("A", 420, 200);
  ok(await until(async () => (await rooms("A")).find((r) => r.room === r1)?.waiting > 0), "2 · written in the first while the second is connected: it waits for the FIRST", await rooms("A"));
  await D("A", "front", [r2]); await sleep(600);
  await dark("A");
  const in2 = await add("A", 200, 420);
  const n = await waiting("A");
  await leaveByHand("A");
  const w = await words("A");
  ok(n > 0 && w.includes(n === 1 ? "1 change" : `${n} changes`), "2 · leaving the second counts the second's only", { n, w });
  await shot("A", "2-leave-one-of-two-en");
  wires.A.mend();
  await press("A", true);
  ok(await until(async () => { const l = await rooms("A"); return l.length === 1 && l[0].room === r1 && l[0].here; }) && await until(() => connected("A"), 20000), "2 · only that one is left; the other is open and connected", await rooms("A"));
  ok(await until(() => has("B", away), 20000) && once("B", away), "2 · what waited for it leaves, once, Anna's", { b: births("B", away), log: await log("A", 20) });
  ok(String(await D("A", "author")).includes(PEOPLE.A.orcid), "2 · its hand is hers", await D("A", "author"));
  const more = await add("A", 640, 420);
  ok(await until(() => has("B", more)), "2 · and work goes on there", await log("A"));
  await shot("A", "2-other-stays-en");
  await sleep(1500);
  ok(!births("B", in2).length && !births("B2", away).length && !births("B2", more).length, "2 · nothing of one room in the other");
  await ev("A", (r) => window.__EM_DRAG__.pt155.enter(r), r2);
  ok(await until(() => has("B2", in2), 30000) && once("B2", in2), "2 · back in the second: its own work arrives", { b: births("B2", in2), log: await log("A", 20) });
  }
  if (PART === "3") {
  console.log("· 3 · the tab closed, the window closed");
  await dark("A");
  const u = await add("A", 420, 200);
  const n = await waiting("A");
  const closing = D("A", "closing");
  const w = await words("A");
  ok(/not delivered yet: I keep/.test(w), "3 · the desktop's window asks", w);
  await press("A", false);
  ok((await closing) === false, "3 · «Stay»: it does not close");
  stayOnce.add("A");
  await pages.A.close({ runBeforeUnload: true });
  ok(await until(() => asked.some((x) => x.key === "A" && x.type === "beforeunload"), 5000), "3 · the browser asks before closing the tab", asked);
  await sleep(500);
  ok(!pages.A.isClosed() && /not delivered yet/.test(await ev("A", () => document.body.innerText)), "3 · stayed: the page says how many, and that they are kept");
  await shot("A", "3-tab-en");
  const old = pages.A;
  await old.close({ runBeforeUnload: true });
  ok(await until(() => old.isClosed(), 8000), "3 · closed");
  wires.A.mend();
  pages.K = await ctxA.newPage();   // the browser stays open
  await enter("A2", "A", "en", r1, { beside: "K" });
  ok(await until(() => has("B", u), 20000) && once("B", u), "3 · a new tab, the same person: it arrives, once", { n, b: births("B", u), log: await log("A2", 20) });
  ok(await logHas("A2", /left waiting ha(s|ve) been sent to the room/), "3 · and a line says it", await log("A2", 20));
  }
  if (PART === "4") {
  console.log("· 4 · «Log out of the node»");
  await dark("A");
  const u = await add("A", 420, 200);
  const n = await waiting("A");
  void D("A", "signOut").catch(() => {});
  const w = await words("A");
  ok(/non ancora consegnat[ae]: l[ae] teng?o qui e part/.test(w), "4 · it is said before logging out", w);
  await shot("A", "4-logout-it");
  await press("A", false); await sleep(300);
  ok((await access("A")).token && await waiting("A") === n, "4 · «Resta»: still logged in, in the room");
  void D("A", "signOut").catch(() => {});
  await words("A"); await press("A", true);
  // (the page goes to the realm and back meanwhile)
  ok(await until(async () => { try { return !(await access("A")).token && (await rooms("A")).length === 0; } catch { return false; } }), "4 · «Esci»: out of the node and of the room", await rooms("A"));
  wires.A.mend();
  await ctxA.clearCookies();
  await ctxA.addCookies([{ name: "who", value: "B", url: ISS }]);
  await enter("A2", "A", "it", r1, { beside: "A", self: "B" });
  ok(String(await D("A2", "author")).includes(PEOPLE.B.orcid), "4 · somebody else comes in on this computer", await D("A2", "author"));
  await sleep(1500);
  ok(!(await has("B", u)) && await logHas("A2", /conservate su questo computer/), "4 · Anna's work is not sent as theirs, and it is said", await log("A2", 20));
  await pages.A2.close();
  await ctxA.clearCookies();
  await ctxA.addCookies([{ name: "who", value: "A", url: ISS }]);
  await enter("A3", "A", "it", r1, { beside: "A" });
  ok(await until(() => has("B", u), 20000) && once("B", u), "4 · Anna comes back: it arrives, once, hers", { b: births("B", u), log: await log("A3", 20) });
  }
  if (PART === "5") {
  console.log("· 5 · a computer that keeps nothing");
  await dark("A");
  const u = await add("A", 420, 200);
  const closing = D("A", "closing");
  const lost = await words("A");
  ok(/lost/.test(lost) && !/I keep/.test(lost), "5 · closing the page would lose them: said", lost);
  await press("A", false); await closing;
  await leaveByHand("A");
  const w = await words("A");
  ok(/only as long as this page is open/.test(w), "5 · leaving the room: as long as the page is open", w);
  await shot("A", "5-not-kept-en");
  await press("A", true);
  await until(async () => (await rooms("A")).length === 0);
  wires.A.mend();
  await ev("A", (r) => window.__EM_DRAG__.pt155.enter(r), r1);
  ok(await until(() => has("B", u), 30000) && once("B", u), "5 · and from this page they do leave", { b: births("B", u), log: await log("A", 20) });
  }
  ok(!leaks.length, "no token in the console", leaks);
  ok(!errors.length, "no page error in any page", errors);
} catch (e) { ok(false, "the check went to its end", String(e?.stack ?? e).slice(0, 1200)); }
finally { await stopAll(); }
console.log(`check-pt157-leave: ${checks} checks, ${failures.length} FAILED`);
if (failures.length) { for (const f of failures) console.log(`  ✗ ${f}`); process.exit(1); }
process.exit(0);
