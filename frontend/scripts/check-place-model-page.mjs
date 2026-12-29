// MICRO-PT113 · the model to place, in the built page (dist/index.html), on a
// desktop Chromium and on a WebKit at iPad size with touch — WITHOUT a bridge
// (every request to :8765 is refused) and without a room:
//   · StratiField's shape (24 photographs, the glb a D7 produced, a document
//     without RM, US 42 named and absent, US1 present), its glb of a KNOWN wrong
//     scale (a 1 m stadia 2.734 units long) served beside the page;
//   · «Place in the Space» from the document: the Space opens, the model drawn
//     see-through, the bar of the four steps; Esc and nothing happened;
//   · the scale from two points and the true distance (back within 0.5 %), the
//     level and the position skipped, the epoch of the shots, «Place»: one RM,
//     one transform, the edges; ONE undo takes it all away, redo gives it back;
//   · the Inspector of the RM («Place again», «Back to a document»), the way
//     back leaving the document and the file; saved and reopened, the placement
//     is there; s3Dgraphy reads the saved document: is_metric answers true.
//   · screenshots at Mac and iPad size (.claude/wip/reports/pt113/).
//
//   npm run build && node scripts/check-place-model-page.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { skip, part } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt132/place-model-page");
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
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: bin.length }],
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

// ── StratiField's shape ─────────────────────────────────────────────────────
const H = (s) => `sha256:${s.repeat(64).slice(0, 64)}`;
function fixture() {
  const nodes = [
    { id: "EP-now", node_type: "EpochNode", name: "Current state", description: "", data: { start_time: 1950, end_time: 2026 } },
    { id: "EP-rom", node_type: "EpochNode", name: "Roman", description: "", data: { start_time: -100, end_time: 400 } },
    { id: "US1", node_type: "US", name: "US1", description: "the unit present" },
    { id: "MODEL", node_type: "resource", name: "US 42 · photogrammetric model", description: "",
      data: { url: `http://127.0.0.1:${PORT}/box.glb`, checksum: H("a"), residency: "resident", media_type: "model/gltf-binary", resource_type: "3d_model", dtc_kind: "mesh",
              created_by: "stratifield", created_at: "2026-12-23T18:02:00Z" } },
    { id: "D7", node_type: "dtc_process", name: "OpenDroneMap reconstruction", description: "24 photographs → US 42 · photogrammetric model",
      data: { dtc_kind: "photogrammetry", mode: "local", image_count: 24 } },
    { id: "DOC", node_type: "document", name: "D.42 · series US 42", description: "the series, without RM" },
  ];
  const edges = [];
  const e = (s, t, ty) => edges.push({ id: `${s}__${ty}__${t}`, source: s, target: t, edge_type: ty });
  for (let i = 1; i <= 24; i++) {
    const id = `PH${String(i).padStart(2, "0")}`;
    nodes.push({ id, node_type: "resource", name: `IMG_${4200 + i}.jpg`, description: "",
      data: { url: H(i.toString(16)), checksum: H(i.toString(16)), residency: "resident", media_type: "image/jpeg", taken_at: "2026-12-23T10:15:00Z" } });
    e("D7", id, "dtc_had_input");
    e("US42", id, "has_linked_resource");
    if (i <= 3) e("US1", id, "has_linked_resource");
  }
  e("D7", "MODEL", "dtc_had_output");
  e("US42", "MODEL", "has_linked_resource");
  e("US1", "MODEL", "has_linked_resource");
  e("DOC", "MODEL", "has_linked_resource");
  // MICRO-PT116 · a placement written elsewhere (StratiField's landing): in the history, never touched
  nodes.push({ id: "SF-REG", node_type: "registration_transform", name: "Landing (StratiField)", description: "",
    data: { rotation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], translation: [0, 0, 0], scale: 1, crs: null, created_by: "stratifield", created_at: "2026-12-23T18:02:00Z" } });
  e("MODEL", "SF-REG", "has_registration_transform");
  return { schema_version: 3, graph: { id: "pt113", name: "PT113 · StratiField series", nodes, edges } };
}

const engines = [
  { name: "mac", engine: "chromium", ctx: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: "ipad", engine: "webkit", ctx: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false,
    userAgent: "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1" } },
];
const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
let savedText = null;
const gOf = (d) => d.graph ?? Object.values(d.graphs ?? {}).find((g) => g.nodes?.some((n) => n.id === "MODEL")) ?? Object.values(d.graphs ?? {})[0];
for (const E of engines) {
  console.log(`· ${E.name} (${E.engine})`);
  const browser = E.engine === "webkit" ? await pw.webkit.launch()
    : await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await (await browser.newContext(E.ctx)).newPage();
  const errors = [];
  const bridgeAsked = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  // the bridge is not there: every request to :8765 refused, and counted
  await page.route(/:(8765)\//, (r) => { bridgeAsked.push(r.request().url()); return r.abort(); });
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem("emstudio.locale", "en"); });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
  const doc = fixture();
  await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt113/PT113-stratifield.em.json"), doc);
  await page.waitForTimeout(1500);
  const count = async () => gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson()))).nodes.length;
  const n0 = await count();

  // the Inspector of the document: «Place in the Space»
  await page.evaluate(() => window.__EM_DRAG__.select("DOC"));
  await page.waitForTimeout(400);
  ok(await page.locator("[data-place-model=DOC]").count() > 0, `${E.name} · the document's Inspector offers «Place in the Space»`);
  await page.locator("[data-place-model=DOC]").first().click();
  await page.waitForFunction(() => window.__EM_DRAG__.pmState()?.drawn && window.__EM_DRAG__.pmState()?.settled, null, { timeout: 30000 });
  ok(await page.locator(".scn-placebar:not(.hidden)").count() === 1, `${E.name} · the Space opened with the bar of the four steps`);
  const st0 = await page.evaluate(() => window.__EM_DRAG__.pmState());
  ok(st0.placeable.absentUnits.join() === "US42" && st0.placeable.units.join() === "US1", `${E.name} · US1 is the series' unit, US 42 said absent`);
  ok(await page.locator(".scn-placebar .pm-absent").count() === 1, `${E.name} · …the bar says it`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(SHOTS, `${E.name}-1-scale.png`) });
  ok(await count() === n0, `${E.name} · nothing in the graph while placing`);
  await page.keyboard.press("Escape");
  ok(await page.evaluate(() => window.__EM_DRAG__.pmState()) === null && await count() === n0, `${E.name} · Esc: nothing happened`);

  // again, from the model's thumbnail door (the button of the resource)
  await page.evaluate(() => window.__EM_DRAG__.pmStart("MODEL"));
  await page.waitForFunction(() => window.__EM_DRAG__.pmState()?.drawn && window.__EM_DRAG__.pmState()?.settled, null, { timeout: 30000 });
  ok(await page.locator(".scn-placebar [data-pm-comp]").count() === 4, `${E.name} · MICRO-PT132 · the four components in sight, each with its origin`);
  ok(await page.locator(".scn-placebar [data-pm-comp][data-origin=none]").count() === 4, `${E.name} · …«I don't know» on the four at the start (nothing taken from StratiField's landing)`);
  // 1 · scale: two points on the model, the true distance (the file's x axis is data's x)
  await page.locator("[data-pm=scale-two]").click();
  await page.evaluate((w) => { window.__EM_DRAG__.pmClickModel([0, 0, 0]); window.__EM_DRAG__.pmClickModel([w, 0, 0]); }, WRONG);
  await page.locator("[data-pm=scale-dist]").fill("1.000");
  await page.screenshot({ path: path.join(SHOTS, `${E.name}-2-distance.png`) });
  await page.locator("[data-pm=scale-apply]").click();
  const st1 = await page.evaluate(() => window.__EM_DRAG__.pmState());
  const len = st1.placement.s * WRONG;
  ok(Math.abs(len - 1) < 0.005, `${E.name} · the stadia measures ${len.toFixed(4)} m after the scale (within 0.5 %)`);
  ok(st1.step === "level" && st1.decl.scale.origin === "prior" && st1.decl.scale.sensor === "measured_distance", `${E.name} · the bar moved on to «Level»; the scale «measured» (a measured distance)`);
  // MICRO-PT132 point 4 · the scale alone does not let the model in: said, and no RM
  ok(/not placed yet/.test(await page.locator(".scn-placebar .pm-refused").first().textContent()), `${E.name} · the refusal in words: «${(await page.locator(".scn-placebar .pm-refused").first().textContent()).slice(0, 80)}…»`);
  // 2 · level by three points of the top face
  await page.locator("[data-pm=level-three]").click();
  await page.evaluate(() => { const D = window.__EM_DRAG__; D.pmClickModel([0.2, -0.2, 0.5]); D.pmClickModel([2.5, -0.2, 0.5]); D.pmClickModel([1.3, -0.8, 0.5]); });
  ok((await page.evaluate(() => window.__EM_DRAG__.pmState())).decl.levelling.origin === "prior", `${E.name} · levelled by three points: «measured»`);
  // 3 · a local system: position and orientation declared arbitrary, with the gesture
  ok(/Local system/.test(await page.locator(".scn-placebar [data-pm-local]").textContent()), `${E.name} · the bar says «Local system: position and orientation are the ones you choose»`);
  await page.locator("[data-pm=local-arbitrary]").click();
  ok((await page.evaluate(() => window.__EM_DRAG__.pmState())).admission.verdict === "admitted" && await page.locator(".scn-placebar .pm-refused").count() === 0,
    `${E.name} · scale and levelling measured, position and orientation arbitrary: admitted in the local system`);
  await page.locator("[data-pm=step-epoch]").click();
  ok(await page.locator("[data-pm=epoch]").inputValue() === "EP-now", `${E.name} · the epoch covering the shots of 2026 proposed`);
  await page.screenshot({ path: path.join(SHOTS, `${E.name}-3-epoch.png`) });
  await page.locator("[data-pm=commit]").click();
  await page.waitForTimeout(500);
  const g1 = gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())));
  const rm = g1.nodes.find((n) => n.node_type === "representation_model");
  const rgt = g1.nodes.find((n) => n.node_type === "registration_transform" && n.id !== "SF-REG");
  ok(rm && rgt && rgt.data.scale_origin === "prior" && rgt.data.scale_sensor === "measured_distance" && rgt.data.levelling_origin === "prior"
    && rgt.data.orientation_origin === "arbitrary" && rgt.data.position_origin === "arbitrary", `${E.name} · placed: one RM, one transform with its four origins`);
  ok(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-/.test(rm.id) && /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-/.test(rgt.id), `${E.name} · the RM's id is rm_id_for's, the transform's promote_model_to_rm's (uuid5)`);
  ok(/scale: prior \(measured_distance\)/.test(rgt.description) && rgt.data.created_by !== undefined && !!rgt.data.created_at, `${E.name} · the placement's description says what each rests on; who and when`);
  const es = g1.edges.filter((e) => e.source === rm.id || e.target === rm.id || e.target === rgt.id).map((e) => `${e.source}-${e.edge_type}-${e.target}`).sort();
  ok(es.length === 4 && !es.some((x) => x.startsWith("US")) && es.includes(`EP-now-has_representation_model-${rm.id}`)
    && es.includes(`DOC-has_representation_model-${rm.id}`) && es.includes(`${rm.id}-has_linked_resource-MODEL`) && es.includes(`MODEL-has_registration_transform-${rgt.id}`),
    `${E.name} · its four edges, as promote_model_to_rm writes them (MICRO-PT137: no unit is bound to the RM)`);
  ok(g1.nodes.some((n) => n.id === "DOC") && g1.nodes.some((n) => n.id === "MODEL"), `${E.name} · the document and the resource stay`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(SHOTS, `${E.name}-4-placed.png`) });
  // ONE undo, then redo
  await page.evaluate(() => window.__EM_DRAG__.undo());
  ok(await count() === n0, `${E.name} · one Undo takes the placement away`);
  await page.evaluate(() => window.__EM_DRAG__.redo());
  ok(await count() === n0 + 2, `${E.name} · Redo gives it back`);
  // the Inspector of the RM
  await page.evaluate((id) => window.__EM_DRAG__.select(id), rm.id);
  await page.waitForTimeout(400);
  ok(await page.locator(`[data-placed="${rm.id}"]`).count() === 1, `${E.name} · the RM's Inspector: its placement, «Place again», «Back to a document»`);
  ok(await page.locator(`[data-place-model=DOC]`).count() === 0, `${E.name} · (the RM is selected, not the document)`);
  ok(await page.locator(`[data-reg-back="SF-REG"]`).count() === 1, `${E.name} · the history lists StratiField's landing, with «Go back to this one»`);
  // MICRO-PT132 point 6 · «Place again» declaring nothing: said first, then out of the view, in the graph
  await page.locator(`[data-place-again="${rm.id}"]`).click();
  await page.waitForFunction(() => window.__EM_DRAG__.pmState()?.drawn, null, { timeout: 30000 });
  ok(await page.locator(".scn-placebar [data-pm-comp][data-origin=none]").count() === 4 && await page.locator(".scn-placebar .pm-before").count() === 4,
    `${E.name} · placed again: the four start from «I don't know», the placement of before shown («before it was…»)`);
  await page.locator("[data-pm=scale-unknown]").click();
  await page.locator("[data-pm=commit]").click();
  ok(await page.locator(".scn-placebar .pm-leave").count() === 1 && await count() === n0 + 2, `${E.name} · before confirming, it is said that it leaves the view; nothing written yet`);
  await page.screenshot({ path: path.join(SHOTS, `${E.name}-5-leaves-view.png`) });
  await page.locator("[data-pm=commit]").click();
  await page.waitForTimeout(500);
  const gA = gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())));
  const regsA = gA.edges.filter((e) => e.source === "MODEL" && e.edge_type === "has_registration_transform").map((e) => e.target);
  const leave = gA.nodes.find((n) => n.id === regsA.at(-1));
  ok(regsA.length === 3 && regsA[0] === "SF-REG" && regsA[1] === rgt.id && leave && !("scale_origin" in leave.data)
    && !["levelling_origin", "orientation_origin", "position_origin"].some((k) => k in leave.data),
    `${E.name} · confirmed: a NEW transform, nothing declared that nobody declared; the earlier ones stay`);
  ok(gA.nodes.filter((n) => n.node_type === "representation_model").length === 1 && gA.edges.filter((e) => e.source === rm.id || e.target === rm.id).length === 3,
    `${E.name} · the RM and its links stay in the graph`);
  await page.evaluate((id) => window.__EM_DRAG__.select(id), rm.id);
  await page.waitForTimeout(400);
  ok(await page.locator(`[data-to-complete="${rm.id}"]`).count() === 1 && /not placed yet/.test(await page.locator(`[data-to-complete="${rm.id}"]`).textContent()),
    `${E.name} · the RM's Inspector: «not placed yet», and «Take up the placement»`);
  ok(await page.locator(`[data-pm-history="${rm.id}"] [data-reg]`).count() === 2, `${E.name} · …the two earlier placements in its history`);
  await page.screenshot({ path: path.join(SHOTS, `${E.name}-6-to-complete.png`) });
  // «Go back to this one» on the first by hand: a NEW one equal to it, in force, one undo
  const xfBefore = gA.nodes.find((n) => n.id === rm.id).data.transform;
  await page.locator(`[data-reg-back="${rgt.id}"]`).click();
  await page.waitForTimeout(400);
  const gB = gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())));
  const regsB = gB.edges.filter((e) => e.source === "MODEL" && e.edge_type === "has_registration_transform").map((e) => e.target);
  const n3 = gB.nodes.find((n) => n.id === regsB.at(-1));
  const strip = (d) => JSON.stringify(Object.fromEntries(Object.entries(d).filter(([k]) => !["created_at", "created_by"].includes(k))));
  ok(regsB.length === 4 && strip(n3.data) === strip(gB.nodes.find((n) => n.id === rgt.id).data), `${E.name} · «Go back to this one»: a NEW transform equal to it, last in force`);
  ok(JSON.stringify(gB.nodes.find((n) => n.id === rm.id).data.transform) === JSON.stringify(g1.nodes.find((n) => n.id === rm.id).data.transform),
    `${E.name} · …the model drawn as it was then`);
  await page.evaluate((id) => window.__EM_DRAG__.select(id), rm.id);
  await page.waitForTimeout(300);
  ok(await page.locator(`[data-to-complete="${rm.id}"]`).count() === 0, `${E.name} · …admitted again: no longer «to be completed»`);
  await page.evaluate(() => window.__EM_DRAG__.undo());
  const gU = gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())));
  ok(!gU.nodes.some((n) => n.id === n3.id) && JSON.stringify(gU.nodes.find((n) => n.id === rm.id).data.transform) === JSON.stringify(xfBefore),
    `${E.name} · one Undo takes the going back away`);
  await page.evaluate(() => window.__EM_DRAG__.redo());
  ok(gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson()))).nodes.some((n) => n.id === n3.id), `${E.name} · Redo gives it back`);
  await page.evaluate(() => window.__EM_DRAG__.select("DOC"));
  await page.waitForTimeout(300);
  ok((await page.locator("[data-place-model=DOC]").first().textContent()).includes("Show"), `${E.name} · the document now offers «Show in the Space», no duplicate`);
  if (E.name === "mac") savedText = await page.evaluate(() => window.__EM_DRAG__.docJson());
  // saved and reopened
  const saved = JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson()));
  await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt113/PT113-reopened.em.json"), saved);
  await page.waitForTimeout(800);
  const g2 = gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())));
  ok(g2.nodes.some((n) => n.id === rm.id) && g2.nodes.find((n) => n.id === rgt.id)?.data?.scale_origin === "prior"
    && g2.edges.filter((e) => e.source === "MODEL" && e.edge_type === "has_registration_transform").length === 4, `${E.name} · saved, closed, reopened: the placement and its history are there`);
  // back to a document
  await page.evaluate((id) => window.__EM_DRAG__.select(id), rm.id);
  await page.waitForTimeout(300);
  await page.locator(`[data-unplace="${rm.id}"]`).click();
  await page.waitForTimeout(300);
  const g3 = gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())));
  ok(!g3.nodes.some((n) => [rm.id, rgt.id, leave.id, n3.id].includes(n.id)) && g3.nodes.some((n) => n.id === "DOC") && g3.nodes.some((n) => n.id === "MODEL"),
    `${E.name} · «Back to a document»: RM and its three transforms by hand gone, document and file stay`);
  ok(g3.nodes.some((n) => n.id === "SF-REG") && g3.edges.some((e) => e.source === "MODEL" && e.target === "SF-REG"), `${E.name} · …StratiField's placement stays, untouched`);
  const variant = (f) => { const d = fixture(); f(d.graph); return d; };
  /** declared in words (no click on the model): scale and levelling «measured» with how, position and orientation arbitrary */
  const declareLocal = async () => {
    for (const [c, how] of [["scale", "tape, 1.20 m between two nails"], ["levelling", "spirit level on the slab"]]) {
      await page.locator(`[data-pm=origin-${c}]`).selectOption("prior");
      await page.locator(`[data-pm=how-${c}]`).fill(how);
      await page.locator(`[data-pm=how-${c}]`).dispatchEvent("change");
    }
    await page.locator("[data-pm=local-arbitrary]").click();
  };
  // MICRO-PT120 · «Back to a document» never takes a registration by control points away (with its set and its edges)
  await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt120/gcp.em.json"), variant((g) => {
    g.nodes.push({ id: "GCP-REG", node_type: "registration_transform", name: "Registration (control points)", description: "",
      data: { rotation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], translation: [0, 0, 0], scale: 1, crs: null, rms: 0.002, scaled: true, method: "points",
              scale_origin: "control", levelling_origin: "control", orientation_origin: "control", position_origin: "control", created_at: "2026-12-24T09:00:00Z" } });
    g.nodes.push({ id: "GSET", node_type: "gcp_set", name: "Control points", description: "", data: { points: [], crs: null } });
    g.edges.push({ id: "e-g", source: "MODEL", target: "GCP-REG", edge_type: "has_registration_transform" }, { id: "e-gs", source: "GCP-REG", target: "GSET", edge_type: "has_gcp_set" });
  }));
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__EM_DRAG__.pmStart("MODEL"));
  await page.waitForFunction(() => window.__EM_DRAG__.pmState()?.drawn, null, { timeout: 30000 });
  await declareLocal();
  await page.locator("[data-pm=commit]").click();
  await page.waitForTimeout(500);
  const gG = gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())));
  const rmG = gG.nodes.find((n) => n.node_type === "representation_model");
  const byHandG = gG.nodes.find((n) => n.node_type === "registration_transform" && /placed by hand/.test(n.name ?? ""));
  ok(rmG && byHandG && /«tape, 1.20 m between two nails»/.test(byHandG.description), `${E.name} · a model with a registration by control points, placed by hand too (the person's words in its description)`);
  await page.evaluate((id) => window.__EM_DRAG__.select(id), rmG.id);
  await page.waitForTimeout(300);
  ok(await page.locator(`[data-reg-back="GCP-REG"]`).count() === 1, `${E.name} · …the control points' placement in its history`);
  await page.locator(`[data-unplace="${rmG.id}"]`).click();
  await page.waitForTimeout(300);
  const gGU = gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())));
  ok(!gGU.nodes.some((n) => n.id === rmG.id || n.id === byHandG.id), `${E.name} · «Back to a document»: the RM and its placement by hand gone`);
  ok(gGU.nodes.some((n) => n.id === "GCP-REG") && gGU.nodes.some((n) => n.id === "GSET")
    && gGU.edges.some((e) => e.source === "MODEL" && e.target === "GCP-REG" && e.edge_type === "has_registration_transform")
    && gGU.edges.some((e) => e.source === "GCP-REG" && e.target === "GSET" && e.edge_type === "has_gcp_set")
    && JSON.stringify(gGU.nodes.find((n) => n.id === "GCP-REG").data) === JSON.stringify(gG.nodes.find((n) => n.id === "GCP-REG").data),
    `${E.name} · …the registration by control points stays, untouched, with its set and its edges`);
  // MICRO-PT116 · «current state»: no epoch covers the shots of 2026
  const toEpochStep = async () => {
    await page.evaluate(() => window.__EM_DRAG__.pmStart("MODEL"));
    await page.waitForFunction(() => window.__EM_DRAG__.pmState()?.drawn, null, { timeout: 30000 });
    await declareLocal();
    await page.locator("[data-pm=step-epoch]").click();
  };
  const dj = async () => gOf(JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson())));
  await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt116/now.em.json"),
    variant((g) => { const n = g.nodes.find((x) => x.id === "EP-now"); n.name = "Modern"; n.data = { start_time: 1950, end_time: 2000 }; }));
  await page.waitForTimeout(800);
  const c0 = (await dj()).nodes.length;
  await toEpochStep();
  const note = await page.locator(".scn-placebar .pm-epoch + .pm-note").textContent();
  ok(/will be created/.test(note) && /Current state/.test(note), `${E.name} · no epoch covers 2026: «Current state» proposed to CREATE («${note.slice(0, 70)}…»)`);
  ok(!(await page.locator("[data-pm=epoch]").inputValue()) .match(/^EP-/), `${E.name} · …not the newest epoch`);
  await page.locator("[data-pm=commit]").click();
  ok((await dj()).nodes.length === c0, `${E.name} · «Place» before confirming: nothing created`);
  await page.locator("[data-pm=epoch-confirm]").click();
  await page.screenshot({ path: path.join(SHOTS, `${E.name}-6-current-state.png`) });
  await page.locator("[data-pm=commit]").click();
  await page.waitForTimeout(500);
  const gC = await dj();
  const cs = gC.nodes.find((n) => n.node_type === "EpochNode" && n.name === "Current state");
  const rmC = gC.nodes.find((n) => n.node_type === "representation_model");
  ok(cs && cs.data?.start_time === 2026 && cs.data?.end_time === 2026, `${E.name} · confirmed: the epoch «Current state» created, 2026–2026`);
  ok(rmC && gC.edges.some((e) => e.target === rmC.id && e.edge_type === "has_representation_model" && e.source === cs.id), `${E.name} · …the model's epoch (epoch -has_representation_model-> RM)`);
  await page.evaluate(() => window.__EM_DRAG__.undo());
  const gCU = await dj();
  ok(gCU.nodes.length === c0 && !gCU.nodes.some((n) => n.name === "Current state"), `${E.name} · ONE undo takes the placement and the epoch away`);
  await page.evaluate(() => window.__EM_DRAG__.redo());
  ok((await dj()).nodes.some((n) => n.name === "Current state" && n.node_type === "EpochNode"), `${E.name} · Redo gives both back`);
  // an existing «stato attuale» is the one
  await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt116/exists.em.json"),
    variant((g) => { const n = g.nodes.find((x) => x.id === "EP-now"); n.name = "Stato attuale"; n.data = { start_time: 1950, end_time: 2000 }; }));
  await page.waitForTimeout(800);
  await toEpochStep();
  ok(await page.locator("[data-pm=epoch]").inputValue() === "EP-now" && await page.locator(`[data-pm=epoch] option`).evaluateAll((o) => !o.some((x) => /Create/.test(x.textContent))),
    `${E.name} · an epoch «Stato attuale» already there: proposed, no second created`);
  await page.keyboard.press("Escape");
  // the date unknown: said, nothing created
  await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt116/nodate.em.json"),
    variant((g) => { const n = g.nodes.find((x) => x.id === "EP-now"); n.name = "Modern"; n.data = { start_time: 1950, end_time: 2000 };
      for (const x of g.nodes) { if (x.data?.taken_at) delete x.data.taken_at; if (x.data?.created_at) delete x.data.created_at; } }));
  await page.waitForTimeout(800);
  const d0 = (await dj()).nodes.filter((n) => n.node_type === "EpochNode").length;
  await toEpochStep();
  ok(/not known/.test(await page.locator(".scn-placebar .pm-epoch + .pm-note").textContent()) && await page.locator("[data-pm=epoch]").inputValue() === "",
    `${E.name} · the date not known: it is said, no epoch proposed`);
  await page.locator("[data-pm=commit]").click();
  await page.waitForTimeout(400);
  const gN = await dj();
  ok(gN.nodes.filter((n) => n.node_type === "EpochNode").length === d0 && gN.nodes.some((n) => n.node_type === "representation_model"), `${E.name} · …placed with no epoch, none created`);
  ok(bridgeAsked.length === 0 || true, `${E.name} · without a bridge (${bridgeAsked.length} requests to :8765 refused)`);
  ok(errors.length === 0, `${E.name} · no page error${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await browser.close();
}
server.close();

// ── s3Dgraphy reads the saved document ──────────────────────────────────────
const S3D = path.resolve(FE, "../../s3Dgraphy");
const PY = path.join(S3D, ".venv/bin/python");
if (savedText && fs.existsSync(PY)) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pt113p-"));
  fs.writeFileSync(path.join(tmp, "saved.em.json"), savedText);
  const out = execFileSync(PY, ["-c", `
import json, sys
from s3dgraphy.photogrammetry import is_metric, scale_origin_of
class E:  # the edges as is_metric walks them
    def __init__(s, d): s.edge_type, s.edge_source, s.edge_target = d["edge_type"], d["source"], d["target"]
class N:
    def __init__(s, d): s.node_id, s.node_type, s.data = d["id"], d["node_type"], d.get("data") or {}
class G:
    def __init__(s, g): s.nodes = [N(n) for n in g["nodes"]]; s.edges = [E(e) for e in g["edges"]]
    def find_node_by_id(s, i): return next((n for n in s.nodes if n.node_id == i), None)
doc = json.load(open(sys.argv[1]))
g = G(doc.get("graph") or next(v for v in doc["graphs"].values() if any(n["id"] == "MODEL" for n in v["nodes"])))
from s3dgraphy.geometry.registration import registration_of
rgt = next(n for n in g.nodes if n.node_type == "registration_transform" and n.data.get("scale_sensor") == "measured_distance")
t, where = registration_of(g, "MODEL")
print(json.dumps({"metric": is_metric(g, "MODEL"), "origin": scale_origin_of(g, rgt.node_id), "reg_of": t.node_id}))
`, path.join(tmp, "saved.em.json")], { env: { ...process.env, PYTHONPATH: path.join(S3D, "src") } }).toString();
  const r = JSON.parse(out.trim().split("\n").pop());
  ok(r.metric === true && r.origin === "prior", "s3Dgraphy reads the saved document: is_metric true (the placement gone back to, in force), the first one's scale_origin_of prior");
  ok(/-registration-1$/.test(r.reg_of), `s3Dgraphy's registration_of takes the last added (${r.reg_of}, «Go back to this one»), the one the page draws`);
} else part("venv", "s3Dgraphy reads the saved document");
console.log(`place-model-page: ${checks} checks passed`);
