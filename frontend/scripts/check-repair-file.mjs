// MICRO-RIP3 · «Repair the file…» — executable check.
//
//   node scripts/check-repair-file.mjs            (RF_PURE=1: the pure part and the bridge only)
//
// 1 · pure: repair-file.ts (order of gravity, the count of what is lost, the
//     new file's name and its numeric suffix, the copies beside, the words of
//     the faults and of the choices in EN and IT — every code of s3Dgraphy's
//     repairer has its words in both languages).
// 2 · the bridge: a real em_bridge.py on a free port with the s3Dgraphy beside
//     it; /repair/check and /repair/make on COPIES of the repairer's fixtures
//     and of a real file cut in half (in a temporary folder): the findings, the
//     choices, the good copy beside, the bytes that open, nothing written.
// 3 · the built page (dist/index.html, served on localhost, the bridge
//     beside): a file that does not open says what happened and offers «Repair
//     the file…»; the window (faults, cures, the copy beside, saved and lost by
//     name); the new file `<name>_repaired.em.json` downloaded and opened at
//     once, the original untouched; a file that opens with losses says how
//     many and leads to the same window; a choice that touches the content;
//     the web without a bridge says so; a room of a fake node (RIP2's routes):
//     repaired by whoever may, the others read whom to ask. EN and IT, light
//     and dark, 1180 and 1600 px wide; shots in .claude/wip/reports/rip3.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { repoFile, part } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const SRC = path.join(FE, "src");
const TOOLS = new URL("../../tools/", import.meta.url).pathname;
const S3D = process.env.S3DGRAPHY_DIR ?? new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const FIX = path.join(S3D, "tests/fixtures/repair");
const PY = process.env.PYTHON ?? "python3";

let checks = 0;
const fails = [];
const eq = (a, b, what) => { checks++; try { assert.deepStrictEqual(a, b); } catch { fails.push(`${what}\n      got ${JSON.stringify(a)?.slice(0, 400)}\n      want ${JSON.stringify(b)?.slice(0, 400)}`); } };
const ok = (c, what) => eq(!!c, true, what);

const load = async (what) => {
  const b = await esbuild.build({ stdin: { contents: what, resolveDir: SRC, loader: "ts" },
    bundle: true, format: "esm", write: false, logLevel: "silent", define: { __EM_LAB__: "false" } });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};

// ── 1 · pure ─────────────────────────────────────────────────────────────────
const M = await load(`export * from "./repair-file"; export { dictionaryOf } from "./i18n";`);
const F = (code, severity) => ({ code, key: code, severity, message: code });
eq(M.sortFindings([F("a", "to_review"), F("b", "does_not_open"), F("c", "opens_with_losses"), F("d", "does_not_open")]).map((f) => f.code),
   ["b", "d", "c", "a"], "the faults in order of gravity, each group in the file's order");
eq(M.lossCount([F("a", "to_review"), F("b", "does_not_open"), F("c", "opens_with_losses")]), 2, "what is lost on opening: losses and refusals, not the things to look at");
eq(M.stemOf("/x/TempluMare_v17.em.json"), "TempluMare_v17", "the stem of an em.json");
eq(M.stemOf("a.emj"), "a", "…of an .emj");
eq(M.repairedNames("Sacello.em.json", 3), ["Sacello_repaired.em.json", "Sacello_repaired_2.em.json", "Sacello_repaired_3.em.json"], "the new file's names, then a number");
eq(await M.freeRepairedName("Sacello.em.json", async (n) => n === "Sacello_repaired.em.json"), "Sacello_repaired_2.em.json", "the first that is free: a file that is there is never overwritten");
eq(await M.freeRepairedName("Sacello.em.json", async () => false), "Sacello_repaired.em.json", "…and the plain name when free");
eq(["TempluMare_v16.em.json", "TempluMare_v17.em.json.bak-1", "TempluMare_v17-DESKTOP-AB12.em.json", "Altro.em.json", "TempluMare_v17.em.json", "TempluMare_v17.png"]
   .filter((x) => M.isSiblingCopy("TempluMare_v17.em.json", x)),
   ["TempluMare_v16.em.json", "TempluMare_v17.em.json.bak-1", "TempluMare_v17-DESKTOP-AB12.em.json"], "the copies beside: same name, an em.json or a backup — not itself, not another study, not a picture");
eq(M.faultTitle({ code: "file.truncated", message: "x" }), "The file stops in the middle", "a fault's title in English");
eq(M.faultTitle({ code: "file.who_knows", message: "the repairer's own sentence" }), "the repairer's own sentence", "a code without words: the repairer's sentence");
eq(M.choiceWords("drop:e4"), "Take away the relation e4", "a choice in words");
eq(M.choiceWords("strange:x"), "strange:x", "a choice without words: as it is");
// MICRO-PT144 · the choices on what the file keeps set aside (s3Dgraphy MICRO-EXT2)
eq(["reinstate", "link", "new_id", "untyped", "drop"].map(M.choiceWords),
   ["Put it back in the graph", "Make it a link between graphs", "Put it back under a new id", "Keep it without a type", "Take it away from the file"],
   "the choices of a piece set aside, in words (a bare «drop» too)");
eq(M.whereWords({ line: 37, graph_id: "g", item_id: "us3" }), "line 37 · graph g · id us3", "where, in words");
eq(M.cleanChoices({ a: "", b: "keep_first" }), { b: "keep_first" }, "«leave it» is no choice");
eq(M.holdsTotal({ g: { name: "", nodes: 3, edges: 2, unnamed: 1 }, h: { name: "", nodes: 1, edges: 0, unnamed: 0 } }), { nodes: 4, edges: 2, unnamed: 1 }, "the sum of what is saved");
eq(Array.from(M.b64ToBytes(M.bytesToB64(new Uint8Array([0, 255, 10, 13])))), [0, 255, 10, 13], "bytes there and back");
if (!fs.existsSync(path.join(S3D, "src"))) {
  part("venv", "the repairer's codes, the bridge and the page");
  console.log(`check-repair-file: ${checks} checks OK`);
  process.exit(fails.length ? 1 : 0);
}
const codes = JSON.parse(execFileSync(PY, ["-c", `import sys,json; sys.path.insert(0, ${JSON.stringify(path.join(S3D, "src"))}); from s3dgraphy.repair import CODES; print(json.dumps(sorted(CODES)))`]).toString());
const EN = M.dictionaryOf("en"), IT = M.dictionaryOf("it");
eq(codes.filter((c) => !EN[`rip.code.${c}`] || !IT[`rip.code.${c}`]), [], `every code of the repairer (${codes.length}) has its words in EN and IT`);
const ripKeys = Object.keys(EN).filter((k) => k.startsWith("rip."));
eq(ripKeys.filter((k) => !IT[k]), [], `every rip.* text (${ripKeys.length}) in Italian too`);
const pure = checks;

// ── 2 · the bridge ───────────────────────────────────────────────────────────
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rip3-")));
const copy = (name, as = name) => { const p = path.join(dir, as); fs.copyFileSync(path.join(FIX, name), p); return p; };
const sha = (p) => createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const truncated = copy("file-truncated.em.json", "Sacello_rip3.em.json");
const sound = copy("sound.em.json", "Sacello_rip3_v1.em.json");
const dangling = copy("graph-dangling_edge.em.json", "Scavo_relazione.em.json");
const conflict = copy("graph-node_id_conflict.em.json", "Scavo_doppio.em.json");
const markers = copy("file-conflict_markers.em.json", "Scavo_git.em.json");
const before = Object.fromEntries([truncated, sound, dangling, conflict, markers].map((p) => [p, sha(p)]));
// a whole study cut in half: the repository's Templu Mare
const REAL = repoFile(new URL("../testdata/TempluMare.em.json", import.meta.url));
let realCut = null;
{
  const b = fs.readFileSync(REAL);
  realCut = path.join(dir, "Sacello_vero_tagliato.em.json");
  fs.writeFileSync(realCut, b.subarray(0, Math.floor(b.length / 2)));
  before[realCut] = sha(realCut);
}

const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
const bport = await freePort();
const br = spawn(PY, [`${TOOLS}em_bridge.py`, "--port", String(bport), "--s3dgraphy", `${S3D}src`],
  { env: { ...process.env, EM_BRIDGE_STATE_DIR: `${dir}/.state` }, stdio: ["ignore", "pipe", "pipe"] });
let blog = "";
br.stdout.on("data", (b) => { blog += b; });
br.stderr.on("data", (b) => { blog += b; });
const B = `http://127.0.0.1:${bport}`;
let up = false;
for (let i = 0; i < 150 && !up; i++) { await new Promise((r) => setTimeout(r, 150)); up = await fetch(`${B}/health`).then((r) => r.ok, () => false); }
ok(up, "the bridge starts");
const post = (route, body) => fetch(`${B}${route}`, { method: "POST", headers: { Origin: "http://localhost:5173", "Content-Type": "application/json" }, body: JSON.stringify(body) })
  .then(async (r) => ({ status: r.status, j: await r.json().catch(() => null) }));
const b64 = (p) => fs.readFileSync(p).toString("base64");
if (up) {
  const h = await fetch(`${B}/health`).then((r) => r.json());
  ok(h.bridge_level >= 118, `the bridge says level 118 or more (${h.bridge_level})`);
  const c1 = await post("/repair/check", { data_b64: b64(truncated), name: "Sacello_rip3.em.json" });
  eq([c1.status, c1.j.findings.map((f) => f.code), c1.j.counts.does_not_open], [200, ["file.truncated"], 1], "check: a cut file, does not open");
  const m1 = await post("/repair/make", { data_b64: b64(truncated), name: "Sacello_rip3.em.json" });
  const out1 = Buffer.from(m1.j.data_b64, "base64");
  ok(m1.status === 200 && m1.j.result.opens && JSON.parse(out1.toString("utf8")), "make: the cut file gives bytes that parse");
  ok(m1.j.result.lost.some((l) => /us3/.test(l.what)), "…and names what it loses (the record us3, cut)");
  ok(m1.j.saved && Object.values(m1.j.saved)[0].nodes >= 1, "…and says what it saves per graph");
  const m2 = await post("/repair/make", { data_b64: b64(truncated), name: "Sacello_rip3.em.json", reference_b64: b64(sound), reference_name: "Sacello_rip3_v1.em.json" });
  ok(m2.j.result.actions.some((a) => a.source === "reference"), "with the good copy beside: pieces taken from it, each marked");
  ok(Object.values(m2.j.saved)[0].nodes > Object.values(m1.j.saved)[0].nodes, "…and more is saved than without it");
  eq(m2.j.reference?.name, "Sacello_rip3_v1.em.json", "…the copy named in the answer");
  const m3 = await post("/repair/make", { data_b64: b64(markers), name: "Scavo_git.em.json" });
  eq([m3.j.data_b64, m3.j.result.pending.map((p) => p.code)], [null, ["file.conflict_markers"]], "a git conflict without a choice: no bytes, the choice asked");
  const key = m3.j.result.pending[0].key;
  const m4 = await post("/repair/make", { data_b64: b64(markers), name: "Scavo_git.em.json", choices: { [key]: "ours" } });
  ok(m4.j.data_b64 && m4.j.result.opens, "…with «ours»: it opens");
  const c5 = await post("/repair/check", { data_b64: b64(conflict), name: "Scavo_doppio.em.json" });
  eq(c5.j.findings.map((f) => [f.code, f.severity]), [["graph.node_id_conflict", "opens_with_losses"]], "two nodes with one id: opens with losses");
  const k5 = c5.j.findings[0].key;
  const m5a = await post("/repair/make", { data_b64: b64(conflict), name: "Scavo_doppio.em.json" });
  const m5b = await post("/repair/make", { data_b64: b64(conflict), name: "Scavo_doppio.em.json", choices: { [k5]: "keep_first" } });
  eq([m5a.j.result.lost.length, m5b.j.result.lost.length > 0], [0, true], "never cured alone; «keep the first» sets the other aside, by name");
  const at = "2026-12-25T21:00:00Z";
  const r1 = await post("/repair/make", { data_b64: b64(truncated), name: "x.em.json", at });
  const r2 = await post("/repair/make", { data_b64: b64(truncated), name: "x.em.json", at });
  eq(r1.j.data_b64 === r2.j.data_b64, true, "the same bytes, choices and instant: the same result (what is seen is what is written)");
  eq((await post("/repair/check", {})).status, 400, "no bytes: 400 with a sentence");
  if (realCut) {
    const t0 = Date.now();
    const mr = await post("/repair/make", { data_b64: b64(realCut), name: "Sacello_vero_tagliato.em.json", reference_b64: fs.readFileSync(REAL).toString("base64"), reference_name: "sacello.em.json" });
    const g = Object.values(mr.j.saved)[0];
    ok(mr.j.result.opens && g.nodes > 0, `a copy of the real Sacello cut in half, with the whole file beside: it opens (${g.nodes} nodes, ${g.edges} edges, ${Date.now() - t0} ms)`);
  }
  eq(Object.entries(before).filter(([p, s]) => sha(p) !== s).map(([p]) => path.basename(p)), [], "the bridge wrote nothing: every file as it was");
  eq(fs.readdirSync(dir).filter((n) => /_repaired/.test(n)), [], "…and no _repaired file appeared");
}
const bridgeChecks = checks - pure;

// ── 3 · the built page ───────────────────────────────────────────────────────
async function loadPw() {
  for (const x of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!x) continue;
    try { const m = await import(x); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const DIST = path.join(freshDist(), "index.html");
const pw = up && !process.env.RF_PURE ? await loadPw() : null;
let pageChecks = 0;
if (pw && fs.existsSync(DIST)) {
  const SHOTS = path.join(FE, "../.claude/wip/reports/rip3");
  fs.mkdirSync(SHOTS, { recursive: true });
  // the page and a fake node (RIP2's routes) on one localhost port
  const said = { apply: [] };
  const report = (room) => ({
    room, title: "", current: { revision: 7, reads: false, error: "the file stops at line 37, column 17" },
    findings: [{ code: "file.truncated", key: "file.truncated", severity: "does_not_open", message: "The file stops at line 37, column 17, in the middle of graph/nodes.", where: { line: 37 } }],
    needs_repair: true,
    methods: [
      { method: "live", available: false, why_not: "no working copy of this room is open on the node" },
      { method: "replay", available: false, why_not: "this room keeps no durable log of its operations" },
      { method: "repair", available: true, saved: { g: { nodes: 3, edges: 2 } }, lost: [{ code: "file.truncated", what: "the record graph/nodes/3 (id us3), cut at line 37" }], held: [], sha256: "abc", notes: ["2 pieces taken from revision 6"] },
    ],
    recommended: "repair", proposal: { method: "repair", available: true, sha256: "abc" }, basis: { revision: 7, at: "x" },
  });
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    const json = (code, body) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
    let body = "";
    req.on("data", (c) => { body += c; });
    req.on("end", () => {
      const p = u.pathname;
      if (p === "/" || p === "/index.html") { res.writeHead(200, { "Content-Type": "text/html" }); res.end(fs.readFileSync(DIST)); return; }
      if (p === "/v1/rooms/chiusa/repair") return json(403, { detail: "diagnosing and repairing a room is for the node's operator and for whoever manages the room" });
      if (p === "/v1/rooms/chiusa") return json(200, { room_id: "chiusa", title: "Chiusa", owner: "0000-0000-0000-0036" });
      if (p === "/v1/rooms/rotta/repair") return json(200, report("rotta"));
      if (p === "/v1/rooms/rotta/repair/preview") return json(200, report("rotta"));
      if (p === "/v1/rooms/rotta/repair/apply") { said.apply.push(JSON.parse(body || "{}")); return json(200, { ok: true, revision: 8 }); }
      if (p.startsWith("/v1/")) return json(404, { detail: "not here" });
      const f = path.join(freshDist(), p);
      if (fs.existsSync(f) && fs.statSync(f).isFile()) { res.writeHead(200); res.end(fs.readFileSync(f)); return; }
      res.writeHead(404); res.end();
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const PAGE = `http://127.0.0.1:${server.address().port}`;
  const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
  const browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const runs = [
    { name: "en-light-1600", lang: "en", theme: "light", w: 1600, h: 1000, full: true },
    { name: "it-dark-1600", lang: "it", theme: "dark", w: 1600, h: 1000, full: true },
    { name: "en-dark-1180", lang: "en", theme: "dark", w: 1180, h: 820 },
    { name: "it-light-1180", lang: "it", theme: "light", w: 1180, h: 820 },
  ];
  const before0 = checks;
  for (const R of runs) {
    console.log(`· ${R.name}`);
    const W = (en, it) => (R.lang === "it" ? it : en);
    const context = await browser.newContext({ viewport: { width: R.w, height: R.h }, acceptDownloads: true });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_|net::/.test(m.text())) errors.push(`console: ${m.text().slice(0, 200)}`); });
    await page.route(/:(8765)\//, (r) => r.abort());
    await page.addInitScript(([lang, theme, node]) => {
      if (sessionStorage.getItem("rip3-init")) return;
      sessionStorage.setItem("rip3-init", "1");
      localStorage.clear();
      localStorage.setItem("emstudio.locale", lang);
      localStorage.setItem("emstudio.theme", theme);
      localStorage.setItem("emstudio.settings", JSON.stringify({ sync: { hubUrl: node } }));
    }, [R.lang, R.theme, PAGE]);
    const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${R.name}-${n}.png`) });
    await page.goto(`${PAGE}/index.html?bridge=${encodeURIComponent(B)}`);
    await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
    const files = () => page.evaluate(() => window.__EM_DRAG__.files().map((f) => f.name));

    // A · a file that does not open (the page's door: chosen or dropped)
    await page.setInputFiles("#file-input", truncated);
    await page.waitForSelector(".load-card.failed", { timeout: 20000 });
    const note = await page.locator(".load-card-note").textContent();
    ok(note.includes("Sacello_rip3.em.json") && note.includes(W("does not open: The file stops in the middle", "non si apre: Il file si interrompe a metà")) && /37/.test(note),
       `${R.name} · A · the card says what happened in one sentence (${note})`);
    eq(await page.locator(".load-card [data-a=repair]").textContent(), W("Repair the file…", "Ripara il file…"), `${R.name} · A · …and offers «Repair the file…»`);
    if (R.full) await shot("1-does-not-open");
    await page.click(".load-card [data-a=repair]");
    await page.waitForSelector(".rip-card[data-rip=file][data-rip-state=ready]", { timeout: 20000 });
    ok(await page.locator(".rip-fault[data-rip-code='file.truncated']").count() === 1, `${R.name} · A · the window: the fault`);
    ok((await page.locator("[data-rip-sec=lost] li").allTextContents()).some((x) => /us3/.test(x)), `${R.name} · A · …what is lost, by name (us3)`);
    ok(/Sacello_rip3_repaired\.em\.json/.test(await page.locator(".rip-outcome").textContent()), `${R.name} · A · …the outcome: a new file beside, the original as it is`);
    await shot("2-window");
    // the good copy beside, pointed to
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click(".rip-ref-pick")]);
    await chooser.setFiles(sound);
    await page.waitForFunction(() => !!document.querySelector(".rip-fromref") && document.querySelector(".rip-card")?.dataset.ripState === "ready", null, { timeout: 20000 });
    ok(await page.locator(".rip-ref input:checked").getAttribute("data-rip-ref") !== "none", `${R.name} · A · the copy chosen is the one in use`);
    if (R.full) await shot("3-with-copy");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click(".rip-card [data-a=repair]")]);
    eq(dl.suggestedFilename(), "Sacello_rip3_repaired.em.json", `${R.name} · A · the new file's name`);
    const got = path.join(dir, `dl-${R.name}.em.json`);
    await dl.saveAs(got);
    ok(JSON.parse(fs.readFileSync(got, "utf8")).graph || JSON.parse(fs.readFileSync(got, "utf8")).graphs, `${R.name} · A · the file downloaded is an em.json`);
    await page.waitForFunction(() => window.__EM_DRAG__.files().some((f) => f.name === "Sacello_rip3_repaired.em.json"), null, { timeout: 20000 });
    ok(true, `${R.name} · A · …and it opened at once`);
    eq(sha(truncated), before[truncated], `${R.name} · A · the original untouched`);
    ok(await page.waitForSelector(".rip-card", { state: "detached", timeout: 20000 }).then(() => true, () => false), `${R.name} · A · the window closed (the new file open)`);

    // B · a file that opens but loses a piece
    await page.setInputFiles("#file-input", dangling);
    await page.waitForFunction(() => /Scavo_relazione/.test(document.getElementById("toast")?.textContent ?? "") && !!document.querySelector("#toast .toast-action"), null, { timeout: 45000 })
      .catch(async () => { await shot("debug-B"); console.log("  toast:", await page.locator("#toast").textContent().catch(() => "?"), await page.evaluate(() => window.__EM_DRAG__.files().map((f) => f.name))); });
    const toastText = await page.locator("#toast").textContent().catch(() => "");
    ok(toastText.includes(W("opened, but 1 piece of it does not read as written", "si è aperto, ma 1 suo pezzo non si legge come è scritto")), `${R.name} · B · opened with a loss: said, with how many (${toastText.slice(0, 120)})`);
    if (R.full) await shot("4-opened-with-losses");
    await page.locator("#toast .toast-action", { hasText: W("Repair the file…", "Ripara il file…") }).click();
    await page.waitForSelector(".rip-card[data-rip-state=ready]", { timeout: 20000 });
    ok(await page.locator(".rip-fault[data-rip-code='graph.dangling_edge']").count() === 1, `${R.name} · B · the same window, the fault`);
    ok((await page.locator("[data-rip-sec=lost] li").allTextContents()).some((x) => /e4/.test(x)), `${R.name} · B · …the relation lost, by name (e4)`);
    await page.click(".rip-x");

    if (R.full) {
      // C · a choice that touches the content
      await page.setInputFiles("#file-input", conflict);
      await page.locator("#toast .toast-action", { hasText: W("Repair the file…", "Ripara il file…") }).click({ timeout: 20000 });
      await page.waitForSelector(".rip-card[data-rip-state=ready]", { timeout: 20000 });
      eq(await page.locator(".rip-fault[data-rip-code='graph.node_id_conflict'] input:checked").getAttribute("data-rip-choice"), "leave", `${R.name} · C · a cure that touches the content is NOT chosen for you`);
      eq(await page.locator("[data-rip-sec=lost] li").count(), 0, `${R.name} · C · …and nothing is lost while it is left`);
      await page.click(".rip-fault[data-rip-code='graph.node_id_conflict'] input[data-rip-choice=keep_first]");
      await page.waitForFunction(() => document.querySelectorAll("[data-rip-sec=lost] li").length > 0, null, { timeout: 20000 });
      ok(true, `${R.name} · C · «keep the first»: what goes aside is named`);
      await shot("5-choice");
      await page.click(".rip-x");

      // E · a room of the node (RIP2): whoever may / whoever may not
      const askRoom = async (room) => {
        await page.evaluate(() => document.getElementById("btn-check-repair").click());
        await page.click("[data-app-dialog=rip-pick] [data-dialog-choice=room]");
        await page.fill(".app-dialog [data-dialog-input]", room);
        await page.click(".app-dialog [data-dialog-ok]");
      };
      await askRoom("chiusa");
      await page.waitForSelector(".rip-card[data-rip=room][data-rip-state=not-allowed]", { timeout: 20000 });
      ok((await page.locator(".rip-card").textContent()).includes("0000-0000-0000-0036"), `${R.name} · E · not allowed: whom to ask (the owner)`);
      await shot("6-room-not-allowed");
      await page.click(".rip-x");
      await askRoom("rotta");
      await page.waitForSelector(".rip-card[data-rip=room][data-rip-state=ready]", { timeout: 20000 });
      ok(await page.locator(".rip-way[data-rip-way=repair] button").count() === 1 && await page.locator(".rip-way.off").count() === 2, `${R.name} · E · the ways back: one available, two with why not`);
      await shot("7-room");
      await page.click(".rip-way[data-rip-way=repair] button");
      await page.fill("[data-app-dialog=rip-room-confirm] [data-dialog-input]", "rotta");
      await page.click("[data-app-dialog=rip-room-confirm] [data-dialog-ok]");
      await page.waitForSelector(".rip-card[data-rip=room][data-rip-state=done]", { timeout: 20000 });
      eq(said.apply.at(-1), { method: "repair", basis: { revision: 7, at: "x" }, sha256: "abc", confirm_room_id: "rotta" }, `${R.name} · E · the gesture: the room named again, the basis and the digest seen`);
      await page.click(".rip-x");
    }
    eq(errors, [], `${R.name} · no page error`);
    await context.close();

    // D · the web without a bridge
    if (R.full) {
      const c2 = await browser.newContext({ viewport: { width: R.w, height: R.h } });
      const p2 = await c2.newPage();
      await p2.route(/:(8765)\//, (r) => r.abort());
      await p2.addInitScript(([lang, theme]) => { localStorage.setItem("emstudio.locale", lang); localStorage.setItem("emstudio.theme", theme); }, [R.lang, R.theme]);
      await p2.goto(`${PAGE}/index.html?bridge=${encodeURIComponent("http://127.0.0.1:9")}`);
      await p2.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
      await p2.setInputFiles("#file-input", truncated);
      await p2.waitForSelector(".load-card.failed", { timeout: 20000 });
      await p2.click(".load-card [data-a=repair]");
      await p2.waitForSelector(".rip-card[data-rip-state=no-repairer]", { timeout: 20000 });
      const txt = await p2.locator(".rip-norepairer").textContent();
      ok(txt.includes("em_bridge.py") && txt.includes(W("desktop", "desktop")), `${R.name} · D · no bridge: said clearly, and the way there is`);
      await p2.screenshot({ path: path.join(SHOTS, `${R.name}-8-no-bridge.png`) });
      await c2.close();
    }
  }
  pageChecks = checks - before0;
  await browser.close();
  server.close();
}
br.kill();

if (!pageChecks) part(process.env.RF_PURE ? "option" : [!pw && "playwright", !fs.existsSync(DIST) && "build"], "the page");
if (fails.length) {
  console.log(`check-repair-file: ${fails.length} of ${checks} FAILED`);
  for (const f of fails) console.log(`  ✗ ${f}`);
  if (!up) console.log(blog.slice(-1500));
  process.exit(1);
}
console.log(`check-repair-file: ${checks} checks OK (${pure} pure, ${bridgeChecks} bridge, ${pageChecks} page)`);
