// MICRO-PT126 · «Annota superficie»: the right preview, the edit mode, separate
// and join — in the built page (dist/index.html), WITHOUT a bridge (every
// request to :8765 refused) and without a room, on a GENERATED facing (a wall
// 4 × 3 m, relief of a few cm, mortar joints 3 cm deep, a 2 cm mesh, 60 000
// triangles, glTF) served as a mesh AND as a tileset (four leaves under a root),
// in English and in Italian:
//   · the contour clicked with the mouse on the model; the pointer moved round
//     the last point in every direction, with 1 to 4 points: the next side
//     drawn full, the closing side barely (from the third point), the pointer
//     ON the model, no preview longer than 1.6 × its chord; the time of a move;
//   · closed: the bar offers «Edit»; selecting is only selecting (no handle),
//     deselected and selected again still none; Tab enters the edit mode (the
//     bar says it), a point dragged with the mouse cuts again, Shift + click
//     chooses two, X takes them away; Esc leaves; a double click enters;
//   · «Triangles»: the box (B) chooses the left half, P separates it — the two
//     cover the areal before (area, triangles), ONE undo gives it back; ⌘J
//     joins them again (the area back, nothing covered twice); the shape's
//     contours read off its triangles, «derived» said; saved, opened again: the
//     same; the keys of the Space untouched (Tab, P, L, ⌘J new);
//   · screenshots before / after in .claude/wip/reports/pt126/.
//
//   npm run build && node scripts/check-surface-edit-page.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt126");
fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; console.log(`  ✓ ${what}`); };
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice(7) ?? null;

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

function fixture(kind) {
  const url = kind === "tiles" ? `http://127.0.0.1:${PORT}/tiles/tileset.json` : `http://127.0.0.1:${PORT}/wall.glb`;
  const nodes = [
    { id: "EP-now", node_type: "EpochNode", name: "Current state", description: "", data: { start_time: 1950, end_time: 2026 } },
    { id: "DOC", node_type: "document", name: "D.01 · survey of the facing", description: "" },
    { id: "RM", node_type: "representation_model", name: "RM · facing", description: "", data: {} },
    { id: "MODEL", node_type: "resource", name: kind === "tiles" ? "facing (tileset)" : "facing.glb", description: "",
      data: { url, checksum: `sha256:${(kind === "tiles" ? "b" : "a").repeat(64)}`, residency: "resident", ...(kind === "tiles" ? { packaging: "directory" } : {}), media_type: kind === "tiles" ? "application/json" : "model/gltf-binary", resource_type: "3d_model", ...(kind === "tiles" ? { dtc_kind: "tileset" } : {}) } },
    { id: "US1", node_type: "US", name: "US1", description: "a unit" },
  ];
  const edges = [
    { id: "e1", source: "DOC", target: "RM", edge_type: "has_representation_model" },
    { id: "e2", source: "RM", target: "MODEL", edge_type: "has_linked_resource" },
    { id: "e3", source: "RM", target: "EP-now", edge_type: "has_first_epoch" },
    { id: "e4", source: "US1", target: "EP-now", edge_type: "has_first_epoch" },
  ];
  return { schema_version: 3, graph: { id: `pt126-${kind}`, name: `PT126 · ${kind}`, nodes, edges } };
}

const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const runs = [{ kind: "mesh", lang: "en", theme: "light" }, { kind: "tiles", lang: "it", theme: "dark" }].filter((r) => !ONLY || r.kind === ONLY);
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const plen = (p) => { let l = 0; for (let i = 1; i < p.length; i++) l += dist3(p[i], p[i - 1]); return l; };
const S = (x, y) => [x, y, zAt(x, y)];
for (const R of runs) {
  const tag = `${R.kind}/${R.lang}`;
  console.log(`· ${tag}`);
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  await page.route(/:(8765)\//, (r) => r.abort());
  await page.addInitScript(([lang, theme]) => { localStorage.clear(); localStorage.setItem("emstudio.locale", lang); localStorage.setItem("emstudio.theme", theme); }, [R.lang, R.theme]);
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
  await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt126/PT126.em.json"), fixture(R.kind));
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__EM_DRAG__.openSpace());
  await page.waitForTimeout(4000);
  const D = (fn, ...a) => page.evaluate(([f, args]) => window.__EM_DRAG__[f](...args), [fn, a]);
  const st = () => D("pt126");
  ok(!!(await st()), `${tag} · the Space is open`);
  // the front view (numpad 1), framed on everything
  const canvas = page.locator(".scn-host canvas").first();
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.press("Numpad1");
  await page.keyboard.press("Home");
  await page.waitForTimeout(R.kind === "tiles" ? 6000 : 2500);
  await page.screenshot({ path: path.join(SHOTS, `${R.kind}-${R.lang}-0-space.png`) });
  const P = async (p) => D("pt126Project", p);
  const hitAt = async (x, y) => page.evaluate(([x, y]) => document.querySelector(".scn-host")?.__spaceHit?.(x, y) ?? null, [x, y]);
  const c0 = await P(S(2, 1.5));
  const h0 = c0 ? await hitAt(c0.x, c0.y) : null;
  ok(h0 && h0.kind === "rm" && Math.abs(h0.point[2] - zAt(2, 1.5)) < 0.03, `${tag} · the facing is drawn where the data says (hit z ${h0?.point?.[2]?.toFixed(3)}, expected ${zAt(2, 1.5).toFixed(3)})`);
  // ── 1 · the preview ──
  ok(await D("pt126Tool", "surface"), `${tag} · «Annotate surface» armed`);
  const contour = [S(1, 1), S(2.5, 1.1), S(2.9, 2.0), S(1.4, 2.3)];
  let worst = 0, probes = 0, offModel = 0, closingSeen = 0, closingGhost = true;
  for (let np = 1; np <= 4; np++) {
    const q = await P(contour[np - 1]);
    await page.mouse.move(q.x, q.y);
    await page.mouse.click(q.x, q.y);
    await page.waitForTimeout(R.kind === "tiles" ? 600 : 250);
    const s1 = await st();
    ok(s1.points.length === np, `${tag} · point ${np} clicked on the model`);
    if (np === 2) await page.screenshot({ path: path.join(SHOTS, `${R.kind}-${R.lang}-1-preview-two-points.png`) });
    const last = s1.points[np - 1];
    for (let a = 0; a < 360; a += 30) for (const r of [0.08, 0.35, 0.8]) {
      const x = last[0] + r * Math.cos(a * Math.PI / 180), y = last[1] + r * Math.sin(a * Math.PI / 180);
      if (x < 0.15 || y < 0.15 || x > 3.85 || y > 2.85) continue;
      const sp = await P([x, y, zAt(x, y)]);
      await page.mouse.move(sp.x, sp.y);
      await page.waitForTimeout(30);
      const s = await st();
      if (!s.hover || !s.elastic) continue;
      probes++;
      if (Math.abs(s.hover[2] - zAt(s.hover[0], s.hover[1])) > 0.025) offModel++;
      const ch = dist3(s.elastic[0], s.elastic[s.elastic.length - 1]);
      const rr = plen(s.elastic) / Math.max(ch, 1e-6);
      if (rr > 1.6) console.log("    WORST", JSON.stringify({ np, a, r, ch: ch.toFixed(3), len: plen(s.elastic).toFixed(3), from: s.elastic[0].map((v) => v.toFixed(3)), to: s.elastic[s.elastic.length - 1].map((v) => v.toFixed(3)), n: s.elastic.length, zs: s.elastic.map((p) => p[2].toFixed(3)).join(" ") }));
      worst = Math.max(worst, rr);
      if (s.closing) { closingSeen++; closingGhost = closingGhost && s.closingGhost; const c2 = dist3(s.closing[0], s.closing[s.closing.length - 1]); worst = Math.max(worst, plen(s.closing) / Math.max(c2, 1e-6)); }
      if (np === 1) ok(!s.closing, `${tag} · one point: no closing side`), np === 1 && (a = 999);
    }
    if (np === 3) {
      const sp = await P(S(2.2, 2.6));
      await page.mouse.move(sp.x, sp.y);
      await page.waitForTimeout(80);
      await page.screenshot({ path: path.join(SHOTS, `${R.kind}-${R.lang}-2-preview-next-and-closing.png`) });
    }
  }
  const ms = (await st()).moveMs;
  const avg = ms.reduce((a, b) => a + b, 0) / Math.max(1, ms.length);
  ok(probes > 30 && offModel === 0, `${tag} · the pointer on the model in all ${probes} probes`);
  ok(worst <= 1.6, `${tag} · no preview longer than 1.6 × its chord (worst ${worst.toFixed(3)})`);
  ok(closingSeen > 0 && closingGhost, `${tag} · the closing side drawn apart, barely (ghost), from the third point`);
  ok(avg < 30, `${tag} · a move of the pointer: ${avg.toFixed(1)} ms on average (${ms.length} moves, max ${Math.max(...ms).toFixed(1)} ms)`);
  console.log(`    preview: ${probes} pointers, worst ${worst.toFixed(3)} × the chord; a move ${avg.toFixed(1)} ms (max ${Math.max(...ms).toFixed(1)})`);
  // close with Enter
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__EM_DRAG__.pt126().sketches.length === 1, null, { timeout: R.kind === "tiles" ? 60000 : 20000 });
  await page.waitForTimeout(600);
  let s = await st();
  const made = s.sketches[0];
  ok(made && made.area > 1 && made.triangles > 100, `${tag} · closed: an areal of ${made.area.toFixed(3)} m², ${made.triangles} triangles`);
  ok(s.justMade === made.id && (await page.locator("[data-act=surf-edit-made]").count()) === 1, `${tag} · the bar offers «${await page.locator("[data-act=surf-edit-made]").innerText()}»`);
  ok(s.handles.length === 0, `${tag} · no handle while the tool is armed`);
  await page.screenshot({ path: path.join(SHOTS, `${R.kind}-${R.lang}-3-closed-bar-offers-edit.png`) });
  // ── 2 · selecting is only selecting ──
  await D("pt126Tool", "select");
  await D("pt126Select", [made.id]);
  await page.waitForTimeout(200);
  ok((await st()).handles.length === 0, `${tag} · selected: no handle`);
  await D("pt126Select", []);
  await D("pt126Select", [made.id]);
  await page.waitForTimeout(200);
  ok((await st()).handles.length === 0, `${tag} · deselected and selected again: still none`);
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.keyboard.press("Tab");
  await page.waitForTimeout(250);
  s = await st();
  ok(s.edit?.sketch === made.id && s.edit.part === "points" && s.handles.length >= 8, `${tag} · Tab: the edit mode, ${s.handles.length} handles`);
  ok(/Tab/.test(s.bar ?? "") && (s.bar ?? "").includes(made.name), `${tag} · the bar says it: «${(s.bar ?? "").split("\n")[0]}»`);
  await page.screenshot({ path: path.join(SHOTS, `${R.kind}-${R.lang}-4-edit-mode.png`) });
  // MICRO-PT128 p.2 · the bar as the Space's other bars: the theme's buttons, groups
  // in order, nothing stuck to the text, at 1440 and at 1180 px, and under a finger
  const SHOTS128 = path.join(FE, "../.claude/wip/reports/pt128");
  fs.mkdirSync(SHOTS128, { recursive: true });
  const barGeom = () => page.evaluate(() => {
    const bar = document.querySelector(".scn-wallbar[data-tool=edit]:not(.hidden)");
    if (!bar) return null;
    const r = (e) => { const q = e.getBoundingClientRect(); return { x: q.x, y: q.y, w: q.width, h: q.height, r: q.right, b: q.bottom }; };
    const view = r(bar.closest(".scn-host") ?? bar.parentElement);
    const btns = [...bar.querySelectorAll("button")].map((b) => ({ act: b.dataset.act, ...r(b), cls: b.className, bg: getComputedStyle(b).backgroundColor,
      border: getComputedStyle(b).borderTopColor, radius: Math.max(parseFloat(getComputedStyle(b).borderTopLeftRadius), parseFloat(getComputedStyle(b).borderTopRightRadius)), appearance: getComputedStyle(b).appearance }));
    const texts = [...bar.querySelectorAll("b, .eb-count")].map(r);
    return { bar: r(bar), view, btns, texts, order: btns.map((b) => b.act), barBg: getComputedStyle(bar).backgroundColor };
  });
  const overlap = (a, b) => a.x < b.r - 1.5 && b.x < a.r - 1.5 && a.y < b.b - 1.5 && b.y < a.b - 1.5; // the segmented pair shares its 1 px border
  const checkBar = async (what, minH) => {
    const g = await barGeom();
    ok(!!g && g.btns.length >= 6, `${tag} · ${what} · the edit bar is there with its buttons (${g?.btns.length})`);
    ok(g.btns.every((b) => /eb-btn/.test(b.cls) && !b.cls.split(" ").includes("btn") && b.appearance === "none" && b.radius > 0), `${tag} · ${what} · every button styled by the theme (eb-btn, no raw browser button)`);
    ok(g.btns.every((b) => b.x >= g.bar.x - 0.5 && b.r <= g.bar.r + 0.5 && b.y >= g.bar.y - 0.5 && b.b <= g.bar.b + 0.5), `${tag} · ${what} · every button inside the bar`);
    ok(g.bar.x >= g.view.x && g.bar.r <= g.view.r + 0.5 && g.bar.b <= g.view.b + 0.5, `${tag} · ${what} · the bar inside the view (${Math.round(g.bar.w)} of ${Math.round(g.view.w)} px)`);
    let stuck = 0;
    for (let i = 0; i < g.btns.length; i++) { for (const t of g.texts) if (overlap(g.btns[i], t)) stuck++; for (let j = i + 1; j < g.btns.length; j++) if (overlap(g.btns[i], g.btns[j])) stuck++; }
    ok(stuck === 0, `${tag} · ${what} · no button over the text nor over another (${stuck})`);
    const ix = (a) => g.order.indexOf(a);
    ok(ix("edit-points") < ix("edit-box") && ix("edit-box") < ix("edit-all") && ix("edit-all") < ix("edit-exit") && g.order[g.order.length - 1] === "edit-exit", `${tag} · ${what} · the order: parts, gestures, the way out last (${g.order.join(" ")})`);
    const exit = g.btns.find((b) => b.act === "edit-exit");
    ok(g.btns.every((b) => b === exit || b.b <= exit.y + 0.5 || b.r <= exit.x + 0.5) && /primary/.test(exit.cls), `${tag} · ${what} · «${await page.locator("[data-act=edit-exit]").innerText()}» on its own line, at the end, the primary one`);
    ok(g.btns.every((b) => b.h >= minH - 0.5), `${tag} · ${what} · every button at least ${minH} px high (${Math.min(...g.btns.map((b) => b.h))})`);
    return g;
  };
  const g1440 = await checkBar("1440 px", 30);
  await page.locator(".scn-wallbar[data-tool=edit]").screenshot({ path: path.join(SHOTS128, `editbar-${R.lang}-${R.theme}-1440.png`) });
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.waitForTimeout(600);
  await checkBar("1180 px", 30);
  await page.screenshot({ path: path.join(SHOTS128, `editbar-${R.lang}-${R.theme}-1180.png`) });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await cdp.send("Emulation.setEmitTouchEventsForMouse", { enabled: false });
  await page.waitForTimeout(300);
  const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  if (coarse) {
    await checkBar("1180 px, a finger (pointer: coarse)", 40);
    await page.locator(".scn-wallbar[data-tool=edit]").screenshot({ path: path.join(SHOTS128, `editbar-${R.lang}-${R.theme}-1180-finger.png`) });
  } else ok(false, `${tag} · the touch emulation gives pointer: coarse`);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(600);
  ok(g1440.barBg !== "rgba(0, 0, 0, 0)", `${tag} · the bar has the overlay's background (${g1440.barBg})`);
  // a point dragged with the mouse
  const hp = await page.evaluate(() => [...document.querySelectorAll(".scn-handle.k-face")].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
  const to = await P(S(0.7, 0.8));
  await page.mouse.move(hp[0].x, hp[0].y);
  await page.mouse.down();
  await page.mouse.move((hp[0].x + to.x) / 2, (hp[0].y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.waitForTimeout(100);
  await page.mouse.up();
  await page.waitForFunction((a) => Math.abs(window.__EM_DRAG__.pt126().sketches[0].area - a) > 0.01, made.area, { timeout: 30000 });
  s = await st();
  ok(s.sketches[0].area > made.area, `${tag} · a point dragged to the corner: cut again, ${s.sketches[0].area.toFixed(3)} m²`);
  // Shift + click chooses two, X takes them away
  const nBefore = s.sketches[0].contour;
  await page.waitForTimeout(300);
  const hp2 = await page.evaluate(() => [...document.querySelectorAll(".scn-handle.k-face")].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
  if (nBefore >= 5) {
    await page.mouse.click(hp2[1].x, hp2[1].y);
    await page.keyboard.down("Shift");
    await page.mouse.click(hp2[2].x, hp2[2].y);
    await page.keyboard.up("Shift");
    ok((await st()).pointSel.length === 2, `${tag} · Shift + click: two points chosen`);
    await page.keyboard.press("x");
    await page.waitForFunction((n) => window.__EM_DRAG__.pt126().sketches[0].contour === n - 2, nBefore, { timeout: 30000 });
    ok(true, `${tag} · X took the two away (${nBefore} → ${nBefore - 2} points), cut again`);
  } else {
    // a fifth point first, with the «+» of a side
    const mid = await page.evaluate(() => { const e = document.querySelector(".scn-handle.k-mid"); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await page.mouse.click(mid.x, mid.y);
    await page.waitForFunction((n) => window.__EM_DRAG__.pt126().sketches[0].contour === n + 1, nBefore, { timeout: 30000 });
    ok(true, `${tag} · «+» inserted a point (${nBefore} → ${nBefore + 1})`);
    await page.waitForTimeout(300);
    const hp3 = await page.evaluate(() => [...document.querySelectorAll(".scn-handle.k-face")].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
    await page.mouse.click(hp3[1].x, hp3[1].y);
    await page.keyboard.down("Shift");
    await page.mouse.click(hp3[2].x, hp3[2].y);
    await page.keyboard.up("Shift");
    ok((await st()).pointSel.length === 2, `${tag} · Shift + click: two points chosen`);
    await page.keyboard.press("x");
    await page.waitForFunction((n) => window.__EM_DRAG__.pt126().sketches[0].contour === n - 1, nBefore, { timeout: 30000 });
    ok(true, `${tag} · X took the two away (${nBefore + 1} → ${nBefore - 1} points), cut again`);
  }
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  ok((await st()).edit === null && (await st()).handles.length === 0, `${tag} · Esc: out of the edit mode, no handle`);
  // a double click on the areal enters it
  const cc = await P(S(2, 1.6));
  await page.mouse.dblclick(cc.x, cc.y);
  await page.waitForTimeout(400);
  ok((await st()).edit?.sketch === made.id, `${tag} · a double click on the areal: the edit mode`);
  // ── 3 · separate and join ──
  const A0 = (await st()).sketches[0];
  await page.locator("[data-act=edit-faces]").click();
  ok((await st()).edit.part === "faces" && (await st()).handles.length === 0, `${tag} · «${await page.locator("[data-act=edit-faces]").innerText()}»: the triangles, no point handle`);
  const ca = await P(S(1.8, 0.5)), cb = await P(S(0.3, 2.9));
  await page.mouse.move((ca.x + cb.x) / 2, (ca.y + cb.y) / 2);
  await page.keyboard.press("b");
  await page.mouse.move(Math.min(ca.x, cb.x) - 40, Math.min(ca.y, cb.y) - 40);
  await page.mouse.down();
  await page.mouse.move(Math.max(ca.x, cb.x), Math.max(ca.y, cb.y), { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  s = await st();
  ok(s.faceSel > 10 && s.faceSel < A0.triangles, `${tag} · the box (B): ${s.faceSel} of ${A0.triangles} triangles chosen`);
  await page.screenshot({ path: path.join(SHOTS, `${R.kind}-${R.lang}-5-triangles-chosen.png`) });
  await page.keyboard.press("p");
  await page.waitForTimeout(450);
  await page.waitForFunction(() => window.__EM_DRAG__.pt126().sketches.length === 2, null, { timeout: 10000 });
  s = await st();
  const [a1, b1] = s.sketches;
  ok(Math.abs(a1.meshArea + b1.meshArea - A0.meshArea) < 1e-6 * A0.meshArea && a1.triangles + b1.triangles === A0.triangles,
    `${tag} · P: two shapes, ${a1.meshArea.toFixed(4)} + ${b1.meshArea.toFixed(4)} = ${A0.meshArea.toFixed(4)} m² of triangles, ${a1.triangles} + ${b1.triangles} = ${A0.triangles} triangles (no hole, no overlap)`);
  ok(a1.derived === "separate" && b1.derived === "separate" && !b1.note, `${tag} · both say they were separated; the new part free, no annotation of its own yet`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, `${R.kind}-${R.lang}-6-separated.png`) });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__EM_DRAG__.undo());
  await page.waitForTimeout(400);
  s = await st();
  ok(s.sketches.length === 1 && Math.abs(s.sketches[0].meshArea - A0.meshArea) < 1e-9 && !s.sketches[0].derived, `${tag} · ONE undo: the areal as it was`);
  await page.evaluate(() => window.__EM_DRAG__.redo());
  await page.waitForTimeout(400);
  s = await st();
  ok(s.sketches.length === 2, `${tag} · redo: the two again`);
  // join with ⌘J (Ctrl+J)
  await D("pt126Select", s.sketches.map((x) => x.id));
  await page.waitForTimeout(150);
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+j" : "Control+j");
  await page.waitForFunction(() => window.__EM_DRAG__.pt126().sketches.length === 1, null, { timeout: 10000 });
  s = await st();
  ok(Math.abs(s.sketches[0].meshArea - A0.meshArea) < 1e-4 * A0.meshArea && s.sketches[0].triangles >= A0.triangles && s.sketches[0].triangles <= A0.triangles * 1.01 && s.sketches[0].derived === "join",
    `${tag} · ⌘J: one areal again, ${s.sketches[0].meshArea.toFixed(4)} m² and ${s.sketches[0].triangles} triangles (was ${A0.meshArea.toFixed(4)}, ${A0.triangles}), its contour read off the triangles (${s.sketches[0].contour} points)`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, `${R.kind}-${R.lang}-7-joined.png`) });
  await page.evaluate(() => window.__EM_DRAG__.undo());
  await page.waitForTimeout(400);
  s = await st();
  ok(s.sketches.length === 2 && s.sketches.every((x) => x.derived === "separate"), `${tag} · ONE undo of ⌘J: the two areals back`);
  await page.evaluate(() => window.__EM_DRAG__.redo());
  await page.waitForTimeout(400);
  s = await st();
  ok(s.sketches.length === 1 && s.sketches[0].derived === "join", `${tag} · redo: one areal again`);
  // saved and opened again
  await page.waitForTimeout(400);
  const saved = JSON.parse(await page.evaluate(() => window.__EM_DRAG__.docJson()));
  const ls = (saved.layout ?? Object.values(saved.graphs ?? {})[0]?.layout ?? {}).sketches ?? saved.layout?.sketches;
  ok(Array.isArray(ls) && ls.length === 1 && ls[0].surface?.derived === "join", `${tag} · saved: the areal in the layout, «derived» kept`);
  await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt126/PT126-again.em.json"), saved);
  await page.waitForTimeout(1500);
  s = await st();
  ok(s.sketches.length === 1 && Math.abs(s.sketches[0].meshArea - A0.meshArea) < 1e-4 * A0.meshArea && s.sketches[0].derived === "join", `${tag} · opened again: the same areal`);
  ok(errors.length === 0, `${tag} · no page error${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  fs.writeFileSync(path.join(SHOTS, `${R.kind}-${R.lang}-saved.em.json`), JSON.stringify(saved));
  await page.context().close();
}
await browser.close();
server.close();
console.log(`check-surface-edit-page: ${checks} checks passed`);
