// MICRO-PT109 · the photographs and the model of a room, in the BUILT page
// (dist/, served at /em/studio/ as the node serves it), against a FAKE node
// (https://nodo.test/em: its health, its auth-config, the ticket of «Open in
// EMStudio», whoami, the door of a room, the room's socket with its snapshot
// and its ops, the store `…/asset/sha256:<hex>` that answers only a bearer IN
// THE HEADER). No real credential, no byte of `podere-sette-2026`.
//
//   · the web door: `/em/studio/?server=<node>&room=<room>&ticket=…` (handoff.ts)
//     enters the room; US 1 shows its 3 photographs and its model; the bytes are
//     asked of the room's store with `Authorization: Bearer …`, never a token in
//     a URL; the thumbnails are drawn small (bytes in ≫ bytes out);
//   · each refusal its phrase: an embargo (403 with its date), a file not in the
//     store (404), the access over (401 → no renewal → «sign in again») — no
//     broken frame, and the strip says how many are not readable;
//   · US 42 and US 25 named and absent: a warning row each, «See them» opens
//     the 24 photographs and the model of US 42;
//   · (c) the ops that write document + RM + epoch «current state» arrive while
//     the room is open: the model is in the Space without a reload, the view
//     (camera) unmoved;
//   · two rooms open (the joined one, one READ from the node): each asks its own;
//   · offline (no room, the node unreachable): the 4 media counted, each said
//     «in the store of a room», nothing asked of the node;
//   · the same door on an iPad's screen (WebKit 1180×820, touch).
// Screenshots: .claude/wip/reports/pt109/ (mac-*, ipad-*).
//
//   node scripts/check-room-media-page.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { roomBytes, stateA, opsAtoB, container, sha, png } from "./pt109-fixture.mjs";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = freshDist();
const SHOTS = path.join(FE, "../.claude/wip/reports/pt109");
fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0;
const failures = [];
const ok = (c, what, detail) => { checks++; console.log(`  ${c ? "✓" : "✗"} ${what}${!c && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 400)}` : ""}`); if (!c) failures.push(what); };

async function loadPw() {
  for (const t of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!t) continue;
    try { const m = await import(t); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const pw = await loadPw();
if (!pw || !fs.existsSync(path.join(DIST, "index.html"))) skip([!pw && "playwright", !fs.existsSync(path.join(DIST, "index.html")) && "build"], "the whole check");

// ── the page, served as the node serves it (/em/studio/) ─────────────────────
const server = createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  let p = u.pathname.replace(/^\/em\/studio\/?/, "/");
  if (p === "/" || p === "") p = "/index.html";
  const f = path.join(DIST, path.normalize(p));
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": f.endsWith(".html") ? "text/html" : f.endsWith(".js") ? "text/javascript" : f.endsWith(".wasm") ? "application/wasm" : "application/octet-stream" });
  res.end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const APP = `http://127.0.0.1:${server.address().port}/em/studio/`;

// ── the room ────────────────────────────────────────────────────────────────
const NODE = "https://nodo.test/em";
const ROOM = "prova-pt109";
const ROOM2 = "seconda-stanza";
const bytes = roomBytes();
const A = stateA(bytes);
const EMBARGO = bytes.photos[1];   // scatto-002
const MISSING = bytes.photos[2];   // scatto-003
// a second room: one unit, one photograph of its own
const p2 = png(640, 480, [10, 200, 30]);
const hex2 = sha(p2);
bytes.files.set(hex2, { bytes: p2, type: "image/jpeg" });
const room2 = { graph_id: "seconda", name: "Seconda stanza", nodes: [
  { id: "US7", node_type: "US", name: "US7", description: "" },
  { id: "foto7", node_type: "resource", name: "foto7", description: "", data: { url: `asset/sha256:${hex2}`, residency: "resident", media_type: "image/jpeg" } }],
  edges: [{ id: "e7", source: "US7", target: "foto7", edge_type: "has_linked_resource" }] };

function fakeNode(seen) {
  const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,HEAD,OPTIONS",
              "access-control-expose-headers": "*" };
  return { pattern: "https://nodo.test/**", handler: async (r) => {
    const req = r.request();
    const u = new URL(req.url());
    seen.urls.push(req.url());
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
    const auth = req.headers().authorization ?? "";
    const p = u.pathname.replace(/^\/em/, "");
    const good = /^Bearer AT-(ticket|second)$/.test(auth);
    if (p === "/v1/health") return r.fulfill({ status: 200, headers: h, json: { service: "stratigraph-server", version: "1.6.0.dev178" } });
    if (p === "/v1/node") return r.fulfill({ status: 200, headers: h, json: { service: "stratigraph-server", name: "nodo-di-prova", kind: "field", auth: "keycloak" } });
    if (p === "/v1/auth-config") return r.fulfill({ status: 200, headers: h, json: { issuer: "https://nodo.test/realms/em-dev", client_id: "em-console",
      authorization_endpoint: "https://nodo.test/realms/em-dev/protocol/openid-connect/auth", token_endpoint: "https://nodo.test/realms/em-dev/protocol/openid-connect/token", enforcing: true } });
    if (p === "/v1/handoff/redeem") {
      const body = JSON.parse(req.postData() ?? "{}");
      seen.redeem = body;
      return r.fulfill({ status: body.ticket === "T-PT109-biglietto-di-prova" ? 200 : 403, headers: h, json: body.ticket === "T-PT109-biglietto-di-prova" ? { access_token: "AT-ticket", token_type: "Bearer", expires_in: 900 } : { detail: "no" } });
    }
    if (p === "/v1/whoami") return good ? r.fulfill({ status: 200, headers: h, json: { orcid: null, name: "Prova", enforcing: true } }) : r.fulfill({ status: 401, headers: h, json: { detail: "no token" } });
    const mOpen = /^\/v1\/rooms\/([^/]+)\/open$/.exec(p);
    if (mOpen) return r.fulfill({ status: good ? 200 : 401, headers: h, json: good ? { room: mOpen[1], role: "editor" } : { detail: "no token" } });
    const mDoc = /^\/v1\/rooms\/([^/]+)\/document$/.exec(p);
    if (mDoc) return good && decodeURIComponent(mDoc[1]) === ROOM2 ? r.fulfill({ status: 200, headers: h, json: { doc: container(room2), cursor: "c1", taken_at: "2026-12-24T20:00:00Z" } })
      : r.fulfill({ status: good ? 404 : 401, headers: h, json: {} });
    const mA = /^\/v1\/rooms\/([^/]+)\/asset\/sha256:([0-9a-f]{64})$/.exec(p);
    if (mA) {
      seen.assets.push({ room: decodeURIComponent(mA[1]), hex: mA[2], auth, url: req.url() });
      if (!good) return r.fulfill({ status: 401, headers: h, json: { detail: "missing or invalid token" } });
      if (mA[2] === EMBARGO) return r.fulfill({ status: 403, headers: h, json: { detail: "this asset is under embargo until 2027-06-30 — until then it is readable by the people working on the study (editor and above)" } });
      const f = mA[2] === MISSING ? null : bytes.files.get(mA[2]);
      if (!f) return r.fulfill({ status: 404, headers: h, json: { detail: `no asset sha256:${mA[2]}` } });
      return r.fulfill({ status: 200, headers: { ...h, "content-type": f.type }, body: f.bytes });
    }
    return r.fulfill({ status: 404, headers: h, json: {} });
  } };
}
/** the room's socket: its snapshot to every client, host_info, and the ops the check sends */
function relay(seen) {
  return { pattern: /nodo\.test/, handler: (ws) => {
    seen.sockets.push(ws.url());
    seen.ws = ws;
    const host = { tool: "stratigraph-server", file: ROOM, room: ROOM, connection_id: "c1", role: "editor", can_write: true };
    ws.onMessage((raw) => {
      let m; try { m = JSON.parse(String(raw)); } catch { return; }
      if (m.type === "client_info") ws.send(JSON.stringify({ v: 2, type: "host_info", source: "em-server", payload: host }));
      if (m.type === "request_snapshot") ws.send(JSON.stringify({ v: 2, type: "snapshot", source: "em-server", payload: { doc: container(stateA(bytes).graph), host } }));
    });
    ws.send(JSON.stringify({ v: 2, type: "snapshot", source: "em-server", payload: { doc: container(stateA(bytes).graph), host } }));
  } };
}

const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const engines = [
  { name: "mac", engine: "chromium", ctx: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: "ipad", engine: "webkit", ctx: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false,
    userAgent: "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1" } },
];
const E_ = (p) => p.evaluate.bind(p);
const strip = (p) => p.evaluate(() => window.__EM_DRAG__.pt109().strip[0] ?? null);
const measures = {};

for (const E of engines) {
  console.log(`· ${E.name} (${E.engine})`);
  const browser = E.engine === "webkit" ? await pw.webkit.launch()
    : await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const seen = { urls: [], assets: [], sockets: [], ws: null, redeem: null };
  const ctx = await browser.newContext({ ...E.ctx, ignoreHTTPSErrors: true });
  await ctx.route(fakeNode(seen).pattern, fakeNode(seen).handler);
  await ctx.route(/localhost:8765|127\.0\.0\.1:8765/, (r) => r.abort());
  await ctx.routeWebSocket(relay(seen).pattern, relay(seen).handler);
  const page = await ctx.newPage();
  const errors = [], logs = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  page.on("console", (m) => logs.push(m.text()));
  await page.addInitScript(() => { try { if (!sessionStorage.getItem("probe")) { localStorage.clear(); localStorage.setItem("emstudio.locale", "en"); sessionStorage.setItem("probe", "1"); } } catch { /* */ } });
  const t0 = Date.now();
  // ── the web door ──────────────────────────────────────────────────────────
  await page.goto(`${APP}?server=${encodeURIComponent(NODE)}&room=${ROOM}&ticket=T-PT109-biglietto-di-prova`);
  await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes?.length ?? 0) > 0, null, { timeout: 90000 }).catch(() => {});
  const inRoom = await page.evaluate(() => ({ nodes: window.__EM_SCENE__?.()?.nodes?.length ?? 0, line: window.__EM_DRAG__.statusLine(), p: window.__EM_DRAG__.pt109() }));
  ok(inRoom.nodes > 0 && seen.redeem?.ticket === "T-PT109-biglietto-di-prova" && seen.sockets.some((s) => s.includes(ROOM)), `${E.name} · the web door (?server=&room=&ticket=) enters the room`, { inRoom: { ...inRoom, p: undefined }, redeem: seen.redeem, sockets: seen.sockets });
  ok(inRoom.p.room === ROOM && inRoom.p.base === `${NODE}/v1/rooms/${ROOM}/asset/`, `${E.name} · the document in front asks its room's store`, inRoom.p);
  measures[`${E.name}.enter_ms`] = Date.now() - t0;
  // ── US 1: its photographs and its model ──────────────────────────────────
  const t1 = Date.now();
  await page.evaluate(() => window.__EM_DRAG__.select("US1"));
  await page.waitForFunction(() => { const s = window.__EM_DRAG__.pt109().strip[0]; return s && s.thumbs.filter((t) => t.src === "blob:" || t.why).length >= 3; }, null, { timeout: 30000 }).catch(() => {});
  measures[`${E.name}.thumbs_ms`] = Date.now() - t1;
  const s1 = await strip(page);
  ok(s1 && s1.items === 4, `${E.name} · US 1: 4 media (3 photographs + the model), not «0»`, s1);
  const byKey = Object.fromEntries((s1?.thumbs ?? []).map((t) => [t.key, t]));
  ok(byKey["scatto-001"]?.src === "blob:", `${E.name} · the photograph read from the room's store (a blob, signed)`, byKey);
  ok(byKey["scatto-002"]?.why === "embargo" && byKey["scatto-003"]?.why === "missing", `${E.name} · an embargo and a file not in the store: each its cause, no broken frame`, byKey);
  ok(/2 not readable here/.test(s1?.line ?? ""), `${E.name} · the strip counts what cannot be read («2 not readable here — …»)`, s1?.line);
  const embargoTitle = await page.evaluate(() => document.querySelector('.insp-media-strip [data-ms-item="scatto-002"]')?.title ?? "");
  ok(/under embargo until 2027-06-30/.test(embargoTitle), `${E.name} · the embargo says its date`, embargoTitle);
  const a1 = seen.assets.filter((x) => x.hex === bytes.photos[0]);
  ok(a1.length >= 1 && a1.every((x) => x.auth === "Bearer AT-ticket" && x.room === ROOM), `${E.name} · the bytes asked with the bearer IN THE HEADER, of this room`, a1.map((x) => ({ ...x, url: undefined })));
  const thumbs = await page.evaluate(() => window.__EM_DRAG__.pt109().thumbs);
  ok(thumbs.made >= 1 && thumbs.pxOut * 5 < thumbs.pxIn, `${E.name} · thumbnails drawn small, the full picture let go (${thumbs.pxIn} → ${thumbs.pxOut} pixels decoded)`, thumbs);
  measures[`${E.name}.thumbs`] = thumbs;
  await page.screenshot({ path: path.join(SHOTS, `${E.name}-1-us1-media.png`) });
  // ── the units named and absent ────────────────────────────────────────────
  const iss = await page.evaluate(() => window.__EM_DRAG__.issues().filter((i) => i.rule === "absent"));
  ok(iss.length === 2 && iss.some((i) => i.txt === "US42 is named by 24 photos and 1 model, but is not in this graph")
     && iss.some((i) => i.txt === "US25 is named by 1 photo, but is not in this graph") && iss.every((i) => i.fix?.label === "See them"),
     `${E.name} · «US42 is named by 24 photos and 1 model, but is not in this graph» (and US25), with «See them»`, iss);
  await page.evaluate(() => window.__EM_DRAG__.runIssueFix("", "US42 is named"));
  await page.waitForFunction(() => document.querySelectorAll(".mv-cell").length >= 25, null, { timeout: 20000 }).catch(() => {});
  const mv = await page.evaluate(() => ({ cells: document.querySelectorAll(".mv-cell").length, title: document.querySelector("[data-mv-absent]")?.textContent ?? "" }));
  ok(mv.cells === 25 && /US42 · not in this graph/.test(mv.title), `${E.name} · «See them»: the 24 photographs and the model of US 42, the title says it is absent`, mv);
  const nodesAfter = await page.evaluate(() => JSON.parse(window.__EM_DRAG__.graphJson()).nodes.map((n) => n.id));
  ok(!nodesAfter.includes("US42") && !nodesAfter.includes("US25"), `${E.name} · no unit invented`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(SHOTS, `${E.name}-2-us42-absent.png`) });
  // ── (c) the model arrives while the room is open ──────────────────────────
  await page.evaluate(() => window.__EM_DRAG__.openSpace());
  await page.waitForTimeout(2500);
  // the person's point of view (an orbit of theirs): the model must not move it
  await page.evaluate(() => window.__EM_DRAG__.pt109Cam({ pos: [3, 4, 5], target: [1, 1, 1] }));
  await page.waitForTimeout(400);
  const before = await page.evaluate(() => window.__EM_DRAG__.pt109());
  const camBefore = JSON.stringify(before.scene[0]?.cam ?? null);
  ok(!before.scene.some((s) => s.items.some((i) => i.id === "RM42")), `${E.name} · (a) the model is not in the Space (no RM: a resource of the units)`, before.scene);
  for (const op of opsAtoB(A.MODEL)) seen.ws.send(JSON.stringify({ v: 2, type: "op", source: "em-server", graph_id: "pt109", payload: op }));
  await page.waitForFunction(() => window.__EM_DRAG__.pt109().scene.some((s) => s.items.some((i) => i.id === "RM42")), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => window.__EM_DRAG__.pt109());
  const rmItem = after.scene.flatMap((s) => s.items).find((i) => i.id === "RM42");
  ok(!!rmItem, `${E.name} · (c) the ops arrive: the RM is in the Space without a reload`, after.scene);
  ok(after.spaceEpoch === "EP-now", `${E.name} · …in the epoch «current state»`, after.spaceEpoch);
  ok(JSON.stringify(after.scene[0]?.cam ?? null) === camBefore, `${E.name} · …the view of who is looking unmoved`, { camBefore, camAfter: after.scene[0]?.cam });
  ok(!/not to scale/.test(rmItem?.label ?? ""), `${E.name} · a model placed with a prior scale is not said «not to scale»`, rmItem);
  const glbAsked = seen.assets.filter((x) => x.hex === bytes.model);
  ok(glbAsked.length >= 1 && glbAsked.every((x) => x.auth === "Bearer AT-ticket"), `${E.name} · the glb asked of the room's store, signed`, glbAsked.length);
  await page.screenshot({ path: path.join(SHOTS, `${E.name}-3-space-model.png`) });
  if (E.name === "mac") {
    // ── the access over: 401, no renewal → «sign in again» ──────────────────
    await page.evaluate(() => window.__EM_DRAG__.useToken("AT-expired"));
    await page.evaluate(() => window.__EM_DRAG__.select("US1"));
    await page.evaluate(() => window.__EM_DRAG__.openMediaViewer("US42"));
    await page.waitForFunction(() => document.querySelectorAll('.mv-cell[data-unreadable="expired"]').length >= 1, null, { timeout: 20000 }).catch(() => {});
    const expired = await page.evaluate(() => ({ n: document.querySelectorAll('.mv-cell[data-unreadable="expired"]').length,
      title: document.querySelector('.mv-cell[data-unreadable="expired"]')?.title ?? "" }));
    // MICRO-PT125 · PT117: the node's verb is «log in» (never «sign in»)
    ok(expired.n >= 1 && /log in again/.test(expired.title), `${E.name} · the access over (401): «log in again», not a broken frame`, expired);
    // ── two rooms open: each asks its own ──────────────────────────────────
    await page.evaluate(() => window.__EM_DRAG__.useToken("AT-ticket"));
    await page.evaluate(([n, r]) => window.__EM_DRAG__.openNodeRead(n, r), [NODE, ROOM2]);
    await page.waitForTimeout(1500);
    const two = await page.evaluate(() => ({ p: window.__EM_DRAG__.pt109(), slots: window.__EM_DRAG__.slots() }));
    ok(two.p.room === ROOM2 && two.p.base === `${NODE}/v1/rooms/${ROOM2}/asset/`, `${E.name} · a second room in front (read from the node): its own store`, { room: two.p.room, base: two.p.base, slots: two.slots });
    await page.evaluate(() => window.__EM_DRAG__.select("US7"));
    await page.waitForFunction(() => window.__EM_DRAG__.pt109().strip[0]?.thumbs?.[0]?.src === "blob:", null, { timeout: 20000 }).catch(() => {});
    const a2 = seen.assets.filter((x) => x.hex === hex2);
    ok(a2.length >= 1 && a2.every((x) => x.room === ROOM2), `${E.name} · its photograph asked of ${ROOM2}, not of the room joined`, a2.map((x) => x.room));
  }
  // ── no token anywhere it should not be ────────────────────────────────────
  const leaked = seen.urls.filter((u) => /AT-|access_token|token=/i.test(u));
  ok(!leaked.length, `${E.name} · no token in any URL asked (${seen.urls.length} requests)`, leaked);
  ok(!logs.some((l) => /AT-ticket|AT-second|AT-expired/.test(l)), `${E.name} · no token in the console`);
  ok(!errors.length, `${E.name} · no page error`, errors);
  await ctx.close();

  // ── offline: no room, the node unreachable ────────────────────────────────
  const ctx2 = await browser.newContext({ ...E.ctx });
  const asked = [];
  await ctx2.route(/nodo\.test|localhost:8765|127\.0\.0\.1:8765/, (r) => { asked.push(r.request().url()); return r.abort(); });
  const p2g = await ctx2.newPage();
  const err2 = [];
  p2g.on("pageerror", (e) => err2.push(String(e).slice(0, 300)));
  await p2g.addInitScript(() => { try { localStorage.setItem("emstudio.locale", "en"); } catch { /* */ } });
  await p2g.goto(APP);
  await p2g.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
  await p2g.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt109/prova-pt109-copia.em.json"), container(stateA(bytes).graph));
  await p2g.waitForTimeout(1500);
  await p2g.evaluate(() => window.__EM_DRAG__.select("US1"));
  await p2g.waitForFunction(() => (window.__EM_DRAG__.pt109().strip[0]?.unreadable ?? 0) >= 3, null, { timeout: 30000 }).catch(() => {});
  const off = await strip(p2g);
  ok(off?.items === 4 && off.unreadable === 3 && off.why === "inRoom" && /in a room's store/.test(off.line), `${E.name} · offline: 4 media counted, the 3 photographs said «in a room's store», no «0 media»`, off);
  ok(!asked.some((u) => /nodo\.test/.test(u)), `${E.name} · offline: nothing asked of a node`, asked.filter((u) => /nodo/.test(u)));
  ok(!err2.length, `${E.name} · offline: no page error`, err2);
  await p2g.screenshot({ path: path.join(SHOTS, `${E.name}-4-offline.png`) });
  await ctx2.close();
  await browser.close();
}
server.close();
fs.writeFileSync(path.join(SHOTS, "measures.json"), JSON.stringify(measures, null, 2));
console.log(JSON.stringify(measures));
if (failures.length) { console.log(`check-room-media-page: ${failures.length} FAILED of ${checks}`); process.exit(1); }
console.log(`check-room-media-page: ${checks} checks passed`);
