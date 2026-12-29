// MICRO-PT137 · towards dev.223, in the BUILT page: English on a Chromium 1440×900, Italian on a
// WebKit at iPad size (1180×820), with a bridge of this check's own (a free port, a temporary
// folder; E.D.'s stack is not touched) and no room:
//   · the words (p.2): on a model «Shows: US 1, US 2», on a unit «Visible in: …», on an RM its
//     epoch; an OLD file with `unit → RM` is read and not rewritten; the Outliner's tooltip;
//   · the RM born of the node's route (p.10b), with no `data.transform`, drawn at its registration;
//   · the corner (p.6): dragged to the sky where its plane is edge-on, it stays, and the page says it;
//   · «Who signs?» (p.5): asked once, before a declared measure is written — signed (it), gone on
//     without, by an explicit choice (en);
//   · the seven-point box (p.4): the unit's length kept, the difference said in the Item tab and
//     among the checks; the measures from the points to the millimetre;
//   · a model placed by hand (p.2, 3, 10a): no `US → RM` edge, the levelling «three_point_level»,
//     the same placement chosen again back in force;
//   · «Where the files are» (p.9): a place of kind `volume`, one of a kind nobody knows, files on
//     their way for 5 days: no raw `wf.*` key, «consegna completa».
// Screenshots: .claude/wip/reports/pt137/.
//
//   npm run build && node scripts/check-pt137-page.mjs [--only=en|it]
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt137");
const TOOLS = new URL("../../tools/", import.meta.url).pathname;
const S3D = process.env.S3DGRAPHY_DIR ?? new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const DTC = new URL("../../../dtcstamp/", import.meta.url).pathname;
const PY = process.env.PYTHON ?? (fs.existsSync(`${S3D}.venv/bin/python`) ? `${S3D}.venv/bin/python` : "python3");
fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0;
const failures = [];
const ok = (c, what, d) => { checks++; console.log(`  ${c ? "✓" : "✗"} ${what}${!c && d !== undefined ? ` — ${JSON.stringify(d).slice(0, 700)}` : ""}`); if (!c) failures.push(what); };
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice(7) ?? null;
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
const FILES = new Map([["/wall.glb", wallGlb()], ["/box.glb", boxGlb(2, 0.5, 1)], ["/unit.glb", boxGlb(1, 1, 1)]]);
const html = fs.readFileSync(DIST);
const server = createServer((req, res) => {
  const f = FILES.get(req.url.split("?")[0]);
  if (f) { res.writeHead(200, { "Content-Type": "model/gltf-binary", "Access-Control-Allow-Origin": "*" }); res.end(f); return; }
  res.writeHead(200, { "Content-Type": "text/html" }); res.end(html);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PORT = server.address().port;
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "pt137-page-"));
const BPORT = await freePort();
const bridge = spawn(PY, [`${TOOLS}em_bridge.py`, "--port", String(BPORT), "--fs-root", ROOT],
  { env: { ...process.env, PYTHONPATH: `${S3D}src:${DTC}`, EM_BRIDGE_STATE_DIR: path.join(ROOT, ".state"), PYTHONDONTWRITEBYTECODE: "1" }, stdio: ["ignore", "ignore", "pipe"] });
let bridgeErr = "";
bridge.stderr.on("data", (d) => { bridgeErr = (bridgeErr + String(d)).slice(-6000); });
const B = `http://127.0.0.1:${BPORT}`;
let up = false;
for (let i = 0; i < 240 && !up; i++) { try { up = (await fetch(`${B}/health`)).ok; } catch { await sleep(250); } }
if (!up) { console.log(bridgeErr); bridge.kill(); throw new Error("the check's bridge did not start"); }

const H64 = (c) => `sha256:${c.repeat(64)}`;
function fixture() {
  const url = (f) => `http://127.0.0.1:${PORT}/${f}`;
  const mdl = (id, name, f, c) => ({ id, node_type: "resource", name, description: "", data: { url: url(f), checksum: H64(c), residency: "resident", media_type: "model/gltf-binary", resource_type: "3d_model", acquired: "2026-12-23" } });
  const nodes = [
    { id: "EP-now", node_type: "EpochNode", name: "Current state", description: "", data: { start_time: 1950, end_time: 2026 } },
    { id: "DOC", node_type: "document", name: "D.01 · survey of the facing", description: "" },
    { id: "RM", node_type: "representation_model", name: "RM · facing", description: "", data: {} },
    mdl("MODEL", "facing.glb", "wall.glb", "c"),
    { id: "ADA", node_type: "author", name: "Ada", description: "Rossi", data: { orcid: "noorcid", name: "Ada", surname: "Rossi", verified: false } },
    ...[["US1", "a wall"], ["US3", "a block"], ["US4", "a layer"], ["US5", "a cut"], ["US6", "a floor, bound to the RM in the old form"]].map(([id, d]) => ({ id, node_type: "US", name: id, description: d })),
    { id: "P-H1", node_type: "property", name: "height", description: "2", data: { property_type: "height", value: 2, unit: "m" } },
    { id: "P-L3", node_type: "property", name: "length", description: "1.2", data: { property_type: "length", value: 1.2, unit: "m" } },
    // the series to place: two units see it, one linked, one by the document
    { id: "DOC9", node_type: "document", name: "D.09 · microsurvey", description: "", data: { acquired: "2026-12-23" } },
    mdl("M9", "microsurvey.glb", "box.glb", "9"),
    // an RM as the NODE writes it (promote_model_to_rm): no data.transform, its registration in force
    { id: "DOC10", node_type: "document", name: "D.10 · trench", description: "" },
    mdl("M10", "trench.glb", "unit.glb", "a"),
    { id: "RM10", node_type: "representation_model", name: "RM · trench", description: "" },
    { id: "T10", node_type: "registration_transform", name: "Registration", description: "", data: { rotation: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], translation: [5, 1, 0.25], scale: 0.5, crs: null,
      scale_origin: "prior", levelling_origin: "prior", orientation_origin: "arbitrary", position_origin: "arbitrary", scale_sensor: "measured_distance", levelling_sensor: "three_point_level", created_at: "2026-12-26T10:00:00Z" } },
  ];
  const e = (s, ty, t) => ({ id: `${s}__${ty}__${t}`, source: s, target: t, edge_type: ty });
  const edges = [
    e("DOC", "has_representation_model", "RM"), e("RM", "has_linked_resource", "MODEL"), e("EP-now", "has_representation_model", "RM"),
    ...["US1", "US3", "US4", "US5", "US6"].map((u) => e(u, "has_first_epoch", "EP-now")),
    e("US1", "has_property", "P-H1"), e("P-H1", "has_author", "ADA"), e("US3", "has_property", "P-L3"), e("P-L3", "has_author", "ADA"),
    e("DOC9", "has_linked_resource", "M9"), e("US4", "has_linked_resource", "M9"), e("US5", "has_documentation", "DOC9"),
    e("DOC10", "has_linked_resource", "M10"), e("DOC10", "has_representation_model", "RM10"), e("RM10", "has_linked_resource", "M10"), e("EP-now", "has_representation_model", "RM10"),
    e("M10", "has_registration_transform", "T10"), e("US6", "has_representation_model", "RM10"),
  ];
  return { header: { format: "em.json", version: "1.0" }, graph: { graph_id: "pt137", name: "PT137", nodes, edges } };
}
const gOf = (d) => d.graph ?? Object.values(d.graphs ?? {})[0];
const S = (x, y) => [x, y, zAt(x, y)];
const WORDS = {
  en: { shows: /^Shows: US4, US5$/, visible: /^Visible in: /, epoch: /^Model of the epoch: Current state$/, corner: /corner stays where it was/, who: "Who signs?", length: "Length: the points measure 1.00 m; the unit says 1.20 m", kinds: ["disk", "another place"], long: /on its way for 5 days/ },
  it: { shows: /^Si vedono: US4, US5$/, visible: /^Visibile in: /, epoch: /^Modello dell'epoca: Current state$/, corner: /L'angolo resta dov'era/, who: "Chi firma?", length: "Lunghezza: i punti misurano 1,00 m; l'unità dice 1,20 m", kinds: ["disco", "un altro luogo"], long: /in viaggio da 5 giorni/ },
};
const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const engines = [
  { name: "en-1440", lang: "en", engine: "chromium", ctx: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: "it-ipad", lang: "it", engine: "webkit", ctx: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true,
    userAgent: "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1" } },
].filter((x) => !ONLY || x.lang === ONLY);

async function run(E) {
  const w = WORDS[E.lang], tag = E.name;
  const browser = E.engine === "webkit" ? await pw.webkit.launch()
    : await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await (await browser.newContext(E.ctx)).newPage();
  const errors = [];
  page.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(String(e))) errors.push(String(e).slice(0, 300)); });
  const D = (fn, ...a) => page.evaluate(([f, args]) => window.__EM_DRAG__[f](...args), [fn, a]);
  const doc = async () => JSON.parse(await D("docJson"));
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${tag}-${n}.png`) });
  const toast = () => page.evaluate(() => { const t = document.getElementById("toast"); return t && !t.classList.contains("hidden") ? t.textContent.trim() : ""; });
  try {
    await page.addInitScript((lang) => { if (sessionStorage.getItem("pt137")) return; localStorage.clear(); sessionStorage.setItem("pt137", "1"); localStorage.setItem("emstudio.locale", lang);
      localStorage.setItem("emstudio.space.box", JSON.stringify({ annotate: true })); localStorage.setItem("emstudio.space.wall", JSON.stringify({ mode: "axis", annotate: true })); }, E.lang);
    // the places as an engine of tomorrow could answer them: a volume of the study, a kind nobody knows, a file on its way
    await page.route("**/places/where", async (r) => {
      const res = await r.fetch(); const j = await res.json();
      const a = j.places ? j : j.answer ?? j.result ?? j;
      const five = new Date(Date.now() - 5 * 86400e3).toISOString();
      const f = a.files?.[0];
      a.places ??= { places: [] }; a.places.places ??= [];
      a.places.places.push({ id: "vol:SURVEY", kind: "volume", where: "SURVEY", role: "other" }, { id: "x:1", kind: "orbital", where: "SAT-1", role: "other" });
      for (const x of a.files ?? []) x.places?.push({ id: "vol:SURVEY", kind: "volume", where: "SURVEY", counts: true, off_computer: true, role: "other" }, { id: "x:1", kind: "orbital", where: "SAT-1", counts: true, off_computer: true, role: "other" });
      const last = a.files?.[a.files.length - 1];
      if (last && last !== f) { last.places = []; last.count = 0; last.off_computer = 0; last.safe = false; a.transit = { [String(last.sha256 ?? "").replace(/^sha256:/, "")]: { node: "pi-campo", room: "podere-prova", since: five } }; }
      await r.fulfill({ response: res, json: j });
    });
    await page.goto(`http://127.0.0.1:${PORT}/?bridge=${encodeURIComponent(B)}`);
    await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
    const dir = path.join(ROOT, E.lang); fs.mkdirSync(dir, { recursive: true });
    const before = fixture();
    await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [before, path.join(dir, "PT137.em.json")]);
    await page.waitForTimeout(900);

    // ── the words ──
    const lines = () => page.$$eval(".insp-visible-line", (els) => els.map((x) => x.textContent.replace(/\s+/g, " ").trim()));
    await D("select", "US4"); await page.waitForTimeout(500);
    const l4 = await lines();
    ok(l4.length === 1 && w.visible.test(l4[0]) && /microsurvey/.test(l4[0]), `${tag} · on a unit: «${l4.join(" | ")}»`, l4);
    await D("select", "US6"); await page.waitForTimeout(400);
    const l6 = await lines();
    ok(l6.some((x) => w.visible.test(x) && /trench/.test(x)), `${tag} · a unit bound in the OLD form is still read: «${l6.join(" | ")}»`, l6);
    await D("select", "RM10"); await page.waitForTimeout(500);
    const l10 = await lines();
    ok(l10.some((x) => w.epoch.test(x)) && l10.some((x) => /US6/.test(x)), `${tag} · on an RM: its epoch, then the units: «${l10.join(" | ")}»`, l10);
    await shot("1-rm-epoch-and-units");
    await D("select", "DOC9"); await page.waitForTimeout(500);
    const l9 = await lines();
    ok(l9.some((x) => w.shows.test(x)), `${tag} · on a model that is no RM yet: «${l9.join(" | ")}»`, l9);
    const tips = await page.evaluate(() => [...document.querySelectorAll("[title]")].map((x) => x.title).filter((x) => /\n(Visible in|Visibile in|Shows|Si vedono): /.test(x)));
    ok(tips.length > 0, `${tag} · the Outliner's tooltip says it too: «${(tips[0] ?? "").replace(/\n/g, " / ")}»`);
    const e0 = gOf(await doc()).edges.filter((x) => x.edge_type === "has_representation_model").map((x) => x.id).sort();
    ok(JSON.stringify(e0) === JSON.stringify(before.graph.edges.filter((x) => x.edge_type === "has_representation_model").map((x) => x.id).sort()), `${tag} · the old file is read, not rewritten`);

    // ── the Space: the RM of the node's route ──
    await D("openSpace");
    await page.waitForFunction(() => !!window.__EM_DRAG__.pt137Box("rm:RM10") && !!window.__EM_DRAG__.pt137Box("rm:RM"), null, { timeout: 60000 });
    const b10 = await D("pt137Box", "rm:RM10");
    // laid at 5, 1, 0.25 (z up), scale 0.5: a half-metre cube, three's frame (y up, z = −y)
    ok(b10 && near(b10[0][0], 5, 0.02) && near(b10[1][0], 5.5, 0.02) && near(b10[0][1], 0.25, 0.02) && near(b10[1][1] - b10[0][1], 0.5, 0.02), `${tag} · the RM the node wrote (no transform of its own) is drawn at its registration, not at the origin`, b10);
    const canvas = page.locator(".scn-host canvas").first();
    let box = await canvas.boundingBox();
    const centre = async () => { box = await canvas.boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); };
    await centre();
    await page.keyboard.press("Numpad1"); await page.keyboard.press("Home");
    await page.waitForTimeout(2500);
    await shot("2-space-node-rm");
    const P = (p) => D("pt126Project", p);
    const away = async () => { await page.mouse.move(box.x + box.width / 2, box.y + 40); };
    const click = async (p) => { const q = await P(p); await page.mouse.move(q.x, q.y); await page.mouse.click(q.x, q.y); await page.waitForTimeout(260);
      if (await page.locator(".px-note:not(.hidden), .px-note-field").count()) await page.keyboard.press("Escape"); };
    /** the points to click all inside the view: the wheel backs off until they are */
    const frame = async (pts) => { await page.evaluate(() => document.activeElement?.blur?.()); await centre(); await page.keyboard.press("Home"); await page.waitForTimeout(700);
      for (let i = 0; i < 14; i++) { const qs = []; for (const p of pts) qs.push(await P(p));
        if (qs.every((q) => q && q.x > box.x + 60 && q.x < box.x + box.width - 100 && q.y > box.y + 60 && q.y < box.y + box.height - 130)) return;
        await centre(); await page.mouse.wheel(0, 240); await page.waitForTimeout(250); }
      console.log("    (the points did not come inside the view)"); };
    const sketches = async (shape) => (await D("pt129")).sketches.filter((x) => x.shape === shape);
    const newSketch = async (n0, shape) => { await page.waitForFunction(([n, s]) => window.__EM_DRAG__.pt129().sketches.filter((x) => x.shape === s).length > n, [n0, shape], { timeout: 12000 }); const l = await sketches(shape); return l[l.length - 1]; };
    const tab = async (id) => { if (!(await page.locator(`.scn-npanel:not(.hidden) [data-np-tab=${id}]`).count())) { await away(); await page.keyboard.press("n"); await page.waitForTimeout(300); }
      await page.locator(`.scn-npanel:not(.hidden) [data-np-tab=${id}]`).first().click(); await page.waitForTimeout(300); };
    const closeTab = async () => { if (await page.locator(".scn-npanel:not(.hidden)").count()) { await away(); await page.keyboard.press("n"); await page.waitForTimeout(300); } };

    // ── a wall for US1: the thickness declared by hand ──
    await D("select", "US1"); await page.waitForTimeout(300);
    await D("pt126Tool", "wall");
    await tab("tool");
    await page.locator("[data-pm-unit=wall-tool] [data-pm-use=height]").click(); await page.waitForTimeout(200);
    await page.locator("[data-wall-num=thickness]").fill("0.55"); await page.locator("[data-wall-num=thickness]").press("Tab"); await page.waitForTimeout(200);
    await closeTab();
    const n0 = (await sketches("wall")).length;
    await click(S(0.5, 0.3)); await click(S(1.8, 0.3)); await away();
    await page.keyboard.press("Enter"); await page.waitForTimeout(300); await page.keyboard.press("Enter");
    const wall = await newSketch(n0, "wall");
    await D("pt126Tool", "select");

    // ── the corner that flew away ──
    await D("pt126Select", [wall.id]); await page.waitForTimeout(400);
    await closeTab(); await centre(); await page.keyboard.press("Tab"); await page.waitForTimeout(600);     // the points show in the edit mode
    const handles = () => page.$$eval(".scn-handle.k-plan", (els) => els.map((x) => { const r = x.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
    const drag = async (from, to) => { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 }); await page.mouse.move(to.x, to.y, { steps: 5 }); await page.waitForTimeout(150); };
    const hs = await handles();
    ok(hs.length >= 2, `${tag} · the wall's corners in the Space (${hs.length})`);
    const w0 = JSON.stringify((await D("pt130Sketch", wall.id)).wall.points ?? (await D("pt130Sketch", wall.id)).wall);
    const sky = await P([2, 4.2, 0]);
    await drag(hs[0], sky);
    await shot("3-corner-held");
    await page.mouse.up(); await page.waitForTimeout(300);
    const said = await toast();
    ok(w.corner.test(said), `${tag} · dragged into the sky, its plane edge-on: «${said}»`, said);
    await shot("4-corner-said");
    ok(JSON.stringify((await D("pt130Sketch", wall.id)).wall.points ?? (await D("pt130Sketch", wall.id)).wall) === w0, `${tag} · the corner stays where it was`);
    const hs2 = await handles();
    ok(hs2.length === hs.length && hs2.every((h, i) => Math.hypot(h.x - hs[i].x, h.y - hs[i].y) < 2), `${tag} · …on the screen too`, { hs, hs2 });
    await drag(hs2[0], await P(S(0.8, 0.3))); await page.mouse.up(); await page.waitForTimeout(400);
    ok(JSON.stringify((await D("pt130Sketch", wall.id)).wall.points ?? (await D("pt130Sketch", wall.id)).wall) !== w0, `${tag} · on the model it moves as before`);

    await away(); await page.keyboard.press("Tab"); await page.waitForTimeout(400);
    // ── the association: «Who signs?» ──
    const associate = async (sketch, unit, ways) => {
      await D("pt126Select", [sketch]); await page.waitForTimeout(200); await D("pt130Reveal");
      await page.waitForSelector("[data-assoc-q]", { timeout: 15000 });
      await page.locator(`.insp-assoc-unit[data-unit=${unit}]`).first().click();
      await page.waitForSelector(`[data-pm-plan="${sketch}"]`, { timeout: 10000 });
      const d0 = (await D("pt129")).undoDepth;
      const b = page.locator("[data-assoc-confirm] [data-assoc-ok]").first(); await b.scrollIntoViewIfNeeded(); await b.click();
      if (ways) { await page.waitForSelector("[data-pm-ways]", { timeout: 15000 }); for (const [q, x] of Object.entries(ways)) await page.locator(`[data-pm-way-opt="${q}:${x}"]`).check(); await page.locator("[data-pm-ways-ok]").click(); }
      return d0;
    };
    const waitDone = async (d0) => { await page.waitForFunction((d) => window.__EM_DRAG__.pt129().undoDepth > d, d0, { timeout: 90000 }).catch(async () => { console.log((await D("logTail", 8)).join("\n"), bridgeErr.slice(-1500)); throw new Error("the association did not land"); }); await page.waitForTimeout(1500); };
    const d1 = await associate(wall.id, "US1");
    await page.waitForSelector("[data-pm-who]", { timeout: 15000 });
    const who = await page.locator("[data-pm-who]").innerText();
    ok(who.split("\n")[0].trim().toLowerCase() === w.who.toLowerCase() && (await page.locator("[data-pm-who-act]").count()) === 3, `${tag} · a measure to declare and nobody signed: «${who.replace(/\s+/g, " ")}»`, who);
    ok((await D("pt129")).undoDepth === d1, `${tag} · …asked before anything is written`);
    await shot("5-who-signs");
    if (E.lang === "en") await page.locator("[data-pm-who-act=unsigned]").click();
    else {
      await page.locator("[data-pm-who-act=sign]").click();
      await page.waitForSelector("[data-idp-orcid]", { timeout: 10000 });
      await page.locator("[data-idp-orcid]").fill("0000-0002-1361-0014"); await page.locator("[data-idp-name]").fill("Anna Prima");
      await shot("5b-signing");
      await page.locator("[data-idp-declare]").click();
    }
    await waitDone(d1);
    ok(!(await page.locator("[data-pm-who]").count()), `${tag} · asked once: the gesture went on by itself`);
    const g1 = gOf(await doc());
    const th = g1.edges.filter((x) => x.source === "US1" && x.edge_type === "has_property").map((x) => g1.nodes.find((n) => n.id === x.target)).find((n) => n?.data?.property_type === "thickness");
    const auth = th && g1.edges.filter((x) => x.source === th.id && x.edge_type === "has_author").map((x) => g1.nodes.find((n) => n.id === x.target)).find(Boolean);
    ok(auth && (E.lang === "en" ? !/^\d{4}-/.test(String(auth.data?.orcid ?? "")) : String(auth.data?.orcid) === "0000-0002-1361-0014"), `${tag} · the thickness declared by «${auth?.name}»`, auth);
    await shot("6-wall-associated");

    // ── the seven-point box: the unit's length kept, the difference said ──
    await D("select", "US3");
    await D("pt126Tool", "box7");
    await closeTab();
    await frame([S(1.9, 0.8), S(3.6, 2.3)]);
    const nb = (await sketches("box")).length;
    for (const p of [S(2.0, 1.0), S(2.9, 1.0), S(3.6, 1.0), S(2.2, 0.8), S(2.2, 2.3), S(1.95, 1.5), S(2.95, 1.5)]) await click(p);
    const bx = await newSketch(nb, "box");
    await D("pt126Tool", "select");
    await waitDone(await associate(bx.id, "US3", { length: "use_unit" }));
    const df = await D("pt137Differs", "US3");
    const shape = (s) => s.replace(/1[.,]0\d+|0[.,]9\d+/, "≈1");
    ok(df.length === 1 && df[0].quale === "length" && shape(df[0].words) === shape(w.length), `${tag} · the points and the unit disagree: «${df[0]?.words}»`, df);
    const g3 = gOf(await doc());
    const prop = (q) => g3.edges.filter((x) => x.source === "US3" && x.edge_type === "has_property").map((x) => g3.nodes.find((n) => n.id === x.target)).find((n) => n?.data?.property_type === q);
    ok(Number(prop("length").data.value) === 1.2, `${tag} · the unit's measure is kept (1.2 m)`);
    const mm = ["thickness", "height"].map((q) => Number(prop(q)?.data?.value));
    ok(mm.every((v) => Number.isFinite(v) && Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6), `${tag} · the measures from the points, to the millimetre: ${mm.join(", ")} m`, mm);
    await D("pt129Keys", ["proxy:US3"]);
    await tab("item");
    const item = await page.locator(".scn-npanel:not(.hidden) [data-pm-differs]").first().innerText().catch(() => "");
    ok(item.includes(df[0]?.words ?? "?"), `${tag} · the Item tab says it`, item);
    await shot("7-box-points-differ");
    await closeTab();
    const issues = await D("issuesNow").catch(() => null);
    if (Array.isArray(issues)) ok(issues.some((i) => JSON.stringify(i).includes(df[0].words)), `${tag} · …and so do the checks`);

    // ── a model placed by hand ──
    await D("pmStart", "DOC9");
    await page.waitForFunction(() => { const s = window.__EM_DRAG__.pmState(); return s?.drawn && s?.settled; }, null, { timeout: 40000 });
    const BAR = ".scn-placebar:not(.vw-placebar):not(.hidden)";
    const press = async (pm) => { await page.locator(BAR).locator(`[data-pm="${pm}"]`).first().click(); await page.waitForTimeout(250); };
    await press("step-level"); await press("level-three");
    for (const l of [[0.3, -0.2, 0.5], [1.7, -0.25, 0.5], [1.0, -0.85, 0.5]]) { await D("pmClickModel", l); await page.waitForTimeout(200); }
    const lev = (await D("pmState")).decl.levelling;
    ok(lev?.origin === "prior" && lev.sensor === "three_point_level", `${tag} · levelled by three points: the levelling rests on «three_point_level»`, lev);
    await shot("8-levelled-by-three-points");
    const DECL = { scale: { origin: "prior", sensor: "measured_distance", how: "1.000 m" }, levelling: lev, orientation: { origin: "arbitrary" }, position: { origin: "arbitrary" } };
    const commit = async (d) => { await page.evaluate((x) => window.__EM_DRAG__.pt136.declare(x, { confirmEpoch: true }), d); await page.evaluate(() => window.__EM_DRAG__.pt114.commitPlacing()); await page.waitForTimeout(900); };
    await commit(DECL);
    let g = gOf(await doc());
    const rm = g.edges.filter((x) => x.target === "M9" && x.edge_type === "has_linked_resource").map((x) => g.nodes.find((n) => n.id === x.source)).find((n) => n?.node_type === "representation_model");
    const toRm = g.edges.filter((x) => x.target === rm?.id && x.edge_type === "has_representation_model").map((x) => x.source).sort();
    ok(JSON.stringify(toRm) === JSON.stringify(["DOC9", "EP-now"]), `${tag} · placed: the RM is its epoch's and its document's, no unit bound to it`, toRm);
    const tOf = (gr) => gr.edges.filter((x) => x.source === "M9" && x.edge_type === "has_registration_transform").map((x) => gr.nodes.find((n) => n.id === x.target));
    ok(tOf(g)[0]?.data?.levelling_sensor === "three_point_level", `${tag} · written: levelling_sensor «${tOf(g)[0]?.data?.levelling_sensor}»`);
    await D("select", rm.id); await page.waitForTimeout(500);
    const lr = await lines();
    ok(lr.some((x) => w.shows.test(x)) && lr.some((x) => w.epoch.test(x)), `${tag} · the RM just placed: «${lr.join(" | ")}»`, lr);
    const placedChip = (await page.locator(".gcp-placed").first().textContent())?.trim();
    ok(/^(placed in the study's local system|collocato nel sistema locale dello studio)$/.test(placedChip ?? ""), `${tag} · placed in the local system, and the Inspector says it: «${placedChip}»`, placedChip);
    await shot("9-placed-shows-units");
    await D("select", "US4"); await page.waitForTimeout(400);
    ok((await lines()).some((x) => w.visible.test(x)), `${tag} · and its unit: «${(await lines()).join(" | ")}»`);
    const strip = await page.locator(".insp-media-strip [data-media], .insp-media-strip img, .insp-media-strip button").count();
    ok(strip > 0, `${tag} · the model still among the unit's media (${strip})`);
    // T1 → T2 → T1
    const again = async (d) => { await D("select", rm.id); await page.waitForSelector(`[data-place-again="${rm.id}"]`, { timeout: 15000 }); await page.locator(`[data-place-again="${rm.id}"]`).first().click();
      await page.waitForFunction(() => window.__EM_DRAG__.pmState()?.drawn, null, { timeout: 30000 }); await page.waitForTimeout(1100); await commit(d); };
    const inForce = async () => page.evaluate((id) => window.__EM_DRAG__.pt114.state(id)?.origins, rm.id);
    await again({ ...DECL, orientation: { origin: "prior", sensor: "compass", how: "compass" } });
    const o2 = await inForce();
    await again(DECL);
    const o3 = await inForce();
    ok(o2?.orientation === "prior" && o3?.orientation === "arbitrary", `${tag} · a placement, another, then the first again: the first is back in force`, { o2, o3 });
    ok(tOf(gOf(await doc())).length === 3, `${tag} · …the history kept (three placements)`, tOf(gOf(await doc())).map((x) => x.id));

    // ── «Where the files are» ──
    await D("openWhere", "graph_files");
    await page.waitForSelector(".wf-card", { timeout: 60000 });
    await page.waitForFunction(() => { const s = window.__EM_DRAG__.whereState(); return s.phase === "" && s.headline; }, null, { timeout: 60000 });
    await page.waitForTimeout(500);
    const kinds = await page.$$eval(".wf-card .wf-kind", (els) => els.map((x) => x.textContent));
    ok(w.kinds.every((k) => kinds.includes(k)), `${tag} · the places' kinds in words: ${kinds.join(", ")}`, kinds);
    if (await page.locator(".wf-line.clickable").count()) { await page.locator(".wf-line").first().click(); await page.waitForTimeout(300); }
    const text = await page.locator(".wf-view").first().innerText();
    const titles = await page.$$eval(".wf-view [title]", (els) => els.map((x) => x.title).join("\n"));
    ok(!/\bwf\.[a-z]/.test(text + titles), `${tag} · no raw «wf.*» key on screen`, (text + titles).match(/\bwf\.[a-zA-Z.]+/g));
    ok(E.lang === "en" ? /full delivery/.test(text + titles) : /consegna completa/.test(text + titles) && !/giro pieno/.test(text + titles), `${tag} · the file on its way: «${(text.match(/[^\n]*(pi-campo)[^\n]*/) ?? [""])[0]}»`, text.slice(0, 900));
    await shot("10-where-the-files-are");
    const all = await page.evaluate(() => document.body.innerText);
    ok(!/\bpt137\.[a-z]|\bgcp\.sensor\.|\bwf\.[a-z]/.test(all), `${tag} · no key raw on the page`);
    ok(errors.length === 0, `${tag} · no page error${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  } catch (e) {
    ok(false, `${tag} · the run went to its end`, String(e?.stack ?? e).slice(0, 700));
    await shot("dbg").catch(() => {});
  } finally { await browser.close(); }
}
try { await Promise.all(engines.map(run)); }
finally { server.close(); bridge.kill(); fs.rmSync(ROOT, { recursive: true, force: true }); }
console.log(`check-pt137-page: ${checks} checks, ${failures.length} FAILED`);
if (failures.length) { for (const f of failures) console.log(`  ✗ ${f}`); process.exit(1); }
process.exit(0);
