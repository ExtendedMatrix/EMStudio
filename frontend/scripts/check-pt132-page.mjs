// MICRO-PT132 · placing a model, in the BUILT page (dist/index.html): English on
// a desktop Chromium at 1440 with the mouse, Italian on a WebKit at iPad size
// with touch; no bridge (every request to :8765 refused), no room. The clicks on
// the model are the HAND's: the point of the model is projected on the page by
// the scene and clicked (tapped) there, through the scene's own raycast — not
// the checks' hook (PT113 said so).
//   A · a LOCAL study, closed in the document's 3D viewer: «Place…», the scale
//       by two points and a distance, the level by three, a turn about the
//       vertical, position and orientation declared arbitrary, «Place» → an RM
//       in the local system;
//   B · a GEOREFERENCED copy: scale and level in the viewer, «Continue in the
//       Space» carries the work there, position and orientation measured «by
//       hand» saying what they rest on → placed;
//   C · the refusal with its sentence, «Keep it incomplete» (no RM), the
//       document says it, «Take up the placement» brings the work back, placed;
//       ONE undo;
//   D · placed again declaring nothing: said first, then out of the view, in
//       the graph; the Outliner row «to be completed»; saved and reopened;
//   E · the RMs «not to scale» of versions 219–222: ONE notice with the list;
//       an RM with no registration (as Templu Mare's and the Basilica's) drawn
//       as today; copies of TempluMare_v17 and Basilica (in /tmp, read-only
//       originals): no RM refused.
// Screenshots: .claude/wip/reports/pt132/.
//
//   npm run build && node scripts/check-pt132-page.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { studio } from "./studio-generico.mjs";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt132");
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

// ── a glb of a known wrong scale: a box 2.734 × 0.5 × 1.0 units (glTF, Y up) ──
const WRONG = 2.734;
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
const GLB = boxGlb(WRONG, 0.5, 1.0);
const html = fs.readFileSync(DIST);
const server = createServer((req, res) => {
  if (req.url.startsWith("/box.glb")) { res.writeHead(200, { "Content-Type": "model/gltf-binary", "Access-Control-Allow-Origin": "*" }); res.end(GLB); return; }
  res.writeHead(200, { "Content-Type": "text/html" }); res.end(html);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PORT = server.address().port;

// ── a series: a document with its model (no RM), US1, the epoch of 2026 ─────
const H = (s) => `sha256:${s.repeat(64).slice(0, 64)}`;
function fixture({ geo = false, legacy = false } = {}) {
  const nodes = [
    { id: "EP-now", node_type: "EpochNode", name: "Current state", description: "", data: { start_time: 1950, end_time: 2026 } },
    { id: "US1", node_type: "US", name: "US1", description: "the unit" },
    { id: "MODEL", node_type: "resource", name: "US 42 · photogrammetric model", description: "",
      data: { url: `http://127.0.0.1:${PORT}/box.glb`, checksum: H("a"), residency: "resident", media_type: "model/gltf-binary", resource_type: "3d_model", acquired: "2026-12-23" } },
    { id: "DOC", node_type: "document", name: "D.42 · series US 42", description: "the series, without RM", data: { acquired: "2026-12-23" } },
  ];
  const edges = [];
  const e = (s, t, ty) => edges.push({ id: `${s}__${ty}__${t}`, source: s, target: t, edge_type: ty });
  e("US1", "MODEL", "has_linked_resource");
  e("DOC", "MODEL", "has_linked_resource");
  if (geo) nodes.push({ id: "geo_pt132", node_type: "geo_position", name: "geo", description: "", data: { epsg: 32633, shift_x: 2355500, shift_y: 4617500, shift_z: 0 } });
  if (legacy) {
    // an RM placed «not to scale» by versions 219–222, and one placed in Blender (no registration)
    nodes.push({ id: "M2", node_type: "resource", name: "US 7 · model", description: "", data: { url: `http://127.0.0.1:${PORT}/box.glb?2`, checksum: H("b"), residency: "resident", resource_type: "3d_model" } },
      { id: "RM-OLD", node_type: "representation_model", name: "US 7 · placed not to scale", description: "", data: { transform: { position: [5, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } } },
      { id: "RM-OLD-registration-1", node_type: "registration_transform", name: "Registration (placed by hand)", description: "",
        data: { rotation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], translation: [5, 0, 0], scale: 1, crs: null, scale_origin: "arbitrary", created_at: "2026-12-24T10:00:00Z" } },
      { id: "M3", node_type: "resource", name: "US 9 · model", description: "", data: { url: `http://127.0.0.1:${PORT}/box.glb?3`, checksum: H("c"), residency: "resident", resource_type: "3d_model" } },
      { id: "RM-BL", node_type: "representation_model", name: "US 9 · placed in Blender", description: "", data: { transform: { position: [-5, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } } });
    e("RM-OLD", "M2", "has_linked_resource"); e("M2", "RM-OLD-registration-1", "has_registration_transform"); e("EP-now", "RM-OLD", "has_representation_model");
    e("RM-BL", "M3", "has_linked_resource"); e("EP-now", "RM-BL", "has_representation_model");
  }
  return { schema_version: 3, graph: { id: "pt132", name: "PT132 · placing", nodes, edges } };
}

const engines = [
  { name: "en-1440", engine: "chromium", lang: "en", touch: false, ctx: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: "it-ipad", engine: "webkit", lang: "it", touch: true, ctx: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false,
    userAgent: "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1" } },
];
const WORDS = {
  en: { notYet: /This model is not placed yet: .*missing\. The Space shows only what is where it says it is\./, local: /Local system: position and orientation are the ones you choose/,
        toComplete: "to be completed", outOfView: /out of the view/ },
  it: { notYet: /Questo modello non è ancora collocato: manca(no)? .*\. Lo Spazio mostra solo ciò che sta dove dice di stare\./, local: /Sistema locale: posizione e orientamento sono quelli che scegli tu/,
        toComplete: "da completare", outOfView: /fuori dalla vista/ },
};
const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const gOf = (d) => d.graph ?? Object.values(d.graphs ?? {}).find((g) => g.nodes?.some((n) => n.id === "MODEL" || n.node_type === "representation_model")) ?? Object.values(d.graphs ?? {})[0];
// the top face of the box (data frame: z up = glTF y): points well inside it
const TOP = { a: [0.25, -0.5, 0.5], b: [2.45, -0.5, 0.5], l1: [0.4, -0.25, 0.5], l2: [2.3, -0.3, 0.5], l3: [1.4, -0.8, 0.5] };

for (const E of engines) {
  console.log(`· ${E.name} (${E.engine})`);
  const W = WORDS[E.lang];
  const browser = E.engine === "webkit" ? await pw.webkit.launch()
    : await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await (await browser.newContext(E.ctx)).newPage();
  const errors = [];
  page.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(String(e))) errors.push(String(e).slice(0, 300)); });
  await page.route(/:(8765)\//, (r) => r.abort());
  await page.addInitScript((lang) => { localStorage.clear(); localStorage.setItem("emstudio.locale", lang); }, E.lang);
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
  const D = () => page.evaluate(() => window.__EM_DRAG__.pmState());
  const graph = async () => gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())));
  const open = async (doc, name) => { await page.evaluate(([d, n]) => window.__EM_DRAG__.openAt(d, `/tmp/pt132/${n}.em.json`), [doc, name]); await page.waitForTimeout(1200); };
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${E.name}-${n}.png`) });
  /** the HAND on the model: its point projected by the scene, clicked (or tapped) there */
  const hand = async (local) => {
    const at = await page.evaluate((l) => window.__EM_DRAG__.pt132.project(l), local);
    assert.ok(at, `the point ${local} of the model is on the page`);
    if (E.touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
    // a person's pace: two clicks closer than a double click's would be one double click
    await page.waitForTimeout(600);
  };
  const bar = (inViewer) => page.locator(inViewer ? ".scn-placebar.vw-placebar:not(.hidden)" : ".scn-placebar:not(.vw-placebar):not(.hidden)").first();
  const press = async (inViewer, pm) => { await bar(inViewer).locator(`[data-pm="${pm}"]`).first().click(); await page.waitForTimeout(150); };
  const waitDrawn = () => page.waitForFunction(() => { const s = window.__EM_DRAG__.pmState(); return s?.drawn && s?.settled; }, null, { timeout: 30000 });
  /** the points of the top face the hand can reach: projected on the page, and the canvas is what is there */
  const reachable = () => page.evaluate(() => {
    const out = [];
    // inside the face, away from its edges (a click on an edge may take the side)
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 4; j++) {
      const l = [0.45 + i * 0.23, -0.3 - j * 0.1, 0.5];
      const at = window.__EM_DRAG__.pt132.project(l);
      if (!at) continue;
      const el = document.elementFromPoint(at.x, at.y);
      if (el && el.tagName === "CANVAS") out.push(l);
    }
    return out;
  });
  const d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const scaleByHand = async (inViewer) => {
    await press(inViewer, "scale-two");
    const R = await reachable();
    let best = [R[0], R[1]];
    for (const a of R) for (const b of R) if (d2(a, b) > d2(best[0], best[1])) best = [a, b];
    await hand(best[0]); await hand(best[1]);
    const s = await D();
    ok(R.length >= 3 && s.scalePts.length === 2 && s.scalePts.every((p) => Math.abs(p[2] - 0.5) < 0.02), `${E.name} · two points clicked by the hand on the model's top face (${R.length} reachable)`);
    await bar(inViewer).locator("[data-pm=scale-dist]").fill("1.000");
    await press(inViewer, "scale-apply");
    const s2 = await D();
    const m = Math.hypot(...[0, 1, 2].map((i) => s2.scalePts[1][i] - s2.scalePts[0][i]));
    const want = d2(best[0], best[1]);
    ok(Math.abs(s2.placement.s * m - 1) < 1e-6 && Math.abs(m - want) < 0.03 * want && s2.decl.scale.origin === "prior" && s2.decl.scale.sensor === "measured_distance",
      `${E.name} · the scale from the distance between the two points (${m.toFixed(3)} units → 1.000 m): «measured», a measured distance`);
  };
  const levelByHand = async (inViewer) => {
    await press(inViewer, "step-level");
    await press(inViewer, "level-three");
    const R = await reachable();
    // three far apart and not on one line: the two farthest, then the one farthest from their line
    let [a, b] = [R[0], R[1]];
    for (const x of R) for (const y of R) if (d2(x, y) > d2(a, b)) [a, b] = [x, y];
    const off = (p) => { const u = [b[0] - a[0], b[1] - a[1]], v = [p[0] - a[0], p[1] - a[1]]; return Math.abs(u[0] * v[1] - u[1] * v[0]); };
    const c = R.reduce((m, p) => (off(p) > off(m) ? p : m), R[0]);
    await hand(a); await hand(b); await hand(c);
    const s = await D();
    ok(s.levelPts.length === 3 && s.decl.levelling.origin === "prior", `${E.name} · levelled by three points the hand gave: «measured»`);
  };
  const declareByWords = async (inViewer, c, how) => {
    await bar(inViewer).locator(`[data-pm=origin-${c}]`).selectOption("prior");
    await page.waitForTimeout(150);
    await bar(inViewer).locator(`[data-pm=how-${c}]`).fill(how);
    await bar(inViewer).locator(`[data-pm=how-${c}]`).dispatchEvent("change");
    await page.waitForTimeout(150);
  };
  const toSources = async () => {
    await page.evaluate(() => document.querySelector('#workspace-bar .ws-tab[data-ws="provenance"]')?.click());
    await page.waitForTimeout(700);
    await page.evaluate(() => window.__EM_DRAG__.select("DOC"));
    await page.waitForSelector("[data-vw-place]", { timeout: 30000 });
  };

  // ── A · a local study, closed in the viewer ──────────────────────────────
  await open(fixture(), "local");
  await toSources();
  ok(await page.locator("[data-vw-place]").count() === 1, `${E.name} · A · the document's 3D viewer offers «${(await page.locator("[data-vw-place]").textContent()).trim()}» beside the model`);
  await page.locator("[data-vw-place]").click();
  await waitDrawn();
  ok((await page.evaluate(() => window.__EM_DRAG__.pt132.host())).host === "viewer" && await bar(true).count() === 1, `${E.name} · A · the gesture is in the viewer, with the bar`);
  ok(W.local.test(await bar(true).locator("[data-pm-local]").textContent()), `${E.name} · A · the bar says the local system`);
  await scaleByHand(true);
  await levelByHand(true);
  await press(true, "step-position");
  await bar(true).locator("[data-pm=pos-rz]").fill("30");
  await press(true, "rz-apply");
  ok(Math.abs((await D()).placement.R[1][0] - Math.sin(Math.PI / 6)) < 1e-3, `${E.name} · A · turned 30° about the vertical`);
  await press(true, "local-arbitrary");
  ok((await D()).admission.verdict === "admitted" && (await D()).admission.placement === "local", `${E.name} · A · position and orientation declared arbitrary: admitted, in the local system`);
  await shot("A-viewer-local");
  await press(true, "step-epoch");
  await press(true, "commit");
  await page.waitForTimeout(500);
  const gA = await graph();
  const rmA = gA.nodes.find((n) => n.node_type === "representation_model");
  ok(!!rmA && (await D()) === null, `${E.name} · A · placed from the viewer: an RM (${rmA?.id})`);
  ok((await page.evaluate((id) => window.__EM_DRAG__.pt132.admission(id), rmA.id)).placement === "local", `${E.name} · A · …in the local system (the judge reads it in force)`);

  // ── B · a georeferenced copy: viewer, then the Space ─────────────────────
  await open(fixture({ geo: true }), "geo");
  await toSources();
  await page.locator("[data-vw-place]").click();
  await waitDrawn();
  ok(await bar(true).locator("[data-pm-local]").count() === 0, `${E.name} · B · a georeferenced study: no local system`);
  await scaleByHand(true);
  await levelByHand(true);
  await press(true, "step-position");
  ok(await bar(true).locator("[data-pm=to-space]").count() === 1, `${E.name} · B · the position is the Space's: «Continue in the Space»`);
  const sB = await D();
  await shot("B-viewer-to-space");
  await press(true, "to-space");
  await waitDrawn();
  const sB2 = await D();
  ok((await page.evaluate(() => window.__EM_DRAG__.pt132.host())).host === "space" && Math.abs(sB2.placement.s - sB.placement.s) < 1e-12
    && sB2.decl.scale.origin === "prior" && sB2.decl.levelling.origin === "prior", `${E.name} · B · in the Space, the work done in the viewer carried (scale, levelling)`);
  await declareByWords(false, "position", "the stake P3 of the grid, surveyed");
  await declareByWords(false, "orientation", "the grid's north, from the total station");
  ok((await D()).admission.placement === "placed", `${E.name} · B · position and orientation measured by hand, saying what they rest on: placed`);
  await shot("B-space-declared");
  await press(false, "step-epoch");
  await press(false, "commit");
  await page.waitForTimeout(500);
  const gB = await graph();
  const tB = gB.nodes.find((n) => n.node_type === "registration_transform");
  ok(gB.nodes.some((n) => n.node_type === "representation_model") && /«the stake P3 of the grid, surveyed»/.test(tB.description) && tB.data.position_origin === "prior",
    `${E.name} · B · placed: the RM, and the person's words in the placement's description`);

  // ── C · the refusal, the incomplete placement, taken up; one undo ────────
  await open(fixture({ geo: true }), "refused");
  await page.evaluate(() => window.__EM_DRAG__.select("DOC"));
  await page.waitForTimeout(400);
  await page.locator("[data-place-model=DOC]").first().click();
  await waitDrawn();
  await scaleByHand(false);
  await levelByHand(false);
  const sentence = await bar(false).locator(".pm-refused").first().textContent();
  ok(W.notYet.test(sentence), `${E.name} · C · the refusal in its sentence: «${sentence}»`);
  await shot("C-refusal");
  const n0 = (await graph()).nodes.length;
  await press(false, "commit");
  await page.waitForTimeout(500);
  const gC = await graph();
  ok(!gC.nodes.some((n) => n.node_type === "representation_model") && gC.nodes.length === n0 + 1
    && gC.edges.some((e) => e.source === "MODEL" && e.edge_type === "has_registration_transform"), `${E.name} · C · «Keep it incomplete»: NO RM, the work kept on the model`);
  await page.evaluate(() => window.__EM_DRAG__.select("DOC"));
  await page.waitForTimeout(400);
  const btn = page.locator("[data-place-model=DOC]").first();
  ok((await btn.getAttribute("data-pm-incomplete")) === "orientation,position", `${E.name} · C · the document says it: «${(await btn.textContent()).trim()}», orientation and position missing`);
  await shot("C-document-incomplete");
  await btn.click();
  await waitDrawn();
  const sR = await D();
  ok(sR.decl.scale.origin === "prior" && sR.decl.levelling.origin === "prior" && sR.decl.position.origin === null && Math.abs(sR.placement.s - (await D()).placement.s) < 1e-12,
    `${E.name} · C · taken up: the scale and the levelling come back with the work, position and orientation still «I don't know»`);
  await declareByWords(false, "position", "it matches the stakes of the grid");
  await declareByWords(false, "orientation", "the grid's north");
  await press(false, "step-epoch");
  await press(false, "commit");
  await page.waitForTimeout(500);
  const gC2 = await graph();
  const rmC = gC2.nodes.find((n) => n.node_type === "representation_model");
  ok(!!rmC && gC2.nodes.length === n0 + 3, `${E.name} · C · completed: the RM, a new placement after the incomplete one`);
  await page.evaluate(() => window.__EM_DRAG__.undo());
  const gCu = await graph();
  ok(!gCu.nodes.some((n) => n.node_type === "representation_model") && gCu.nodes.length === n0 + 1, `${E.name} · C · ONE Undo: back to the incomplete placement`);
  await page.evaluate(() => window.__EM_DRAG__.redo());
  ok((await graph()).nodes.some((n) => n.id === rmC.id), `${E.name} · C · Redo`);

  // ── D · placed again declaring nothing: out of the view, in the graph ────
  await page.evaluate((id) => window.__EM_DRAG__.select(id), rmC.id);
  await page.waitForTimeout(400);
  await page.locator(`[data-place-again="${rmC.id}"]`).click();
  await waitDrawn();
  ok((await D()).decl.scale.origin === null && await bar(false).locator(".pm-before").count() === 4, `${E.name} · D · placed again: nothing taken from before, «before it was…» shown`);
  await press(false, "scale-unknown");
  await press(false, "commit");
  ok(await bar(false).locator(".pm-leave").count() === 1, `${E.name} · D · said before confirming: it leaves the view`);
  await shot("D-leaves-view");
  await press(false, "commit");
  await page.waitForTimeout(600);
  const gD = await graph();
  ok(gD.nodes.some((n) => n.id === rmC.id) && (await page.evaluate((id) => window.__EM_DRAG__.pt132.admission(id), rmC.id)).verdict === "refused",
    `${E.name} · D · the RM stays in the graph, refused`);
  // the Outliner of the Space: its row «to be completed»
  await page.waitForTimeout(600);
  const mark = page.locator(`[data-skey="rm:${rmC.id}"] .uo-fail-words`).first();
  ok(await mark.count() === 1 && (await mark.textContent()).includes(W.toComplete), `${E.name} · D · the Outliner keeps its row: «${(await mark.textContent()).trim()}»`);
  await mark.scrollIntoViewIfNeeded();
  await mark.evaluate((el) => el.click());
  await page.waitForTimeout(300);
  ok(await page.locator(".scn-menu [data-s3=pm-resume]").filter({ hasText: E.lang === "it" ? "Riprendi la collocazione" : "Take up the placement" }).count() === 1,
    `${E.name} · D · …and the door to take it up`);
  await shot("D-outliner-to-complete");
  await page.keyboard.press("Escape");
  // saved and reopened
  await open(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())), "reopened");
  ok((await graph()).nodes.some((n) => n.id === rmC.id) && (await page.evaluate((id) => window.__EM_DRAG__.pt132.admission(id), rmC.id)).verdict === "refused",
    `${E.name} · D · saved and reopened: the RM there, still to be completed`);

  // ── E · the «not to scale» of 219–222, and the RMs with no registration ──
  await open(fixture({ legacy: true }), "legacy");
  await page.evaluate(() => window.__EM_DRAG__.select("RM-BL"));
  await page.evaluate(() => window.__EM_DRAG__.pt132.space());
  await page.waitForTimeout(1500);
  const adm = await page.evaluate(() => [window.__EM_DRAG__.pt132.admission("RM-OLD").verdict, window.__EM_DRAG__.pt132.admission("RM-BL").verdict]);
  ok(adm[0] === "refused" && adm[1] === "unsaid", `${E.name} · E · the RM «not to scale» of 219–222 refused, the one placed in Blender unsaid`);
  const notices = (await page.evaluate(() => window.__EM_DRAG__.logTail(400))).filter((l) => W.outOfView.test(l) && l.includes("US 7"));
  if (notices.length !== 1) console.log(JSON.stringify(notices));
  ok(notices.length === 1 && notices[0].includes("US 7 · placed not to scale") && !notices[0].includes("US 9"), `${E.name} · E · one notice, with the list: «${notices[0] ?? ""}»`);
  await shot("E-legacy-notice");
  // whole studies: the generic one, and the real copies who runs it gives (STUDIES=a.em.json,b.em.json)
  const real = (process.env.STUDIES ?? "").split(",").filter(Boolean).map((p) => [path.basename(p), JSON.parse(fs.readFileSync(p, "utf8"))]);
  for (const [f, doc] of [["the generic study", studio()], ...real]) {
    await page.evaluate(([d, n]) => window.__EM_DRAG__.openAt(d, n), [doc, `/tmp/pt132/${f.replace(/\W+/g, "-")}-copy.em.json`]);
    await page.waitForTimeout(2500);
    const r = await page.evaluate(() => {
      const d = JSON.parse(window.__EM_DRAG__.docJson());
      const gs = d.graph ? [d.graph] : Object.values(d.graphs ?? {});
      const rms = gs.flatMap((g) => g.nodes.filter((n) => n.node_type === "representation_model").map((n) => n.id));
      const v = rms.map((id) => window.__EM_DRAG__.pt132.admission(id)?.verdict);
      return { n: rms.length, refused: v.filter((x) => x === "refused").length, unsaid: v.filter((x) => x === "unsaid").length };
    });
    ok(r.n > 0 && r.refused === 0, `${E.name} · E · ${f}: ${r.n} RMs, none refused (${r.unsaid} unsaid: drawn as today)`);
  }
  ok(errors.length === 0, `${E.name} · no page error${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await browser.close();
}
server.close();
console.log(`check-pt132-page: ${checks} checks passed`);
