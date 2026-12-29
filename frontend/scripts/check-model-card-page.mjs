// MICRO «l'import di un modello chiede la sua carta d'identità» · the card in
// the built page (dist/index.html), Chromium 1440×900 and WebKit at iPad size
// (1180×820, touch), with a PRIVATE bridge (its own port, a temporary folder:
// the development stack is not touched):
//   · a lot of three files enters: a LiDAR glb (Scaniverse, an iPad, a heading,
//     a GNSS position), a second glb by another hand, a ply (Polycam): what
//     each file says arrives filled («read from the file»), the provenance
//     follows the files (Tablet LiDAR); the lot's card: the author «different
//     in each file», the units asked;
//   · the lot declares what it represents (US1) and the position (GNSS); one
//     file changes its own maker; the summary says each card and what is left;
//   · «Bring in»: ONE undo step with the documents, the resources AND the
//     cards (a capture, a device, a maker, a placement, the units) — written
//     by s3Dgraphy's own function in the page (model-card.ts); the saved
//     document read by s3Dgraphy: model_card_of answers what the page answers;
//   · the Inspector of a model: the card beside the four chips; «Correct the
//     card…»: a new maker, a date, a unit, the orientation by compass — one
//     undo step, the old maker node stays (unlinked), a NEW registration in
//     force, the old one kept; undo gives the old card back;
//   · s3Dgraphy 1.6.0.dev243 (MICRO «la carta ritira la collocazione»): the
//     unit on the model's resource; a correction of the date alone writes no
//     placement; a correction to «arbitrary» everywhere WITHDRAWS the measured
//     placement: the chips arbitrary and «to be placed», who/when/why in the
//     card, the withdrawn registration visible in the history, s3Dgraphy reads
//     the same withdrawal from the saved document; one undo gives it back.
//   · screenshots (.claude/wip/reports/model-card/).
//
//   npm run build && node scripts/check-model-card-page.mjs
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as esbuild from "esbuild";
import { skip, part } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const TOOLS = new URL("../../tools/", import.meta.url).pathname;
const S3D = process.env.S3DGRAPHY_DIR ?? new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const DTC = new URL("../../../dtcstamp/", import.meta.url).pathname;
const PY = process.env.PYTHON ?? `${S3D}.venv/bin/python`;
const SHOTS = path.join(FE, "../.claude/wip/reports/model-card");
fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; console.log(`  ✓ ${what}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });

async function loadPw() {
  for (const t of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!t) continue;
    try { const m = await import(t); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const pw = await loadPw();
if (!pw || !fs.existsSync(DIST) || !fs.existsSync(PY)) skip([!pw && "playwright", !fs.existsSync(DIST) && "build", !fs.existsSync(PY) && "venv"], "the whole check");

const bM = await esbuild.build({ stdin: { contents: `export * from "./model-card";`, resolveDir: path.join(FE, "src"), loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent" });
const MC = await import("data:text/javascript;base64," + Buffer.from(bM.outputFiles[0].text).toString("base64"));

// ── the files: synthetic, with what a LiDAR app writes ──────────────────────
function glb(doc) {
  let js = Buffer.from(JSON.stringify(doc)); while (js.length % 4) js = Buffer.concat([js, Buffer.from(" ")]);
  const h = Buffer.alloc(12); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length, 8);
  const c0 = Buffer.alloc(8); c0.writeUInt32LE(js.length, 0); c0.writeUInt32LE(0x4e4f534a, 4);
  return Buffer.concat([h, c0, js]);
}
const ply = (comments) => Buffer.from(["ply", "format ascii 1.0", ...comments, "element vertex 1", "property float x", "property float y", "property float z", "end_header", "0 0 0", ""].join("\n"), "latin1");

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "model-card-page-")));
const root = path.join(dir, "PROJ");
for (const d of ["EM", "SB/scans"]) fs.mkdirSync(path.join(root, d), { recursive: true });
const FILES = {
  "scan_nord.glb": glb({ asset: { version: "2.0", generator: "Scaniverse 3.2.1", extras: { author: "Ada Rossi", captureDate: "2026-12-20",
    deviceModel: "iPad Pro", make: "Apple", trueHeading: 187.5, geolocation: { latitude: 41.89, longitude: 12.49 } } }, scenes: [{ nodes: [] }] }),
  "scan_sud.glb": glb({ asset: { version: "2.0", generator: "Scaniverse 3.2.1", extras: { author: "Bruno Neri", captureDate: "2026-12-20", deviceModel: "iPad Pro", make: "Apple" } } }),
  "pozzo.ply": ply(["comment Created by Polycam 4.0", "comment author Ada Rossi", "comment date 2026-12-21"]),
};
for (const [n, b] of Object.entries(FILES)) fs.writeFileSync(path.join(root, "SB/scans", n), b);
const docPath = path.join(root, "EM/MC.em.json");
const DOC = { header: { format: "em.json", version: "1.0" }, active_graph_id: "g", graphs: { g: { graph_id: "g", name: "MC", nodes: [
  { id: "US1", node_type: "US", name: "US 1", description: "", data: {} },
  { id: "US2", node_type: "US", name: "US 2", description: "", data: {} },
  { id: "US3", node_type: "US", name: "US 3", description: "", data: {} }], edges: [] } } };
fs.writeFileSync(docPath, JSON.stringify(DOC));

// ── the private bridge ──────────────────────────────────────────────────────
const port = await freePort();
const env = { ...process.env, PYTHONPATH: `${S3D}src:${DTC}`, EM_BRIDGE_STATE_DIR: `${dir}/.state`, HOME: dir };
const bridge = spawn(PY, [`${TOOLS}em_bridge.py`, "--port", String(port), "--fs-root", root], { env, stdio: ["ignore", "ignore", process.env.MC_BRIDGE_LOG ? "inherit" : "ignore"] });
const B = `http://127.0.0.1:${port}`;
for (let i = 0; i < 160; i++) { try { await fetch(`${B}/health`); break; } catch { await sleep(250); } }

const html = fs.readFileSync(DIST);
const server = createServer((req, res) => { res.writeHead(200, { "Content-Type": "text/html" }); res.end(html); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const URL0 = `http://127.0.0.1:${server.address().port}/?bridge=${encodeURIComponent(B)}`;

const errors = [];
async function run(engine, E) {
  const browser = await engine.launch();
  const ctx = await browser.newContext({ viewport: E.viewport, hasTouch: !!E.touch, isMobile: false, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${E.name}: ${e.message}`));
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem("emstudio.locale", "en"); });
  await page.goto(URL0);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
  const doc = JSON.parse(fs.readFileSync(docPath, "utf8"));
  await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [doc, docPath]);
  await page.waitForTimeout(800);
  const gOf = (d) => d.graphs[d.active_graph_id ?? Object.keys(d.graphs)[0]];
  const graph = async () => gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())));
  const n0 = (await graph()).nodes.length;

  // 1 · the door: three files
  const paths = Object.keys(FILES).map((n) => path.join(root, "SB/scans", n));
  await page.evaluate((l) => window.__EM_DRAG__.ingress(l), paths);
  await page.waitForSelector("[data-ingress=open]", { timeout: 20000 }).catch(async (e) => {
    console.log("  toasts:", await page.$$eval(".toast", (els) => els.map((x) => x.textContent)).catch(() => []));
    throw e;
  });
  await page.waitForFunction(() => { const s = window.__EM_DRAG__.ingressState(); return s && !s.card.reading && Object.keys(s.card.fromFile).length === 3; }, null, { timeout: 20000 });
  const s0 = await page.evaluate(() => window.__EM_DRAG__.ingressState());
  ok(s0.doc.provenance === "lidar", `${E.name} · the files say LiDAR: the provenance follows (${s0.doc.provenance})`);
  ok(s0.card.fromFile[paths[0]].placement.position.sensor === "gnss" && s0.card.fromFile[paths[2]].app.name === "Polycam", `${E.name} · each file read in the page (glb extras, ply comments)`);
  // to the document step
  // the frame «by points» (the default without a georeference) locks the card's placement: said
  await page.evaluate(() => { const s = window.__EM_DRAG__.ingressState(); s.step = "document"; window.__EM_DRAG__.mcRedraw(); });
  await page.waitForSelector("[data-ingress-card=lot]");
  ok(await page.$eval('[data-ingress-card] select[data-card="placement.scale"]', (e) => e.disabled) && /control points place the model/.test(await page.$eval("[data-ingress-card]", (e) => e.textContent)),
    `${E.name} · frame «by points»: the card's placement locked, and said why`);
  await page.evaluate(() => { const s = window.__EM_DRAG__.ingressState(); s.frame.mode = "already"; window.__EM_DRAG__.mcRedraw(); });
  const src = (f) => page.$eval(`[data-ingress-card] [data-card-field="${f}"]`, (e) => e.dataset.source);
  ok(await src("made_by") === "varies", `${E.name} · the lot's maker: different in each file`);
  ok(await src("device") === "varies" && await src("represents") === "ask", `${E.name} · the device: the two glb say the iPad, the ply nothing — «different in each file»; what it represents to be asked`);
  ok(await src("placement.scale") === "file", `${E.name} · the scale: read (a LiDAR, prior)`);
  // the lot declares the units and the position
  const unitInput = page.locator('[data-ingress-card] input[data-card="represents"]');
  await unitInput.fill("US 1"); await unitInput.dispatchEvent("change");
  await page.waitForSelector('[data-ingress-card] [data-unit="US1"]');
  await page.selectOption('[data-ingress-card] select[data-card="placement.position"]', "prior:gnss");
  ok(await src("represents") === "declared" && await src("placement.position") === "declared", `${E.name} · the lot declares US 1 and the position by GNSS`);
  await page.screenshot({ path: path.join(SHOTS, `${E.shot}-1-lot.png`) });
  // one file changes its maker
  await page.selectOption('[data-field="card-scope"]', paths[1]);
  await page.waitForSelector(`[data-ingress-card="${paths[1]}"]`);
  ok(await src("made_by") === "file", `${E.name} · the second file: its own maker, read from it`);
  const nameIn = page.locator('[data-ingress-card] input[data-card="made_by.name"]');
  await nameIn.fill("Bruno Neri Jr"); await nameIn.dispatchEvent("change");
  ok(await src("made_by") === "declared", `${E.name} · …changed for this file only`);
  await page.selectOption('[data-field="card-scope"]', "");
  ok(await src("made_by") === "varies", `${E.name} · the lot still says «different in each file»`);
  // the summary
  await page.evaluate(() => { const s = window.__EM_DRAG__.ingressState(); s.step = "after"; window.__EM_DRAG__.mcRedraw(); });
  const lines = await page.$$eval(".ingress-cards li", (els) => els.map((e) => e.textContent));
  ok(lines.length === 3 && lines.every((l) => /LiDAR scan/.test(l)) && lines.some((l) => /Bruno Neri Jr/.test(l)), `${E.name} · the summary says each card (${lines[1]})`);
  ok(lines.every((l) => /to be asked: .*Processing software/.test(l)), `${E.name} · …and what is still to be asked`);
  await page.screenshot({ path: path.join(SHOTS, `${E.shot}-2-summary.png`) });

  // 2 · «Bring in» (the stamp's operator typed: nobody is signed in here)
  await page.evaluate(() => { const s = window.__EM_DRAG__.ingressState(); s.stamp.operator = { id: "", label: "Test editor A" }; window.__EM_DRAG__.mcRedraw(); });
  const why = await page.$eval("[data-why]", (e) => e.dataset.why);
  ok(!why, `${E.name} · nothing blocks «Bring in» (${why || "ready"})`);
  await page.click("[data-action=ingress-enter]");
  await page.waitForSelector("[data-ingress=open]", { state: "detached", timeout: 60000 });
  const g1 = await graph();
  const models = g1.nodes.filter((n) => n.node_type === "resource" && /scan_nord|scan_sud|pozzo/.test(String(n.name)));
  ok(models.length === 3, `${E.name} · three resources entered (${models.map((m) => m.name).join(", ")})`);
  const nord = models.find((m) => /scan_nord/.test(m.name));
  const card = await page.evaluate((id) => window.__EM_DRAG__.mcCard(id), nord.id);
  ok(card.method === "lidar" && card.made_by.name === "Ada Rossi" && card.device.model === "iPad Pro" && card.app.name === "Scaniverse", `${E.name} · the card of scan_nord in the graph: LiDAR, Ada Rossi, iPad Pro, Scaniverse`);
  ok(card.placement.orientation?.sensor === "compass" && card.placement.position?.sensor === "gnss" && card.placement.scale?.sensor === "lidar", `${E.name} · …its placement: scale LiDAR, orientation compass, position GNSS`);
  ok(card.represents.length === 1 && card.represents[0] === "US1", `${E.name} · …it represents US 1`);
  const sud = await page.evaluate((id) => window.__EM_DRAG__.mcCard(id), models.find((m) => /scan_sud/.test(m.name)).id);
  ok(sud.made_by.name === "Bruno Neri Jr" && sud.placement.orientation?.origin === "arbitrary", `${E.name} · scan_sud: its own maker, its north arbitrary`);
  const devs = g1.nodes.filter((n) => n.node_type === "dtc_device");
  ok(devs.length === 1, `${E.name} · one iPad for the three scans (device_identity), not three`);
  ok(g1.nodes.filter((n) => n.node_type === "author" && n.name === "Ada Rossi").length === 1, `${E.name} · Ada Rossi once, maker of two`);
  // the saved document read by s3Dgraphy
  const saved = path.join(dir, `saved-${E.shot}.em.json`);
  fs.writeFileSync(saved, await page.evaluate(() => window.__EM_DRAG__.docJson()));
  const py = JSON.parse(execFileSync(PY, ["-c", `
import json, sys
from s3dgraphy import api
g, _ = api.load_emjson_file(sys.argv[1])
print(json.dumps({m: api.model_card_of(g, m).as_dict() for m in sys.argv[2:]}))`, saved, ...models.map((m) => m.id)], { env: { ...process.env, PYTHONPATH: `${S3D}src` } }).toString());
  const mine = Object.fromEntries(models.map((m) => [m.id, MC.plainCard(MC.modelCardOf(gOf(JSON.parse(fs.readFileSync(saved, "utf8"))), m.id))]));
  const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((q) => [q, x[q]])) : x));
  ok(canon(py) === canon(mine), `${E.name} · s3Dgraphy reads the saved document: model_card_of answers what the page answers, for the three models`);
  // s3Dgraphy 1.6.0.dev242/243: where each field came from and the raw values, kept in the graph; the unit on the resource
  ok(card.sources.made_by === "file" && card.sources.app === "file" && card.sources.represents === "declared" && card.sources["placement.position"] === "declared"
    && card.sources["placement.scale"] === "file", `${E.name} · the sources kept: maker and app read from the file, units and position declared`);
  ok(card.unit === "m" && card.file_hints.heading === 187.5 && card.file_hints.latitude === 41.89, `${E.name} · the raw values kept on the registration (north 187.5°, the GNSS), the unit m`);
  ok(nord.data.unit === "m" && !g1.nodes.some((n) => n.node_type === "registration_transform" && n.data?.raw_values?.unit), `${E.name} · the unit on the model's resource, not in the raw values (dev243)`);
  ok(py[nord.id].sources.made_by === "file", `${E.name} · …and s3Dgraphy reads them back the same`);
  // ONE undo takes it all (documents, resources, cards)
  await page.evaluate(() => window.__EM_DRAG__.undo());
  ok((await graph()).nodes.length === n0, `${E.name} · ONE undo: the ingress and its cards gone`);
  await page.evaluate(() => window.__EM_DRAG__.redo());
  ok((await graph()).nodes.length === g1.nodes.length, `${E.name} · redo: back`);

  // 3 · the Inspector: the card, and its correction
  await page.evaluate((id) => window.__EM_DRAG__.select(id), nord.id);
  await page.waitForSelector(`[data-model-card="${nord.id}"]`, { timeout: 10000 });
  const shown = await page.$eval(`[data-model-card="${nord.id}"]`, (e) => e.textContent);
  ok(/Ada Rossi/.test(shown) && /iPad Pro/.test(shown) && /US 1/.test(shown), `${E.name} · the Inspector shows the card (${shown.slice(0, 90)}…)`);
  ok(await page.$(".insp-placement .gcp-state") !== null, `${E.name} · …beside the four chips`);
  ok(await page.$eval(`[data-model-card="${nord.id}"] [data-card-field="made_by"]`, (e) => e.dataset.cardSource) === "file"
    && await page.$eval(`[data-model-card="${nord.id}"] [data-card-field="represents"]`, (e) => e.dataset.cardSource) === "declared",
    `${E.name} · …each field says where it came from (read from the file, declared)`);
  ok(/187\.5/.test(await page.$eval(`[data-model-card="${nord.id}"] [data-card-field="raw"]`, (e) => e.textContent)), `${E.name} · …and what the file said of itself (north 187.5°)`);
  await page.screenshot({ path: path.join(SHOTS, `${E.shot}-3-inspector.png`) });
  const before = await graph();
  await page.click(`[data-card-correct="${nord.id}"]`);
  await page.waitForSelector(`.modal[data-card-correction="${nord.id}"]`);
  const M = `.modal[data-card-correction="${nord.id}"]`;
  const name2 = page.locator(`${M} input[data-card="made_by.name"]`);
  await name2.fill("Carla Bianchi"); await name2.dispatchEvent("change");
  const date2 = page.locator(`${M} input[data-card="date"]`);
  await date2.fill("2026-12-19"); await date2.dispatchEvent("change");
  await page.click(`${M} [data-unit="US1"] .mc-unit-x`);
  const u2 = page.locator(`${M} input[data-card="represents"]`);
  await u2.fill("US 2"); await u2.dispatchEvent("change");
  await page.selectOption(`${M} select[data-card="placement.orientation"]`, "arbitrary");
  await page.screenshot({ path: path.join(SHOTS, `${E.shot}-4-correct.png`) });
  await page.click(`${M} [data-a=save]`);
  await page.waitForSelector(M, { state: "detached" });
  const c2 = await page.evaluate((id) => window.__EM_DRAG__.mcCard(id), nord.id);
  ok(c2.made_by.name === "Carla Bianchi" && c2.date === "2026-12-19" && c2.represents.join() === "US2", `${E.name} · corrected: Carla Bianchi, 19 Dec, US 2`);
  ok(c2.sources.made_by === "declared" && c2.sources.app === "file" && c2.sources["placement.orientation"] === "declared" && c2.unit === "m",
    `${E.name} · the correction: the maker now declared, the app still read from the file, the raw values carried to the new registration`);
  ok(c2.placement.orientation.origin === "arbitrary" && c2.placement.position.sensor === "gnss", `${E.name} · the orientation now arbitrary, the rest of the placement kept`);
  const g2 = await graph();
  const regsOf = (g) => g.edges.filter((e) => e.source === nord.id && e.edge_type === "has_registration_transform").map((e) => e.target);
  ok(regsOf(g2).length === regsOf(before).length + 1, `${E.name} · a NEW registration, the old one kept (${regsOf(before).length} → ${regsOf(g2).length})`);
  ok(g2.nodes.some((n) => n.node_type === "author" && n.name === "Ada Rossi"), `${E.name} · the old maker's node stays`);
  ok(!g2.edges.some((e) => e.target === nord.id && e.source === "US1" && e.edge_type === "has_linked_resource"), `${E.name} · US 1 no longer linked, US 2 is`);
  const acq = g2.nodes.find((n) => n.id === MC.stableId("acquisition", "model-card", nord.id));
  ok(acq && acq.data.date === "2026-12-19" && acq.data.created_at === g1.nodes.find((n) => n.id === acq.id).data.created_at, `${E.name} · the capture takes the new date, its birth stays its birth`);
  const chip = await page.$eval(`.insp-placement [data-comp="orientation"]`, (e) => e.dataset.origin);
  ok(chip === "arbitrary", `${E.name} · the chip of the orientation follows the placement in force`);
  await page.evaluate(() => window.__EM_DRAG__.undo());
  const c3 = await page.evaluate((id) => window.__EM_DRAG__.mcCard(id), nord.id);
  ok(c3.made_by.name === "Ada Rossi" && c3.represents.join() === "US1" && c3.placement.orientation.sensor === "compass", `${E.name} · ONE undo: the card as it was`);

  // 4 · dev243: the date alone does not touch the placement; «arbitrary» everywhere withdraws it
  const correct = async (fn) => {
    await page.click(`[data-card-correct="${nord.id}"]`);
    await page.waitForSelector(M);
    await fn();
    await page.click(`${M} [data-a=save]`);
    await page.waitForSelector(M, { state: "detached" });
  };
  const g3 = await graph();
  await correct(async () => { const d = page.locator(`${M} input[data-card="date"]`); await d.fill("2026-12-18"); await d.dispatchEvent("change"); });
  const g4 = await graph();
  ok(regsOf(g4).length === regsOf(g3).length && !(await page.evaluate((id) => window.__EM_DRAG__.mcCard(id), nord.id)).withdrawn,
    `${E.name} · the date alone corrected: no placement written, none withdrawn`);
  await correct(async () => { for (const c of ["scale", "levelling", "orientation", "position"]) await page.selectOption(`${M} select[data-card="placement.${c}"]`, "arbitrary"); });
  const g5 = await graph();
  const c5 = await page.evaluate((id) => window.__EM_DRAG__.mcCard(id), nord.id);
  ok(regsOf(g5).length === regsOf(g4).length + 1 && c5.placed === false && c5.withdrawn && regsOf(g4).includes(c5.withdrawn.placement),
    `${E.name} · «arbitrary» everywhere: the measured placement WITHDRAWN by a new registration (${regsOf(g4).length} → ${regsOf(g5).length})`);
  const act5 = g5.nodes.find((n) => n.id === c5.withdrawn.act);
  const old5 = g5.nodes.find((n) => n.id === c5.withdrawn.placement);
  ok(act5.data.created_at && /withdraws the placement/.test(act5.description) && old5 && old5.data.scale_origin === "prior" && c5.unit === "m",
    `${E.name} · …who and when on the act, why in its description; the withdrawn one untouched; the unit kept`);
  await page.waitForSelector(`[data-model-card="${nord.id}"] [data-card-withdrawn]`, { timeout: 10000 });
  const chips = await page.$$eval(".insp-placement [data-comp]", (els) => els.map((e) => e.dataset.origin));
  ok(chips.length === 4 && chips.every((o) => o === "arbitrary") && /to be placed/.test(await page.$eval(".insp-placement .gcp-placed", (e) => e.textContent)),
    `${E.name} · the four chips arbitrary, and «to be placed»`);
  ok(/Placement withdrawn by/.test(await page.$eval(`[data-model-card="${nord.id}"] [data-card-withdrawn]`, (e) => e.textContent)), `${E.name} · the card says who withdrew it, when, why`);
  const hist = await page.$$eval(`[data-card-history="${nord.id}"] [data-reg]`, (els) => els.map((e) => [e.dataset.reg, e.dataset.regState]));
  ok(hist.some(([id, st]) => id === c5.withdrawn.placement && st === "withdrawn") && hist.some(([id, st]) => id === c5.withdrawn.act && st === "withdrawal"),
    `${E.name} · the withdrawn registration stays visible in the history (${hist.map((h) => h[1]).join(", ")})`);
  await page.screenshot({ path: path.join(SHOTS, `${E.shot}-5-withdrawn.png`) });
  const saved5 = path.join(dir, `withdrawn-${E.shot}.em.json`);
  fs.writeFileSync(saved5, await page.evaluate(() => window.__EM_DRAG__.docJson()));
  const py5 = JSON.parse(execFileSync(PY, ["-c", `
import json, sys
from s3dgraphy import api
from s3dgraphy.photogrammetry import is_placed
g, _ = api.load_emjson_file(sys.argv[1])
print(json.dumps({"card": api.model_card_of(g, sys.argv[2]).as_dict(), "withdrawn": api.placement_withdrawn_of(g, sys.argv[2]), "placed": is_placed(g, sys.argv[2])}))`, saved5, nord.id], { env: { ...process.env, PYTHONPATH: `${S3D}src` } }).toString());
  ok(canon(py5.card) === canon(MC.plainCard(MC.modelCardOf(gOf(JSON.parse(fs.readFileSync(saved5, "utf8"))), nord.id))) && py5.placed === false
    && py5.withdrawn?.placement === c5.withdrawn.placement, `${E.name} · s3Dgraphy reads the same withdrawal from the saved document`);
  await page.evaluate(() => window.__EM_DRAG__.undo());
  const c6 = await page.evaluate((id) => window.__EM_DRAG__.mcCard(id), nord.id);
  ok(!c6.withdrawn && c6.placement.scale?.origin === "prior" && regsOf(await graph()).length === regsOf(g4).length, `${E.name} · ONE undo: the measured placement in force again, the withdrawal gone`);
  await browser.close();
}

try {
  await run(pw.chromium, { name: "Chromium 1440×900", shot: "mac", viewport: { width: 1440, height: 900 } });
  if (pw.webkit) {
    try { await run(pw.webkit, { name: "WebKit iPad 1180×820", shot: "ipad", viewport: { width: 1180, height: 820 }, touch: true }); }
    catch (e) { if (/Executable doesn't exist|browserType.launch/.test(String(e.message))) part("tool", "WebKit: the iPad's run"); else throw e; }
  }
  ok(!errors.length, `no page error${errors.length ? `: ${errors.join(" | ")}` : ""}`);
} finally {
  bridge.kill();
  server.close();
}
console.log(`model-card-page: ${checks} checks passed`);
