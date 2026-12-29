// MICRO-PT130 · the measures are the unit's, the proxy combines them — the
// whole gesture in the built page (dist/index.html), with a bridge of its OWN
// (tools/em_bridge.py on a free port, its fs root a temporary folder: E.D.'s
// stack is not touched), on a generated facing with a pillar standing 0.50 m
// out of it, as a mesh (English, points annotated) and as a tileset (Italian,
// points not annotated):
//   · WALL (US1: height 2 m declared by Ada, thickness 60 cm read from D.02.7 on
//     D.02): US1 chosen before drawing, the Tool tab shows its measures with
//     their source; «Use» on the height (one gesture), the thickness written
//     by hand (0.55); every field says where its number comes from. At the
//     association: one row per measure (the height read, the thickness
//     declared, different from the unit's); ONE question with the three ways;
//     «correct the unit»: the unit says 0.55 m, the old source (D.02.7) stays in
//     the graph detached, named, its removal proposed; removed, one Undo brings
//     it back;
//   · «Edit shape» on the wall (Tab): Esc renounces; a corner dragged and Tab:
//     the same unit, property, combiner and extractors, ONE undo;
//   · the unit's height changed (as a colleague would): the Item tab says «This
//     shape uses a height of 2 m; today the unit says 2.1 m», and so do the
//     checks; «Redo the shape»: the session, Done, nothing changed any more;
//   · ELEVATION (US2): the face clicked on the pillar; mesh: the depth from a
//     click on the facing behind (0.50 m, proposed as US2's thickness, from the
//     points); tiles: the depth written by hand (0.45), kept the drawing's
//     unless «It is the unit's thickness» is ticked (ticked here);
//   · BOX (US3: length 1.20 m): seven points; length, thickness and height
//     proposed from the points; the length differs: mesh «use the unit's»,
//     tiles «correct the unit»;
//   · saved, opened again: the same recipes; read by s3Dgraphy (load_emjson,
//     proxy_recipe): the same measures and parameters, no change pending;
//   · images in .claude/wip/reports/pt130/;
//   · then THE ROOM: a stratigraph-server started by this check (anonymous, a
//     temporary folder, every loop off), the saved documents — and PT129's
//     shapes of two islands — seated in a test room of its own, read back: the
//     same recipes, the same rings; the server stopped, the folder removed.
//
//   npm run build && node scripts/check-pt130-page.mjs [--only=mesh|tiles] [--no-room]
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { skip, part } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt130");
const TOOLS = new URL("../../tools/", import.meta.url).pathname;
const S3D = process.env.S3DGRAPHY_DIR ?? new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const DTC = new URL("../../../dtcstamp/", import.meta.url).pathname;
const SRV = process.env.STRATIGRAPH_SERVER_DIR ?? new URL("../../../stratigraph-server/", import.meta.url).pathname;
const PY = process.env.PYTHON ?? (fs.existsSync(`${S3D}.venv/bin/python`) ? `${S3D}.venv/bin/python` : "python3");
fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; console.log(`  ✓ ${what}`); };
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice(7) ?? null;
const NO_ROOM = process.argv.includes("--no-room");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const near = (a, b, tol = 1e-3) => Math.abs(Number(a) - Number(b)) <= tol;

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

// ── the facing: x 0..4, y 0..3 (up), the relief along +z (glTF, Y up); a pillar x 3.0..3.8 stands 0.50 out ──
const N = 200, M = 150, W = 4, H = 3, PILLAR = [3.0, 3.8], OUT = 0.5;
const Z = [];
for (let i = 0; i <= N; i++) { Z[i] = []; for (let j = 0; j <= M; j++) { const x = i * W / N, y = j * H / M;
  Z[i][j] = 0.01 * Math.sin(3 * x) * Math.cos(2 * y) + (x >= PILLAR[0] && x <= PILLAR[1] ? OUT : 0); } }
const zAt = (x, y) => { const i = Math.max(0, Math.min(N, Math.round(x / W * N))), j = Math.max(0, Math.min(M, Math.round(y / H * M))); return Z[i][j]; };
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
FILES.set("/tiles/root.glb", wallGlb());
const leaves = [[0, N / 2, 0, M / 2], [N / 2, N, 0, M / 2], [0, N / 2, M / 2, M], [N / 2, N, M / 2, M]];
leaves.forEach((l, i) => FILES.set(`/tiles/leaf${i}.glb`, wallGlb(...l)));
const boxOf = ([i0, i1, j0, j1]) => { const cx = (i0 + i1) / 2 * W / N, cz = (j0 + j1) / 2 * H / M, hx = (i1 - i0) / 2 * W / N, hz = (j1 - j0) / 2 * H / M;
  return [cx, -0.25, cz, hx, 0, 0, 0, 0.6, 0, 0, 0, hz]; };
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
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });

// ── the bridge of this check: a free port, a temporary root ──
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "pt130-"));
const BPORT = await freePort();
const bridge = spawn(PY, [`${TOOLS}em_bridge.py`, "--port", String(BPORT), "--fs-root", ROOT],
  { env: { ...process.env, PYTHONPATH: `${S3D}src:${DTC}`, EM_BRIDGE_STATE_DIR: path.join(ROOT, ".state"), PYTHONDONTWRITEBYTECODE: "1" }, stdio: ["ignore", "ignore", "pipe"] });
let bridgeErr = "";
bridge.stderr.on("data", (d) => { bridgeErr = (bridgeErr + String(d)).slice(-6000); });
const B = `http://127.0.0.1:${BPORT}`;
let up = false;
for (let i = 0; i < 240 && !up; i++) { try { up = (await fetch(`${B}/health`)).ok; } catch { await sleep(250); } }
if (!up) { console.log(bridgeErr); throw new Error("the check's bridge did not start"); }

function fixture(kind) {
  const url = kind === "tiles" ? `http://127.0.0.1:${PORT}/tiles/tileset.json` : `http://127.0.0.1:${PORT}/wall.glb`;
  const nodes = [
    { id: "EP-now", node_type: "EpochNode", name: "Current state", description: "", data: { start_time: 1950, end_time: 2026 } },
    { id: "DOC", node_type: "document", name: "D.01 · survey of the facing", description: "" },
    { id: "DOC2", node_type: "document", name: "D.02 · excavation sheet", description: "" },
    { id: "RM", node_type: "representation_model", name: "RM · facing", description: "", data: {} },
    { id: "MODEL", node_type: "resource", name: kind === "tiles" ? "facing (tileset)" : "facing.glb", description: "",
      data: { url, checksum: `sha256:${(kind === "tiles" ? "d" : "c").repeat(64)}`, residency: "resident", ...(kind === "tiles" ? { packaging: "directory" } : {}), media_type: kind === "tiles" ? "application/json" : "model/gltf-binary", resource_type: "3d_model", ...(kind === "tiles" ? { dtc_kind: "tileset" } : {}) } },
    { id: "ADA", node_type: "author", name: "Ada", description: "Rossi", data: { orcid: "noorcid", name: "Ada", surname: "Rossi", verified: false } },
    { id: "US1", node_type: "US", name: "US1", description: "a wall" },
    { id: "US2", node_type: "US", name: "US2", description: "a pillar's facing" },
    { id: "US3", node_type: "US", name: "US3", description: "a block" },
    { id: "P-H1", node_type: "property", name: "height", description: "2", data: { property_type: "height", value: 2, unit: "m" } },
    { id: "P-T1", node_type: "property", name: "thickness", description: "60", data: { property_type: "thickness", value: 60, unit: "cm" } },
    { id: "X0", node_type: "extractor", name: "D.02.7", description: "the thickness read on the excavation sheet" },
    { id: "P-L3", node_type: "property", name: "length", description: "1.2", data: { property_type: "length", value: 1.2, unit: "m" } },
  ];
  const edges = [
    { id: "e1", source: "DOC", target: "RM", edge_type: "has_representation_model" },
    { id: "e2", source: "RM", target: "MODEL", edge_type: "has_linked_resource" },
    { id: "e3", source: "RM", target: "EP-now", edge_type: "has_first_epoch" },
    ...["US1", "US2", "US3"].map((u, k) => ({ id: `e4${k}`, source: u, target: "EP-now", edge_type: "has_first_epoch" })),
    { id: "e5", source: "US1", target: "P-H1", edge_type: "has_property" },
    { id: "e6", source: "P-H1", target: "ADA", edge_type: "has_author" },
    { id: "e7", source: "US1", target: "P-T1", edge_type: "has_property" },
    { id: "e8", source: "P-T1", target: "X0", edge_type: "has_data_provenance" },
    { id: "e9", source: "X0", target: "DOC2", edge_type: "extracted_from" },
    { id: "e10", source: "US3", target: "P-L3", edge_type: "has_property" },
    { id: "e11", source: "P-L3", target: "ADA", edge_type: "has_author" },
  ];
  return { header: { format: "em.json", version: "1.0" }, graph: { graph_id: `pt130-${kind}`, name: `PT130 · ${kind}`, nodes, edges } };
}

const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const runs = [{ kind: "mesh", lang: "en" }, { kind: "tiles", lang: "it" }].filter((r) => !ONLY || r.kind === ONLY);
const S = (x, y) => [x, y, zAt(x, y)];
const nodesOf = (doc) => (doc.graph ?? Object.values(doc.graphs ?? {})[0]).nodes;
const edgesOf = (doc) => (doc.graph ?? Object.values(doc.graphs ?? {})[0]).edges;
const saved = [];
const unitProp = (d, unit, q) => { const N_ = nodesOf(d); return edgesOf(d).filter((e) => e.source === unit && e.edge_type === "has_property")
  .map((e) => N_.find((n) => n.id === e.target)).find((n) => n && n.data?.property_type === q) ?? null; };
const propNum = (p) => Number(p?.data?.value ?? String(p?.description ?? "").replace(",", "."));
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
    for (const k of ["emstudio.space.surface", "emstudio.space.box"]) localStorage.setItem(k, JSON.stringify({ annotate }));
    localStorage.setItem("emstudio.space.wall", JSON.stringify({ mode: "axis", annotate }));
    localStorage.setItem("emstudio.space.elevation", JSON.stringify({ annotate, ...(annotate ? {} : { depth: 0.45, depthTouched: true }) })); }, [R.lang, R.kind === "mesh"]);
  await page.goto(`http://127.0.0.1:${PORT}/?bridge=${encodeURIComponent(B)}`);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
  await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [fixture(R.kind), path.join(dir, "PT130.em.json")]);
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
  const away = async () => { await page.mouse.move(box.x + box.width / 2, box.y + 40); };
  /** the points to click all inside the view (away from its edges): the wheel backs off until they are */
  const frame = async (pts) => { await page.evaluate(() => document.activeElement?.blur?.());
    for (let i = 0; i < 14; i++) {
      const qs = []; for (const p of pts) qs.push(await P(p));
      if (qs.every((q) => q && q.x > box.x + 70 && q.x < box.x + box.width - 90 && q.y > box.y + 60 && q.y < box.y + box.height - 120)) return;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.wheel(0, 240); await page.waitForTimeout(R.kind === "tiles" ? 700 : 250);
    }
    console.log("    (the points did not come inside the view)"); };
  const click = async (p) => { const q = await P(p); await page.mouse.move(q.x, q.y); await page.mouse.click(q.x, q.y); await page.waitForTimeout(R.kind === "tiles" ? 500 : 220); };
  const noteAway = async () => { if (await page.locator(".px-note:not(.hidden), .px-note-field").count()) await page.keyboard.press("Escape"); };
  const sketchesNow = async () => (await D("pt129")).sketches;
  const waitNewSketch = async (n0, shape) => { await page.waitForFunction(([n, s]) => window.__EM_DRAG__.pt129().sketches.filter((x) => x.shape === s).length > n, [n0, shape], { timeout: 30000 }).catch(async (e) => {
    console.log((await D("logTail", 12)).join("\n"), "| toasts:", await page.evaluate(() => [...document.querySelectorAll(".toast")].map((x) => x.textContent).join(" | ")), "| bar:", (await D("pt126")).bar);
    await shot(`dbg-${shape}`); throw e; });
    const l = (await sketchesNow()).filter((x) => x.shape === shape); return l[l.length - 1]; };
  /** the sidebar on a tab */
  const tab = async (id) => {
    if (!(await page.locator(`.scn-npanel:not(.hidden) [data-np-tab=${id}]`).count())) { await away(); await page.keyboard.press("n"); await page.waitForTimeout(300); }
    await page.locator(`.scn-npanel:not(.hidden) [data-np-tab=${id}]`).first().click();
    await page.waitForTimeout(300);
  };
  const closeSidebar = async () => { if (await page.locator(".scn-npanel:not(.hidden)").count()) { await away(); await page.keyboard.press("n"); await page.waitForTimeout(300); } };
  /** the association, through the Inspector: the unit picked, the rows read, the confirm */
  const associate = async (sketchId, unit, name, { tick = [], ways = {} } = {}) => {
    await D("pt126Select", [sketchId]);
    await page.waitForTimeout(200);
    await D("pt130Reveal");
    await page.waitForSelector("[data-assoc-q]", { timeout: 15000 });
    await page.locator(`.insp-assoc-unit[data-unit=${unit}]`).first().click();
    await page.waitForSelector(`[data-pm-plan="${sketchId}"]`, { timeout: 10000 });
    for (const q of tick) { await page.locator(`[data-pm-plan="${sketchId}"] [data-pm-keep=${q}]`).check(); await page.waitForTimeout(150); }
    const rows = await page.$$eval(`[data-pm-plan="${sketchId}"] [data-pm-row]`, (els) => els.map((e) => ({ q: e.dataset.pmRow, cls: e.className, text: e.textContent, on: e.querySelector("input").checked })));
    const notes = await page.$$eval(`[data-pm-plan="${sketchId}"] [data-pm-note], [data-pm-plan="${sketchId}"] [data-pm-choices]`, (els) => els.map((e) => e.textContent));
    await page.locator("[data-assoc-confirm] [data-assoc-ok]").first().scrollIntoViewIfNeeded();
    await shot(`${name}-a-plan`);
    const depth0 = (await D("pt129")).undoDepth;
    await page.locator("[data-assoc-confirm] [data-assoc-ok]").first().click();
    let asked = null;
    if (Object.keys(ways).length) {
      await page.waitForSelector("[data-pm-ways]", { timeout: 15000 });
      asked = await page.$$eval("[data-pm-ways] fieldset", (els) => els.map((e) => ({ q: e.dataset.pmWay, legend: e.querySelector("legend").textContent, opts: [...e.querySelectorAll("label")].map((l) => l.textContent) })));
      await shot(`${name}-b-three-ways`);
      for (const [q, w] of Object.entries(ways)) await page.locator(`[data-pm-way-opt="${q}:${w}"]`).check();
      await page.locator("[data-pm-ways-ok]").click();
    }
    // MICRO-PT137 p.5 · nobody signed here: «Who signs?» is asked before a measure is declared; without, by choice
    await page.waitForFunction((d) => window.__EM_DRAG__.pt129().undoDepth > d || !!document.querySelector("[data-pm-who]"), depth0, { timeout: 90000 }).catch(() => {});
    if (await page.locator("[data-pm-who]").count()) await page.locator("[data-pm-who-act=unsigned]").click();
    await page.waitForFunction((d) => window.__EM_DRAG__.pt129().undoDepth > d, depth0, { timeout: 90000 }).catch(async () => {
      console.log((await D("logTail", 10)).join("\n"), bridgeErr.slice(-2000)); });
    await page.waitForTimeout(2000);
    return { rows, notes, asked };
  };

  // ════ WALL · US1 ════
  await D("select", "US1");
  await page.waitForTimeout(300);
  await D("pt126Tool", "wall");
  await tab("tool");
  const toolMeasures = await page.$$eval("[data-pm-unit=wall-tool] [data-pm-measure]", (els) => els.map((e) => ({ q: e.dataset.pmMeasure, text: e.textContent })));
  ok(toolMeasures.length === 2 && /Ada/.test(toolMeasures.find((m) => m.q === "height")?.text ?? "") && /D\.02\.7/.test(toolMeasures.find((m) => m.q === "thickness")?.text ?? ""),
    `${tag} · wall · the Tool tab shows US1's measures with their source: ${toolMeasures.map((m) => m.text).join(" | ")}`);
  const badge = async (probe) => page.$eval(`[data-pm-origin=${probe}]`, (e) => ({ kind: e.dataset.kind, text: e.textContent })).catch(() => null);
  const b0 = await badge("height");
  ok(b0?.kind === "default", `${tag} · wall · the height says «${b0?.text}» before anything`);
  await page.locator("[data-pm-unit=wall-tool] [data-pm-use=height]").click();
  await page.waitForTimeout(300);
  const b1 = await badge("height");
  ok(b1?.kind === "unit" && (await page.$eval("[data-wall-num=height]", (e) => Number(e.value))) === 2, `${tag} · wall · «Use» on the height: one gesture, the field 2 and «${b1?.text}»`);
  await page.locator("[data-wall-num=thickness]").fill("0.55");
  await page.locator("[data-wall-num=thickness]").press("Tab");
  await page.waitForTimeout(300);
  const b2 = await badge("thickness");
  ok(b2?.kind === "declared", `${tag} · wall · the thickness written by hand: «${b2?.text}»`);
  await shot("wall-1-tool-tab");
  await closeSidebar();
  const nw0 = (await sketchesNow()).filter((x) => x.shape === "wall").length;
  await click(S(0.3, 0.1)); await noteAway();
  await click(S(1.4, 0.1)); await noteAway();
  await away();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  await page.keyboard.press("Enter");
  const wall = await waitNewSketch(nw0, "wall");
  await D("pt126Tool", "select");
  const ws = await D("pt130Sketch", wall.id);
  ok(ws.wall.height === 2 && ws.wall.thickness === 0.55 && ws.wall.origins?.height?.kind === "unit" && ws.wall.origins?.thickness?.kind === "declared" && ws.wall.unit === "US1",
    `${tag} · wall · drawn for US1 (chosen before): height 2 (the unit's), thickness 0.55 (declared)`);
  const wa = await associate(wall.id, "US1", "wall", { ways: { thickness: "correct" } });
  ok(wa.rows.length === 2 && wa.rows.find((r) => r.q === "height")?.cls.includes("reuse") && wa.rows.find((r) => r.q === "thickness")?.cls.includes("conflict"),
    `${tag} · wall · at the association, one row per measure: ${wa.rows.map((r) => r.text).join(" | ")}`);
  ok(wa.asked?.length === 1 && wa.asked[0].q === "thickness" && wa.asked[0].opts.length === 3, `${tag} · wall · ONE question, the three ways: «${wa.asked?.[0]?.legend}» — ${wa.asked?.[0]?.opts.join(" / ")}`);
  let d = await doc();
  const t1 = unitProp(d, "US1", "thickness");
  ok(t1 && near(propNum(t1), 0.55) && String(t1.data?.unit ?? "m") === "m", `${tag} · wall · corrected: US1's thickness now says ${propNum(t1)} ${t1?.data?.unit}`);
  ok(nodesOf(d).some((n) => n.id === "X0") && !edgesOf(d).some((e) => e.source === "P-T1" && e.target === "X0" && e.edge_type === "has_data_provenance"),
    `${tag} · wall · the old source D.02.7 stays in the graph, detached`);
  await page.waitForSelector("[data-pm-detached]", { timeout: 15000 });
  const det = await page.locator("[data-pm-detached]").innerText();
  ok(/D\.02\.7/.test(det), `${tag} · wall · named, its removal proposed: «${det.replace(/\s+/g, " ").slice(0, 160)}»`);
  await shot("wall-c-detached-notice");
  await page.locator("[data-pm-detached-remove]").click();
  await page.waitForTimeout(600);
  ok(!nodesOf(await doc()).some((n) => n.id === "X0"), `${tag} · wall · removed by the person's gesture`);
  await page.evaluate(() => window.__EM_DRAG__.undo());
  await page.waitForTimeout(600);
  ok(nodesOf(await doc()).some((n) => n.id === "X0"), `${tag} · wall · one Undo: D.02.7 back`);
  d = await doc();
  const r1 = await D("pt130Recipe", "US1");
  ok(r1.tool === "wall" && r1.measures.height?.property_id === "P-H1" && r1.measures.thickness && r1.ready, `${tag} · wall · the combiner reads the unit's height and thickness (recipe ready, ${r1.points.length} points${R.kind === "tiles" ? ", not annotated" : ""})`);
  if (R.kind === "tiles") ok(r1.points.length === 2 && r1.points.every((p) => !p.annotated), `${tag} · wall · the points kept without annotation, by role`);
  await shot("wall-d-associated");

  // ── «Edit shape» on the wall: Esc, then a corner dragged and Tab ──
  const before = JSON.stringify(nodesOf(await doc()));
  const depthW = (await D("pt129")).undoDepth;
  await D("pt129Keys", ["proxy:US1"]);
  await away();
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => !!window.__EM_DRAG__.pt129().edit, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  let s = await D("pt129");
  ok(s.edit.unit === "US1" && s.edit.kind === "wall", `${tag} · wall · Tab on the proxy: the session (kind ${s.edit.kind})`);
  await tab("item");
  const lockedH = await page.$eval(".scn-npanel:not(.hidden) [data-wall-in=height]", (e) => e.disabled).catch(() => null);
  const itemBadges = await page.$$eval(".scn-npanel:not(.hidden) [data-pm-origin]", (els) => els.map((e) => `${e.dataset.pmOrigin}:${e.dataset.kind}`));
  ok(lockedH === true, `${tag} · wall · in the session the unit's height is the unit's (field locked); origins ${itemBadges.join(", ")}`);
  await shot("wall-e-session");
  await closeSidebar();
  await away();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !window.__EM_DRAG__.pt129().edit, null, { timeout: 10000 });
  await page.waitForTimeout(400);
  ok(JSON.stringify(nodesOf(await doc())) === before && (await D("pt129")).undoDepth === depthW, `${tag} · wall · Esc renounced: the graph and the undo as before`);
  await D("pt129Keys", ["proxy:US1"]);
  await away();
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => !!window.__EM_DRAG__.pt129().edit, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  const hs = await page.evaluate(() => [...document.querySelectorAll(".scn-handle")].map((el) => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, c: el.className }; }));
  const t2 = await P(S(0.12, 0.1));
  const h0 = hs.reduce((a, h) => (Math.hypot(h.x - t2.x, h.y - t2.y) < Math.hypot(a.x - t2.x, a.y - t2.y) ? h : a), hs[0]);
  await page.mouse.move(h0.x, h0.y); await page.mouse.down();
  await page.mouse.move((h0.x + t2.x) / 2, (h0.y + t2.y) / 2, { steps: 4 }); await page.mouse.move(t2.x, t2.y, { steps: 4 });
  await page.waitForTimeout(100); await page.mouse.up();
  await page.waitForTimeout(500);
  await away();
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => !window.__EM_DRAG__.pt129().edit, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const r1b = await D("pt130Recipe", "US1");
  ok(r1b.proxy_property === r1.proxy_property && r1b.combiner === r1.combiner && JSON.stringify(r1b.points.map((p) => p.extractor_id)) === JSON.stringify(r1.points.map((p) => p.extractor_id)),
    `${tag} · wall · Done: the same property, combiner and extractors (${r1b.points.map((p) => p.name).join(", ")})`);
  ok(JSON.stringify(r1b.points.map((p) => p.blender)) !== JSON.stringify(r1.points.map((p) => p.blender)), `${tag} · wall · the corner moved is written back in its extractor`);
  ok((await D("pt129")).undoDepth === depthW + 1, `${tag} · wall · ONE step of undo`);
  ok(near(propNum(unitProp(await doc(), "US1", "height")), 2) && near(propNum(unitProp(await doc(), "US1", "thickness")), 0.55), `${tag} · wall · the unit's measures untouched by the edit`);
  await shot("wall-f-edited");

  // ── the unit's height changed: said, never redone by itself; «Redo the shape» ──
  await D("pt130SetData", "P-H1", { value: 2.1 });
  await page.waitForTimeout(500);
  const ch = await D("pt130Changes", "US1");
  ok(ch.length === 1 && ch[0].quale === "height", `${tag} · changed · «${ch[0]?.words}»`);
  await D("pt129Keys", ["proxy:US1"]);
  await tab("item");
  const said = await page.locator(".scn-npanel:not(.hidden) [data-pm-changed=height]").first().innerText().catch((e) => `ERR ${String(e).slice(0, 200)}`);
  if (said !== ch[0].words) { console.log("    said:", JSON.stringify(said), await page.locator(".scn-npanel:not(.hidden) [data-pm-changed]").first().evaluate((e) => { const out = []; for (let x = e; x; x = x.parentElement) out.push(`${x.tagName}.${x.className} ${getComputedStyle(x).textTransform}`); return out.slice(0, 6).join(" < "); })); await shot("dbg-upper"); }
  ok(said === ch[0].words && await page.locator(".scn-npanel:not(.hidden) [data-act=pm-redo]").count() >= 1, `${tag} · changed · the Item tab says it, with «${await page.locator(".scn-npanel:not(.hidden) [data-act=pm-redo]").innerText()}»`);
  await shot("changed-a-item-tab");
  const issues = await D("issuesNow").catch(() => null);
  if (Array.isArray(issues)) ok(issues.some((i) => i.rule === "proxy" && String(i.text ?? i.message ?? "").includes(ch[0].words)), `${tag} · changed · among the checks too`);
  const r1c = await D("pt130Recipe", "US1");
  ok(JSON.stringify(r1c.points.map((p) => p.blender)) === JSON.stringify(r1b.points.map((p) => p.blender)) && r1c.measures.height.changed, `${tag} · changed · the proxy NOT redone by itself`);
  const depthR = (await D("pt129")).undoDepth;
  await page.locator(".scn-npanel:not(.hidden) [data-act=pm-redo]").click();
  await page.waitForFunction(() => !!window.__EM_DRAG__.pt129().edit, null, { timeout: 15000 });
  await page.waitForTimeout(600);
  await closeSidebar();
  await away();
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => !window.__EM_DRAG__.pt129().edit, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  ok((await D("pt130Changes", "US1")).length === 0 && (await D("pt129")).undoDepth === depthR + 1, `${tag} · changed · «Redo the shape», Done: nothing pending, one step`);
  const r1d = await D("pt130Recipe", "US1");
  ok(near(r1d.measures.height.read_value, 2.1), `${tag} · changed · the shape now reads 2.1 m`);
  await shot("changed-b-redone");

  // ════ ELEVATION · US2 ════
  await D("select", "US2");
  await frame([S(3.15, 0.3), S(3.65, 1.5), S(2.3, 2.5)]);
  await D("pt126Tool", "fromElevation");
  await tab("tool");
  await shot("elev-1-tool-tab");
  await closeSidebar();
  const ne0 = (await sketchesNow()).filter((x) => x.shape === "elevation").length;
  for (const p of [S(3.15, 0.3), S(3.65, 0.3), S(3.65, 1.5), S(3.15, 1.5)]) { await click(p); await noteAway(); }
  await away();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  if (R.kind === "mesh") { await click(S(2.3, 2.5)); }
  else { await away(); await page.keyboard.press("Enter"); }
  const elev = await waitNewSketch(ne0, "elevation");
  await noteAway();
  await D("pt126Tool", "select");
  const es = await D("pt130Sketch", elev.id);
  ok(R.kind === "mesh" ? near(es.elevation.depth, OUT, 0.03) && es.elevation.depthFrom === "click" : near(es.elevation.depth, 0.45) && es.elevation.depthFrom === "number",
    `${tag} · elevation · the depth ${es.elevation.depth.toFixed(3)} m, from ${es.elevation.depthFrom === "click" ? "a clicked point" : "a number written by hand"}`);
  const ea = await associate(elev.id, "US2", "elev", { tick: R.kind === "mesh" ? [] : ["thickness"] });
  const er = ea.rows.find((r) => r.q === "thickness");
  ok(R.kind === "mesh" ? er?.cls.includes("points") && er.on : er?.cls.includes("promote") && er.on, `${tag} · elevation · the row: «${er?.text}» (${R.kind === "mesh" ? "proposed from the clicked point" : "the drawing's, made the unit's by the explicit tick"})`);
  ok(ea.notes.some((n) => /side seen|lato di vista/i.test(n)), `${tag} · elevation · the drawing choice said: «${ea.notes.find((n) => /side seen|lato di vista/i.test(n))}»`);
  const t2u = unitProp(await doc(), "US2", "thickness");
  ok(t2u && near(propNum(t2u), R.kind === "mesh" ? es.elevation.depth : 0.45, 1e-3), `${tag} · elevation · US2's thickness written: ${propNum(t2u)} ${t2u?.data?.unit ?? "m"}`);
  const r2 = await D("pt130Recipe", "US2");
  ok(r2.tool === "elevation" && r2.ready && r2.parameters.view_side, `${tag} · elevation · the recipe: ${r2.points.length} points, view_side ${r2.parameters.view_side?.origin}`);
  await D("pt129Keys", ["proxy:US2"]);
  await away();
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => !!window.__EM_DRAG__.pt129().edit, null, { timeout: 15000 });
  ok((await D("pt129")).edit.kind === "elevation", `${tag} · elevation · «Edit shape» opens on the elevation too`);
  await shot("elev-c-session");
  await away();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !window.__EM_DRAG__.pt129().edit, null, { timeout: 10000 });

  // ════ BOX · US3 ════
  await D("select", "US3");
  await frame([S(1.7, 0.3), S(3.75, 0.4), S(2.2, 1.8)]);
  await D("pt126Tool", "box7");
  await tab("tool");
  await shot("box-1-tool-tab");
  await closeSidebar();
  const nb0 = (await sketchesNow()).filter((x) => x.shape === "box").length;
  // alignment on the facing, the thickness on the pillar (beside the elevation), two quotas, the length's two ends (1.0 m)
  for (const p of [S(1.7, 0.4), S(2.9, 0.4), S(3.75, 0.4), S(2.2, 0.3), S(2.2, 1.8), S(1.8, 1.0), S(2.8, 1.0)]) { await click(p); await noteAway(); }
  const bx = await waitNewSketch(nb0, "box");
  await D("pt126Tool", "select");
  const ba = await associate(bx.id, "US3", "box", { ways: { length: R.kind === "mesh" ? "use_unit" : "correct" } });
  ok(["length", "thickness", "height"].every((q) => ba.rows.find((r) => r.q === q)?.cls.includes("box")), `${tag} · box · length, thickness and height proposed from the points: ${ba.rows.map((r) => r.text).join(" | ")}`);
  ok(ba.asked?.length === 1 && ba.asked[0].q === "length" && ba.asked[0].opts.length === 2, `${tag} · box · the length differs: one question, «${ba.asked?.[0]?.legend}» — ${ba.asked?.[0]?.opts.join(" / ")}`);
  const L3 = unitProp(await doc(), "US3", "length");
  ok(R.kind === "mesh" ? near(propNum(L3), 1.2) : near(propNum(L3), 1.0, 0.03), `${tag} · box · ${R.kind === "mesh" ? "«use the unit's»: US3 still says" : "«correct the unit»: US3 says"} ${propNum(L3)} m`);
  const t3 = unitProp(await doc(), "US3", "thickness"), h3 = unitProp(await doc(), "US3", "height");
  ok(t3 && near(propNum(t3), OUT, 0.03) && h3 && near(propNum(h3), 1.5, 0.03), `${tag} · box · thickness ${propNum(t3)} m and height ${propNum(h3)} m written, from the points`);
  const r3 = await D("pt130Recipe", "US3");
  ok(r3.tool === "box" && r3.ready, `${tag} · box · the recipe ready (${r3.points.length} points)`);
  await shot("box-d-associated");

  // ════ saved, opened again, read by s3Dgraphy ════
  const savedDoc = await doc();
  const recipes = {};
  for (const u of ["US1", "US2", "US3"]) recipes[u] = await D("pt130Recipe", u);
  const file = path.join(dir, "PT130-saved.em.json");
  fs.writeFileSync(file, JSON.stringify(savedDoc));
  fs.writeFileSync(path.join(SHOTS, `${R.kind}-${R.lang}-saved.em.json`), JSON.stringify(savedDoc));
  saved.push({ tag, file, recipes });
  await page.evaluate(([dd, p]) => window.__EM_DRAG__.openAt(dd, p), [savedDoc, path.join(dir, "PT130-again.em.json")]);
  await page.waitForTimeout(1500);
  const same = [];
  for (const u of ["US1", "US2", "US3"]) same.push(JSON.stringify(await D("pt130Recipe", u)) === JSON.stringify(recipes[u]));
  ok(same.every(Boolean), `${tag} · saved and opened again: the three recipes the same`);
  const py = spawnSync(PY, ["-I", "-c", `
import sys, json
sys.path.insert(0, ${JSON.stringify(S3D + "src")})
from s3dgraphy import api
g, w = api.load_emjson(json.load(open(sys.argv[1])))
out = {u: api.proxy_recipe(g, u) for u in ("US1", "US2", "US3")}
print(json.dumps({"recipes": out, "changes": api.proxy_measure_changes(g, None)}, default=str))
`, file], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" }, maxBuffer: 1 << 26 });
  if (py.status !== 0) console.log(String(py.stderr).slice(-2000));
  const pj = JSON.parse(String(py.stdout || "{}"));
  const pick = (r) => ({ tool: r.tool, combiner: r.combiner, ready: r.ready, points: r.points.map((p) => [p.extractor_id, p.role, p.annotated]),
    measures: Object.fromEntries(Object.entries(r.measures).map(([k, m]) => [k, [m.property_id, Number(m.value), m.unit, Number(m.read_value)]])),
    parameters: Object.fromEntries(Object.entries(r.parameters).map(([k, p]) => [k, [JSON.stringify(p.value), p.origin]])) });
  const diff = ["US1", "US2", "US3"].filter((u) => JSON.stringify(pick(pj.recipes[u])) !== JSON.stringify(pick(recipes[u])));
  if (diff.length) for (const u of diff) console.log(u, JSON.stringify(pick(pj.recipes[u])), "\n   ", JSON.stringify(pick(recipes[u])));
  ok(py.status === 0 && diff.length === 0 && pj.changes.length === 0, `${tag} · read by s3Dgraphy (load_emjson, proxy_recipe): the same tool, points, measures and parameters for the three; no change pending`);
  ok(errors.length === 0, `${tag} · no page error${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await page.context().close();
}
} finally {
  await browser.close();
  server.close();
  bridge.kill();
}

// ════ THE ROOM: a server of this check, a test room of its own ════
if (!NO_ROOM) {
  const SPY = `${SRV}.venv/bin/python`;
  if (!fs.existsSync(SPY)) part("sibling", "the room: stratigraph-server with its .venv");
  else {
    console.log("· the room");
    const RD = fs.mkdtempSync(path.join(os.tmpdir(), "pt130-room-"));
    const SP = await freePort();
    const env = { HOME: process.env.HOME, PATH: "/usr/bin:/bin", EM_SERVER_ALLOW_ANON: "1", EM_SNAPSHOT_DIR: `${RD}/snap`, EM_ROOM_DIR: `${RD}/rooms`, EM_DATA_DIR: `${RD}/data`,
      EM_SCORTA_LOOP: "0", EM_SCORTA_AUTO: "0", EM_ROOM_SWEEP: "0", EM_PROBLEMS: "0", EM_STORE_CHECK: "0", EM_TRASH_SWEEP: "0", EM_SYNC_AUTO_LOOP: "0",
      PYTHONPATH: `${S3D}src`, PYTHONDONTWRITEBYTECODE: "1" };
    const srv = spawn(SPY, ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(SP)], { cwd: SRV, env, stdio: ["ignore", "ignore", "pipe"] });
    let srvErr = "";
    srv.stderr.on("data", (x) => { srvErr = (srvErr + String(x)).slice(-4000); });
    const NODE = `http://127.0.0.1:${SP}`;
    try {
      let on = false;
      for (let i = 0; i < 160 && !on; i++) { try { on = (await fetch(`${NODE}/v1/health`)).ok; } catch { await sleep(250); } }
      if (!on) { console.log(srvErr); throw new Error("the check's server did not start"); }
      ok(true, `room · a stratigraph-server of this check on :${SP} (anonymous, ${RD})`);
      const pt129 = ["mesh-en", "tiles-it"].map((k) => path.join(FE, `../.claude/wip/reports/pt129/${k}-saved.em.json`)).filter((f) => fs.existsSync(f));
      const items = [...saved.map((x) => ({ ...x, kind: "pt130" })), ...pt129.map((f) => ({ tag: `PT129 ${path.basename(f)}`, file: f, kind: "pt129" }))];
      for (const it of items) {
        const room = `pt130-test-${it.kind}-${Date.now().toString(36)}`;
        const work = path.join(RD, room);
        fs.mkdirSync(work, { recursive: true });
        const seat = spawnSync(`${S3D}.venv/bin/python`, ["-m", "s3dgraphy", "room-import", it.file, "--node", NODE, "--room", room, "--title", room,
          "--token", "anon", "--journal", `${work}/journal.json`, "--report-dir", work, "--work-dir", `${work}/packs`, "--json"],
          { env: { ...process.env, PYTHONPATH: `${S3D}src`, PYTHONDONTWRITEBYTECODE: "1" }, encoding: "utf-8", maxBuffer: 1 << 26 });
        let seated = null; try { seated = JSON.parse(seat.stdout); } catch { console.log(seat.stderr.slice(-1500)); }
        ok(seated?.seeded?.applied > 0 && seated.seeded.refused === 0, `room · ${it.tag}: seated in ${room} (${seated?.seeded?.applied} operations, ${seated?.seeded?.refused} refused)`);
        const got = await (await fetch(`${NODE}/v1/rooms/${room}/document`)).json();
        const back = path.join(work, "back.em.json");
        fs.writeFileSync(back, JSON.stringify(got.doc));
        const py = spawnSync(PY, ["-I", "-c", `
import sys, json
sys.path.insert(0, ${JSON.stringify(S3D + "src")})
from s3dgraphy import api
def load(p):
    g, w = api.load_emjson(json.load(open(p)))
    return g
a, b = load(sys.argv[1]), load(sys.argv[2])
units = [n.node_id for n in a.nodes if getattr(n, "node_type", "") in ("US", "USVs", "USVn", "SF", "VSF") or n.__class__.__name__.startswith("Stratigraphic")]
STAMPS = ("created_at", "modified_at", "lang")
def unstamp(x):
    if isinstance(x, dict): return {k: unstamp(v) for k, v in x.items() if k not in STAMPS}
    if isinstance(x, list): return [unstamp(v) for v in x]
    return x
# the room stamps what it receives (created_at, modified_at, lang): its bookkeeping, not a change of the drawing
rec = lambda g, u: unstamp(api.proxy_recipe(g, u))
def rings(g):
    return sorted([json.dumps(n.data.get("rings") or n.data.get("coords")) for n in g.nodes if getattr(n, "node_type", "") == "annotation_region"])
pr = lambda g: sorted([json.dumps({**{k: v for k, v in n.data.items() if k not in STAMPS}, "value": getattr(n, "value", None)}, sort_keys=True, default=str) for n in g.nodes if getattr(n, "node_type", "") == "property" and (n.data or {}).get("family") == "proxy_construction"])
def rdiff(u):
    x, y = rec(a, u), rec(b, u)
    return [k for k in x if json.dumps(x[k], sort_keys=True, default=str) != json.dumps(y.get(k), sort_keys=True, default=str)]
pa, pb = pr(a), pr(b)
pdiff = [[x, y] for x, y in zip(pa, pb) if x != y]
diffs = {u: rdiff(u) for u in units}
diffs = {u: d for u, d in diffs.items() if d}
def sub(x, y):
    if isinstance(x, dict) and isinstance(y, dict):
        return {k: sub(x.get(k), y.get(k)) for k in set(x) | set(y) if json.dumps(x.get(k), sort_keys=True, default=str) != json.dumps(y.get(k), sort_keys=True, default=str)}
    return [x, y]
detail = {u: {k: sub(rec(a, u)[k], rec(b, u)[k]) for k in d} for u, d in diffs.items()}
out = {"units": units, "recipes_same": not diffs, "diffs": diffs, "detail": json.dumps(detail, default=str)[:3000] + json.dumps(pdiff)[:2000],
       "rings_same": rings(a) == rings(b), "params_same": pr(a) == pr(b), "params": len(pr(a)), "regions": len(rings(a)),
       "multi": sum(1 for n in b.nodes if getattr(n, "node_type", "") == "annotation_region" and len(n.data.get("rings") or []) > 1)}
print(json.dumps(out))
`, it.file, back], { env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" }, maxBuffer: 1 << 26 });
        if (py.status !== 0) console.log(String(py.stderr).slice(-2000));
        const r = JSON.parse(String(py.stdout || "{}"));
        if (!r.recipes_same || !r.rings_same || !r.params_same) console.log("    differs:", JSON.stringify(r.diffs), r.rings_same, r.params_same, r.detail);
        ok(py.status === 0 && r.recipes_same && r.rings_same && r.params_same,
          `room · ${it.tag}: read back from the room, the same recipes (${r.units?.length} units), the same ${r.regions} regions${r.multi ? ` (${r.multi} of several islands)` : ""}, the same ${r.params} drawing parameters`);
        if (it.kind === "pt129") ok(r.multi >= 1, `room · ${it.tag}: PT129's shape of two islands crossed the room whole`);
      }
    } finally {
      srv.kill();
      await sleep(500);
      fs.rmSync(RD, { recursive: true, force: true });
    }
  }
}
fs.rmSync(ROOT, { recursive: true, force: true });
console.log(`check-pt130-page: ${checks} checks passed`);
