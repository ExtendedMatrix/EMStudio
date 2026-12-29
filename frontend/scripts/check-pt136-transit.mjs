// MICRO-PT136 B · THE FILE ON ITS WAY: the node's 404 with `state: "in_transit"`
// (stratigraph-server dev181, handoff of 27 Dec 2026) said as «On its way from
// {node}» · «In arrivo da {node}», with the sign of waiting and not of error, no
// insistent «retry»; beyond three days said («on its way for 5 days»). «Where
// the files are» counts them apart, never as lost and never as safe. `home.room`
// may be null, `since` empty. The 404 of always stays what it was.
//
//   1 · pure: store-url (body, HEAD headers, the plain 404, null room, empty
//       since, the long wait), where-files (the count apart, the line, the
//       group without a button), load-failure (the 3D model's HEAD);
//   2 · the bridge: tools/em_places.py asks the node file by file for the
//       files it does not hold, and reads X-EM-State (a fake urlopen);
//   3 · the BUILT page against a FAKE node (https://nodo.test/em, the web door
//       of PT109): US1's photographs — one on its way (room said, today), one
//       on its way for 5 days (room null), one the 404 of always — the strip,
//       the big viewer, the model on its way in the Space (its Outliner row,
//       the Log), and «Where the files are» with a fake bridge's answer.
//       English on a desktop Chromium at 1440, Italian on a WebKit at iPad size.
// Screenshots: .claude/wip/reports/pt136/transit-*.png
//
//   npm run build && node scripts/check-pt136-transit.mjs
import * as esbuild from "esbuild";
import { createServer } from "node:http";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { roomBytes, stateA, opsAtoB, container } from "./pt109-fixture.mjs";
import { part } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const SRC = path.join(FE, "src/");
const DIST = freshDist();
const TOOLS = new URL("../../tools/", import.meta.url).pathname;
const SHOTS = path.join(FE, "../.claude/wip/reports/pt136");
fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0;
const failures = [];
const ok = (c, what, detail) => { checks++; console.log(`  ${c ? "✓" : "✗"} ${what}${!c && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 500)}` : ""}`); if (!c) failures.push(what); };
const load = async (mod) => {
  const b = await esbuild.build({ stdin: { contents: `export * from "./${mod}";`, resolveDir: SRC, loader: "ts" },
    bundle: true, format: "esm", write: false, logLevel: "silent" });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const DAY = 86400000;
const NOW = Date.parse("2026-12-27T12:00:00Z");

// ════ 1 · pure ════════════════════════════════════════════════════════════════
console.log("· 1 · the reading, pure");
const U = await load("store-url");
const W = await load("where-files");
const L = await load("load-failure");
{
  const hdr = (o) => ({ get: (k) => o[k] ?? null });
  const body = { detail: "sha256:… is on its way, not lost: …", state: "in_transit", room: "scavo-2027",
    home: { node: "pi-campo", room: "podere-sette", since: "2026-12-27T03:51:12Z" } };
  const t1 = U.transitOf(404, body);
  ok(JSON.stringify(t1) === JSON.stringify({ node: "pi-campo", room: "podere-sette", since: "2026-12-27T03:51:12Z", waiting: "scavo-2027" }), "the body's state: in_transit → node, room there, since, the room that waits", t1);
  const t2 = U.transitOf(404, null, hdr({ "X-EM-State": "in_transit", "X-EM-From-Node": "pi-campo" }));
  ok(t2?.node === "pi-campo" && t2.room === null && t2.since === "", "the HEAD's X-EM-State (no From-Room, no Since): room null, since empty", t2);
  ok(U.transitOf(404, { detail: "no asset sha256:abc" }) === null && U.transitOf(404, null, hdr({})) === null, "the 404 of always (no state, no X-EM-State): not on its way");
  ok(U.transitOf(404, { detail: "sha256:… is on its way, not lost" }) === null, "the prose of detail is never read");
  ok(U.transitOf(403, body) === null && U.transitOf(200, body) === null, "only a 404 can be «on its way»");
  ok(U.assetWhy(404, "no asset") === "missing", "the 404 of always stays «missing»");
  const t3 = U.transitOf(404, { state: "in_transit", room: "r", home: { node: "pi-campo", room: null, since: "" } });
  const p3 = U.transitPhrase(t3, NOW);
  ok(p3.sub.length === 0 && p3.head[0] === "pt136.transit.from" && p3.head[1].node === "pi-campo" && !p3.long, "home.room null and since empty: only «On its way from pi-campo»", p3);
  const p1 = U.transitPhrase(t1, NOW);
  ok(p1.sub.map((x) => x[0]).join() === "pt136.transit.room,pt136.transit.since" && p1.sub[1][1].date === "2026-12-27" && !p1.long, "room and since said under it, smaller", p1);
  const p5 = U.transitPhrase({ ...t1, room: null, since: new Date(NOW - 5 * DAY - 3600000).toISOString() }, NOW);
  ok(p5.long && p5.sub[0][0] === "pt136.transit.long" && p5.sub[0][1].n === 5, "five days on its way: said in another tone («on its way for 5 days»)", p5);
  const p3d = U.transitPhrase({ ...t1, since: new Date(NOW - 3 * DAY).toISOString() }, NOW);
  ok(!p3d.long, "three days are not yet «long» (beyond three)");
  // where-files
  const f = (key, places = [], o = {}) => ({ key, sha256: key, size: 1, class: "master", resources: [`r-${key}`], names: [key], count: places.filter((p) => p.counts).length,
    off_computer: places.filter((p) => p.counts && p.off_computer).length, safe: false, remakeable: false, places, references: 0, ...o });
  const hx = (c) => c.repeat(64);
  const room = { id: "room:n|r", kind: "room", role: "other", how: "bytes", off_computer: true, counts: true };
  const vol = { id: "volume:A", kind: "volume", role: "work", how: "size", off_computer: false, counts: true };
  const safe = (k) => ({ ...f(`sha256:${hx(k)}`, [vol, room]), safe: true });
  const away = { [hx("a")]: { node: "pi-campo", room: "podere-sette", since: "2026-12-27T03:51:12Z" }, [hx("b")]: { node: "pi-campo", room: null, since: "" } };
  const ans = { summary: {}, places: {}, checked_at: "2026-12-27T11:00:00Z", check: "size", node: "held",
    files: [f(`sha256:${hx("a")}`), f(`sha256:${hx("b")}`), f(`sha256:${hx("c")}`), safe("d")], transit: away };
  const hl = W.headline(ans);
  ok(hl.transit === 2 && hl.missing === 1 && hl.transitFrom.join() === "pi-campo", `the headline counts 2 on their way apart, 1 missing (the 404 of always): ${JSON.stringify({ transit: hl.transit, missing: hl.missing })}`);
  const gs = W.groups(ans).map((g) => [g.key, g.n, g.action]);
  ok(JSON.stringify(gs.filter((g) => g[0] === "in_transit" || g[0] === "missing")) === JSON.stringify([["in_transit", 2, "none"], ["missing", 1, "search"]]), "a group of their own, with no action (no «retry»); «missing» keeps only the lost one", gs);
  const onlyAway = { ...ans, files: [ans.files[0], ans.files[1], safe("d")] };
  const LT = W.lineOf(onlyAway);
  ok(LT.state === "in_transit" && LT.tone === "neutral" && LT.action === null && !LT.hl.green, "the line: «on their way», neutral, no action, never green", LT);
  ok(W.lineOf({ ...onlyAway, transit: {} }).state === "at_risk", "the same files without the node's word: «in no place» (at risk), as before");
  ok(W.lineOf({ ...onlyAway, files: [safe("d")] }).state === "safe", "once arrived and counted, the line can be safe again");
  // load-failure: the 3D model's HEAD says it
  const probes = { head: async () => ({ status: 404, transit: { node: "pi-campo", room: null, since: "" } }), health: async () => null, wanted: 1 };
  const lf = await L.diagnose("US 42", "https://nodo.test/em/v1/rooms/r/asset/sha256:" + hx("e"), { response: { status: 404 } }, probes);
  ok(lf.cause === "transit" && lf.transit?.node === "pi-campo", "a model's 404 with X-EM-State on its HEAD: «transit», not «missing»", lf);
  const lf2 = await L.diagnose("US 42", "https://nodo.test/em/v1/rooms/r/asset/sha256:" + hx("e"), { response: { status: 404 } }, { ...probes, head: async () => ({ status: 404 }) });
  ok(lf2.cause === "missing", "…and without it, the 404 of always: «missing»", lf2);
}

// ════ 2 · the bridge (tools/em_places.py), a fake node ═══════════════════════
if (!fs.existsSync(process.env.S3DGRAPHY_DIR ?? new URL("../../../s3Dgraphy/", import.meta.url).pathname)) part("venv", "2 · the bridge asks the node");
else {
  console.log("· 2 · the bridge asks the node");
  const S3D = process.env.S3DGRAPHY_DIR ?? new URL("../../../s3Dgraphy/", import.meta.url).pathname;
  const PY = process.env.PYTHON ?? (fs.existsSync(`${S3D}.venv/bin/python`) ? `${S3D}.venv/bin/python` : "python3");
  const r = spawnSync(PY, ["-I", "-c", `
import sys, json, io, urllib.error
sys.path.insert(0, ${JSON.stringify(TOOLS)})
sys.path.insert(0, ${JSON.stringify(S3D + "src")})
import em_places as P
A, B, C, D = "a"*64, "b"*64, "c"*64, "d"*64
doc = {"graph": {"nodes": [{"id": k, "node_type": "resource", "data": {"url": f"https://n/v1/rooms/scavo/asset/sha256:{h}", "checksum": f"sha256:{h}"}} for k, h in (("ra", A), ("rb", B), ("rc", C), ("rd", D))], "edges": []}}
asked = []
class Hdr(dict):
    def get(self, k, d=None): return dict.get(self, k, d)
def fake(req, timeout=0):
    url, m = req.full_url, req.get_method()
    asked.append((m, url.rsplit("/", 1)[-1][:14]))
    if url.endswith("/v1/assets/held"):
        return io.BytesIO(json.dumps({"held": [f"sha256:{D}"]}).encode())
    h = url.rsplit(":", 1)[-1]
    if h == A: raise urllib.error.HTTPError(url, 404, "nf", Hdr({"X-EM-State": "in_transit", "X-EM-From-Node": "pi-campo", "X-EM-From-Room": "podere-sette", "X-EM-Since": "2026-12-27T03:51:12Z"}), None)
    if h == B: raise urllib.error.HTTPError(url, 404, "nf", Hdr({"X-EM-State": "in_transit", "X-EM-From-Node": "pi-campo"}), None)
    raise urllib.error.HTTPError(url, 404, "nf", Hdr({}), None)
class Ctx:
    def __init__(s, b): s.b = b
    def __enter__(s): return s.b
    def __exit__(s, *a): return False
def urlopen(req, timeout=0):
    return Ctx(fake(req, timeout))
tr = {}
has, said = P.node_answers(doc, {"base": "https://n", "room_id": "scavo"}, urlopen=urlopen, transit=tr)
print(json.dumps({"said": said, "transit": tr, "has": [has("n", "scavo", h) for h in (A, B, C, D)], "heads": [x for x in asked if x[0] == "HEAD"]}))
`], { encoding: "utf-8" });
  if (r.status !== 0) console.log(r.stderr.slice(-1500));
  const j = JSON.parse(r.stdout || "{}");
  ok(j.said === "held" && JSON.stringify(j.has) === "[false,false,false,true]", "the node asked once (held): three not held, one held", j);
  ok(j.heads?.length === 3, `the three not held asked by their HEAD (${j.heads?.length})`, j.heads);
  ok(j.transit?.["a".repeat(64)]?.room === "podere-sette" && j.transit?.["b".repeat(64)]?.room === null && j.transit?.["b".repeat(64)]?.since === "" && !j.transit?.["c".repeat(64)],
    "X-EM-State read: two on their way (one with its room, one without room and since), the third the 404 of always", j.transit);
}

// ════ 3 · the page, against a fake node ══════════════════════════════════════
async function loadPw() {
  for (const t of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!t) continue;
    try { const m = await import(t); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const pw = await loadPw();
if (!pw || !fs.existsSync(path.join(DIST, "index.html"))) {
  part([!pw && "playwright", !fs.existsSync(path.join(DIST, "index.html")) && "build"], "the page");
} else {
  const server = createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    let p = u.pathname.replace(/^\/em\/studio\/?/, "/");
    if (p === "/" || p === "") p = "/index.html";
    const file = path.join(DIST, path.normalize(p));
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const APP = `http://127.0.0.1:${server.address().port}/em/studio/`;
  const NODE = "https://nodo.test/em";
  const ROOM = "prova-pt136";
  const bytes = roomBytes();
  const A = stateA(bytes);
  const FRESH = bytes.photos[0], OLD = bytes.photos[1], LOST = bytes.photos[2];
  const now = Date.now();
  const SINCE_FRESH = new Date(now - 2 * 3600000).toISOString().replace(/\.\d+Z$/, "Z");
  const SINCE_OLD = new Date(now - 5 * DAY - 3600000).toISOString().replace(/\.\d+Z$/, "Z");
  const away = {
    [FRESH]: { node: "pi-campo", room: "podere-sette", since: SINCE_FRESH },
    [OLD]: { node: "pi-campo", room: null, since: SINCE_OLD },
    [bytes.model]: { node: "pi-campo", room: "podere-sette", since: SINCE_FRESH },
  };
  const H = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,HEAD,OPTIONS", "access-control-expose-headers": "*" };
  const fakeNode = (seen) => async (r) => {
    const req = r.request();
    const u = new URL(req.url());
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: H });
    const auth = req.headers().authorization ?? "";
    const p = u.pathname.replace(/^\/em/, "");
    const good = auth === "Bearer AT-ticket";
    if (p === "/v1/health") return r.fulfill({ status: 200, headers: H, json: { service: "stratigraph-server", version: "1.6.0.dev181" } });
    if (p === "/v1/node") return r.fulfill({ status: 200, headers: H, json: { service: "stratigraph-server", name: "nodo-di-prova", kind: "institutional", auth: "keycloak" } });
    if (p === "/v1/auth-config") return r.fulfill({ status: 200, headers: H, json: { issuer: "https://nodo.test/realms/em-dev", client_id: "em-console",
      authorization_endpoint: "https://nodo.test/realms/em-dev/protocol/openid-connect/auth", token_endpoint: "https://nodo.test/realms/em-dev/protocol/openid-connect/token", enforcing: true } });
    if (p === "/v1/handoff/redeem") return r.fulfill({ status: 200, headers: H, json: { access_token: "AT-ticket", token_type: "Bearer", expires_in: 900 } });
    if (p === "/v1/whoami") return good ? r.fulfill({ status: 200, headers: H, json: { orcid: null, name: "Prova", enforcing: true } }) : r.fulfill({ status: 401, headers: H, json: { detail: "no token" } });
    const mOpen = /^\/v1\/rooms\/([^/]+)\/open$/.exec(p);
    if (mOpen) return r.fulfill({ status: good ? 200 : 401, headers: H, json: good ? { room: mOpen[1], role: "editor" } : { detail: "no token" } });
    const mA = /^\/v1\/rooms\/([^/]+)\/asset\/sha256:([0-9a-f]{64})$/.exec(p);
    if (mA) {
      seen.assets.push({ hex: mA[2], method: req.method(), auth });
      if (!good) return r.fulfill({ status: 401, headers: H, json: { detail: "missing or invalid token" } });
      const tr = away[mA[2]];
      if (tr) {
        const hh = { ...H, "X-EM-State": "in_transit", "X-EM-From-Node": tr.node, ...(tr.room ? { "X-EM-From-Room": tr.room } : {}), ...(tr.since ? { "X-EM-Since": tr.since } : {}) };
        if (req.method() === "HEAD") return r.fulfill({ status: 404, headers: hh, body: "" });
        return r.fulfill({ status: 404, headers: hh, json: { detail: `sha256:${mA[2]} is on its way, not lost`, state: "in_transit", room: ROOM, home: tr } });
      }
      const f = mA[2] === LOST ? null : bytes.files.get(mA[2]);
      if (!f) return r.fulfill({ status: 404, headers: H, json: { detail: `no asset sha256:${mA[2]}` } });
      return r.fulfill({ status: 200, headers: { ...H, "content-type": f.type }, body: f.bytes });
    }
    return r.fulfill({ status: 404, headers: H, json: {} });
  };
  const relay = (seen) => (ws) => {
    seen.ws = ws;
    const host = { tool: "stratigraph-server", file: ROOM, room: ROOM, connection_id: "c1", role: "editor", can_write: true };
    ws.onMessage((raw) => {
      let m; try { m = JSON.parse(String(raw)); } catch { return; }
      if (m.type === "client_info") ws.send(JSON.stringify({ v: 2, type: "host_info", source: "em-server", payload: host }));
      if (m.type === "request_snapshot") ws.send(JSON.stringify({ v: 2, type: "snapshot", source: "em-server", payload: { doc: container(stateA(bytes).graph), host } }));
    });
    ws.send(JSON.stringify({ v: 2, type: "snapshot", source: "em-server", payload: { doc: container(stateA(bytes).graph), host } }));
  };
  // a fake bridge: its health and «Where the files are» with the node's word (what em_places.py answers)
  const bridge = async (r) => {
    const u = new URL(r.request().url());
    const BH = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: BH });
    if (u.pathname === "/health") return r.fulfill({ status: 200, headers: BH, json: { ok: true, bridge_level: 119 } });
    if (u.pathname === "/places/where") {
      const file = (hex, names, o = {}) => ({ key: `sha256:${hex}`, sha256: `sha256:${hex}`, size: 1000, class: "master", resources: [names], names: [names], count: 0,
        off_computer: 0, safe: false, remakeable: false, places: [], references: 0, ...o });
      const roomPlace = { id: `room:${NODE}|${ROOM}`, kind: "room", role: "other", where: `${NODE} · ${ROOM}`, how: "bytes", off_computer: true, counts: true };
      const volPlace = { id: "volume:A", kind: "volume", role: "work", where: "Macintosh HD", how: "size", off_computer: false, counts: true };
      return r.fulfill({ status: 200, headers: BH, json: { ok: true, summary: {}, node: "held", checked_at: new Date().toISOString(), check: "size",
        places: { work: "volume:A", places: [{ id: "volume:A", kind: "volume", role: "work", where: "Macintosh HD" }, { id: roomPlace.id, kind: "room", role: "other", where: roomPlace.where }] },
        files: [file(FRESH, "scatto-001"), file(OLD, "scatto-002"), file(LOST, "scatto-003"),
                { ...file(bytes.photos[3], "scatto-004", { count: 2, off_computer: 1, safe: true }), places: [volPlace, roomPlace] }],
        transit: { [FRESH]: away[FRESH], [OLD]: away[OLD] } } });
    }
    return r.fulfill({ status: 404, headers: BH, json: { error: "not here" } });
  };

  const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
  const engines = [
    { name: "en-1440", lang: "en", engine: "chromium", ctx: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
    { name: "it-ipad", lang: "it", engine: "webkit", ctx: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false,
      userAgent: "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1" } },
  ];
  const WORDS = {
    en: { fresh: "On its way from pi-campo", room: "room podere-sette there", long: "on its way for 5 days", strip: "2 on their way from pi-campo",
          lost: "not in the room's store", line: "2 files on their way from pi-campo: not here yet, not lost", log: "it arrives with the next full delivery" },
    it: { fresh: "In arrivo da pi-campo", room: "la stanza podere-sette là", long: "in viaggio da 5 giorni", strip: "2 in arrivo da pi-campo",
          lost: "non è nel deposito della stanza", line: "2 file in arrivo da pi-campo: non ancora qui, non perduti", log: "arriva con la prossima consegna completa" },
  };
  for (const E of engines) {
    console.log(`· 3 · ${E.name} (${E.engine})`);
    const Wd = WORDS[E.lang];
    const browser = E.engine === "webkit" ? await pw.webkit.launch()
      : await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
    const seen = { assets: [], ws: null };
    const ctx = await browser.newContext({ ...E.ctx, ignoreHTTPSErrors: true });
    await ctx.route("https://nodo.test/**", fakeNode(seen));
    await ctx.route(/localhost:8765|127\.0\.0\.1:8765/, bridge);
    await ctx.routeWebSocket(/nodo\.test/, relay(seen));
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(String(e))) errors.push(String(e).slice(0, 300)); });
    await page.addInitScript((lang) => { try { if (!sessionStorage.getItem("probe")) { localStorage.clear(); localStorage.setItem("emstudio.locale", lang); sessionStorage.setItem("probe", "1"); } } catch { /* */ } }, E.lang);
    await page.goto(`${APP}?server=${encodeURIComponent(NODE)}&room=${ROOM}&ticket=T-PT136-biglietto-di-prova`);
    await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes?.length ?? 0) > 0, null, { timeout: 90000 }).catch(() => {});
    ok((await page.evaluate(() => window.__EM_DRAG__.pt109().room)) === ROOM, `${E.name} · in the room through the web door`);
    // ── the strip of US1 ────────────────────────────────────────────────────
    await page.evaluate(() => window.__EM_DRAG__.select("US1"));
    await page.waitForFunction(() => { const s = window.__EM_DRAG__.pt109().strip[0]; return s && s.thumbs.filter((t) => t.src === "blob:" || t.why).length >= 3; }, null, { timeout: 30000 }).catch(() => {});
    const s1 = await page.evaluate(() => window.__EM_DRAG__.pt109().strip[0] ?? null);
    const by = Object.fromEntries((s1?.thumbs ?? []).map((x) => [x.key, x]));
    ok(by["scatto-001"]?.why === "transit" && by["scatto-002"]?.why === "transit" && by["scatto-003"]?.why === "missing",
      `${E.name} · two photographs on their way, the third the 404 of always («missing»)`, by);
    const look = await page.evaluate(() => {
      const q = (k) => document.querySelector(`.insp-media-strip [data-ms-item="${k}"]`);
      const g = (k) => q(k)?.querySelector(".insp-ui-glyph")?.textContent ?? "";
      return { t1: q("scatto-001")?.title ?? "", t2: q("scatto-002")?.title ?? "", t3: q("scatto-003")?.title ?? "", g1: g("scatto-001"), g2: g("scatto-002"), g3: g("scatto-003"),
        long2: q("scatto-002")?.classList.contains("long") ?? false, transitLine: document.querySelector(".insp-media-strip .ims-transit")?.textContent ?? "",
        unreadLine: document.querySelector(".insp-media-strip .ims-unread")?.textContent ?? "",
        retry: [...document.querySelectorAll(".insp-media-strip button")].filter((b) => /retry|riprova|try again/i.test(b.textContent ?? "")).length };
    });
    ok(look.t1.startsWith(Wd.fresh) && look.t1.includes(Wd.room), `${E.name} · «${look.t1.replace(/\n/g, " · ")}»`, look);
    ok(look.t2.startsWith(Wd.fresh) && look.t2.includes(Wd.long) && look.long2 && !look.t2.includes(E.lang === "it" ? "la stanza" : "room "), `${E.name} · the long wait said, no room (null): «${look.t2.replace(/\n/g, " · ")}»`, look);
    ok(look.g1 === "⧗" && look.g2 === "⧗" && look.g3 !== "⧗", `${E.name} · the sign of waiting (⧗) on the two on their way, the file glyph on the lost one`, look);
    ok(look.t3.includes(Wd.lost), `${E.name} · the lost one says what it said before: «${look.t3.split("\n")[0]}»`);
    ok(look.transitLine.includes(Wd.strip) && look.unreadLine.startsWith(E.lang === "it" ? "1 " : "1 "), `${E.name} · the strip counts them apart: «${look.transitLine}» · «${look.unreadLine}»`, look);
    ok(look.retry === 0, `${E.name} · no «retry» button`);
    await page.screenshot({ path: path.join(SHOTS, `transit-${E.name}-1-strip.png`) });
    // ── the big viewer on the photograph on its way ─────────────────────────
    await page.evaluate(() => window.__EM_DRAG__.openMediaViewer("US1", "scatto-001"));
    await page.waitForFunction(() => !!document.querySelector(".mv-transit"), null, { timeout: 20000 }).catch(() => {});
    const mv = await page.evaluate(() => ({ text: document.querySelector(".mv-transit")?.textContent ?? "", small: document.querySelector(".mv-transit small")?.textContent ?? "",
      retry: [...document.querySelectorAll(".mv-box button, .mv-big ~ button")].filter((b) => /retry|riprova/i.test(b.textContent ?? "")).length }));
    ok(mv.text.startsWith(`⧗ ${Wd.fresh}`) && mv.small.includes(Wd.room), `${E.name} · the viewer: «${mv.text}»`, mv);
    await page.screenshot({ path: path.join(SHOTS, `transit-${E.name}-2-viewer.png`) });
    await page.keyboard.press("Escape");
    // ── the model on its way: the Space ─────────────────────────────────────
    await page.evaluate(() => window.__EM_DRAG__.openSpace());
    await page.waitForTimeout(2000);
    // the placement says its four origins (since PT132 a registration that does not is «to be completed», not drawn)
    const ops = opsAtoB(A.MODEL).map((op) => op.op === "add_node" && op.id === "REG42"
      ? { ...op, node: { ...op.node, data: { ...op.node.data, levelling_origin: "prior", orientation_origin: "prior", position_origin: "prior" } } } : op);
    for (const op of ops) seen.ws.send(JSON.stringify({ v: 2, type: "op", source: "em-server", graph_id: "pt109", payload: op }));
    await page.waitForFunction(() => !!document.querySelector('[data-skey="rm:RM42"] .uo-wait'), null, { timeout: 30000 }).catch(() => {});
    if (process.env.PT136_DEBUG) console.log(await page.evaluate(() => ({ rows: [...document.querySelectorAll("[data-skey]")].map((x) => x.dataset.skey + ":" + (x.querySelector(".uo-fail")?.textContent ?? "")), sp: window.__EM_DRAG__.spaceNow() })));
    const row = await page.evaluate(() => { const f = document.querySelector('[data-skey="rm:RM42"] .uo-fail'); return f ? { text: f.textContent, title: f.title, wait: f.classList.contains("uo-wait") } : null; });
    ok(row?.wait && row.text.startsWith(`⧗ ${Wd.fresh}`), `${E.name} · the model's Outliner row: «${row?.text}» (the sign of waiting, not ⚠)`, row);
    const heads = seen.assets.filter((x) => x.hex === bytes.model && x.method === "HEAD");
    ok(heads.length >= 1 && heads.every((x) => x.auth === "Bearer AT-ticket"), `${E.name} · the model's HEAD asked signed (${heads.length})`, heads);
    const logs = await page.evaluate(() => window.__EM_DRAG__.logTail(60));
    const said = logs.filter((l) => l.includes(Wd.log));
    ok(said.length === 1 && said[0].startsWith("info") && !logs.some((l) => /^warn .*RM42|^warn .*US 42.*404/.test(l)), `${E.name} · the Log says it once, as news: «${(said[0] ?? "").slice(5, 160)}»`, logs.slice(-6));
    await page.screenshot({ path: path.join(SHOTS, `transit-${E.name}-3-space.png`) });
    // ── «Where the files are» with the bridge's answer ──────────────────────
    await page.evaluate(() => window.__EM_DRAG__.openWhere("graph_files"));
    await page.waitForFunction(() => { const s = window.__EM_DRAG__.whereState(); return s.phase === "" && (s.headline?.transit ?? 0) > 0; }, null, { timeout: 30000 }).catch(() => {});
    const ws = await page.evaluate(() => window.__EM_DRAG__.whereState());
    ok(ws.headline?.transit === 2 && ws.headline?.missing === 1 && !ws.headline?.green, `${E.name} · «Where the files are»: 2 on their way, 1 in no place, not green`, ws.headline);
    ok(JSON.stringify(ws.groups.filter((g) => g[0] === "in_transit" || g[0] === "missing")) === JSON.stringify([["in_transit", 2], ["missing", 1]]), `${E.name} · their own group, apart from «in no place»`, ws.groups);
    const ui = await page.evaluate(() => {
      const g = document.querySelector('[data-group="in_transit"]');
      return { line: document.querySelector('[data-wf="line"]')?.textContent ?? "", group: g?.textContent ?? "", buttons: g ? g.querySelectorAll("button").length : -1 };
    });
    ok(ui.group.length > 0 && ui.buttons === 0, `${E.name} · the group: «${ui.group}», no button`, ui);
    ok(ui.line.includes(E.lang === "it" ? "2 in arrivo da pi-campo" : "2 on their way from pi-campo"), `${E.name} · the line says them beside the rest: «${ui.line.slice(0, 200)}»`, ui);
    await page.locator('[data-group="in_transit"]').first().click().catch(() => {});
    await page.waitForTimeout(400);
    const rowsW = await page.evaluate(() => [...document.querySelectorAll(".wf-file .wf-w.transit")].map((x) => ({ text: x.textContent, title: x.title })));
    ok(rowsW.length === 2 && rowsW.every((x) => x.text.startsWith(`⧗ ${Wd.fresh}`)) && rowsW.some((x) => x.title.includes(Wd.long)), `${E.name} · each file says where it is coming from («${rowsW[0]?.text}»), the old one its days`, rowsW);
    await page.screenshot({ path: path.join(SHOTS, `transit-${E.name}-4-where.png`) });
    ok(!errors.length, `${E.name} · no page error`, errors);
    await browser.close();
  }
  server.close();
}

if (failures.length) { console.log(`check-pt136-transit: ${failures.length} FAILED of ${checks}`); process.exit(1); }
console.log(`check-pt136-transit: ${checks} checks passed`);
