// MICRO-PT140 · towards dev.224, in the BUILT page: English on a Chromium 1440×900, Italian on a
// WebKit at iPad size (1180×820), and the spaces bar at 1180, 1024 and 820. No room of E.D., a bridge
// and a fake node of this check's own. The sections run side by side, each on its page:
//   bar     p.3  every space reachable, nothing cut, the name in the tooltip and in the tab
//   life    p.2  the new unit closes the old: Matrix, Inspector, the line of «New instance…», the Space
//   viewer  p.4  a small Viewer: the scene at least half of it, the tools behind «⋯»
//   aim     p.7a «⌖» and the dotted line on a turned and scaled block
//   alt     p.7b a container whose models are gone shows its tileset, said in the Log
//   desk    p.7c-e, 9b the control points: inside the project, excluded, derived set
//   import  p.7f the EM source list read with its mapping: the columns counted
//   people  p.8  the names of a room's people from a fake node: 200, 404, 403
// Screenshots: .claude/wip/reports/pt140/.
//
//   npm run build && node scripts/check-pt140-page.mjs [--only=en|it] [--part=bar,life,…]
import { createServer } from "node:http";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt140");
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
const PART = process.argv.find((a) => a.startsWith("--part="))?.slice(7).split(",") ?? null;
const FILES = new Map([["/US12.glb", boxGlb(1, 1, 1)], ["/US20.glb", boxGlb(2, 0.5, 1)], ["/tiles/root.glb", boxGlb(2, 0.5, 1)], ["/US30.glb", boxGlb(1, 0.5, 0.5)],
  ["/tiles/tileset.json", Buffer.from(JSON.stringify({ asset: { version: "1.1" }, geometricError: 4,
    root: { boundingVolume: { box: [1, -0.5, 0.25, 1, 0, 0, 0, 0.5, 0, 0, 0, 0.25] }, geometricError: 0, refine: "REPLACE", content: { uri: "root.glb" } } }))]]);
// the fake node: who asked for the names of its people, and what it answers in each room
const ANNA = "0000-0002-1361-0014", BRUNO = "0000-0003-4477-2013", CARLA = "0000-0002-1825-0097", DARIO = "0000-0001-5109-3700";
const asked = [];
const NODE_PEOPLE = [{ orcid: ANNA, name: "Anna Prima", verification: "orcid", member: true }, { orcid: BRUNO, name: "Bruno Secondo", verification: "unverified", member: true },
  { orcid: CARLA, name: "Carla Terza", verification: "attested", member: false }, { orcid: DARIO, verification: "unknown", member: true }];
const html = fs.readFileSync(DIST);
const server = createServer((req, res) => {
  const u = req.url.split("?")[0], m = /^\/v1\/rooms\/([^/]+)\/people$/.exec(u);
  const json = (c, o) => { res.writeHead(c, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }); res.end(JSON.stringify(o)); };
  if (m) { asked.push({ room: m[1], url: req.url, auth: req.headers.authorization ?? null });
    return m[1].startsWith("r404") ? json(404, { detail: "not here" }) : m[1].startsWith("r403") ? json(403, { detail: "no" }) : json(200, { room: m[1], people: NODE_PEOPLE, stamps_unread: true }); }
  if (u === "/v1/whoami") return json(200, { orcid: "0000-0000-0000-0036", name: "Prova", enforcing: true });
  if (u.startsWith("/v1/") || u === "/health") return json(404, { detail: "not here" });
  if (u.startsWith("/gone/")) { res.writeHead(404, { "Access-Control-Allow-Origin": "*" }); res.end(); return; }
  const f = FILES.get(u);
  if (f) { res.writeHead(200, { "Content-Type": u.endsWith(".json") ? "application/json" : "model/gltf-binary", "Access-Control-Allow-Origin": "*" }); res.end(f); return; }
  res.writeHead(200, { "Content-Type": "text/html" }); res.end(html);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PORT = server.address().port;
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const ROOT = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pt140-page-")));
const ENV = { ...process.env, PYTHONPATH: `${S3D}src:${DTC}:${S3D}`, PYTHONDONTWRITEBYTECODE: "1" };
const BPORT = await freePort();
const bridge = spawn(PY, [`${TOOLS}em_bridge.py`, "--port", String(BPORT), "--fs-root", ROOT],
  { env: { ...ENV, EM_BRIDGE_STATE_DIR: path.join(ROOT, ".state") }, stdio: ["ignore", "ignore", "pipe"] });
let bridgeErr = "";
bridge.stderr.on("data", (d) => { bridgeErr = (bridgeErr + String(d)).slice(-6000); });
const B = `http://127.0.0.1:${BPORT}`;


// ── the studies ──────────────────────────────────────────────────────────────
const APP = `http://127.0.0.1:${PORT}`;
const N = (id, node_type, data = {}, name = id) => ({ id, node_type, name, description: "", data });
const L = (s, ty, t) => ({ id: `${s}__${ty}__${t}`, source: s, target: t, edge_type: ty });
const docOf = (id, nodes, edges) => ({ header: { format: "em.json", version: "1.0" }, graph: { graph_id: id, name: id.toUpperCase(), nodes, edges } });
const glb = (id, f, c) => N(id, "resource", { url: `${APP}/${f}`, url_type: "proxy_model", checksum: `sha256:${c.repeat(64)}`, residency: "resident", media_type: "model/gltf-binary" }, f);
const proxy = (u, f, c) => [[N(`${u}_geo`, "property", { property_type: "geometry", value: `${u}_shape` }, "geometry"), N(`${u}_shape`, "semantic_shape", {}, `${u} geometry`), glb(`${u}_glb`, f, c)],
  [L(u, "has_property", `${u}_geo`), L(`${u}_geo`, "has_semantic_shape", `${u}_shape`), L(`${u}_shape`, "has_linked_resource", `${u}_glb`)]];
const EPOCHS = [N("EP-r", "EpochNode", { start_time: -100, end_time: 300 }, "Roman"), N("EP-l", "EpochNode", { start_time: 300, end_time: 600 }, "Late antique"), N("EP-m", "EpochNode", { start_time: 600, end_time: 1400 }, "Medieval")];
const XF = (p, rz, s) => ({ position: p, rotation: [0, 0, rz], rotation_order: "XYZ", angle_unit: "deg", scale: [s, s, s], up_axis: "Z" });
function lifeDoc() {
  const a = proxy("US12", "US12.glb", "a"), b = proxy("US20", "US20.glb", "b"), c = proxy("US30", "US30.glb", "f");
  return docOf("pt140", [...EPOCHS, N("US12", "US"), N("US12b", "US"), N("US20", "US"), N("US20b", "US"), N("US30", "US"),
    N("RM20b", "representation_model", { transform: XF([6, 0, 0], 90, 2) }, "US20b_position"), ...a[0], ...b[0], ...c[0]],
  [L("US12", "has_first_epoch", "EP-r"), L("US12b", "has_first_epoch", "EP-l"), L("US12b", "changed_from", "US12"), L("US12", "is_before", "US30"),
    L("US20", "has_first_epoch", "EP-r"), L("US20b", "has_first_epoch", "EP-l"), L("US20b", "changed_from", "US20"), L("US30", "has_first_epoch", "EP-r"),
    L("US20b", "has_representation_model", "RM20b"), L("RM20b", "has_linked_resource", "US20_glb"), ...a[1], ...b[1], ...c[1]]);
}
function altDoc() {
  const r = (id, f, c) => N(id, "resource", { url: `${APP}/gone/${f}`, url_type: "3d_model", checksum: `sha256:${c.repeat(64)}`, residency: "resident", media_type: "model/gltf-binary" }, f);
  return docOf("pt140alt", [N("EP-now", "EpochNode", { start_time: 1950, end_time: 2026 }, "Current state"), N("US1", "US"), N("DOC", "document", {}, "D.01"),
    N("GRP", "RepresentationModelNodeGroup", {}, "Facing"), N("RM1", "representation_model", {}, "tile 1"), N("RM2", "representation_model", {}, "tile 2"), r("R1", "one.glb", "c"), r("R2", "two.glb", "d"),
    N("TILES", "resource", { url: `${APP}/tiles/tileset.json`, url_type: "3d_model", checksum: `sha256:${"e".repeat(64)}`, checksum_of: "entry-point", packaging: "directory", residency: "resident", media_type: "application/json", dtc_kind: "tileset" }, "Facing (tileset)")],
  [L("US1", "has_first_epoch", "EP-now"), L("DOC", "has_representation_model", "GRP"), L("EP-now", "has_representation_model", "GRP"), L("GRP", "has_linked_resource", "TILES"),
    ...["1", "2"].flatMap((i) => [L(`RM${i}`, "is_in_representation_model_group", "GRP"), L(`RM${i}`, "has_linked_resource", `R${i}`), L(`RM${i}`, "has_first_epoch", "EP-now")])]);
}
const by = (o) => ({ created_by: o, created_at: "2026-12-20T10:00:00Z" });
const roomDoc = () => docOf("pt140room", [N("EP-r", "EpochNode", { start_time: -100, end_time: 300 }, "Roman"), N("US1", "US", by(ANNA)), N("US2", "US", by(BRUNO)), N("US3", "US", by(CARLA)), N("US4", "US", by(DARIO))],
  ["US1", "US2", "US3", "US4"].map((u) => L(u, "has_first_epoch", "EP-r")));
const gOf = (d) => d.graph ?? Object.values(d.graphs ?? {})[0];

const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const engines = [
  { name: "en-1440", lang: "en", engine: "chromium", ctx: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: "it-ipad", lang: "it", engine: "webkit", ctx: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true,
    userAgent: "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1" } },
].filter((x) => !ONLY || x.lang === ONLY);
let psxDoc = null;

const PARTS = {
  async bar(T) {
    const { page, tag, shot, W } = T;
    for (const [w, h] of [[T.E.ctx.viewport.width, T.E.ctx.viewport.height], [1180, 820], [1024, 768], [820, 1180]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500);
      const s = await page.evaluate(() => {
        const bar = document.getElementById("workspace-bar"), b = bar.getBoundingClientRect();
        const cut = (e) => { const r = e.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; const at = document.elementFromPoint(x, y);
          return r.width < 8 || r.left < b.left - 1 || r.right > b.right + 1 || !at || !e.contains(at) || [...e.querySelectorAll(".ws-lb")].some((l) => getComputedStyle(l).position !== "absolute" && l.scrollWidth > l.clientWidth + 1); };
        const tabs = [...bar.querySelectorAll(".ws-tab")];
        return { cls: bar.className, scroll: bar.scrollWidth - bar.clientWidth, cut: tabs.filter(cut).map((e) => e.dataset.label ?? e.textContent), n: tabs.filter((e) => e.dataset.ws).length,
          titles: tabs.filter((e) => e.dataset.ws).map((e) => [e.dataset.label, e.title, e.getAttribute("role"), e.querySelector(".ws-lb")?.textContent]),
          shown: tabs.filter((e) => { const l = e.querySelector(".ws-lb"); return l && l.getBoundingClientRect().width > 8; }).map((e) => e.dataset.label), active: bar.querySelector(".ws-tab.active")?.dataset.label,
          page: document.documentElement.scrollWidth - innerWidth };
      });
      ok(!s.cut.length && s.scroll <= 1 && s.page <= 0 && s.n >= 7, `${tag} · bar at ${w}: ${s.n} spaces, none cut (${s.cls || "names"})`, s);
      ok(s.titles.every(([l, ti, r, x]) => (!/ws-icons/.test(s.cls) || ti.includes(l)) && r === "tab" && x === l), `${tag} · bar at ${w}: the name in the tab, and in the tooltip when only the icon shows`, s.titles);
      if (/ws-icons/.test(s.cls) && !/ws-tight/.test(s.cls)) ok(same(s.shown, [s.active]), `${tag} · bar at ${w}: icons, and the name of the active one («${s.active}»)`, s.shown);
      const ids = await page.evaluate(() => [...document.querySelectorAll("#workspace-bar .ws-tab[data-ws]")].map((b) => b.dataset.ws));
      const last = page.locator(`#workspace-bar .ws-tab[data-ws="${ids.at(-1)}"]`); await last.click(); await page.waitForTimeout(400);
      ok(await last.evaluate((e) => e.classList.contains("active")), `${tag} · bar at ${w}: the last space opens with a click`);
      await page.locator(`#workspace-bar .ws-tab[data-ws="${ids[0]}"]`).click(); await page.waitForTimeout(300);
      await shot(`bar-${w}`);
    }
    void W;
  },
  async life(T) {
    const { page, tag, D, shot, W, g } = T;
    await T.open(lifeDoc());
    const clean = await g(), u0 = await D("undoDepth");
    await D("setOverlays", "matrix", { off: [] }).catch(() => {});
    await page.waitForTimeout(500);
    const cl = await page.evaluate(() => { const s = window.__EM_SCENE__?.(); return { keys: Object.keys(s ?? {}), closing: s?.closing ?? null }; });
    T.note("matrix", cl);
    await shot("life-1-matrix");
    await D("select", "US12"); await page.waitForTimeout(900);
    const insp = await page.locator(".tile-area[data-win]").evaluateAll((l) => l.map((x) => x.innerText).join("\n"));
    ok(W(/US12b takes its place/, /subentra US12b/).test(insp), `${tag} · the Inspector of US12 says who takes its place, and when`, insp.slice(0, 300));
    await shot("life-2-inspector");
    // the line of «New instance…»: before writing
    await D("select", "US30"); await page.waitForSelector('[data-cmd="instance-new"]', { timeout: 15000 });
    await page.locator('[data-cmd="instance-new"]').first().click();
    const F = ".insp-inst-form:not(.hidden)";
    await page.locator(`${F} select[data-inst=epoch]`).selectOption("EP-m"); await page.locator(`${F} input[data-inst=name]`).fill("US30b"); await page.waitForTimeout(300);
    const line = await page.locator(`${F} [data-inst="effect"]`).innerText();
    ok(line.includes("US30") && line.includes("US30b") && line.includes("Medieval") && line.includes("Roman") && line.includes("Late antique"), `${tag} · «New instance…»: «${line}»`, line);
    await page.locator(`${F} [data-inst="effect"]`).scrollIntoViewIfNeeded(); await shot("life-3-new-instance");
    await page.locator(`${F} select[data-inst=epoch]`).selectOption("EP-r"); await page.waitForTimeout(300);
    const sameLine = await page.locator(`${F} [data-inst="effect"]`).innerText();
    ok(W(/same epoch/, /stessa epoca/).test(sameLine), `${tag} · …born in the same epoch: «${sameLine}»`, sameLine);
    ok(same(await g(), clean) && await D("undoDepth") === u0, `${tag} · …and until «Create» nothing is written`);
    // the Space, epoch by epoch
    await D("openSpace"); await page.waitForFunction(() => document.querySelector(".scn-host")?.dataset.ready === "1", null, { timeout: 60000 });
    const inSpace = async (ep) => { await T.epoch(ep); await page.waitForTimeout(700); return (await page.evaluate(() => document.querySelector(".scn-host").__space().map((x) => x.id))).map((x) => String(x).replace(/^proxy:/, "")); };
    const r = await inSpace("EP-r"), l = await inSpace("EP-l");
    await shot("life-4-space-late");
    const m = await inSpace("EP-m");
    ok(r.includes("US12") && !r.includes("US12b") && r.includes("US20") && !r.includes("US20b"), `${tag} · the Space in the Roman epoch: the old ones, not the new`, r);
    ok(!l.includes("US12") && !l.includes("US20") && l.includes("US20b"), `${tag} · …in Late antiquity: the new one, never the old beside it`, l);
    ok(!m.includes("US20") && m.includes("US20b"), `${tag} · …and after`, m);
    ok(same(await g(), clean), `${tag} · no BR, no box, nothing written`);
  },
  async viewer(T) {
    const { page, tag, D, shot, W } = T;
    const d = altDoc(); d.graph.nodes.find((n) => n.id === "R1").data.url = `${APP}/US12.glb`; d.graph.nodes.find((n) => n.id === "R2").data.url = `${APP}/US20.glb`;
    await T.open(d);
    const win = await page.evaluate(() => { const w = window.__EM_DRAG__.wins().find((x) => x.type === "inspector" || x.type === "outliner"); window.__EM_DRAG__.retype(w.id, "viewer"); return w.id; });
    await D("select", "DOC");
    const V = `.tile-area[data-win="${win}"] .viewer-view`;
    await page.waitForSelector(`${V} .vw-scene canvas`, { timeout: 60000 }); await page.waitForTimeout(1500);
    const m = () => page.evaluate((v) => { const r = document.querySelector(v), q = (s) => r.querySelector(s)?.getBoundingClientRect(); const a = r.getBoundingClientRect(), s = q(".vw-scene");
      const pop = r.querySelector("[data-vw-more-pop]");
      return { area: [Math.round(a.width), Math.round(a.height)], part: +((s.width * s.height) / (a.width * a.height)).toFixed(2), small: r.classList.contains("vw-small"), bar: Math.round(q(".viewer-bar").height),
        open: !!pop && !pop.classList.contains("hidden"), tools: pop ? pop.querySelectorAll("button,select,input").length : 0, barTools: r.querySelectorAll(".viewer-bar > .vw-tool").length }; }, V);
    const a = await m();
    ok(a.small && a.part >= 0.5 && !a.open && a.tools > 0, `${tag} · a Viewer of ${a.area.join("×")}: the scene is ${Math.round(a.part * 100)} % of it, the tools behind «⋯»`, a);
    await shot("viewer-1-small");
    const more = page.locator(`${V} [data-vw-more]`);
    ok(W(/tools/, /Strumenti/).test(await more.getAttribute("title")), `${tag} · …«⋯» says what it holds`);
    await more.click(); await page.waitForTimeout(300);
    const b = await m();
    const over = await page.evaluate((v) => { const p = document.querySelector(`${v} [data-vw-more-pop]`).getBoundingClientRect(), r = document.querySelector(v).getBoundingClientRect(); return p.left >= r.left - 1 && p.right <= r.right + 1 && p.bottom <= r.bottom + 1; }, V);
    ok(b.open && b.part === a.part && over, `${tag} · …opened, inside the window, the scene as large as before`, { b, over });
    await shot("viewer-2-tools");
    await page.locator(`${V} [data-vw-more-pop] button`).first().focus(); await page.keyboard.press("Escape"); await page.waitForTimeout(200);
    ok(!(await m()).open, `${tag} · …Esc closes it`);
  },
  async aim(T) {
    const { page, tag, D, shot } = T;
    await T.open(lifeDoc()); await D("openSpace");
    await page.waitForFunction(() => document.querySelector(".scn-host")?.dataset.ready === "1", null, { timeout: 60000 });
    await T.epoch("EP-l");
    const at = async (want, what) => { let c = null; for (let i = 0; i < 60; i++) { c = await D("spaceCentre", "proxy:US20b"); if (near(c, want)) break; await page.waitForTimeout(150); } ok(near(c, want), `${tag} · ${what}: centre at ${want.join(", ")}`, c); };
    await at([7, 2, 0.5], "a block turned 90° and twice as large, as its file puts it");
    await D("select", "US20b"); await page.waitForSelector('[data-inst-row="US20b"]', { timeout: 15000 });
    await D("setSpaceCursor", [9, -2, 1]); await page.waitForTimeout(200);
    await page.locator('[data-inst-at="US20b"]').first().click(); await page.waitForTimeout(500);
    await at([9, -2, 1], "«⌖» puts its CENTRE on the cursor");
    const marks = await D("instanceMarks");
    const lines = marks.filter((x) => x.n === 2), pts = marks.flatMap((x) => x.vertices);
    ok(pts.some((v) => near(v, [9, -2, 1])) && pts.some((v) => near(v, [1, -0.5, 0.25])), `${tag} · the dotted line goes from centre to centre`, { lines, marks });
    await page.evaluate(() => document.querySelector("[data-frame]")?.click()); await page.waitForTimeout(900);
    await shot("aim-turned-block");
  },
  async alt(T) {
    const { page, tag, D, shot, W } = T;
    page.on("response", (r) => { if (/tiles|gone/.test(r.url())) T.note("http", [r.status(), r.url()]); });
    await T.open(altDoc()); await D("openSpace");
    await page.waitForFunction(() => document.querySelector(".scn-host")?.dataset.ready === "1", null, { timeout: 60000 });
    const st = () => page.evaluate(() => (document.querySelector(".scn-host").__spaceTiles?.() ?? []).map((x) => ({ id: x.id, files: x.files.length, status: x.status })));
    let s = []; for (let i = 0; i < 100; i++) { s = await st(); if (s.some((x) => x.files)) break; await page.waitForTimeout(200); }
    T.note("items", await page.evaluate(() => document.querySelector(".scn-host").__space()));
    ok(s.some((x) => /GRP/.test(x.id) && x.files), `${tag} · «Automatic», the two models gone: the tileset is drawn`, s);
    await page.waitForTimeout(1200);
    const log = (await D("logTail", 60)).filter((x) => x.includes("Facing") && W(/tileset is shown/, /si vede il tileset/).test(x));
    ok(log.length === 1 && log[0].includes("2"), `${tag} · …said once in the Log: «${log[0]}»`, log);
    await shot("alt-tileset");
  },
  async desk(T) {
    const { page, tag, D, shot, W, g } = T;
    if (!psxDoc) { ok(false, `${tag} · no Metashape study to open`); return; }
    await T.open(psxDoc);
    const set = psxDoc.graph.nodes.find((n) => n.node_type === "gcp_set");
    await D("select", set.id); await page.waitForSelector("[data-gcp-inside]", { timeout: 15000 });
    const said = await page.locator("[data-gcp-inside]").first().innerText();
    ok(W(/inside the Metashape project: export it/, /dentro il progetto Metashape: esportalo/).test(said), `${tag} · the model inside the project: «${said}»`, said);
    await page.locator("[data-gcp-inside]").first().scrollIntoViewIfNeeded(); await shot("desk-1-inside-project");
    const d2 = structuredClone(psxDoc);
    const tr = d2.graph.edges.find((e) => e.edge_type === "has_gcp_set" && e.target === set.id).source;
    const mesh = d2.graph.nodes.find((n) => n.id === d2.graph.edges.find((e) => e.edge_type === "has_registration_transform" && e.target === tr).source);
    Object.assign(mesh.data ??= {}, { url: `${APP}/US12.glb`, media_type: "model/gltf-binary" });
    await T.open(d2);
    ok(await page.evaluate((id) => window.__EM_DRAG__.pt114.open(id), set.id), `${tag} · the mesh in a file: the desk opens`);
    await page.waitForSelector("[data-gcp-desk]", { timeout: 15000 }); await page.waitForTimeout(600);
    const desk = page.locator("[data-gcp-desk]").first();
    const text = await desk.innerText();
    ok(!/\{[a-z]+\}/.test(text) && !/-0\.0+\b/.test(text), `${tag} · no «{id}», no «-0.000» in the desk`, text.slice(0, 400));
    const ch4 = desk.locator("tr", { hasText: "CH4" }).first();
    ok(await ch4.locator('[data-gcp="inFit"]').count() === 1 && !(await ch4.locator('[data-gcp="inFit"]').isChecked()) && W(/excluded/, /escluso/).test(await ch4.innerText()), `${tag} · CH4, seen only on the photographs, shows as excluded`, await ch4.innerText());
    await shot("desk-2-excluded");
    const before = await g(), u = await D("undoDepth");
    // a change of the hand, then «Save»
    await desk.locator("tr", { hasText: "CH4" }).first().locator('[data-gcp="inFit"]').click(); await page.waitForTimeout(200);
    await desk.locator('[data-gcp="save"]').click(); await page.waitForTimeout(700);
    const after = await g(), ids = new Set(before.nodes.map((n) => n.id)), born = after.nodes.filter((n) => !ids.has(n.id));
    ok(same(after.nodes.find((n) => n.id === set.id), before.nodes.find((n) => n.id === set.id)), `${tag} · «Save»: the imported set is as it was imported`);
    const ns = born.find((n) => n.node_type === "gcp_set"), res = born.find((n) => n.node_type === "resource");
    const src = before.edges.find((e) => e.source === set.id && e.edge_type === "has_linked_resource")?.target;
    ok(ns && res && after.edges.some((e) => e.source === ns.id && e.target === res.id && e.edge_type === "has_linked_resource") && after.edges.some((e) => e.source === res.id && e.target === src && e.edge_type === "dtc_derived_from"),
      `${tag} · …a new set, its resource derived from the original's (${born.map((n) => n.node_type).join(", ")})`, born);
    ok(await D("undoDepth") === u + 1, `${tag} · …one undo step`, [u, await D("undoDepth")]);
    fs.writeFileSync(path.join(ROOT, `${tag}-derived.em.json`), await D("docJson"));
    const v = JSON.parse(execFileSync(PY, ["-c", `
import json, sys
from s3dgraphy import api
def bad(p):
    g, w = api.load_emjson(json.load(open(p)))
    r = api.validate(g)
    return w, r if isinstance(r, (list, dict)) else str(r)
print(json.dumps([bad(p) for p in sys.argv[1:]], default=str))`, path.join(ROOT, `${tag}-derived.em.json`), path.join(ROOT, "psx.em.json")], { env: ENV, maxBuffer: 1 << 26 }).toString().trim().split("\n").pop());
    T.note("validate", v);
    const about = JSON.stringify(v[0]);
    ok(!about.includes(ns?.id ?? "?") && !about.includes(res?.id ?? "?"), `${tag} · …and s3Dgraphy finds nothing wrong with them`, v[0]);
    await D("select", ns.id); await page.waitForTimeout(500); await shot("desk-3-derived-set");
  },
  async import(T) {
    const { page, tag, shot, W } = T;
    const x = path.join(ROOT, `${tag}-sources.xlsx`); fs.copyFileSync(path.join(FE, "testdata/dev29-em-sourcelist-lite.xlsx"), x);
    await page.evaluate((p) => window.__EM_PT83__.importFile(p), x);
    await page.waitForFunction(() => !window.__EM_PT83__.importState().busy, null, { timeout: 60000 }); await page.waitForTimeout(400);
    const s = await page.evaluate(() => { const i = window.__EM_PT83__.importState(); return { m: i.mapping?.path?.split("/").pop(), note: i.note, cov: i.plan?.coverage, hr: i.plan?.header_row, rows: i.plan?.rows, err: i.plan?.errors, text: document.querySelector('#mapping-import [data-mi="info"]')?.innerText }; });
    ok(s.cov?.covered?.length > 0 && s.cov.total > 0 && s.hr > 1, `${tag} · the EM source list: ${s.cov?.covered?.length} of ${s.cov?.total} columns, header on row ${s.hr} (${s.m})`, s);
    ok(W(/header is on row/, /intestazione è alla riga/).test(s.text ?? ""), `${tag} · …and the window says it: «${(s.text ?? "").replace(/\s+/g, " ").slice(0, 160)}»`, s.text);
    await shot("import-counts");
  },
  async people(T) {
    const { page, tag, D, shot, W, g, E } = T;
    const who = async (u) => { await D("select", u); await page.waitForSelector(".insp-stamps .insp-stamp-who", { timeout: 15000 }); await page.waitForTimeout(250);
      return page.locator(".insp-stamps .insp-stamp-who").first().evaluate((a) => ({ text: a.textContent, title: a.title, href: a.href })); };
    for (const kind of ["r200", "r404", "r403"]) {
      const room = `${kind}-${E.lang}`;
      await page.evaluate(([u, r]) => window.__EM_DRAG__.joinRoom(u, r, "tok-pt140"), [APP, room]);
      await page.waitForFunction(() => { const r = window.__EM_DRAG__?.pt136?.room(); return r && r.connected && JSON.parse(window.__EM_DRAG__.graphJson()).nodes.some((n) => n.id === "US4"); }, null, { timeout: 30000 });
      await page.waitForTimeout(900);
      const a = await who("US1"), b = await who("US2"), c = await who("US3"), d = await who("US4");
      const mine = asked.filter((x) => x.room === room);
      const log = (await D("logTail", 80)).join("\n");
      if (kind === "r200") {
        ok(a.text === "Anna Prima" && a.href.endsWith(ANNA), `${tag} · room: «${a.text}», the iD in the link`, a);
        ok(b.text === "◌ Bruno Secondo" && W(/verified by nobody/, /non verificato da nessuno/).test(b.title), `${tag} · …not verified: «${b.text}», said in the tooltip`, b);
        ok(c.text === "Carla Terza" && W(/No longer in this room/, /non è più in questa stanza/).test(c.title), `${tag} · …no longer a member: said in the tooltip`, c);
        ok(d.text === DARIO, `${tag} · …no name in the answer: the iD`, d);
        ok((log.match(W(/could not be read: only/g, /non si sono potuti leggere/g)) ?? []).length === 1, `${tag} · …stamps_unread: one line in the Log`, log.slice(-600));
        await who("US2"); await page.locator(".insp-stamps").first().scrollIntoViewIfNeeded(); await shot("people-1-names");
        ok(!/Anna Prima|Bruno Secondo|Carla Terza/.test(JSON.stringify(await g())), `${tag} · …and no name is written in the graph`);
      } else ok(a.text === ANNA && b.text === BRUNO, `${tag} · ${kind.slice(1)}: the iDs, as today, nothing said`, { a, b });
      ok(mine.length === 1 && mine[0].auth === "Bearer tok-pt140" && !/tok/.test(mine[0].url), `${tag} · ${kind.slice(1)}: one reading in all, the token in the header`, mine);
      if (kind !== "r200") ok(!/\/people/.test(log), `${tag} · ${kind.slice(1)}: silence in the Log`, log.slice(-400));
    }
  },
};

/** the room of the fake node: the page's sockets are routed before it loads */
const frame = (type, payload) => JSON.stringify({ v: 2, type, source: "em-server", payload });
const routeRooms = (ctx) => ctx.routeWebSocket(/\/v1\/rooms\/[^/]+\/ws/, (ws) => {
  const room = decodeURIComponent(/\/v1\/rooms\/([^/]+)\/ws/.exec(ws.url())[1]);
  const host = { tool: "stratigraph-server", file: room, room, connection_id: "c1", author: "0000-0000-0000-0036", role: "editor", can_write: true, gc_watermark: null, room_fault: null };
  const d = roomDoc();
  ws.onMessage(() => {});
  ws.send(frame("host_info", host)); ws.send(frame("snapshot", { doc: { header: { format: "em.json", version: "1.1" }, graphs: { [d.graph.graph_id]: d.graph } }, host }));
});

async function section(browser, E, name) {
  const tag = `${E.name} · ${name}`;
  const ctx = await browser.newContext({ ...E.ctx });
  if (name === "people") await routeRooms(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(String(e))) errors.push(String(e).slice(0, 300)); });
  const D = (fn, ...a) => page.evaluate(([f, args]) => window.__EM_DRAG__[f](...args), [fn, a]);
  const T = { E, page, tag, D, W: (en, it) => (E.lang === "it" ? it : en), g: async () => gOf(JSON.parse(await D("docJson"))),
    shot: (n) => page.screenshot({ path: path.join(SHOTS, `${E.name}-${n}.png`) }),
    note: (k, v) => { if (process.env.PT140_NOTES) console.log(`    ${tag} ${k}: ${JSON.stringify(v).slice(0, 1500)}`); },
    open: async (d) => { await page.evaluate(([x, p]) => window.__EM_DRAG__.openAt(x, p), [d, path.join(ROOT, `${E.lang}-${name}.em.json`)]); await page.waitForTimeout(800); },
    epoch: async (id) => { const s = page.locator(".scn-seg [data-epoch-pick]").first();
      if (await s.count()) { if (await s.inputValue() !== id) await s.selectOption(id); } else await page.locator(`.scn-seg button[data-epoch="${id}"]`).first().click();
      await page.waitForTimeout(500); } };
  try {
    await page.addInitScript(([lang, node]) => { if (sessionStorage.getItem("pt140")) return; localStorage.clear(); sessionStorage.setItem("pt140", "1"); localStorage.setItem("emstudio.locale", lang);
      if (node) localStorage.setItem("emstudio.settings", JSON.stringify({ sync: { hubUrl: node } })); }, [E.lang, name === "people" ? APP : null]);
    await page.goto(`${APP}/?bridge=${encodeURIComponent(B)}`);
    await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
    await PARTS[name](T);
    const all = await page.evaluate(() => document.body.innerText);
    ok(!/\b(inst|gcp|person|alt|vw|mi)\.[a-z][A-Za-z]+\b(?!\()/.test(all.replace(/\S+\.(json|glb|xlsx)/g, "")), `${tag} · no raw key on the page`);
    ok(!errors.length, `${tag} · no page error`, errors);
  } catch (e) { ok(false, `${tag} · went to its end`, String(e?.stack ?? e).slice(0, 700)); await T.shot(`dbg-${name}`).catch(() => {}); }
  finally { await ctx.close(); }
}
try {
  try {
    const got = JSON.parse(execFileSync(PY, ["-c", `
import json, pathlib, sys
from tests.test_cap1_i_capisaldi import _project, _write
from s3dgraphy import api
root = pathlib.Path(sys.argv[1]) / "psx"; root.mkdir()
graph, out, cp = _write(_project(root))
print(json.dumps(api.graph_to_emjson(graph)))`, ROOT], { env: ENV, cwd: S3D, maxBuffer: 1 << 26 }).toString().trim().split("\n").pop());
    psxDoc = got.graph ? got : { header: { format: "em.json", version: "1.0" }, graph: gOf(got) };
    fs.writeFileSync(path.join(ROOT, "psx.em.json"), JSON.stringify(psxDoc));
  } catch (e) { ok(false, "the Metashape project is imported by s3Dgraphy", String(e).slice(0, 600)); }
  let up = false;
  for (let i = 0; i < 240 && !up; i++) { try { up = (await fetch(`${B}/health`)).ok; } catch { await sleep(250); } }
  ok(up, "the check's bridge answers", bridgeErr.slice(-400));
  const names = Object.keys(PARTS).filter((x) => !PART || PART.includes(x));
  await Promise.all(engines.map(async (E) => {
    const browser = E.engine === "webkit" ? await pw.webkit.launch()
      : await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
    const todo = [...names];
    try { await Promise.all([0, 1, 2].map(async () => { for (let n = todo.shift(); n; n = todo.shift()) await section(browser, E, n); })); } finally { await browser.close(); }
  }));
} finally { server.close(); bridge.kill(); fs.rmSync(ROOT, { recursive: true, force: true }); }
console.log(`check-pt140-page: ${checks} checks, ${failures.length} FAILED`);
process.exit(failures.length ? 1 : 0);
