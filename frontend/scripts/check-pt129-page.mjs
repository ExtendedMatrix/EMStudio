// MICRO-PT129 · «Modifica forma» on a shape ALREADY ASSOCIATED, and the islands
// in the graph — the whole gesture in the built page (dist/index.html), with a
// bridge of its OWN (tools/em_bridge.py on a free port, its fs root a temporary
// folder: E.D.'s stack is not touched), on the generated facing of PT126 as a
// mesh (English) and as a tileset (Italian):
//   · an areal drawn and associated with US1: its contour kept in the region
//     of the extractor of the whole (point 2: also when it is not annotated);
//   · the proxy selected, Tab: the session (the proxy hidden, its sketch shown,
//     the bar names the unit); a point dragged; Esc renounces — the graph, the
//     undo and the layout as before;
//   · a double click on the proxy, a point dragged, Tab: the proxy's file and
//     the region replaced — the unit, the property, the extractor, its document
//     and its annotation the SAME nodes, the change stamped; ONE undo gives the
//     old proxy back, redo the new;
//   · in the session «Triangles», the box, P: the rest stays US1's, the part is
//     born free; Tab;
//   · a second areal apart, associated with US2; ⌘J on the two proxies asks
//     which unit: US1 gets one shape of TWO islands — its region writes both
//     rings (point 5), US2 loses its proxy; one undo, redo;
//   · saved, opened again: the same rings; read by s3Dgraphy (load_emjson) the
//     same rings, no warning; the session on the reopened proxy has its islands;
//   · an association of before (its region taken away): the Item tab says why
//     and offers «Derive the contour from the shape»; done, the region is back;
//   · images in .claude/wip/reports/pt129/.
//
//   npm run build && node scripts/check-pt129-page.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt129");
const TOOLS = new URL("../../tools/", import.meta.url).pathname;
const S3D = process.env.S3DGRAPHY_DIR ?? new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const DTC = new URL("../../../dtcstamp/", import.meta.url).pathname;
const PY = process.env.PYTHON ?? (fs.existsSync(`${S3D}.venv/bin/python`) ? `${S3D}.venv/bin/python` : "python3");
fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; console.log(`  ✓ ${what}`); };
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice(7) ?? null;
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

// ── the facing: x 0..4, y 0..3 (up), the relief along +z (glTF, Y up) ───────
const N = 200, M = 150, W = 4, H = 3;
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const Z = [];
for (let i = 0; i <= N; i++) { Z[i] = []; for (let j = 0; j <= M; j++) { const x = i * W / N, y = j * H / M;
  const jx = Math.abs((x % 0.5) - 0.25) > 0.235, jy = Math.abs((y % 0.3) - 0.15) > 0.135;
  Z[i][j] = 0.03 * Math.sin(3 * x) * Math.cos(2 * y) + (jx || jy ? -0.03 : 0) + 0.004 * rnd(); } }
const zAt = (x, y) => { const i = Math.max(0, Math.min(N, Math.round(x / W * N))), j = Math.max(0, Math.min(M, Math.round(y / H * M))); return Z[i][j]; };
/** a glb of the facing's cells i0..i1 × j0..j1 */
function wallGlb(i0 = 0, i1 = N, j0 = 0, j1 = M) {
  const nx = i1 - i0, ny = j1 - j0;
  const pos = Buffer.alloc((nx + 1) * (ny + 1) * 12);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let k = 0;
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const p = [i * W / N, j * H / M, Z[i][j]];
    p.forEach((v, c) => { pos.writeFloatLE(v, k * 12 + c * 4); min[c] = Math.min(min[c], v); max[c] = Math.max(max[c], v); });
    k++;
  }
  const id = (i, j) => (i - i0) * (ny + 1) + (j - j0);
  const idx = Buffer.alloc(nx * ny * 6 * 4);
  let q = 0;
  for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) for (const v of [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1)]) { idx.writeUInt32LE(v, q); q += 4; }
  const bin = Buffer.concat([pos, idx]);
  const json = { asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length, target: 34962 }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length, target: 34963 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: (nx + 1) * (ny + 1), type: "VEC3", min, max },
      { bufferView: 1, componentType: 5125, count: nx * ny * 6, type: "SCALAR" }] };
  let js = Buffer.from(JSON.stringify(json)); while (js.length % 4) js = Buffer.concat([js, Buffer.from(" ")]);
  const total = 12 + 8 + js.length + 8 + bin.length;
  const h = Buffer.alloc(12); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(total, 8);
  const c0 = Buffer.alloc(8); c0.writeUInt32LE(js.length, 0); c0.writeUInt32LE(0x4e4f534a, 4);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(bin.length, 0); c1.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, c0, js, c1, bin]);
}
const FILES = new Map();
FILES.set("/wall.glb", wallGlb());
// the tileset: a coarse root (every 4th cell) and four leaves; glTF content, Y up (3D Tiles 1.1)
FILES.set("/tiles/root.glb", wallGlb());
const leaves = [[0, N / 2, 0, M / 2], [N / 2, N, 0, M / 2], [0, N / 2, M / 2, M], [N / 2, N, M / 2, M]];
leaves.forEach((l, i) => FILES.set(`/tiles/leaf${i}.glb`, wallGlb(...l)));
// the tiles' boxes in the tileset's frame (Z up: the glTF's y up becomes z, its z becomes −y)
const boxOf = ([i0, i1, j0, j1]) => { const cx = (i0 + i1) / 2 * W / N, cz = (j0 + j1) / 2 * H / M, hx = (i1 - i0) / 2 * W / N, hz = (j1 - j0) / 2 * H / M;
  return [cx, 0, cz, hx, 0, 0, 0, 0.1, 0, 0, 0, hz]; };
FILES.set("/tiles/tileset.json", Buffer.from(JSON.stringify({ asset: { version: "1.1" }, geometricError: 4,
  root: { boundingVolume: { box: boxOf([0, N, 0, M]) }, geometricError: 2, refine: "REPLACE", content: { uri: "root.glb" },
    children: leaves.map((l, i) => ({ boundingVolume: { box: boxOf(l) }, geometricError: 0, content: { uri: `leaf${i}.glb` } })) } })));
const html = fs.readFileSync(DIST);
const server = createServer((req, res) => {
  const u = req.url.split("?")[0];
  const f = FILES.get(u);
  if (f) { res.writeHead(200, { "Content-Type": u.endsWith(".json") ? "application/json" : "model/gltf-binary", "Access-Control-Allow-Origin": "*" }); res.end(f); return; }
  res.writeHead(200, { "Content-Type": "text/html" }); res.end(html);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PORT = server.address().port;

// ── the bridge of this check: a free port, a temporary root ──
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "pt129-"));
const BPORT = await new Promise((res) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const bridge = spawn(PY, [`${TOOLS}em_bridge.py`, "--port", String(BPORT), "--fs-root", ROOT],
  { env: { ...process.env, PYTHONPATH: `${S3D}src:${DTC}`, EM_BRIDGE_STATE_DIR: path.join(ROOT, ".state"), PYTHONDONTWRITEBYTECODE: "1" }, stdio: ["ignore", "ignore", "pipe"] });
let bridgeErr = "";
bridge.stderr.on("data", (d) => { bridgeErr = (bridgeErr + String(d)).slice(-4000); });
const B = `http://127.0.0.1:${BPORT}`;
let up = false;
for (let i = 0; i < 240 && !up; i++) { try { up = (await fetch(`${B}/health`)).ok; } catch { await sleep(250); } }
if (!up) { console.log(bridgeErr); throw new Error("the check's bridge did not start"); }

function fixture(kind) {
  const url = kind === "tiles" ? `http://127.0.0.1:${PORT}/tiles/tileset.json` : `http://127.0.0.1:${PORT}/wall.glb`;
  const nodes = [
    { id: "EP-now", node_type: "EpochNode", name: "Current state", description: "", data: { start_time: 1950, end_time: 2026 } },
    { id: "DOC", node_type: "document", name: "D.01 · survey of the facing", description: "" },
    { id: "RM", node_type: "representation_model", name: "RM · facing", description: "", data: {} },
    { id: "MODEL", node_type: "resource", name: kind === "tiles" ? "facing (tileset)" : "facing.glb", description: "",
      data: { url, checksum: `sha256:${(kind === "tiles" ? "b" : "a").repeat(64)}`, residency: "resident", ...(kind === "tiles" ? { packaging: "directory" } : {}), media_type: kind === "tiles" ? "application/json" : "model/gltf-binary", resource_type: "3d_model", ...(kind === "tiles" ? { dtc_kind: "tileset" } : {}) } },
    { id: "US1", node_type: "US", name: "US1", description: "a unit" },
    { id: "US2", node_type: "US", name: "US2", description: "another unit" },
  ];
  const edges = [
    { id: "e1", source: "DOC", target: "RM", edge_type: "has_representation_model" },
    { id: "e2", source: "RM", target: "MODEL", edge_type: "has_linked_resource" },
    { id: "e3", source: "RM", target: "EP-now", edge_type: "has_first_epoch" },
    { id: "e4", source: "US1", target: "EP-now", edge_type: "has_first_epoch" },
    { id: "e5", source: "US2", target: "EP-now", edge_type: "has_first_epoch" },
  ];
  return { header: { format: "em.json", version: "1.0" }, graph: { graph_id: `pt129-${kind}`, name: `PT129 · ${kind}`, nodes, edges } };
}

const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const runs = [{ kind: "mesh", lang: "en" }, { kind: "tiles", lang: "it" }].filter((r) => !ONLY || r.kind === ONLY);
const S = (x, y) => [x, y, zAt(x, y)];
const nodesOf = (doc) => (doc.graph ?? Object.values(doc.graphs ?? {})[0]).nodes;
const edgesOf = (doc) => (doc.graph ?? Object.values(doc.graphs ?? {})[0]).edges;
try {
for (const R of runs) {
  const tag = `${R.kind}/${R.lang}`;
  console.log(`· ${tag}`);
  const dir = path.join(ROOT, R.kind);
  fs.mkdirSync(dir, { recursive: true });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  await page.addInitScript(([lang, annotate]) => { localStorage.clear(); localStorage.setItem("emstudio.locale", lang);
    localStorage.setItem("emstudio.space.surface", JSON.stringify({ annotate })); }, [R.lang, R.kind === "mesh"]);
  await page.goto(`http://127.0.0.1:${PORT}/?bridge=${encodeURIComponent(B)}`);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
  await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [fixture(R.kind), path.join(dir, "PT129.em.json")]);
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__EM_DRAG__.openSpace());
  await page.waitForTimeout(4000);
  const D = (fn, ...a) => page.evaluate(([f, args]) => window.__EM_DRAG__[f](...args), [fn, a]);
  const doc = async () => JSON.parse(await D("docJson"));
  const canvas = page.locator(".scn-host canvas").first();
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.press("Numpad1");
  await page.keyboard.press("Home");
  await page.waitForTimeout(R.kind === "tiles" ? 6000 : 2500);
  const P = async (p) => D("pt126Project", p);
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `${R.kind}-${R.lang}-${name}.png`) });
  /** an areal clicked on the facing and closed with Enter */
  const drawAreal = async (pts) => {
    await D("pt126Tool", "surface");
    for (const p of pts) { const q = await P(p); if (q.x < box.x || q.y < box.y || q.x > box.x + box.width || q.y > box.y + box.height) console.log("    (a click off the canvas)", JSON.stringify(p), JSON.stringify(q)); await page.mouse.move(q.x, q.y); await page.mouse.click(q.x, q.y); await page.waitForTimeout(R.kind === "tiles" ? 500 : 200); }
    const n0 = (await D("pt126")).sketches.length;
    await page.keyboard.press("Enter");
    await page.waitForFunction((n) => window.__EM_DRAG__.pt126().sketches.length === n + 1, n0, { timeout: R.kind === "tiles" ? 60000 : 20000 });
    await page.waitForTimeout(400);
    // the annotation asked at the closing (when it is asked): left empty
    await page.keyboard.press("Escape");
    await D("pt126Tool", "select");
    const s = await D("pt126");
    return s.sketches[s.sketches.length - 1];
  };
  const regionOf = (d, unit) => {
    const N = nodesOf(d), E = edgesOf(d);
    const props = E.filter((e) => e.source === unit && e.edge_type === "has_property").map((e) => N.find((n) => n.id === e.target)).filter((n) => n && /geometry/.test(String(n.data?.property_type ?? "")));
    const prop = props.find((n) => n.data?.property_type === "geometry");
    if (!prop) return null;
    let xs = props.flatMap((pp) => E.filter((e) => e.source === pp.id && e.edge_type === "has_data_provenance").map((e) => e.target));
    xs = xs.flatMap((x) => (N.find((n) => n.id === x)?.node_type === "combiner" ? E.filter((e) => e.source === x && e.edge_type === "combines").map((e) => e.target) : [x]));
    const x = xs.map((id) => N.find((n) => n.id === id)).find((n) => n?.node_type === "extractor");
    const rid = x ? E.find((e) => e.source === x.id && e.edge_type === "extracted_from" && N.find((n) => n.id === e.target)?.node_type === "annotation_region")?.target : null;
    const shape = E.find((e) => e.source === prop.id && e.edge_type === "has_semantic_shape")?.target;
    const res = shape ? E.find((e) => e.source === shape && e.edge_type === "has_linked_resource")?.target : null;
    const docOf = x ? E.find((e) => e.source === x.id && e.edge_type === "extracted_from" && N.find((n) => n.id === e.target)?.node_type === "document")?.target : null;
    return { prop, x, region: rid ? N.find((n) => n.id === rid) : null, shape: N.find((n) => n.id === shape), res: N.find((n) => n.id === res), doc: docOf };
  };

  // ── 1 · drawn and associated: the contour kept ──
  const a1 = await drawAreal([S(1, 1), S(2.5, 1.1), S(2.9, 2.0), S(1.4, 2.3)]);
  ok(a1 && a1.area > 1, `${tag} · an areal drawn: ${a1.area.toFixed(3)} m²`);
  const as1 = await D("pt129Associate", a1.id, "US1");
  if (!as1) console.log((await D("logTail", 8)).join("\n"), await page.evaluate(() => [...document.querySelectorAll(".toast")].map((x) => x.textContent).join(" | ")), bridgeErr.slice(-1500));
  ok(as1, `${tag} · associated with US1 (through the check's bridge)`);
  await page.waitForTimeout(2500);
  let d0 = await doc();
  let c0 = regionOf(d0, "US1");
  if (!c0?.region) console.log(JSON.stringify(Object.keys(d0)), JSON.stringify(nodesOf(d0).map((n) => [n.id.slice(0, 8), n.node_type, n.name, JSON.stringify(n.data ?? {}).slice(0, 160)])), JSON.stringify(edgesOf(d0).map((e) => [e.source.slice(0, 8), e.edge_type, e.target.slice(0, 8)])));
  ok(c0?.region && c0.region.data.geometry_kind === "surface" && c0.region.data.coords.length === 4 && !c0.region.data.rings,
    `${tag} · the contour kept in the region of the extractor of the whole (${c0?.region?.data?.coords?.length} points${R.kind === "tiles" ? ", NOT annotated: point_type " + c0?.x?.data?.point_type : ", annotated"})`);
  ok(R.kind === "mesh" ? c0.x.data.point_type === "surface" : c0.x.data.point_type === "proxy", `${tag} · the extractor's point_type: ${c0.x.data.point_type}`);
  ok(fs.existsSync(path.join(dir, c0.res.data.url)), `${tag} · the proxy's file on disk: ${c0.res.data.url}`);
  await page.waitForFunction(() => window.__EM_DRAG__.pt129Rings("US1") !== null, null, { timeout: 30000 });
  await shot("1-associated");
  const info1 = await D("pt129Info", "US1");
  ok(info1.ok && info1.info.kind === "surface" && info1.info.rings?.length === 1, `${tag} · the graph keeps enough to rebuild it (kind ${info1.info?.kind}, ${info1.info?.rings?.length} ring)`);

  // ── 2 · Tab: the session; a point dragged; Esc renounces ──
  await D("pt129Keys", ["proxy:US1"]);
  await page.waitForTimeout(300);
  // the sidebar (N) on its «Item» tab
  if (!(await page.locator(".scn-npanel:not(.hidden) [data-np-tab=item]").count())) { await page.mouse.move(box.x + box.width / 2, box.y + 40); await page.keyboard.press("n"); await page.waitForTimeout(300); }
  await page.locator(".scn-npanel:not(.hidden) [data-np-tab=item]").first().click();
  await page.waitForTimeout(300);
  const editBtn = page.locator("[data-act=assoc-edit]");
  ok(await editBtn.count() === 1, `${tag} · the Item tab offers «${await editBtn.innerText()}» on the proxy`);
  await shot("1b-item-tab-edit-shape");
  // the sidebar closed again: the view as framed
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.keyboard.press("n");
  await page.waitForTimeout(400);
  const depth0 = (await D("pt129")).undoDepth;
  const before = JSON.stringify(nodesOf(await doc()));
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => !!window.__EM_DRAG__.pt129().edit, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  let s = await D("pt129");
  let e = await D("pt126");
  ok(s.edit.unit === "US1" && e.edit?.sketch === s.edit.sketch && e.handles.length >= 8, `${tag} · Tab on the proxy: the session (${e.handles.length} handles), the sketch ${s.edit.sketch} of US1`);
  ok((e.bar ?? "").includes("US1") && /Esc/.test(e.bar ?? ""), `${tag} · the bar: «${(e.bar ?? "").split("\n")[0]}»`);
  ok(s.layoutSketches === 0 && s.sketches.find((x) => x.id === s.edit.sketch)?.editOf === "US1", `${tag} · the session's sketch is not written in the layout`);
  await shot("2-session-open");
  const drag = async (fromIdx, to) => {
    const hp = await page.evaluate(() => [...document.querySelectorAll(".scn-handle.k-face")].map((el) => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
    const t = await P(to);
    await page.mouse.move(hp[fromIdx].x, hp[fromIdx].y);
    await page.mouse.down();
    await page.mouse.move((hp[fromIdx].x + t.x) / 2, (hp[fromIdx].y + t.y) / 2, { steps: 4 });
    await page.mouse.move(t.x, t.y, { steps: 4 });
    await page.waitForTimeout(100);
    await page.mouse.up();
  };
  const area0 = (await D("pt126")).sketches.find((x) => x.id === s.edit.sketch).area;
  await drag(0, S(0.7, 0.8));
  await page.waitForFunction(([id, a]) => Math.abs((window.__EM_DRAG__.pt126().sketches.find((x) => x.id === id)?.area ?? a) - a) > 0.01, [s.edit.sketch, area0], { timeout: 30000 });
  ok(true, `${tag} · a point dragged inside the session: cut again from the model`);
  await shot("3-session-point-moved");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !window.__EM_DRAG__.pt129().edit, null, { timeout: 10000 });
  await page.waitForTimeout(400);
  s = await D("pt129");
  ok(JSON.stringify(nodesOf(await doc())) === before && s.undoDepth === depth0 && !s.sketches.some((x) => x.editOf), `${tag} · Esc renounced: the graph, the undo depth (${s.undoDepth}) and the sketches as before`);
  await shot("4-renounced");

  // ── 3 · a double click, a point dragged, Tab: replaced, one undo ──
  const cc = await P(S(2, 1.6));
  await page.mouse.dblclick(cc.x, cc.y);
  await page.waitForFunction(() => !!window.__EM_DRAG__.pt129().edit, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  s = await D("pt129");
  ok(s.edit.unit === "US1", `${tag} · a double click on the proxy: the session`);
  await drag(1, S(2.8, 0.6));
  await page.waitForFunction(([id, a]) => Math.abs((window.__EM_DRAG__.pt126().sketches.find((x) => x.id === id)?.area ?? a) - a) > 0.01, [s.edit.sketch, area0], { timeout: 30000 });
  const areaEdited = (await D("pt126")).sketches.find((x) => x.id === s.edit.sketch).area;
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => !window.__EM_DRAG__.pt129().edit, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const d1 = await doc();
  const c1 = regionOf(d1, "US1");
  ok(c1.res.data.url !== c0.res.data.url && fs.existsSync(path.join(dir, c1.res.data.url)) && fs.existsSync(path.join(dir, c0.res.data.url)),
    `${tag} · Done: a new file (${c1.res.data.url}), the old one never written over`);
  ok(c1.region && c1.region.id !== c0.region.id && JSON.stringify(c1.region.data.coords) !== JSON.stringify(c0.region.data.coords), `${tag} · the region replaced (${c0.region.id.slice(0, 8)} → ${c1.region.id.slice(0, 8)}), the old one gone: ${!nodesOf(d1).some((n) => n.id === c0.region.id)}`);
  ok(!nodesOf(d1).some((n) => n.id === c0.region.id), `${tag} · nobody reads the old region: removed`);
  ok(c1.x.id === c0.x.id && c1.x.description === c0.x.description && c1.prop.id === c0.prop.id && c1.doc === c0.doc && c1.res.id === c0.res.id && c1.shape.id === c0.shape.id,
    `${tag} · the unit, the property, the extractor (${c1.x.name}), its document and its annotation are the same nodes`);
  ok(c1.res.data.modified_at && c1.res.data.modified_at !== c0.res.data.modified_at && c1.shape.data.transform, `${tag} · the change stamped (modified_at ${c1.res.data.modified_at}${c1.res.data.modified_by ? `, by ${c1.res.data.modified_by}` : ""})`);
  ok((await D("pt129")).undoDepth === depth0 + 1, `${tag} · ONE step of undo for the whole edit`);
  if (R.kind === "mesh") {   // MICRO-PT153 · the area read is a property of the extractor (s3Dgraphy MICRO-PYA8)
    const area = nodesOf(d1).find((n) => n.node_type === "property" && n.data?.property_type === "area" && edgesOf(d1).some((e) => e.source === n.id && e.target === c1.x.id && e.edge_type === "has_data_provenance"));
    ok(area && !("area_m2" in c1.x.data) && Math.abs(Number(area.data.value) - areaEdited) < 1e-3, `${tag} · the extractor's area follows: ${area?.data.value} m²`);
  }
  await shot("5-replaced");
  await page.evaluate(() => window.__EM_DRAG__.undo());
  await page.waitForTimeout(800);
  let cu = regionOf(await doc(), "US1");
  ok(cu.res.data.url === c0.res.data.url && cu.region?.id === c0.region.id, `${tag} · ONE undo: the old proxy and the old region back`);
  await page.evaluate(() => window.__EM_DRAG__.redo());
  await page.waitForTimeout(800);
  cu = regionOf(await doc(), "US1");
  ok(cu.res.data.url === c1.res.data.url && cu.region?.id === c1.region.id, `${tag} · redo: the new ones again`);

  // ── 4 · Separate inside the session: the rest stays the unit's, the part is free ──
  await page.waitForTimeout(1500);
  await D("pt129Keys", ["proxy:US1"]);
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => !!window.__EM_DRAG__.pt129().edit, null, { timeout: 10000 });
  await page.waitForTimeout(400);
  s = await D("pt129");
  const whole = (await D("pt126")).sketches.find((x) => x.id === s.edit.sketch) ?? null;
  await page.locator("[data-act=edit-faces]").click();
  const ca = await P(S(1.5, 0.45)), cb = await P(S(0.62, 2.45));
  await page.mouse.move((ca.x + cb.x) / 2, (ca.y + cb.y) / 2);
  await page.keyboard.press("b");
  await page.mouse.move(Math.min(ca.x, cb.x) - 12, Math.min(ca.y, cb.y) - 12);
  await page.mouse.down();
  await page.mouse.move(Math.max(ca.x, cb.x), Math.max(ca.y, cb.y), { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const fsel = (await D("pt126")).faceSel;
  if (!fsel) { console.log("    faces chosen: 0", JSON.stringify((await D("pt126")).edit), (await D("logTail", 3)).join(" || ")); await shot("dbg-faces"); }
  await page.keyboard.press("p");
  await page.waitForFunction(() => window.__EM_DRAG__.pt129().edit?.made.length === 1, null, { timeout: 10000 });
  await shot("6-session-separated");
  const sep = await D("pt126");
  const restArea = sep.sketches.find((x) => x.id === s.edit.sketch).meshArea;
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => !window.__EM_DRAG__.pt129().edit, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  s = await D("pt129");
  const free = s.sketches.filter((x) => x.shape === "surface" && !x.editOf);
  const rr = await D("pt129Rings", "US1");
  ok(free.length === 1 && free[0].derived === "separate" && s.layoutSketches === 1, `${tag} · Separate in the session: the part born free (${free[0]?.name}, in the layout)`);
  ok(rr && Math.abs(rr.area - restArea) < 0.02 * restArea && whole && rr.area < whole.meshArea, `${tag} · the rest stays US1's: its proxy ${rr?.area.toFixed(3)} m² (of ${whole?.meshArea.toFixed(3)})`);
  await shot("7-rest-is-the-units");

  // ── 5 · a second areal apart, US2; ⌘J asks which unit: two islands, two rings ──
  for (const f of free) await D("pt126Select", [f.id]);
  const a2 = await drawAreal([S(2.97, 0.3), S(3.28, 0.32), S(3.26, 0.8), S(2.99, 0.78)]);
  ok(await D("pt129Associate", a2.id, "US2"), `${tag} · a second areal apart associated with US2`);
  await page.waitForFunction(() => window.__EM_DRAG__.pt129Rings("US2") !== null, null, { timeout: 30000 });
  await page.waitForTimeout(800);
  const depthJ = (await D("pt129")).undoDepth;
  await D("pt129Keys", ["proxy:US2", "proxy:US1"]);
  await page.waitForTimeout(300);
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+j" : "Control+j");
  await page.waitForSelector("[data-app-dialog=pt129-join-unit]", { timeout: 15000 });
  await shot("8-join-asks-which-unit");
  await page.locator("[data-app-dialog=pt129-join-unit] [data-dialog-choice=US1]").click();
  await page.waitForFunction(() => window.__EM_DRAG__.pt129Rings("US2") === null, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const d2 = await doc();
  const c2 = regionOf(d2, "US1");
  ok(!regionOf(d2, "US2"), `${tag} · ⌘J asked which unit; US2 lost its proxy`);
  ok(Array.isArray(c2.region?.data.rings) && c2.region.data.rings.length === 2 && JSON.stringify(c2.region.data.coords) === JSON.stringify(c2.region.data.rings[0]),
    `${tag} · US1's region writes BOTH rings (two islands), coords the first`);
  ok((await D("pt129")).undoDepth === depthJ + 1, `${tag} · one step for the join`);
  await shot("9-joined-two-islands");
  await page.evaluate(() => window.__EM_DRAG__.undo());
  await page.waitForTimeout(800);
  ok(!!regionOf(await doc(), "US2") && !regionOf(await doc(), "US1").region?.data.rings, `${tag} · one undo: US2's proxy back, US1 one ring again`);
  await page.evaluate(() => window.__EM_DRAG__.redo());
  await page.waitForTimeout(1500);

  // ── 6 · saved, opened again, read by s3Dgraphy ──
  const saved = await doc();
  const rings0 = regionOf(saved, "US1").region.data.rings;
  const file = path.join(dir, "PT129-saved.em.json");
  fs.writeFileSync(file, JSON.stringify(saved));
  fs.writeFileSync(path.join(SHOTS, `${R.kind}-${R.lang}-saved.em.json`), JSON.stringify(saved));
  await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [saved, path.join(dir, "PT129-again.em.json")]);
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__EM_DRAG__.openSpace());
  await page.waitForTimeout(R.kind === "tiles" ? 6000 : 3000);
  const again = await doc();
  ok(JSON.stringify(regionOf(again, "US1").region.data.rings) === JSON.stringify(rings0), `${tag} · saved and opened again: the same two rings`);
  const py = spawnSync(PY, ["-I", "-c", `
import sys, json
sys.path.insert(0, ${JSON.stringify(S3D + "src")})
from s3dgraphy import api
doc = json.load(open(sys.argv[1]))
g, w = api.load_emjson(doc)
rid = sys.argv[2]
n = g.find_node_by_id(rid)
back = [x for x in api.graph_to_emjson(g)["graph"]["nodes"] if x["id"] == rid][0]["data"]
print(json.dumps({"type": getattr(n, "node_type", None), "rings": n.data.get("rings"), "back": back.get("rings"), "warn": [x for x in w if rid in x or "ring" in x]}))
`, file, regionOf(saved, "US1").region.id], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } });
  if (py.status !== 0) console.log(String(py.stderr).slice(-1500));
  const pj = JSON.parse(String(py.stdout || "{}"));
  ok(py.status === 0 && pj.type === "annotation_region" && JSON.stringify(pj.rings) === JSON.stringify(rings0) && JSON.stringify(pj.back) === JSON.stringify(rings0) && pj.warn.length === 0,
    `${tag} · read by s3Dgraphy (load_emjson) and written back: the same rings, no warning`);
  await page.waitForFunction(() => window.__EM_DRAG__.pt129Rings("US1") !== null, null, { timeout: 30000 });
  await D("pt129Keys", ["proxy:US1"]);
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => !!window.__EM_DRAG__.pt129().edit, null, { timeout: 10000 });
  await page.waitForTimeout(400);
  s = await D("pt129");
  ok(s.sketches.find((x) => x.id === s.edit.sketch)?.islands === 1 && s.sketches.find((x) => x.id === s.edit.sketch)?.derived === "join", `${tag} · the reopened proxy's session: two contours (an island more), its triangles the truth`);
  await shot("10-reopened-session-islands");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !window.__EM_DRAG__.pt129().edit, null, { timeout: 10000 });

  // ── 7 · an association of before: says why, derives the contour from the shape ──
  ok(await D("pt129Forget", "US1"), `${tag} · (the region taken away, as an association of before left it)`);
  await page.waitForTimeout(300);
  await D("pt129Keys", ["proxy:US1"]);
  await page.waitForTimeout(400);
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.keyboard.press("n");
  await page.waitForTimeout(300);
  await page.locator(".scn-npanel:not(.hidden) [data-np-tab=item]").first().click();
  await page.waitForTimeout(400);
  const why = await page.locator(".scn-npanel:not(.hidden) [data-assoc-why]").innerText().catch(() => "");
  const der = page.locator(".scn-npanel:not(.hidden) [data-act=assoc-edit]");
  ok(why.length > 10 && (await der.innerText()).length > 5, `${tag} · the Item tab says why («${why}») and offers «${await der.innerText()}»`);
  await shot("11-before-says-why");
  await der.click();
  await page.waitForSelector("[data-app-dialog=pt129-derive]", { timeout: 10000 });
  await shot("12-derive-asked");
  await page.locator("[data-app-dialog=pt129-derive] [data-dialog-ok]").click();
  await page.waitForFunction(() => !!window.__EM_DRAG__.pt129().edit, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => !window.__EM_DRAG__.pt129().edit, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const c3 = regionOf(await doc(), "US1");
  ok(c3.region && Array.isArray(c3.region.data.rings) && c3.region.data.rings.length === 2, `${tag} · derived from the shape and done: the contour kept again (${c3.region?.data.rings?.length} rings)`);
  ok(errors.length === 0, `${tag} · no page error${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await page.context().close();
}
} finally {
  await browser.close();
  server.close();
  bridge.kill();
}
console.log(`check-pt129-page: ${checks} checks passed`);
