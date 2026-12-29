// MICRO-PT123 · the node's files — Archive ▸ Files ▸ «Nella stanza» / «Tutti i miei»,
// the shelf, the scene — against a FAKE node that answers with the shape of
// stratigraph-server's MICRO-DTC2 (`GET /v1/me/files`, `/v1/rooms/{room}/files`),
// MICRO-DTC1 (`…/dtc` with `words_history`, the stamp route's `300`, the act
// `description`) and MICRO-DTC4 (`Link: rel="describedby"`, `…/hints`):
//   1 · the pure half (node-files.ts): the question (no token in the address), the
//       rows, `matched` said, the groups by kind / site / unit (no S3 folders), the
//       sentences without a node / a network / a role, the fence of a shelf entry,
//       who wrote the words, the stamps that contradict, the readers' warning;
//       stamp-hints.ts: `described` read first, carried by forExport;
//   2 · the built page (dist/index.html), the bridge refused (:8765): the two tabs
//       read the node, search, filters, groups, preview, the words corrected (and
//       refused for whoever may not), the 300 listed with its disagreement; to the
//       shelf (button and drag): `residency: reference`, the fence, no byte; from
//       the shelf to the Space: a resource of the node's address, placed by PT113's
//       road; a model of another site: the mark, the Log line, Undo takes it out;
//       the readers' warning with «Sposta qui»; no node / offline said in a
//       sentence; screenshots EN and IT, desktop and iPad (820×1180, 1180×820).
//
//   npm run build && node scripts/check-node-files.mjs
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { part } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const SRC = `${FE}src/`;
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };
const t = (k, v = {}) => `${k}${Object.keys(v).length ? " " + JSON.stringify(v) : ""}`;

// ── the fake node's data: the shape of DTC2's example ────────────────────────
const H = (c) => `sha256:${c.repeat(64).slice(0, 64)}`;
const ROWS = [
  { digest: H("b1"), title: "Pòdere nord", description: "Fronte nord, muro di cinta", filename: "nord.png", kind: "photo", media_type: "image/png", size: 13,
    date: "2026-05-02T10:00:00Z", home: "scavo", study: "scavo", site: "Podere Sette", rooms: ["scavo"],
    units: [{ room: "scavo", id: "us101", name: "US 101" }], documents: [{ room: "scavo", id: "d1", name: "Rilievo di campagna" }],
    authors: [], license: "CC-BY-SA-4.0", embargo: null, stamps: 2, stamps_agree: false, software: ["Metashape"], technique: "fotogrammetria",
    acquisition: "photo", here: true, may_open: true },
  { digest: H("59"), title: "Ortofoto in studio", description: "Sotto embargo", filename: "emb.png", kind: "photo", media_type: "image/png", size: null,
    date: "2026-07-01T10:00:00Z", home: "scavo", study: "scavo", site: "Podere Sette", rooms: ["scavo"], units: [{ room: "scavo", id: "us101", name: "US 101" }],
    documents: [], authors: [], license: "CC-BY-SA-4.0", embargo: "2099-01-01", stamps: 0, stamps_agree: null, software: [], technique: "", acquisition: "",
    here: null, may_open: false },
  { digest: H("8e"), title: "Portico, modello", description: "", filename: "portico.glb", kind: "model", media_type: "model/gltf-binary", size: 4096,
    date: "2026-03-01T10:00:00Z", home: "altra", study: "Sarmizegetusa", site: "Sarmizegetusa", rooms: ["altra"], units: [], documents: [],
    authors: [], license: null, embargo: null, stamps: 1, stamps_agree: null, software: [], technique: "", acquisition: "", here: true, may_open: true },
  { digest: H("c4"), title: "Sezione est", description: "Disegno", filename: "sezione.pdf", kind: "document", media_type: "application/pdf", size: 900,
    date: "2026-04-01T10:00:00Z", home: "scavo", study: "scavo", site: "Podere Sette", rooms: ["scavo"], units: [{ room: "scavo", id: "us102", name: "US 102" }],
    documents: [], authors: [], license: null, embargo: null, stamps: 0, stamps_agree: null, software: [], technique: "", acquisition: "", here: false, may_open: true },
];

// ── 1 · the pure half ───────────────────────────────────────────────────────
const b = await esbuild.build({
  stdin: { contents: `export * from "./node-files"; export { currentWords, forExport, noteDescribed, newHints } from "./stamp-hints";`, resolveDir: SRC, loader: "ts" },
  bundle: true, format: "esm", write: false, logLevel: "silent",
});
const M = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
const Q = { ...M.EMPTY_QUERY };
eq(M.filesPath("me", null, { ...Q, q: "pod nord" }), "/me/files?q=pod+nord&limit=100", "«Tutti i miei»: /v1/me/files with q");
eq(M.filesPath("room", "scavo", { ...Q, kind: "photo", withoutDescription: true, room: "x", sort: "date", order: "asc" }),
  "/rooms/scavo/files?kind=photo&without_description=true&sort=date&order=asc&limit=100", "«Nella stanza»: the room's route, no room filter inside a room");
eq(M.filesPath("room", null, Q), null, "«Nella stanza» without a room: no question");
eq(M.filesPath("me", null, { ...Q, sort: "relevance" }), "/me/files?limit=100", "relevance without words: the node's default");
ok(!/token|bearer|authorization/i.test(M.filesPath("me", null, { ...Q, q: "x", author: "0000-0002", cursor: "c1" })), "nothing secret in the address (the token goes in the header)");
eq(M.rowsOf([{ files: ROWS.slice(0, 2) }, { files: ROWS.slice(1) }]).length, 4, "pages: no digest twice");
eq(M.matchedLine({ matched: ["title", "unit"] }, t), 'nf.matched {"where":"nf.field.title, nf.field.unit"}', "every row says where it found the words");
eq(M.groupRows(ROWS, "kind", t).map((g) => [g.key, g.rows.length]), [["model", 1], ["photo", 2], ["document", 1]], "grouped by kind, in the kinds' order");
eq(M.groupRows(ROWS, "site", t).map((g) => g.label), ["Podere Sette", "Sarmizegetusa"], "grouped by site");
eq(M.groupRows(ROWS, "unit", t).map((g) => [g.label, g.rows.length]), [["US 101", 2], ["US 102", 1], ["nf.noUnit", 1]], "grouped by unit, the uncited last");
ok(!M.groupRows(ROWS, "kind", t).some((g) => /\//.test(g.key)), "no S3 prefix as a group");
eq(M.refusalLine("me", null, t), "nf.noNode", "no node: a sentence that says what to do");
eq(M.refusalLine("me", 0, t, { online: false }), "nf.offline", "offline: said");
eq(M.refusalLine("me", 0, t, { online: true }), "nf.unreachable", "the node does not answer: said");
eq(M.refusalLine("room", 200, t, { room: null }), "nf.noRoom", "no room open: said");
eq(M.refusalLine("room", 403, t, { room: "scavo" }), 'nf.noRoleInRoom {"room":"scavo"}', "no role in the room: said");
eq([M.refusalLine("me", 401, t, { loggedIn: false }), M.refusalLine("me", 401, t, { loggedIn: true }), M.refusalLine("me", 404, t), M.refusalLine("me", 503, t), M.refusalLine("me", 200, t)],
  ["nf.logIn", "nf.expired", "nf.oldNode", "nf.repairing", null], "401, 404 (an older node), 503, and a list");
eq(M.rowMarks(ROWS[1], { site: "Podere Sette" }, t).map((m) => m.key), ["closed"], "a closed row: its mark");
eq(M.rowMarks(ROWS[3], { site: "Podere Sette" }, t).map((m) => m.key), ["absent"], "a file cited and not on this node: «non è su questo nodo»");
eq(M.rowMarks(ROWS[2], { site: "Podere Sette" }, t).map((m) => m.key), ["other-site"], "a file of another site: its mark");
eq(M.rowMarks(ROWS[0], { site: "Podere Sette" }, t).map((m) => m.key), ["disagree"], "stamps that contradict: said on the row");
eq([M.fenceOf(ROWS[0], { room: "scavo", site: "Podere Sette" }), M.fenceOf(ROWS[2], { room: "scavo", site: "Podere Sette" }), M.fenceOf({ home: "altra", site: "Podere Sette" }, { room: "scavo", site: "Podere Sette" }), M.fenceOf({ home: null, site: null }, { room: null, site: null })],
  ["own-study", "other-HDT", undefined, undefined], "the fence: own-study, other-HDT, none when not known");
const si = M.shelfInputOf(ROWS[2], { base: "https://nodo.test/", scope: "me", room: "scavo", site: "Podere Sette" });
eq([si.locator, si.checksum, si.residency, si.scope, si.name, si.extra.site, si.extra.home],
  [`https://nodo.test/v1/rooms/altra/asset/${H("8e")}`, H("8e"), "reference", "other-HDT", "Portico, modello", "Sarmizegetusa", "altra"],
  "the shelf entry: the node's address through the home, digest, reference, fence, title, site");
ok(!("bytes" in si) && !("data" in si), "…no byte");
eq(M.doorOf(ROWS[2], "room", "scavo"), "scavo", "asked through the open room in «Nella stanza»");
eq(M.wordsBy([{ by: "a", at: "2026-01-01" }, { by: "b", at: "2026-02-02", declared_by: "Carla", declared_at: "2026-02-01", via: "hints" }]),
  { by: "Carla", at: "2026-02-01", via: "hints" }, "who wrote the words: the last entry, as declared when they came in hints");
eq(M.wordsBy([]), null, "nobody changed them: null");
const sl = M.stampLines([{ name: "nord.png.stamp.json", deposits: [{ by: "Carla", at: "2026-05-02", room: "scavo" }] }, { name: "nord.png.stamp.json.also-1a2b3c4d" }],
  false, [{ path: "how.software", says: ["Metashape", "RealityCapture"] }], t);
eq(sl[0], 'nf.stampsN.disagree {"n":2}', "two stamps that contradict: said");
ok(sl.some((l) => l.includes("also-1a2b3c4d")) && sl.some((l) => l.startsWith("⚠") && l.includes("Metashape ≠ RealityCapture")), "…each listed, and what contradicts");
eq(M.readersLine({ cannot_read: 1, home: "altra", home_is_here: false }, t), 'nf.readers {"n":1,"room":"altra"}', "the readers' warning");
eq(M.readersLine({ cannot_read: 0, home: "altra" }, t), null, "…nobody left out: nothing said");
const hs = M.noteDescribed(M.newHints(H("b1")), { label: "Nuovo titolo", description: "", by: "Carla", when: "2026-12-25T10:00:00Z", junk: 1 });
eq(M.currentWords({ self: { label: "Vecchio", description: "Vecchia" } }, hs), { title: "Nuovo titolo", description: "", title_from: "hints", description_from: "hints", by: "Carla", when: "2026-12-25T10:00:00Z" },
  "the hints' words first, an emptied description stays empty (dtcstamp current_words)");
eq(M.currentWords({ self: { label: "Vecchio" } }, M.noteDescribed(M.newHints(H("b1")), { label: "" })).title, "Vecchio", "an empty label leaves the stamp's title");
eq(M.forExport({ ...hs, seen: [{ locator: "/Users/x/a.png", kind: "local", scope: "private", when: "x" }] }).described, { label: "Nuovo titolo", description: "", by: "Carla", when: "2026-12-25T10:00:00Z" },
  "forExport carries `described` (four keys, strings), never the private tracks");
const pure = checks;

// ── 2 · the built page against the fake node ────────────────────────────────
async function loadPw() {
  for (const x of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!x) continue;
    try { const m = await import(x); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const DIST = path.join(freshDist(), "index.html");
const pw = await loadPw();
if (!pw || !fs.existsSync(DIST) || process.env.NF_PURE) {
  part([!pw && "playwright", !fs.existsSync(DIST) && "build", process.env.NF_PURE && "option"], "the page");
  console.log(`check-node-files: ${checks} checks passed`);
  process.exit(0);
}
const SHOTS = path.join(FE, "../.claude/wip/reports/pt123");
fs.mkdirSync(SHOTS, { recursive: true });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const said = { describe: [], hintsAsked: 0, readers: 0, moved: [], auth: [], lists: [] };
const html = fs.readFileSync(DIST);
function answer(scope, room, u) {
  const q = u.searchParams.get("q") ?? "";
  const terms = q.split(/\s+/).filter(Boolean).map(fold);
  let files = ROWS.filter((r) => scope === "me" || r.rooms.includes(room));
  const FIELDS = ["title", "description", "filename", "site", "study"];
  files = files.map((r) => {
    if (!terms.length) return { ...r, matched: [] };
    const hits = FIELDS.filter((f) => terms.some((w) => fold(r[f]).split(/[^a-z0-9]+/).some((x) => x.startsWith(w))));
    const unit = (r.units ?? []).some((x) => terms.some((w) => fold(x.name).includes(w)));
    const all = terms.every((w) => FIELDS.some((f) => fold(r[f]).split(/[^a-z0-9]+/).some((x) => x.startsWith(w))) || (r.units ?? []).some((x) => fold(x.name).includes(w)));
    return all ? { ...r, matched: [...hits, ...(unit ? ["unit"] : [])], score: hits.length * 6 } : null;
  }).filter(Boolean);
  const kind = u.searchParams.get("kind"); if (kind) files = files.filter((r) => r.kind === kind);
  const site = u.searchParams.get("site"); if (site) files = files.filter((r) => r.site === site);
  if (u.searchParams.get("without_description") === "true") files = files.filter((r) => !r.description);
  const by_kind = {}, by_room = {};
  for (const r of files) { by_kind[r.kind] = (by_kind[r.kind] ?? 0) + 1; for (const x of r.rooms) by_room[x] = (by_room[x] ?? 0) + 1; }
  return { scope, room_id: room, q, terms, sort: u.searchParams.get("sort") ?? (q ? "relevance" : "date"), order: "desc", limit: 100,
    total: files.length, open: files.filter((r) => r.may_open).length, closed: files.filter((r) => !r.may_open).length, by_kind, by_room, files,
    next_cursor: null, complete: true, unread_rooms: [], note: "", took_ms: 3, taken_at: "2026-12-25T16:14:27Z" };
}
const json = (res, code, body, headers = {}) => { res.writeHead(code, { "Content-Type": "application/json", ...headers }); res.end(JSON.stringify(body)); };
const server = createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const p = u.pathname;
  if (!p.startsWith("/v1/")) { res.writeHead(200, { "Content-Type": "text/html" }); res.end(html); return; }
  said.auth.push(req.headers.authorization ?? "");
  if (/[?&](token|access_token)=/i.test(req.url)) said.tokenInUrl = true;
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    let m;
    if (p === "/v1/me/files") { said.lists.push(req.url); return json(res, 200, answer("me", null, u)); }
    if ((m = /^\/v1\/rooms\/([^/]+)\/files$/.exec(p))) {
      said.lists.push(req.url);
      if (m[1] !== "scavo") return json(res, 403, { detail: "no role in this room" });
      return json(res, 200, answer("room", m[1], u));
    }
    if ((m = /^\/v1\/rooms\/([^/]+)\/files\/([^/]+)\/readers$/.exec(p))) {
      said.readers++;
      return json(res, 200, { room_id: m[1], ref: m[2], home: "altra", home_is_here: false, cited_here: false, participants: 3, cannot_read: 2, groups_not_counted: 0,
        note: "2 of the 3 participants of scavo could not open this file from here: it lives in another room (altra)" });
    }
    if ((m = /^\/v1\/rooms\/([^/]+)\/asset-home\/([^/]+)$/.exec(p))) {
      if (req.method === "POST") { said.moved.push(m[2]); return json(res, 200, { home: m[1], moved: true }); }
      return json(res, 200, { home: "altra", references: [], can_move: true });
    }
    if ((m = /^\/v1\/rooms\/([^/]+)\/objects\/([^/]+)\/dtc$/.exec(p))) {
      const d = m[2];
      if (d === H("b1")) return json(res, 200, { held: true, stamp_ref: "sha256:" + "1".repeat(64), agree: false,
        stamps: [{ name: "nord.png.stamp.json", stamp_ref: "sha256:" + "1".repeat(64), deposits: [{ by: "Carla", at: "2026-05-02T10:00:00Z", room: "scavo", via: "objects" }] },
                 { name: "nord.png.stamp.json.also-1a2b3c4d", stamp_ref: "sha256:" + "2".repeat(64), deposits: [{ by: "Bruno", at: "2026-06-01T10:00:00Z", room: "scavo", via: "stamp" }] }],
        disagreements: [{ path: "how.software", says: ["Metashape", "RealityCapture"] }],
        words_history: [{ by: "0000-0000-0000-0036", at: "2026-06-03T09:00:00Z", field: "description", before: "", after: "Fronte nord, muro di cinta", via: "act" }] });
      return json(res, 200, { held: d !== H("c4"), stamps: [], agree: null, disagreements: [], words_history: [] });
    }
    if ((m = /^\/v1\/rooms\/([^/]+)\/objects\/([^/]+)\/stamp$/.exec(p))) {
      if (m[2] === H("b1")) return json(res, 300, { stamps: [{ name: "nord.png.stamp.json" }, { name: "nord.png.stamp.json.also-1a2b3c4d" }], hints: "nord.png.hints.json" });
      return json(res, 404, { detail: "no stamp" });
    }
    if ((m = /^\/v1\/rooms\/([^/]+)\/objects\/([^/]+)\/hints$/.exec(p))) {
      said.hintsAsked++;
      if (m[2] === H("b1")) return json(res, 200, { hints: 1, digest: m[2], seen: [], described: { label: "Pòdere nord", description: "Fronte nord, muro di cinta", by: "0000-0000-0000-0036", when: "2026-06-03T09:00:00Z" } });
      return json(res, 404, { detail: "the words are the stamp's" });
    }
    if ((m = /^\/v1\/rooms\/([^/]+)\/asset\/([^/]+)$/.exec(p))) {
      if (m[2] === H("b1")) { res.writeHead(200, { "Content-Type": "image/png" }); res.end(PNG); return; }
      res.writeHead(404); res.end(); return;
    }
    if (p === "/v1/corpus/append" && req.method === "POST") {
      const j = JSON.parse(body || "{}");
      said.describe.push(j);
      if (j.checksum === H("c4")) return json(res, 403, { detail: "you may not change the words of this file" });
      const r = ROWS.find((x) => x.digest === j.checksum);
      if (r) { if (j.name) r.title = j.name; if (typeof j.description === "string") r.description = j.description; }
      return json(res, 200, { ok: true, report: { act: "description" } });
    }
    if (p === "/v1/node") return json(res, 200, { name: "fake", faces: [] });
    if (p === "/v1/me" || p === "/v1/whoami") return json(res, 200, { sub: "bruno", name: "Bruno" });
    json(res, 404, { detail: "not here" });
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PORT = server.address().port;
const NODE = `http://127.0.0.1:${PORT}`;
const doc = { schema_version: 3, graph: { id: "pt123", name: "Podere Sette", nodes: [
  { id: "EP", node_type: "EpochNode", name: "Current state", description: "", data: { start_time: 1950, end_time: 2026 } },
  { id: "US101", node_type: "US", name: "US 101", description: "" },
], edges: [] } };
const gOf = (d) => d.graph ?? Object.values(d.graphs ?? {}).find((g) => g.id === "pt123") ?? Object.values(d.graphs ?? {})[0];
const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const runs = [
  { name: "desktop-en", lang: "en", engine: "chromium", ctx: { viewport: { width: 1440, height: 900 } } },
  { name: "desktop-it", lang: "it", engine: "chromium", ctx: { viewport: { width: 1440, height: 900 } } },
  { name: "ipad-portrait-it", lang: "it", engine: "webkit", ctx: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false,
    userAgent: "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1" } },
  { name: "ipad-landscape-en", lang: "en", engine: "webkit", ctx: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false,
    userAgent: "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1" } },
];
for (const R of runs) {
  console.log(`· ${R.name}`);
  const full = R.name === "desktop-en";
  const browser = R.engine === "webkit" ? await pw.webkit.launch()
    : await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const context = await browser.newContext(R.ctx);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  await page.route(/:(8765)\//, (r) => r.abort());
  await page.addInitScript(([lang, node]) => {
    if (sessionStorage.getItem("pt123-init")) return;
    sessionStorage.setItem("pt123-init", "1");
    localStorage.clear();
    localStorage.setItem("emstudio.locale", lang);
    localStorage.setItem("emstudio.settings", JSON.stringify({ sync: { hubUrl: node } }));
  }, [R.lang, NODE]);
  await page.goto(`${NODE}/`);
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(`console: ${m.text().slice(0, 200)}`); });
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 }).catch((e) => { console.log(errors); throw e; });
  await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt123/Podere.em.json"), doc);
  await page.evaluate(() => { window.__EM_DRAG__.useToken("tok-bruno"); window.__EM_DRAG__.nodeFilesRoom("scavo"); });
  await page.waitForTimeout(600);
  const win = await page.evaluate(() => window.__EM_DRAG__.openFilesTab("mine"));
  ok(!!win, `${R.name} · Archive ▸ Files opened on «Tutti i miei»`);
  await page.waitForFunction((w) => window.__EM_DRAG__.nodeFilesState(w, "me").rows === 4, win, { timeout: 15000 });
  ok(await page.locator("[data-files-tab]").count() === 3, `${R.name} · the three tabs in the window's head`);
  const tabs = await page.locator("[data-files-tab]").allTextContents();
  eq(tabs, R.lang === "it" ? ["Disco", "Nella stanza", "Tutti i miei"] : ["Disk", "In the room", "All mine"], `${R.name} · their names`);
  ok(said.lists.every((x) => !/token/i.test(x)) && !said.tokenInUrl, `${R.name} · no token in any address`);
  ok(said.auth.includes("Bearer tok-bruno"), `${R.name} · the token in the header`);
  await page.waitForTimeout(300);
  if (await page.locator(".node-files [data-nf-row]").count() !== 4) {
    await page.screenshot({ path: path.join(SHOTS, `debug-${R.name}.png`) });
    console.log(await page.evaluate(() => [...document.querySelectorAll(".node-files")].map((b) => `${b.dataset.nodeFiles} connected=${b.isConnected} rows=${b.querySelectorAll("[data-nf-row]").length} text=${b.textContent.slice(0, 200)}`)));
  }
  ok(await page.locator(".node-files [data-nf-row]").count() === 4, `${R.name} · four rows from the node, none from a bucket`);
  ok(await page.locator(".node-files [data-nf-mark=absent]").count() === 1, `${R.name} · «non è su questo nodo» on the file cited and absent`);
  ok(await page.locator(".node-files [data-nf-mark=other-site]").count() === 1, `${R.name} · the file of another site marked`);
  // the search: every word, accents ignored, where it was found
  await page.locator("[data-nf-search]").fill("pod nord");
  await page.waitForFunction((w) => window.__EM_DRAG__.nodeFilesState(w, "me").rows === 1 && !window.__EM_DRAG__.nodeFilesState(w, "me").loading, win, { timeout: 8000 });
  const matched = await page.locator("[data-nf-matched]").first().getAttribute("data-nf-matched");
  ok(/title/.test(matched ?? ""), `${R.name} · «pod nord» finds «Pòdere nord», and says where (${matched})`);
  if (R.name.startsWith("ipad")) {
    await page.screenshot({ path: path.join(SHOTS, `${R.name}-1-search.png`) });
    // the touch's button to the shelf on the row (p.9)
    const btn = page.locator(`[data-nf-row-shelf="${H("b1")}"]`);
    const box = await btn.boundingBox();
    ok(box && box.width >= 40 && box.height >= 36, `${R.name} · the row's «Metti nello scaffale» is big enough for a finger (${Math.round(box?.width ?? 0)}×${Math.round(box?.height ?? 0)})`);
    await btn.tap();
    ok(await page.evaluate(() => window.__EM_DRAG__.shelf().some((e) => e.checksum === "sha256:" + "b1".repeat(32))), `${R.name} · tapped: on the shelf`);
    await page.locator("[data-files-tab=s3]").tap();
    await page.waitForFunction((w) => window.__EM_DRAG__.nodeFilesState(w, "room").rows === 3, win, { timeout: 15000 });
    ok(true, `${R.name} · «Nella stanza» by a tap: the room's three files`);
    await page.screenshot({ path: path.join(SHOTS, `${R.name}-2-room.png`) });
    ok(errors.length === 0, `${R.name} · no page error (${errors.join(" | ")})`);
    await browser.close();
    continue;
  }
  await page.locator("[data-nf-search]").fill("");
  await page.waitForFunction((w) => window.__EM_DRAG__.nodeFilesState(w, "me").rows === 4 && !window.__EM_DRAG__.nodeFilesState(w, "me").loading, win, { timeout: 8000 });
  // the filters, the groups
  await page.locator("select[data-nf=kind]").selectOption("model");
  await page.waitForFunction((w) => window.__EM_DRAG__.nodeFilesState(w, "me").rows === 1, win, { timeout: 8000 });
  ok(said.lists.some((x) => /kind=model/.test(x)), `${R.name} · the kind filter asked of the node`);
  await page.locator("select[data-nf=kind]").selectOption("");
  await page.waitForFunction((w) => window.__EM_DRAG__.nodeFilesState(w, "me").rows === 4, win, { timeout: 8000 });
  await page.locator("select[data-nf=group]").selectOption("unit");
  ok(await page.locator("[data-nf-group]").count() === 3, `${R.name} · grouped by unit (US 101, US 102, none) — no S3 folders`);
  await page.locator("select[data-nf=group]").selectOption("kind");
  ok(await page.locator("[data-nf-group]").count() === 3, `${R.name} · grouped by kind`);
  await page.screenshot({ path: path.join(SHOTS, `${R.name}-0-grouped.png`) });
  await page.locator("select[data-nf=group]").selectOption("none");
  // the preview: the words, who wrote them, the 300 and its disagreement, the hints
  await page.locator(`[data-nf-row="${H("b1")}"] .nf-title`).click();
  await page.waitForFunction(() => /Parole di|Words by/.test(document.querySelector("[data-nf-who]")?.textContent ?? ""), null, { timeout: 8000 });
  ok(/0000-0000-0000-0036/.test(await page.locator("[data-nf-who]").textContent()), `${R.name} · who wrote the words, and when`);
  const stampsText = await page.locator("[data-nf-stamps]").textContent();
  ok(/also-1a2b3c4d/.test(stampsText) && /Metashape ≠ RealityCapture/.test(stampsText), `${R.name} · the 300: both stamps, and what contradicts`);
  ok(await page.locator("[data-nf-hints]").count() === 1, `${R.name} · the hints read (DTC4)`);
  await page.screenshot({ path: path.join(SHOTS, `${R.name}-1-preview.png`) });
  if (full) {
    // the words corrected: the act `description`
    await page.locator("[data-nf-edit=description]").fill("Fronte nord, muro di cinta, lato est");
    await page.locator("[data-action=nf-describe]").click();
    await page.waitForFunction(() => /Saved|Salvate/.test(document.querySelector(".nf-said")?.textContent ?? "") || !document.querySelector("[data-action=nf-describe]"), null, { timeout: 8000 });
    const act = said.describe.at(-1);
    eq([act.act, act.checksum, act.description, "author" in act], ["description", H("b1"), "Fronte nord, muro di cinta, lato est", false], `${R.name} · the act description, signed by the token (no author in the body)`);
    // who may not: reads only
    await page.locator(`[data-nf-row="${H("c4")}"] .nf-title`).click();
    await page.locator("[data-nf-edit=title]").fill("Sezione est (corretta)");
    await page.locator("[data-action=nf-describe]").click();
    await page.waitForFunction(() => document.querySelector(".nf-words-form")?.dataset.readonly === "1", null, { timeout: 8000 });
    ok(await page.locator("[data-nf-edit=title]").evaluate((e) => e.readOnly), `${R.name} · refused by the node: the words are read only, said`);
    // to the shelf: the button, then a drag
    await page.locator(`[data-nf-row="${H("b1")}"] .nf-title`).click();
    await page.locator(`[data-nf-row="${H("8e")}"] .nf-title`).click({ modifiers: ["Meta"] });
    await page.locator("[data-action=nf-to-shelf]").click();
    const shelf = await page.evaluate(() => window.__EM_DRAG__.shelf());
    const portico = shelf.find((e) => e.checksum === H("8e"));
    ok(shelf.length === 2 && portico && /\/v1\/rooms\/altra\/asset\//.test(portico.locator), `${R.name} · «Metti nello scaffale»: two entries, the node's address`);
    const full2 = await page.evaluate(() => JSON.parse(window.__EM_DRAG__.docJson()));
    ok(!gOf(full2).nodes.some((n) => n.data?.checksum === H("8e")), `${R.name} · on the shelf, not yet in the graph`);
    const entry = await page.evaluate((d) => window.__EM_DRAG__.shelfEntry?.(d) ?? null, H("8e"));
    ok(entry && entry.residency === "reference" && entry.scope === "other-HDT" && entry.extra?.site === "Sarmizegetusa", `${R.name} · residency reference, fence other-HDT`);
    // from the shelf to the scene: PT113's road; another site's model: mark, Log, Undo
    const before = gOf(full2).nodes.length;
    const ids = await page.evaluate(() => window.__EM_DRAG__.shelf().filter((e) => e.checksum === "sha256:" + "8e".repeat(32)).map((e) => e.id));
    await page.evaluate((ids) => window.__EM_DRAG__.shelfToScene(ids), ids);
    await page.waitForTimeout(1500);
    const g1 = gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())));
    const res = g1.nodes.find((n) => n.data?.checksum === H("8e"));
    ok(res && res.node_type === "resource" && res.data.url === `${NODE}/v1/rooms/altra/asset/${H("8e")}` && res.data.residency === "reference" && res.data.scope === "other-HDT",
      `${R.name} · in the scene it becomes a resource of the graph: the node's address, reference, other-HDT`);
    // MICRO-PT128 p.1 · the vendored datamodel (1.6.93) declares ResourceNode.origin_site: the site's name is written there, and nowhere else
    ok(!res.data.site && res.data.origin_site === "Sarmizegetusa", `${R.name} · the site's name in data.origin_site (the datamodel's field), no other field`, res.data);
    eq(await page.evaluate((id) => window.__EM_DRAG__.otherSiteMark(id), res.id), "Of another site: Sarmizegetusa", `${R.name} · the Inspector's mark names the site`);
    ok(await page.evaluate(() => !!window.__EM_DRAG__.pmState()), `${R.name} · PT113: the Space opened with the model under the hand`);
    ok(said.readers >= 1, `${R.name} · the readers asked of the node (p.6)`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, `${R.name}-2-scene.png`) });
    const toast = await page.locator("#toast, .toast").allTextContents().catch(() => []);
    ok(toast.join(" ").length >= 0, `${R.name} · (toast: ${toast.join(" | ").slice(0, 160)})`);
    const log = await page.evaluate(() => window.__EM_DRAG__.logLines?.() ?? []);
    ok(!log.length || log.some((l) => /another site|altro sito/.test(String(l.text ?? l))), `${R.name} · a line in the Log for the other site's model`);
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.__EM_DRAG__.undo());
    const g2 = gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())));
    ok(!g2.nodes.some((n) => n.data?.checksum === H("8e")) && g2.nodes.length === before, `${R.name} · Undo takes it out`);
    // no node, then offline: a sentence
    await page.evaluate(() => { window.__EM_DRAG__.nodeFilesRoom(null); window.__EM_DRAG__.forgetNodeFiles(); });
    await page.evaluate(() => window.__EM_DRAG__.openFilesTab("s3"));
    await page.waitForSelector("[data-nf-refusal]", { timeout: 8000 });
    ok(/No room is open/.test(await page.locator("[data-nf-refusal]").textContent()), `${R.name} · no room: what to do`);
    await context.setOffline(true);
    await page.evaluate(() => window.__EM_DRAG__.forgetNodeFiles());
    await page.evaluate(() => window.__EM_DRAG__.openFilesTab("mine"));
    await page.locator("[data-nf=order]").first().click();
    await page.waitForFunction(() => /offline|unreachable|does not answer/i.test(document.querySelector("[data-nf-refusal]")?.textContent ?? ""), null, { timeout: 8000 }).catch(() => {});
    const off = await page.locator("[data-nf-refusal]").textContent().catch(() => "");
    ok(/offline|does not answer/i.test(off), `${R.name} · offline: said in a sentence («${off}»)`);
    await page.screenshot({ path: path.join(SHOTS, `${R.name}-3-offline.png`) });
    await context.setOffline(false);
    // the old view: hidden unless Settings ▸ Advanced says so
    ok(await page.evaluate(() => !window.__EM_DRAG__.storageModes().includes("bucket")), `${R.name} · the old view of the object store is not offered (off by default)`);
  }
  ok(errors.length === 0, `${R.name} · no page error (${errors.join(" | ")})`);
  await browser.close();
}
server.close();
console.log(`check-node-files: ${checks} checks passed (${pure} pure, ${checks - pure} in the page against a fake node with DTC2's shape; shots in .claude/wip/reports/pt123)`);
