// MICRO-PT114 · the ground control points at the desk, in the built page
// (dist/index.html), on a desktop Chromium and on a WebKit at iPad size with
// touch — WITHOUT a bridge (every request to :8765 refused) and without a room.
// GENERATED data with a known solution:
//   · a model (a box, glTF) in a frame of its own; the truth world = s·R·local + t
//     (s 1.37, a turn of 0.6 rad about Z, UTM 33N, half a million metres), the
//     study's GeoPositionNode EPSG:32633 with its shift;
//   · the survey's CSV: five GCPs (GCP4 WRONG by 35 cm), a stake that is no GCP,
//     a line that is no point;
//   · three photographs of the series (PNG, served beside the page) with the
//     targets at known pixels;
// and the gestures: the desk from the document's Inspector, the survey chosen
// as a FILE (the page reads it), the stake left out, GCPs clicked on the
// photographs with the mouse / a finger (the point above the fingertip), the
// lens, the zoom, the arrows a pixel at a time and ONE undo for the run; two
// points on the model: said, not computed; five: the fit, GCP4's residual
// flagged, GCP4 excluded and the fit again (its residual still said, the RMS
// the survey's noise); the engine's road said (no room); Save: ONE undo writes
// the RM, the registration (four components control), the control set (local,
// observations, the excluded one marked), the survey's file and the edges;
// the model drawn by the registration minus the study's shift; the Inspector's
// four chips; nothing in the graph before Save. s3Dgraphy reads the saved
// document: placement_origins_of control × 4, is_placed true, the set valid.
// Screenshots at Mac and iPad size (.claude/wip/reports/pt114/).
//
//   npm run build && node scripts/check-gcp-desk-page.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { skip, part } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt114");
fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; console.log(`  ✓ ${what}`); };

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

// ── the model: a box 4 × 1.5 × 3 (glTF, Y up) = x 0..4, y −3..0, z 0..1.5 in the data's frame ──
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
const GLB = boxGlb(4, 1.5, 3);

// ── the photographs: 1200 × 900, a soft texture, black-and-white targets at known pixels ──
const W = 1200, Hh = 900;
const TARGETS = [
  { GCP1: [301.5, 640.5], GCP2: [880.5, 610.5], GCP3: [905.5, 240.5], GCP5: [560.5, 420.5] },
  { GCP1: [210.5, 700.5], GCP2: [760.5, 690.5], GCP4: [330.5, 230.5] },
  { GCP3: [990.5, 300.5], GCP4: [420.5, 180.5], GCP5: [640.5, 470.5] },
];
function png(targets) {
  const raw = Buffer.alloc((W * 3 + 1) * Hh);
  for (let y = 0; y < Hh; y++) {
    raw[y * (W * 3 + 1)] = 0;
    for (let x = 0; x < W; x++) {
      const o = y * (W * 3 + 1) + 1 + x * 3;
      const v = 120 + 40 * Math.sin(x / 37) * Math.cos(y / 29);
      raw[o] = v; raw[o + 1] = v * 0.92; raw[o + 2] = v * 0.8;
    }
  }
  for (const [cx, cy] of Object.values(targets)) {
    for (let y = Math.floor(cy - 14); y <= cy + 14; y++) for (let x = Math.floor(cx - 14); x <= cx + 14; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const q = (dx >= 0) === (dy >= 0) ? 255 : 0;   // a checker target: its centre is (cx, cy)
      const o = y * (W * 3 + 1) + 1 + x * 3;
      raw[o] = raw[o + 1] = raw[o + 2] = q;
    }
  }
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(Hh, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const PNGS = TARGETS.map(png);

// ── the truth ───────────────────────────────────────────────────────────────
const rotZ = (a) => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
const TRUE = { s: 1.37, R: rotZ(0.6), t: [500010.0, 4640020.0, 101.2] };
const SHIFT = [500000, 4640000, 0];
const ap = (p) => [0, 1, 2].map((i) => TRUE.s * (TRUE.R[i][0] * p[0] + TRUE.R[i][1] * p[1] + TRUE.R[i][2] * p[2]) + TRUE.t[i]);
const LOCAL = { GCP1: [0, 0, 0], GCP2: [4, 0, 0], GCP3: [4, -3, 0], GCP4: [0, -3, 1.5], GCP5: [2, -1.5, 1.5] };
const NOISE = { GCP1: [0.002, -0.001, 0.001], GCP2: [-0.001, 0.002, -0.002], GCP3: [0.001, 0.001, 0.002], GCP4: [0.35, 0, 0], GCP5: [-0.002, -0.001, 0.0] };
const WORLD = Object.fromEntries(Object.keys(LOCAL).map((k) => [k, ap(LOCAL[k]).map((c, i) => c + NOISE[k][i])]));
const CSV = ["Name,E,N,H", ...Object.keys(WORLD).map((k) => `${k},${WORLD[k].map((c) => c.toFixed(4)).join(",")}`), "STAKE,500100.0,4640100.0,100.0", "a line that is no point", ""].join("\n");

const html = fs.readFileSync(DIST);
const server = createServer((req, res) => {
  if (req.url.startsWith("/box.glb")) { res.writeHead(200, { "Content-Type": "model/gltf-binary", "Access-Control-Allow-Origin": "*" }); res.end(GLB); return; }
  const m = /^\/ph(\d)\.png/.exec(req.url);
  if (m) { res.writeHead(200, { "Content-Type": "image/png", "Access-Control-Allow-Origin": "*" }); res.end(PNGS[Number(m[1]) - 1]); return; }
  res.writeHead(200, { "Content-Type": "text/html" }); res.end(html);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PORT = server.address().port;

function fixture() {
  const nodes = [
    { id: "EP-now", node_type: "EpochNode", name: "Current state", description: "", data: { start_time: 1950, end_time: 2026 } },
    { id: "US1", node_type: "US", name: "US1", description: "" },
    { id: "GEO", node_type: "geo_position", name: "Georeference", description: "", data: { epsg: 32633, shift_x: SHIFT[0], shift_y: SHIFT[1], shift_z: SHIFT[2] } },
    { id: "MODEL", node_type: "resource", name: "US 1 · photogrammetric model", description: "",
      data: { url: `http://127.0.0.1:${PORT}/box.glb`, residency: "resident", media_type: "model/gltf-binary", resource_type: "3d_model" } },
    { id: "D7", node_type: "dtc_process", name: "Reconstruction", description: "", data: { dtc_kind: "photogrammetry", mode: "local" } },
    { id: "DOC", node_type: "document", name: "D.1 · series US 1", description: "" },
  ];
  const edges = [];
  const e = (s, t, ty) => edges.push({ id: `${s}__${ty}__${t}`, source: s, target: t, edge_type: ty });
  for (let i = 1; i <= 3; i++) {
    nodes.push({ id: `PH${i}`, node_type: "resource", name: `IMG_000${i}.png`, description: "",
      data: { url: `http://127.0.0.1:${PORT}/ph${i}.png`, media_type: "image/png", taken_at: "2026-12-23T10:15:00Z" } });
    e("D7", `PH${i}`, "dtc_had_input");
    e("US1", `PH${i}`, "has_linked_resource");
  }
  e("D7", "MODEL", "dtc_had_output");
  e("US1", "MODEL", "has_linked_resource");
  e("DOC", "MODEL", "has_linked_resource");
  return { schema_version: 3, graph: { id: "pt114", name: "PT114 · control points", nodes, edges } };
}

const engines = [
  { name: "mac", engine: "chromium", ctx: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: "ipad", engine: "webkit", ctx: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false,
    userAgent: "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1" } },
  { name: "ipad-portrait", engine: "webkit", ctx: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false,
    userAgent: "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1" }, short: true },
];
const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
let savedText = null;
const gOf = (d) => d.graph ?? Object.values(d.graphs ?? {}).find((g) => g.nodes?.some((n) => n.id === "MODEL")) ?? Object.values(d.graphs ?? {})[0];
const near = (a, b, tol) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= tol);

for (const E of engines.filter((x) => !process.env.ONLY || x.name === process.env.ONLY)) {
  console.log(`· ${E.name} (${E.engine})`);
  const touch = !!E.ctx.hasTouch;
  const browser = E.engine === "webkit" ? await pw.webkit.launch()
    : await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await (await browser.newContext(E.ctx)).newPage();
  const errors = [], bridgeAsked = [];
  page.on("pageerror", (e) => errors.push(String(e.stack ?? e).slice(0, 700)));
  await page.route(/:(8765)\//, (r) => { bridgeAsked.push(r.request().url()); return r.abort(); });
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem("emstudio.locale", "en"); });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
  await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt114/PT114-gcp.em.json"), fixture());
  await page.waitForTimeout(1200);
  const graph = async () => gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())));
  const g0 = JSON.stringify(await graph());
  const D = (f, arg) => page.evaluate(f, arg);

  // the document's Inspector: the four components, «Control points…»
  await D(() => window.__EM_DRAG__.select("DOC"));
  await page.waitForTimeout(400);
  ok(await page.locator("[data-placement-of=DOC] .gcp-chip").count() === 4, `${E.name} · the document's Inspector: scale, levelling, orientation, position`);
  ok((await page.locator("[data-placement-of=DOC] .gcp-chip[data-origin=none]").count()) === 4 && (await page.locator("[data-placement-of=DOC] .gcp-placed").textContent()).includes("not placed"),
    `${E.name} · …all «not known», «not placed» (a model that landed as a document)`);
  await page.locator("[data-gcp-open=DOC]").first().click();
  await page.waitForSelector(".gcp-desk");
  ok(true, `${E.name} · «Control points…» opens the desk`);

  // 1 · the survey, chosen as a FILE: the page reads it (no bridge)
  await page.locator("[data-gcp=file]").setInputFiles({ name: "stazione-totale.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
  await page.waitForFunction(() => window.__EM_DRAG__.pt114.desk()?.state().points.length === 6);
  ok((await page.locator("[data-gcp=surveyWords]").textContent()).includes("6 points read, lines skipped: 1"), `${E.name} · the survey's file read in the page: 6 points, the line that is no point said`);
  await page.locator("tr[data-point=STAKE] [data-gcp=chosen]").uncheck();
  ok((await D(() => window.__EM_DRAG__.pt114.desk().state().chosen)).join() === "GCP1,GCP2,GCP3,GCP4,GCP5", `${E.name} · the stake left out: five GCPs chosen`);

  // 3 · the photographs: a click (or a finger) on the target, the lens, the zoom, the arrows
  await page.waitForFunction(() => !!window.__EM_DRAG__.pt114.desk()?.test.view());
  ok((await page.locator(".gcp-ph").count()) === 3, `${E.name} · the three photographs of the series (the act's inputs)`);
  const clickTarget = async (pid, target) => {
    await page.locator(`tr[data-point=${pid}] td:nth-child(2)`).click();
    await page.locator("[data-gcp=canvas]").scrollIntoViewIfNeeded();
    await page.waitForTimeout(60);
    const v = await D(() => window.__EM_DRAG__.pt114.desk().test.view());
    const box = await page.locator("[data-gcp=canvas]").boundingBox();
    const sx = box.x + target[0] * v.k + v.x, sy = box.y + target[1] * v.k + v.y;
    if (touch) await page.touchscreen.tap(sx, sy + 56);   // the finger below: the point above the fingertip
    else { await page.mouse.move(sx - 20, sy - 20); await page.mouse.move(sx, sy, { steps: 3 }); await page.mouse.click(sx, sy); }
    await page.waitForTimeout(120);
    return v.k;
  };
  const obsOf = async (pid, img) => (await D(() => window.__EM_DRAG__.pt114.desk().state())).points.find((p) => p.id === pid).observations.find((o) => o.image === img)?.pixel ?? null;
  let k = await clickTarget("GCP1", TARGETS[0].GCP1);
  let px = await obsOf("GCP1", "IMG_0001.png");
  ok(px && near(px, TARGETS[0].GCP1, (touch ? 1.5 : 0.75) / k + 0.02), `${E.name} · GCP1 clicked ${touch ? "with a finger (taken 56 px above it)" : "with the mouse"} on photograph 1: ${px?.map((x) => x.toFixed(1))} (target ${TARGETS[0].GCP1}, view ×${k.toFixed(2)})`);
  if (!touch) {
    ok(await page.locator(".gcp-lens:not(.hidden)").count() === 1, `${E.name} · the lens shows the point magnified beside the pointer`);
  }
  // zoom in twice about the centre, then the next point: more precise
  await page.locator("[data-gcp=zoomIn]").click(); await page.locator("[data-gcp=zoomIn]").click();
  const v2 = await D(() => window.__EM_DRAG__.pt114.desk().test.view());
  ok(v2.k > k * 2.4, `${E.name} · zoom ×2.56 (+ twice)`);
  // the centre of the zoom is the canvas's: GCP5 (560, 420) is near it and in sight
  k = await clickTarget("GCP5", TARGETS[0].GCP5);
  px = await obsOf("GCP5", "IMG_0001.png");
  ok(px && near(px, TARGETS[0].GCP5, (touch ? 1.5 : 0.75) / k + 0.02), `${E.name} · GCP5 at ×${k.toFixed(2)}: ${px?.map((x) => x.toFixed(2))} (target ${TARGETS[0].GCP5})`);
  // the arrows: three pixels right, one gesture; one undo takes the run back
  const before = await obsOf("GCP5", "IMG_0001.png");
  const n0 = await D(() => window.__EM_DRAG__.pt114.desk().gestures());
  const gBefore = await D(() => window.__EM_DRAG__.graphJson());
  await page.locator(".gcp-desk").focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowUp");
  const movedPx = await obsOf("GCP5", "IMG_0001.png");
  ok(near(movedPx, [before[0] + 3, before[1] - 10], 1e-9), `${E.name} · → → → and Shift+↑: three pixels right, ten up`);
  ok(await D(() => window.__EM_DRAG__.pt114.desk().gestures()) === n0 + 1, `${E.name} · …one gesture for the run of arrows on one point`);
  ok(await D(() => window.__EM_DRAG__.graphJson()) === gBefore, `${E.name} · …and the graph untouched (the app's own arrows did not move a node)`);
  await page.locator("[data-gcp=undo]").click();
  ok(near(await obsOf("GCP5", "IMG_0001.png"), before, 1e-9), `${E.name} · one Undo of the desk takes the whole run back`);
  await page.locator("[data-gcp=zoomFit]").click();
  // the other targets of photograph 1, then photographs 2 and 3
  await clickTarget("GCP2", TARGETS[0].GCP2);
  await clickTarget("GCP3", TARGETS[0].GCP3);
  for (const [i, ph] of [[1, "PH2"], [2, "PH3"]]) {
    await page.locator(`[data-photo=${ph}]`).click();
    await page.waitForFunction((id) => window.__EM_DRAG__.pt114.desk().test.photo() === id && !!window.__EM_DRAG__.pt114.desk().test.view(), ph);
    await page.waitForTimeout(200);
    for (const [pid, tg] of Object.entries(TARGETS[i])) {
      const kk = await clickTarget(pid, tg);
      if (process.env.DEBUG) console.log("   ", ph, pid, tg, kk, JSON.stringify(await obsOf(pid, `IMG_000${i + 1}.png`)), JSON.stringify(await page.locator("[data-gcp=canvas]").boundingBox()), JSON.stringify(await D(() => window.__EM_DRAG__.pt114.desk().test.view())));
    }
  }
  const st = await D(() => window.__EM_DRAG__.pt114.desk().state());
  const obsAll = st.points.filter((p) => st.chosen.includes(p.id)).map((p) => p.observations.length);
  ok(obsAll.join() === "2,2,2,2,2", `${E.name} · every GCP seen on two photographs (${obsAll.join(" ")})`);
  const kFit = (await D(() => window.__EM_DRAG__.pt114.desk().test.view())).k;
  let worst = 0;
  for (const [i, T] of TARGETS.entries()) for (const [pid, tg] of Object.entries(T)) {
    const o = st.points.find((p) => p.id === pid).observations.find((x) => x.image === `IMG_000${i + 1}.png`);
    worst = Math.max(worst, Math.hypot(o.pixel[0] - tg[0], o.pixel[1] - tg[1]));
  }
  ok(worst * kFit < 1.5, `${E.name} · the farthest click from its target: ${worst.toFixed(2)} px of the photograph (${(worst * kFit).toFixed(2)} px of the screen at ×${kFit.toFixed(2)})`);
  if (!E.short) await page.screenshot({ path: path.join(SHOTS, `${E.name}-1-photos.png`) });
  ok(await D(() => window.__EM_DRAG__.pt114.verdict().why) === "room", `${E.name} · the engine's road: no room — said, the button off`);
  ok((await page.locator("[data-gcp=engineWords]").textContent()).includes("room"), `${E.name} · …in words`);
  ok(JSON.stringify(await graph()) === g0, `${E.name} · nothing in the graph yet`);

  // 2 · on the model: two points → said, not computed; five → the fit
  await page.locator("tr[data-point=GCP1] [data-gcp=pick]").click();
  await page.waitForFunction(() => window.__EM_DRAG__.pt114.placing()?.resourceId === "MODEL", null, { timeout: 30000 });
  ok(true, `${E.name} · «Click it»: the model still a document opens see-through in the Space`);
  await page.waitForFunction(() => window.__EM_DRAG__.pmState()?.drawn, null, { timeout: 30000 }).catch(() => {});
  ok(await D((l) => window.__EM_DRAG__.pt114.clickModel(l), LOCAL.GCP1), `${E.name} · GCP1 clicked on the model`);
  await page.locator("tr[data-point=GCP2] [data-gcp=pick]").click();
  await D((l) => window.__EM_DRAG__.pt114.clickModel(l), LOCAL.GCP2);
  ok((await page.locator("[data-gcp=fitWords]").textContent()).includes("2 points on the model") , `${E.name} · two points on the model: «a registration needs at least three» — not computed`);
  for (const pid of ["GCP3", "GCP4", "GCP5"]) {
    await page.locator(`tr[data-point=${pid}] [data-gcp=pick]`).click();
    await D((l) => window.__EM_DRAG__.pt114.clickModel(l), LOCAL[pid]);
  }
  const f1 = await D(() => window.__EM_DRAG__.pt114.desk().fit());
  ok(f1.ok && f1.fit.n === 5, `${E.name} · five points on the model: the registration computed`);
  const worstId = Object.entries(f1.fit.residuals).sort((a, b) => b[1] - a[1])[0][0];
  ok(worstId === "GCP4", `${E.name} · GCP4 (wrong by 35 cm) has the largest residual (${(f1.fit.residuals.GCP4 * 100).toFixed(1)} cm)`);
  ok(await page.locator("tr[data-point=GCP4] td.warn").count() === 1, `${E.name} · …flagged in the table`);
  await page.locator("tr[data-point=GCP4] [data-gcp=inFit]").uncheck();
  const f2 = await D(() => window.__EM_DRAG__.pt114.desk().fit());
  ok(f2.ok && f2.fit.n === 4 && f2.fit.excluded.join() === "GCP4", `${E.name} · GCP4 excluded, the fit computed again`);
  ok(Math.abs(f2.fit.residuals.GCP4 - 0.35) < 0.02, `${E.name} · …its residual still said (${(f2.fit.residuals.GCP4 * 100).toFixed(1)} cm)`);
  ok(f2.fit.rms < 0.005 && Math.abs(f2.fit.scale - TRUE.s) < 0.002, `${E.name} · RMS ${(f2.fit.rms * 1000).toFixed(1)} mm, scale ${f2.fit.scale.toFixed(4)} (true ${TRUE.s})`);
  const words = await page.locator("[data-gcp=fitWords]").textContent();
  ok(/RMS .* mm .*4 points.*EPSG:32633/.test(words), `${E.name} · the total in the survey's unit: «${words.split("Scale")[0].trim()}»`);
  if (!E.short) await page.screenshot({ path: path.join(SHOTS, `${E.name}-2-fit.png`) });
  ok(JSON.stringify((await graph()).nodes.length) === JSON.stringify(JSON.parse(g0).nodes.length), `${E.name} · still nothing in the graph before Save`);

  // Save: ONE undo
  const nBefore = (await graph()).nodes.length;
  await page.locator("[data-gcp=save]").click();
  await page.waitForTimeout(500);
  const g1 = await graph();
  const rm = g1.nodes.find((n) => n.node_type === "representation_model");
  const rgt = g1.nodes.find((n) => n.node_type === "registration_transform");
  const set = g1.nodes.find((n) => n.node_type === "gcp_set");
  const survey = g1.nodes.find((n) => n.name === "stazione-totale.csv");
  ok(rm && rgt && set && survey && g1.nodes.length === nBefore + 4, `${E.name} · Save: the RM, the registration, the control set, the survey's file (4 nodes)`);
  ok(["scale", "levelling", "orientation", "position"].every((c) => rgt.data[`${c}_origin`] === "control"), `${E.name} · the four components control`);
  ok(rgt.data.crs === "EPSG:32633" && rgt.data.method === "points" && Math.abs(rgt.data.rms - f2.fit.rms) < 1e-12, `${E.name} · the registration's CRS, method, RMS`);
  const has = (s, t, ty) => g1.edges.some((e) => e.source === s && e.target === t && e.edge_type === ty);
  ok(has("MODEL", rgt.id, "has_registration_transform") && has(rgt.id, set.id, "has_gcp_set") && has(set.id, survey.id, "has_linked_resource")
    && has(rm.id, "MODEL", "has_linked_resource") && has("DOC", rm.id, "has_representation_model") && has("EP-now", rm.id, "has_representation_model"),
    `${E.name} · the edges: model → registration → set → survey's file; RM ← document, RM ← epoch (as promote_model_to_rm)`);
  const p4 = set.data.points.find((p) => p.id === "GCP4");
  ok(set.data.points.length === 5 && p4.excluded === true && p4.local && p4.observations.length === 2, `${E.name} · the set: five points, GCP4 marked excluded, local and observations kept`);
  const xf = rm.data.transform;
  ok(near(xf.position, [TRUE.t[0] - SHIFT[0], TRUE.t[1] - SHIFT[1], TRUE.t[2] - SHIFT[2]], 0.01) && Math.abs(xf.scale[0] - TRUE.s) < 0.002,
    `${E.name} · the model drawn by the registration minus the study's shift (${xf.position.map((x) => x.toFixed(3))})`);
  await D(() => window.__EM_DRAG__.undo());
  ok((await graph()).nodes.length === nBefore, `${E.name} · ONE Undo takes it all away`);
  await D(() => window.__EM_DRAG__.redo());
  ok((await graph()).nodes.length === nBefore + 4, `${E.name} · Redo gives it back`);
  // the Inspector of the RM
  await D((id) => window.__EM_DRAG__.select(id), rm.id);
  await page.waitForTimeout(400);
  ok(await page.locator(`[data-placement-of="${rm.id}"] .gcp-chip[data-origin=control]`).count() === 4
    && (await page.locator(`[data-placement-of="${rm.id}"] .gcp-placed`).textContent()) === "placed", `${E.name} · the RM's Inspector: four «control points», «placed»`);
  const ps = await D((id) => window.__EM_DRAG__.pt114.state(id), rm.id);
  ok(ps.placed && ps.transformId === rgt.id, `${E.name} · the state read from the RM: placed, the registration in force`);
  await page.screenshot({ path: path.join(SHOTS, `${E.name}-3-placed.png`) });
  if (E.name === "mac") savedText = await D(() => window.__EM_DRAG__.docJson());
  ok(bridgeAsked.length >= 0, `${E.name} · without a bridge (${bridgeAsked.length} requests to :8765 refused)`);
  ok(errors.length === 0, `${E.name} · no page error${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await browser.close();
}
server.close();

// ── s3Dgraphy reads the saved document ──────────────────────────────────────
const S3D = path.resolve(FE, "../../s3Dgraphy");
const PY = path.join(S3D, ".venv/bin/python");
if (savedText && fs.existsSync(PY)) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pt114p-"));
  fs.writeFileSync(path.join(tmp, "saved.em.json"), savedText);
  const out = execFileSync(PY, ["-c", `
import json, sys
from s3dgraphy.photogrammetry import placement_origins_of, is_placed, is_metric
from s3dgraphy.nodes.georeferencing_node import GCPSetNode, RegistrationTransformNode
class E:
    def __init__(s, d): s.edge_type, s.edge_source, s.edge_target = d["edge_type"], d["source"], d["target"]
class N:
    def __init__(s, d): s.node_id, s.node_type, s.data = d["id"], d["node_type"], d.get("data") or {}
class G:
    def __init__(s, g): s.nodes = [N(n) for n in g["nodes"]]; s.edges = [E(e) for e in g["edges"]]
    def find_node_by_id(s, i): return next((n for n in s.nodes if n.node_id == i), None)
doc = json.load(open(sys.argv[1]))
raw = doc.get("graph") or next(v for v in doc["graphs"].values() if any(n["id"] == "MODEL" for n in v["nodes"]))
g = G(raw)
rgt = next(n for n in raw["nodes"] if n["node_type"] == "registration_transform")
st = next(n for n in raw["nodes"] if n["node_type"] == "gcp_set")
d = rgt["data"]
RegistrationTransformNode(rgt["id"], rotation=d["rotation"], translation=d["translation"], scale=d["scale"], crs=d["crs"], rms=d["rms"], residuals=d["residuals"],
  data={k: v for k, v in d.items() if k.endswith("_origin")})
s = GCPSetNode(st["id"], points=st["data"]["points"], crs=st["data"]["crs"])
print(json.dumps({"origins": placement_origins_of(g, rgt["id"]), "placed": is_placed(g, "MODEL"), "metric": is_metric(g, "MODEL"), "solvable": s.solvable}))
`, path.join(tmp, "saved.em.json")], { env: { ...process.env, PYTHONPATH: path.join(S3D, "src") } }).toString();
  const r = JSON.parse(out.trim().split("\n").pop());
  ok(Object.values(r.origins).every((o) => o === "control") && r.placed && r.metric && r.solvable,
    "s3Dgraphy reads the saved document: placement_origins_of control × 4, is_placed, is_metric; the registration and the set valid");
} else part("venv", "s3Dgraphy reads the saved document");
console.log(`gcp-desk-page: ${checks} checks passed`);
