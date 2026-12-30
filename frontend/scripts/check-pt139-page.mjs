// MICRO-PT139 · s3Dgraphy dev249, in the BUILT page: the units that moved. English on a Chromium
// 1440×900, Italian on a WebKit at iPad size (1180×820), side by side; no room, a bridge of this
// check's own (a free port, a temporary folder; E.D.'s stack is not touched).
//   · a US with a proxy: «New instance…» in a later epoch at the 3D cursor → another unit, its
//     changed_from, the POSE on its proxy (a shape with only the transform), no RM, one undo;
//     moved by «⌖», by the numbers of the Inspector and by G in the Space: always the same shape;
//     the original stays where it was, in its epoch;
//   · saved (the file the browser downloads), opened again, read by s3Dgraphy: the same chain;
//   · an OLD file (the pose on an RM bound to the unit): drawn there, opened without a write; moved
//     by hand → the pose on the proxy is made, the RM stays byte for byte, one undo goes back;
//   · a find (SF): its instance keeps its position on its model (RMSF), moved there, no pose;
//   · a Metashape project with its control points (MICRO-CAP1), imported by s3Dgraphy: the bridge
//     reads the project's chain, the desk opens on the set, the excluded point does not count.
// Screenshots: .claude/wip/reports/pt139/.
//
//   npm run build && node scripts/check-pt139-page.mjs [--only=en|it]
import { createServer } from "node:http";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt139");
const TOOLS = new URL("../../tools/", import.meta.url).pathname;
const S3D = process.env.S3DGRAPHY_DIR ?? new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const DTC = new URL("../../../dtcstamp/", import.meta.url).pathname;
const PY = process.env.PYTHON ?? (fs.existsSync(`${S3D}.venv/bin/python`) ? `${S3D}.venv/bin/python` : "python3");
fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0;
const failures = [];
const ok = (c, what, d) => { checks++; console.log(`  ${c ? "✓" : "✗"} ${what}${!c && d !== undefined ? ` — ${JSON.stringify(d).slice(0, 700)}` : ""}`); if (!c) failures.push(what); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice(7) ?? null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const near = (a, b, tol = 0.02) => !!a && !!b && a.every((v, i) => Math.abs(Number(v) - Number(b[i])) <= tol);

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
const FILES = new Map([["/US12.glb", boxGlb(1, 1, 1)], ["/US20.glb", boxGlb(2, 0.5, 1)], ["/SF1.glb", boxGlb(0.5, 0.5, 0.5)]]);
const html = fs.readFileSync(DIST);
const server = createServer((req, res) => {
  const f = FILES.get(req.url.split("?")[0]);
  if (f) { res.writeHead(200, { "Content-Type": "model/gltf-binary", "Access-Control-Allow-Origin": "*" }); res.end(f); return; }
  res.writeHead(200, { "Content-Type": "text/html" }); res.end(html);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PORT = server.address().port;
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const ROOT = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pt139-page-")));
const ENV = { ...process.env, PYTHONPATH: `${S3D}src:${DTC}:${S3D}`, PYTHONDONTWRITEBYTECODE: "1" };
const BPORT = await freePort();
const bridge = spawn(PY, [`${TOOLS}em_bridge.py`, "--port", String(BPORT), "--fs-root", ROOT],
  { env: { ...ENV, EM_BRIDGE_STATE_DIR: path.join(ROOT, ".state") }, stdio: ["ignore", "ignore", "pipe"] });
let bridgeErr = "";
bridge.stderr.on("data", (d) => { bridgeErr = (bridgeErr + String(d)).slice(-6000); });
const B = `http://127.0.0.1:${BPORT}`;

// ── the study ────────────────────────────────────────────────────────────────
const XF = (x, y, z, rz = 0) => ({ position: [x, y, z], rotation: [0, 0, rz], rotation_order: "XYZ", angle_unit: "deg", scale: [1, 1, 1], up_axis: "Z" });
function fixture() {
  const N = (id, node_type, data = {}, name = id) => ({ id, node_type, name, description: "", data });
  const E = (s, ty, t) => ({ id: `${s}__${ty}__${t}`, source: s, target: t, edge_type: ty });
  const proxy = (u, c) => [[N(`${u}_geo`, "property", { property_type: "geometry", value: `${u}_shape` }, "geometry"), N(`${u}_shape`, "semantic_shape", {}, `${u} geometry`),
    N(`${u}_glb`, "resource", { url: `http://127.0.0.1:${PORT}/${u}.glb`, url_type: "proxy_model", checksum: `sha256:${c.repeat(64)}`, residency: "resident", media_type: "model/gltf-binary" }, `${u}.glb`)],
    [E(u, "has_property", `${u}_geo`), E(`${u}_geo`, "has_semantic_shape", `${u}_shape`), E(`${u}_shape`, "has_linked_resource", `${u}_glb`)]];
  const p = [proxy("US12", "a"), proxy("US20", "b"), proxy("SF1", "c")];
  return { header: { format: "em.json", version: "1.0" }, graph: { graph_id: "pt139", name: "PT139", nodes: [
    N("EP-r", "EpochNode", { start_time: -100, end_time: 300 }, "Roman"), N("EP-l", "EpochNode", { start_time: 300, end_time: 600 }, "Late antique"),
    N("US12", "US"), N("US20", "US"), N("US20b", "US"), N("SF1", "SF"),
    // the old form: the position of US20b on an RM bound to it
    N("RM20b", "representation_model", { transform: XF(6, 0, 0, 90) }, "US20b_position"),
    ...p.flatMap((x) => x[0])], edges: [
    E("US12", "has_first_epoch", "EP-r"), E("US20", "has_first_epoch", "EP-r"), E("US20b", "has_first_epoch", "EP-l"), E("SF1", "has_first_epoch", "EP-r"),
    E("US20b", "changed_from", "US20"), E("US20b", "has_representation_model", "RM20b"), E("RM20b", "has_linked_resource", "US20_glb"),
    ...p.flatMap((x) => x[1])] } };
}
const gOf = (d) => d.graph ?? Object.values(d.graphs ?? {})[0];
/** s3Dgraphy's reading of a file: the chains and who is drawn */
const oracle = (file, ids) => JSON.parse(execFileSync(PY, ["-c", `
import json, sys
from s3dgraphy import api
g, w = api.load_emjson(json.load(open(sys.argv[1])))
from s3dgraphy.proxy_status import has_proxy
from s3dgraphy.paradata_view import units_without_3d
ids = json.loads(sys.argv[2])
print(json.dumps({"chains": {i: api.epoch_instances(g, i) for i in ids}, "drawn": {i: has_proxy(g, i) for i in ids}, "without": units_without_3d(g)["without"], "warnings": w}))`, file, JSON.stringify(ids)],
  { env: ENV, maxBuffer: 1 << 26 }).toString().trim().split("\n").pop());
const brief = (rs) => rs.map((r) => ({ id: r.id, name: r.name, type: r.node_type, first: r.first_epoch, geometry: r.geometry, from: r.geometry_from,
  at: r.placements.map((p) => [p.model, p.node_type, ...(p.transform?.position ?? []).map((v) => +Number(v).toFixed(4)), ...(p.transform?.rotation ?? []).map((v) => +Number(v).toFixed(4))]) }));

const WORDS = { en: { note: /geometry of US12/, hint: /pose on its proxy/, line: /^4 points · 3 seen on the photographs/ },
  it: { note: /geometria di US12/, hint: /posa sul suo proxy/, line: /^4 punti · 3 visti sulle foto/ } };
const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const engines = [
  { name: "en-1440", lang: "en", engine: "chromium", ctx: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: "it-ipad", lang: "it", engine: "webkit", ctx: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true,
    userAgent: "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1" } },
].filter((x) => !ONLY || x.lang === ONLY);

let psxDoc = null, psx = null;
async function run(E) {
  const w = WORDS[E.lang], tag = E.name;
  const browser = E.engine === "webkit" ? await pw.webkit.launch()
    : await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await (await browser.newContext({ ...E.ctx, acceptDownloads: true })).newPage();
  const errors = [];
  page.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(String(e))) errors.push(String(e).slice(0, 300)); });
  const D = (fn, ...a) => page.evaluate(([f, args]) => window.__EM_DRAG__[f](...args), [fn, a]);
  const g = async () => gOf(JSON.parse(await D("docJson")));
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${tag}-${n}.png`) });
  const chain = async (id) => brief(await D("epochInstances", id));
  const centre = (u) => D("spaceCentre", `proxy:${u}`);
  const drawnAt = async (u, want, what) => {
    let c = null;
    for (let i = 0; i < 60; i++) { c = await centre(u); if (near(c, want)) break; await page.waitForTimeout(150); }
    ok(near(c, want), `${tag} · ${what}: ${u} at ${want.join(", ")}`.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/, "it"), c);
  };
  const epoch = async (id) => {
    const s = page.locator(".scn-seg [data-epoch-pick]").first();
    if (await s.count()) { if (await s.inputValue() !== id) await s.selectOption(id); }
    else await page.locator(`.scn-seg button[data-epoch="${id}"]`).first().click();
    await page.waitForTimeout(500);
  };
  const pick = async (u) => { await D("select", u); await page.waitForSelector(`[data-inst-row="${u}"]`, { timeout: 15000 }); await page.waitForTimeout(250); };
  const target = async (u) => { await page.locator(`[data-inst-at="${u}"]`).first().click(); await page.waitForTimeout(500); };
  /** «New instance…» by the panel; returns the unit born */
  const born = async (from, ep, type, name) => {
    const before = new Set((await g()).nodes.map((n) => n.id));
    await pick(from);
    await page.locator('[data-cmd="instance-new"]').first().click();
    const F = ".insp-inst-form:not(.hidden)";
    await page.locator(`${F} select[data-inst=epoch]`).selectOption(ep);
    if (type) await page.locator(`${F} select[data-inst=type]`).selectOption(type);
    await page.locator(`${F} input[data-inst=name]`).fill(name);
    ok(await page.locator(`${F} input[data-inst=at-cursor]`).isChecked(), `${tag} · «New instance…» of ${from}: at the 3D cursor`);
    const hint = await page.locator(`${F} .insp-hint:not([data-inst])`).innerText();
    ok(w.hint.test(hint), `${tag} · …the form says where the position goes: «${hint.slice(-90)}»`, hint);
    if (from === "US12") await shot("1-new-instance");
    await page.locator(`${F} [data-inst=create]`).click(); await page.waitForTimeout(600);
    return (await g()).nodes.filter((n) => !before.has(n.id));
  };
  const typeX = async (u, field, v) => {
    const f = page.locator(`[data-xf="insp:proxy:${u}"] [data-field="${field}"]`).first();
    const inp = (await f.evaluate((e) => e.tagName)) === "INPUT" ? f : f.locator("input").first();
    await f.scrollIntoViewIfNeeded(); await f.click(); await page.waitForTimeout(120);
    await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.type(String(v)); await page.keyboard.press("Enter"); await page.waitForTimeout(500);
    void inp;
  };
  const shapeOf = (gr, u) => gr.edges.filter((e) => e.source === u && e.edge_type === "has_property").flatMap((e) => gr.edges.filter((x) => x.source === e.target && x.edge_type === "has_semantic_shape")).map((x) => gr.nodes.find((n) => n.id === x.target));
  try {
    await page.addInitScript((lang) => { if (sessionStorage.getItem("pt139")) return; localStorage.clear(); sessionStorage.setItem("pt139", "1"); localStorage.setItem("emstudio.locale", lang); }, E.lang);
    await page.goto(`http://127.0.0.1:${PORT}/?bridge=${encodeURIComponent(B)}`);
    await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
    await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [fixture(), `/tmp/pt139-${E.lang}.em.json`]);
    await page.waitForTimeout(700);
    await D("openSpace");
    await page.waitForFunction(() => document.querySelector(".scn-host")?.dataset.ready === "1", null, { timeout: 60000 });
    const clean = await g(), undo0 = await D("undoDepth");

    // ── the old file, read ──
    await epoch("EP-l");
    // US20's box: 2 × 0.5 (up) × 1, glTF Y up → data centre (1, -0.5, 0.25); turned 90° about Z, moved by 6
    await drawnAt("US20b", [6.5, 1, 0.25], "an old file: the position on the RM is read");
    ok(await D("undoDepth") === undo0 && same(await g(), clean), `${tag} · …and opening it writes nothing`);

    // ── a US that moved: another unit ──
    await epoch("EP-r");
    await drawnAt("US12", [0.5, -0.5, 0.5], "the original where its file puts it");
    await D("setSpaceCursor", [3.5, 1.5, 0.5]);
    const u0 = await D("undoDepth");
    const news = await born("US12", "EP-l", null, "US12b");
    const b = news.find((n) => n.node_type === "US")?.id;
    ok(same(news.map((n) => n.node_type).sort(), ["US", "property", "semantic_shape"]) && await D("undoDepth") === u0 + 1, `${tag} · born in one step: the unit, the property, the shape — no RM`, news);
    let gr = await g();
    const pose = shapeOf(gr, b)[0];
    ok(same(Object.keys(pose?.data ?? {}).filter((k) => !/^(created|modified|updated|_)/.test(k)), ["transform"]) && !gr.edges.some((e) => e.source === pose.id), `${tag} · the shape holds only the transform, linked to nothing`, pose);
    const prop = news.find((n) => n.node_type === "property");
    ok(prop.data.property_type === "geometry" && prop.data.value === pose.id, `${tag} · the property «geometry» names its shape`, prop);
    ok(gr.edges.some((e) => e.source === b && e.target === "US12" && e.edge_type === "changed_from") && !gr.edges.some((e) => e.source === b && /representation_model/.test(e.edge_type)), `${tag} · changed_from the original, no RM bound to it`);
    await epoch("EP-l");
    await drawnAt(b, [3.5, 1.5, 0.5], "drawn in its epoch with the original's geometry");
    await pick(b);
    const row = await page.locator(`[data-inst-pos="${b}"]`).first().innerText();
    ok(w.note.test(row), `${tag} · its row: «${row}»`);
    await page.evaluate(() => document.querySelector("[data-frame]")?.click()); await page.waitForTimeout(900);
    await shot("2-moved-unit-in-its-epoch");
    // moved: ⌖, the numbers, G
    await D("setSpaceCursor", [4.5, 1.5, 0.5]); await target(b);
    await drawnAt(b, [4.5, 1.5, 0.5], "moved by «⌖»");
    await typeX(b, "position.y", 3);
    await drawnAt(b, [4.5, 2.5, 0.5], "moved by the numbers of the Inspector");
    const cv = await page.locator(".scn-host canvas").first().boundingBox();
    await page.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2);
    await page.evaluate(() => document.activeElement?.blur?.());
    for (const k of ["g", "x", "1", "Enter"]) { await page.keyboard.press(k); await page.waitForTimeout(150); }
    await drawnAt(b, [5.5, 2.5, 0.5], "moved by G in the Space");
    gr = await g();
    ok(same(shapeOf(gr, b).map((n) => n.id), [pose.id]) && gr.nodes.length === clean.nodes.length + 3, `${tag} · always the same shape, nothing else born`);
    ok(same(gr.nodes.find((n) => n.id === "US12_shape").data, {}), `${tag} · the original's shape is untouched`);
    await epoch("EP-r");
    await drawnAt("US12", [0.5, -0.5, 0.5], "the original still at its place in its epoch");
    await D("select", "US12"); await page.waitForTimeout(400);
    await shot("3-original-in-its-epoch");

    // ── the old file, moved by hand today ──
    await epoch("EP-l");
    await pick("US20b");
    const rmBefore = JSON.stringify(gr.nodes.find((n) => n.id === "RM20b"));
    const u1 = await D("undoDepth");
    await typeX("US20b", "position.x", 8);
    await drawnAt("US20b", [8.5, 1, 0.25], "an old file moved by the numbers: from where it was, turned as it was");
    gr = await g();
    const pose20 = shapeOf(gr, "US20b");
    ok(pose20.length === 1 && await D("undoDepth") === u1 + 1, `${tag} · …the pose is born on its proxy, one step`, pose20);
    ok(JSON.stringify(gr.nodes.find((n) => n.id === "RM20b")) === rmBefore && gr.edges.some((e) => e.id === "US20b__has_representation_model__RM20b"), `${tag} · …the old RM as it was, its edge too`);
    ok(same((await chain("US20b")).find((r) => r.id === "US20b").at.map((x) => x[1]), ["semantic_shape", "representation_model"]), `${tag} · with both, the pose on the proxy comes first`);
    await D("undo"); await page.waitForTimeout(400);
    await drawnAt("US20b", [6.5, 1, 0.25], "one Undo: back on the RM");
    ok(!shapeOf(await g(), "US20b").length, `${tag} · …and the pose is gone`);
    await D("setSpaceCursor", [9, 0, 0.25]); await pick("US20b"); await target("US20b");
    gr = await g();
    // MICRO-PT140 p.7a · «⌖» counts the rotation: the turned block's centre lands on the cursor
    const t20 = shapeOf(gr, "US20b")[0]?.data?.transform;
    ok(t20 && near([t20.rotation[2]], [90]) && !near(t20.position, [6, 0, 0]) && near((await centre("US20b")), [9, 0, 0.25]), `${tag} · …moved by «⌖» instead: written on its pose, turned as it was, its centre on the cursor`, t20);
    ok(shapeOf(gr, "US20b").length === 1 && JSON.stringify(gr.nodes.find((n) => n.id === "RM20b")) === rmBefore, `${tag} · …the pose on the proxy again, the RM as it was`);
    await shot("4-old-file-moved");

    // ── a find: unchanged ──
    await epoch("EP-r"); await drawnAt("SF1", [0.25, -0.25, 0.25], "a find where its file puts it");
    await D("setSpaceCursor", [-2, 0, 0.25]);
    const sf = await born("SF1", "EP-l", null, "SF2");
    const s2 = sf.find((n) => n.node_type === "SF")?.id;
    ok(same(sf.map((n) => n.node_type).sort(), ["SF", "representation_model_sf"]), `${tag} · a find's instance: its model holds the position (RMSF), no pose`, sf.map((n) => n.node_type));
    await epoch("EP-l"); await drawnAt(s2, [-2, 0, 0.25], "the find in its epoch");
    await D("setSpaceCursor", [-3, 0, 0.25]); await pick(s2); await target(s2);
    await drawnAt(s2, [-3, 0, 0.25], "the find moved, on its model");
    ok(!shapeOf(await g(), s2).length, `${tag} · …no pose made for a find`);

    // ── saved, opened again, read by s3Dgraphy ──
    const ids = ["US12", b, "US20b", s2];
    const mine = {}; for (const i of ids) mine[i] = await chain(i);
    await page.evaluate(() => document.activeElement?.blur?.());
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), page.keyboard.press("ControlOrMeta+s")]);
    const file = path.join(ROOT, `${E.lang}.em.json`);
    await dl.saveAs(file);
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [saved, file]);
    await page.waitForTimeout(900);
    for (const i of ids) ok(same(await chain(i), mine[i]), `${tag} · saved and opened again: the same chain (${(await chain(i)).map((r) => r.name).join(" → ")})`);
    const py = oracle(file, ids);
    for (const i of ids) ok(same(brief(py.chains[i]), mine[i]), `${tag} · s3Dgraphy reads the same positions (${mine[i].find((r) => r.id === i).name})`, { page: mine[i], s3d: brief(py.chains[i]) });
    ok(py.drawn[b] && py.drawn.US20b && !py.without.includes(b), `${tag} · …and says the moved units are drawn`, py);
    await D("openSpace"); await page.waitForTimeout(500);
    await page.waitForFunction(() => document.querySelector(".scn-host")?.dataset.ready === "1", null, { timeout: 60000 });
    await epoch("EP-l"); await drawnAt(b, [5.5, 2.5, 0.5], "opened again: drawn at its place");

    // ── a Metashape project with its control points ──
    if (psxDoc) {
      await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [psxDoc, path.join(ROOT, "psx.em.json")]);
      await page.waitForTimeout(700);
      const set = psxDoc.graph.nodes.find((n) => n.node_type === "gcp_set");
      await D("select", set.id); await page.waitForTimeout(600);
      const line = (await page.locator(`[data-placement-of="${set.id}"] .gcp-note`).allInnerTexts()).find((x) => /\d/.test(x)) ?? "";
      ok(w.line.test(line), `${tag} · the set of the Metashape project: «${line}» (the excluded one is not counted)`, line);
      // as imported, the meshes are inside the .psx: no file the page can draw, so no desk — said, not broken
      ok(!(await page.evaluate((id) => window.__EM_DRAG__.pt114.open(id), set.id)), `${tag} · the meshes are inside the project: no desk yet, and no error`);
      // the mesh exported to a file, as a person does: the desk opens
      const d2 = structuredClone(psxDoc);
      const tr = d2.graph.edges.find((e) => e.edge_type === "has_gcp_set" && e.target === set.id).source;
      const mesh = d2.graph.nodes.find((n) => n.id === d2.graph.edges.find((e) => e.edge_type === "has_registration_transform" && e.target === tr).source);
      Object.assign(mesh.data ??= {}, { url: `http://127.0.0.1:${PORT}/US12.glb`, media_type: "model/gltf-binary" });
      await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [d2, path.join(ROOT, "psx2.em.json")]);
      await page.waitForTimeout(700);
      const opened = await page.evaluate((id) => window.__EM_DRAG__.pt114.open(id), set.id);
      ok(opened, `${tag} · with the mesh in a file, the desk opens on the set`);
      if (opened) {
        const st = await page.evaluate(() => { const s = window.__EM_DRAG__.pt114.desk().state(); return { points: s.points.map((p) => [p.id, !!p.excluded, p.observations.length]), crs: s.crs, v: window.__EM_DRAG__.pt114.verdict() }; });
        ok(same(st.points, [["CH1", false, 2], ["CH2", false, 2], ["CH3", false, 2], ["CH4", true, 2]]) && st.crs === "EPSG:7791", `${tag} · …with its labels, its CRS, CH4 excluded`, st);
        ok(st.v?.seen === 3 || st.v?.body?.gcps?.points?.length === 3, `${tag} · …three points for the engine, not four`, st.v);
        await shot("5-metashape-control-points");
      }
    }
    const all = await page.evaluate(() => document.body.innerText);
    ok(!/\binst\.[a-z]|\bgcp\.[a-z]/.test(all), `${tag} · no raw key on the page`);
    ok(errors.length === 0, `${tag} · no page error${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  } catch (e) {
    ok(false, `${tag} · the run went to its end`, String(e?.stack ?? e).slice(0, 700));
    await shot("dbg").catch(() => {});
  } finally { await browser.close(); }
}
try {
  // the fake project of s3Dgraphy's own tests (MICRO-CAP1), imported by its importer
  try {
    const got = JSON.parse(execFileSync(PY, ["-c", `
import json, pathlib, sys
from tests.test_cap1_i_capisaldi import _project, _write
from s3dgraphy import api
root = pathlib.Path(sys.argv[1]) / "psx"; root.mkdir()
graph, out, cp = _write(_project(root))
print(json.dumps({"doc": api.graph_to_emjson(graph), "psx": str(next(root.glob("*.psx"))), "cp": {k: cp[k] for k in ("points", "enabled", "crs")}}))`, ROOT], { env: ENV, cwd: S3D, maxBuffer: 1 << 26 }).toString().trim().split("\n").pop());
    psx = got.psx;
    psxDoc = got.doc.graph ? got.doc : { header: { format: "em.json", version: "1.0" }, graph: gOf(got.doc) };
    ok(got.cp.points === 4 && got.cp.enabled === 3, "Metashape · s3Dgraphy imports the project with four points, one not enabled", got.cp);
  } catch (e) { ok(false, "Metashape · the project is imported by s3Dgraphy", String(e).slice(0, 600)); }
  // the bridge first, then the pages: opened before it listens, WebKit reports its refused calls as page errors
  let up = false;
  for (let i = 0; i < 240 && !up; i++) { try { up = (await fetch(`${B}/health`)).ok; } catch { await sleep(250); } }
  await Promise.all([...engines.map(run), (async () => {
    ok(up, "the check's bridge answers", bridgeErr.slice(-400));
    if (!up || !psx) return;
    const r = await (await fetch(`${B}/stamp/photogrammetry-chain`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ psx }) })).json();
    ok(r.ok && r.steps.length > 0, `Metashape · the bridge reads the project's chain (${(r.steps ?? []).map((x) => x.step).join(", ")})`, r);
  })()]);
} finally { server.close(); bridge.kill(); fs.rmSync(ROOT, { recursive: true, force: true }); }
console.log(`check-pt139-page: ${checks} checks, ${failures.length} FAILED`);
process.exit(failures.length ? 1 : 0);
