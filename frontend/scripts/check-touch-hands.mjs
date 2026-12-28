// MICRO-PT112 (E.D., 23 Dec 2026, iPad, Safari, the Basilica open: «non so
// come fare pan con le gesture») · THE FINGERS ON THE CANVAS.
//
//   node scripts/check-touch-hands.mjs
//   (PLAYWRIGHT_CORE / CHR as check-apertura; BASILICA=<em.json> adds the real
//    case — read only, never copied; SHOTS=<dir> keeps pictures; the port 8765
//    is refused to the page)
//
//   1 · the PURE half (touch-hands.ts): the press classified, the pinch step
//       (the point between the fingers stays between them), the double tap,
//       the fingertip's probe, the hint once;
//   2 · the PAGE, the production build (community): Chromium as an iPad
//       1180×820 with REAL touches (CDP Input.dispatchTouchEvent: the
//       browser makes the pointer events, several fingers at once), and
//       WebKit as an iPad Pro 11, 1180×820 and 820×1180 (Playwright's WebKit
//       has no multi-touch input: the fingers are PointerEvents of type
//       «touch» handed to the canvas, the same handlers): every row of the
//       table, a finger leaving the canvas, a third finger, a touch the
//       system cancels, the Pencil and the mouse as before, the minimap,
//       the shortcuts' column; the Graph view and a group's soloing too;
//   3 · the REAL case (BASILICA): the frames of a pan and of a pinch.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import { part } from "./esito.mjs";

const FE = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; console.log(`  ✓ ${what}`); };
const eq = (a, b, what) => { assert.deepEqual(a, b, what); checks++; console.log(`  ✓ ${what}`); };
const near = (a, b, tol, what) => { assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`); checks++; console.log(`  ✓ ${what} (${a.toFixed?.(1) ?? a} ≈ ${b.toFixed?.(1) ?? b})`); };

// ── 1 · the pure half ───────────────────────────────────────────────────────
const tmp = mkdtempSync(join(tmpdir(), "touch-hands-"));
const bundle = async (entry) => {
  const out = join(tmp, entry.replace(/\W/g, "_") + ".mjs");
  await esbuild.build({ entryPoints: [join(FE, "src", entry)], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "silent" });
  return import(pathToFileURL(out).href);
};
const T = await bundle("touch-hands.ts");
const KM = await bundle("keymap.ts");
console.log("1 · the pure half");
eq([T.classifyPress({ smallTarget: false, onNode: false, nodeSelected: false }),
    T.classifyPress({ smallTarget: false, onNode: true, nodeSelected: false }),
    T.classifyPress({ smallTarget: false, onNode: true, nodeSelected: true }),
    T.classifyPress({ smallTarget: true, onNode: false, nodeSelected: false })],
   ["pan", "pan", "native", "native"],
   "a finger: the empty and a node not selected pan; a node selected and a small target are the canvas's");
{
  const st = T.pinchStep([{ x: 100, y: 100 }, { x: 200, y: 100 }], [{ x: 80, y: 120 }, { x: 240, y: 120 }]);
  eq([st.dx, st.dy, st.factor, st.cx, st.cy], [10, 20, 1.6 > 1.5 ? 1.5 : 1.6, 160, 120], "the pinch step: the midpoint's slide, the ratio (clamped at ×1.5 a step), around the new midpoint");
  const cam = { x: 0, y: 0, scale: 1 };
  const prev = [{ x: 300, y: 200 }, { x: 400, y: 200 }], now = [{ x: 280, y: 210 }, { x: 440, y: 210 }];
  const wMid = { x: (350 - cam.x) / cam.scale, y: (200 - cam.y) / cam.scale };   // the world point between the fingers
  const c2 = T.applyStep(cam, T.pinchStep(prev, now));
  near(wMid.x * c2.scale + c2.x, 360, 1e-9, "…the world point that was between the fingers is between them after (x)");
  near(wMid.y * c2.scale + c2.y, 210, 1e-9, "…(y)");
  const c3 = T.applyStep({ x: 5, y: 7, scale: 0.02 }, { dx: 0, dy: 0, factor: 0.5, cx: 0, cy: 0 });
  eq(c3.scale, 0.02, "the zoom stops at the viewport's floor (0.02), as the wheel's");
}
{
  const tc = new T.TapCounter();
  eq([tc.tap(0, 10, 10), tc.tap(200, 14, 12), tc.tap(300, 14, 12), tc.tap(900, 14, 12), tc.tap(1000, 80, 12)],
     [false, true, false, false, false], "two taps close in time and place are a double tap; a slow or far one is not");
}
{
  const probe = T.fingerProbe();
  ok(probe.length === 25 && probe[0].x === 0 && probe[0].y === 0, "the fingertip's probe: the point, then three rings of 8");
  ok(Math.max(...probe.map((p) => Math.hypot(p.x, p.y))) <= T.FINGER_RADIUS_PX + 1, "…within 22 px (a 44 px fingertip)");
  const chip = { x: 100, y: 100, w: 14, h: 14 };
  const inChip = (x, y) => x >= chip.x && x <= chip.x + chip.w && y >= chip.y && y <= chip.y + chip.h;
  const o = T.nearestTarget(130, 107, inChip);
  ok(o && inChip(130 + o.x, 107 + o.y), "a 14 px chip taken by a finger 16 px to its right");
  eq(T.nearestTarget(160, 107, inChip), null, "…not from 46 px away");
}
{
  const mem = new Map();
  const ls = { getItem: (k) => mem.get(k) ?? null };
  eq(T.touchHintDue(ls), true, "the hint is due the first time");
  mem.set(T.TOUCH_HINT_KEY, "1");
  eq(T.touchHintDue(ls), false, "…and never again");
  eq(T.touchHintDue({ getItem: () => { throw new Error("private"); } }), false, "…a storage that refuses: no hint (never a nag)");
}
{
  const rows = KM.KEYMAP.filter((r) => r.touch);
  ok(rows.length >= 12, `the key map has the fingers' column (${rows.length} rows)`);
  const byId = Object.fromEntries(KM.KEYMAP.map((r) => [r.id, r]));
  eq([byId.pan.touch, byId.wheel.touch, byId.click.touch, byId.marquee.touch, byId.dblGroup.touch, byId.moveNode.touch, byId.s3orbit.touch, byId.s3pan.touch, byId.s3wheel.touch],
     ["@touch.pan", "@touch.pinch", "@touch.tap", "@touch.longDrag", "@touch.doubleTap", "@touch.dragSelected", "@touch.oneFinger", "@touch.twoFingers", "@touch.pinch"],
     "…the graph's rows and the Space's");
  eq(KM.touchText({ id: "x", keys: "a", scope: "app" }, (k) => k), "—", "…a row with no gesture says a dash");
}
{
  const I = await bundle("i18n.ts").catch(() => null);
  globalThis.document ??= { querySelectorAll: () => [], querySelector: () => null, documentElement: { setAttribute() {}, removeAttribute() {}, querySelectorAll: () => [], classList: { toggle() {}, add() {}, remove() {} }, style: {}, dataset: {} } };
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  if (I?.t && I.setLocale) {
    const keys = [...new Set(KM.KEYMAP.filter((r) => r.touch).map((r) => r.touch.slice(1)))].concat(["touch.hint", "shortcuts.colTouch", "keys.moveNode", "gesture.dragNode"]);
    for (const loc of ["en", "it"]) {
      I.setLocale(loc);
      const miss = keys.filter((k) => I.t(k) === k);
      eq(miss, [], `${loc}: every word of the fingers is written`);
    }
    I.setLocale("en");
  }
}

// ── 2 · the page ─────────────────────────────────────────────────────────────
const tries = [process.env.PLAYWRIGHT_CORE, "playwright-core",
  new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname];
let pw = null;
for (const t of tries) {
  if (!t) continue;
  try { const m = t.startsWith("/") ? await import(t) : require(t); pw = m.chromium ? m : m.default; break; } catch { /* next */ }
}
if (!pw) { part("playwright", "the page"); console.log(`check-touch-hands: ${checks} checks passed`); rmSync(tmp, { recursive: true, force: true }); process.exit(0); }

const out = process.env.BUILT ?? join(tmp, "build");
if (!process.env.BUILT) {
  console.log("2 · the page — vite build (community) →", out);
  const { build } = await import(pathToFileURL(require.resolve("vite", { paths: [FE] })).href);
  await build({ root: FE, configFile: join(FE, "vite.config.ts"), logLevel: "warn", build: { outDir: out, emptyOutDir: false } });
} else console.log("2 · the page — the build in", out);
const server = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]).replace(/^\/em\/studio\//, "/");
  if (p === "/") p = "/index.html";
  const f = join(out, p);
  if (!existsSync(f) || statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { "content-type": { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm" }[extname(f)] ?? "application/octet-stream" });
  r.end(readFileSync(f));
});
await new Promise((res) => server.listen(0, "127.0.0.1", res));
const URL_APP = `http://127.0.0.1:${server.address().port}/em/studio/`;
const CHR = process.env.CHR ?? `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const SHOTS = process.env.SHOTS ?? null;
const TEMPLU = join(FE, "testdata/TempluMare.em.json");
const SMALL = join(FE, "testdata/catena.em.json");

/**
 * The fingers. `real`: Chromium's CDP touches (the browser makes the pointer
 * events from them, all the fingers in one stream). Otherwise PointerEvents of
 * type «touch» dispatched to what is under the first press, as WebKit would
 * after its implicit capture.
 */
async function fingersOf(p, ctx, real) {
  if (real) {
    const cdp = await ctx.newCDPSession(p);
    const pts = new Map();
    const send = (type) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [...pts.entries()].map(([id, q]) => ({ x: q.x, y: q.y, id, radiusX: 6, radiusY: 6, force: 1 })) });
    return {
      real: true,
      down: async (id, x, y) => { pts.set(id, { x, y }); await send(pts.size === 1 ? "touchStart" : "touchStart"); },
      move: async (id, x, y) => { pts.set(id, { x, y }); await send("touchMove"); },
      settle: () => p.waitForTimeout(80),
      // CDP's touchEnd names the points that are lifted (measured: the others stay down)
      up: async (id) => {
        const q = pts.get(id);
        pts.delete(id);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: q ? [{ x: q.x, y: q.y, id }] : [] });
      },
      cancel: async () => { pts.clear(); await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] }); },
    };
  }
  await p.evaluate(() => {
    const w = window;
    w.__fg = { tgt: new Map(), pos: new Map() };
    const fire = (type, id, x, y, el) => el.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, pointerId: 100 + id, pointerType: "touch", isPrimary: w.__fg.tgt.size === (type === "pointerdown" ? 0 : 1),
      clientX: x, clientY: y, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" || type === "pointercancel" ? 0 : 1, width: 12, height: 12, pressure: 0.5 }));
    w.__fgDown = (id, x, y) => { const el = document.elementFromPoint(x, y); fire("pointerdown", id, x, y, el); w.__fg.tgt.set(id, el); w.__fg.pos.set(id, { x, y }); };
    w.__fgMove = (id, x, y) => { const el = w.__fg.tgt.get(id); if (el) { w.__fg.pos.set(id, { x, y }); fire("pointermove", id, x, y, el); } };
    w.__fgUp = (id, type = "pointerup") => { const el = w.__fg.tgt.get(id); const q = w.__fg.pos.get(id); if (el) { fire(type, id, q.x, q.y, el); w.__fg.tgt.delete(id); w.__fg.pos.delete(id); } };
  });
  return {
    real: false,
    down: (id, x, y) => p.evaluate(([i, a, b]) => window.__fgDown(i, a, b), [id, x, y]),
    move: (id, x, y) => p.evaluate(([i, a, b]) => window.__fgMove(i, a, b), [id, x, y]),
    up: (id) => p.evaluate((i) => window.__fgUp(i), id),
    cancel: (id = 0) => p.evaluate((i) => window.__fgUp(i, "pointercancel"), id),
  };
}

async function page(engine, kind, query = "") {
  const browser = await pw[engine].launch(engine === "chromium" && existsSync(CHR) ? { executablePath: CHR } : {});
  const dev = kind === "ipad" ? pw.devices["iPad Pro 11 landscape"] : kind === "ipad-portrait" ? pw.devices["iPad Pro 11"]
    : { viewport: { width: 1180, height: 820 }, hasTouch: true, deviceScaleFactor: 2 };
  const ctx = await browser.newContext({ ...dev });
  const p = await ctx.newPage();
  await p.route(/:8765\//, (r) => r.abort());
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  p.on("dialog", (d) => d.accept());
  await p.goto(URL_APP + query);
  await p.waitForFunction(() => !!window.__EM_DRAG__, null, { timeout: 60000 });
  return { browser, ctx, p, errors };
}
const H = (p, fn, arg) => p.evaluate(fn, arg);
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, `${name}.png`) }); };
const st = async (p) => { await p.waitForTimeout(50); return H(p, () => window.__EM_DRAG__.pt112()); };   // a frame: Chromium aligns pointer moves to it
const sel = (p) => H(p, () => window.__EM_DRAG__.selected());
const undoN = (p) => H(p, () => window.__EM_DRAG__.undoDepth());
const sceneBox = (p, id) => H(p, (i) => window.__EM_DRAG__.sceneOf(i), id);
const hitAt = (p, sx, sy) => H(p, ([a, b]) => window.__EM_DRAG__.hitAt(a, b), [sx, sy]);
const open = async (p, f, min = 5) => {
  await p.setInputFiles("#file-input", f);
  await p.waitForFunction((m) => !document.querySelector(".load-veil") && (window.__EM_SCENE__?.()?.nodes?.length ?? 0) >= m, min, { timeout: 90000 });
  await p.waitForTimeout(400);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** a free spot of the canvas (no node within 30 px), in page coordinates */
async function emptySpot(p) {
  return H(p, () => {
    const D = window.__EM_DRAG__;
    const r = D.pt112().rect;
    const isCanvas = (x, y) => { const el = document.elementFromPoint(r.left + x, r.top + y); return el?.tagName === "CANVAS" && !el.classList.contains("win-overview"); };
    for (let gy = 0.15; gy < 0.9; gy += 0.05)
      for (let gx = 0.2; gx < 0.8; gx += 0.04) {
        const sx = r.width * gx, sy = r.height * gy;
        let free = true;
        for (const [dx, dy] of [[0, 0], [25, 0], [-25, 0], [0, 25], [0, -25], [25, 25], [-25, -25], [25, -25], [-25, 25]])
          if (D.hitAt(sx + dx, sy + dy) || !isCanvas(sx + dx, sy + dy)) { free = false; break; }
        if (free) return { x: Math.round(r.left + sx), y: Math.round(r.top + sy) };
      }
    return null;
  });
}
/** a node drawn whole on the canvas, not a group, at least 30 px on screen: its centre in page coordinates */
async function aNode(p, skip = []) {
  return H(p, (skipIds) => {
    const D = window.__EM_DRAG__;
    const s = D.pt112();
    const sc = window.__EM_SCENE__();
    const groups = new Set(D.groupBoxes().map((g) => g.id));
    for (const id of sc.nodes) {
      const b = D.sceneOf(id);
      if (!b || groups.has(id) || skipIds.includes(id) || !D.node?.(id)) continue;
      const n = { id, ...b };
      const sx = n.x * s.vp.scale + s.vp.x, sy = n.y * s.vp.scale + s.vp.y, sw = n.w * s.vp.scale, sh = n.h * s.vp.scale;
      if (sw < 20 || sh < 10) continue;
      if (sx < 140 || sy < 40 || sx + sw > s.rect.width - 40 || sy + sh > s.rect.height - 40) continue;
      const cx = sx + sw / 2, cy = sy + sh / 2;
      if (D.hitAt(cx, cy) !== n.id) continue;
      const el = document.elementFromPoint(s.rect.left + cx, s.rect.top + cy);
      if (el?.tagName !== "CANVAS" || el.classList.contains("win-overview")) continue;
      return { id: n.id, x: Math.round(s.rect.left + cx), y: Math.round(s.rect.top + cy) };
    }
    return null;
  }, skip);
}
const findGroup = (p) => H(p, () => {
    const D = window.__EM_DRAG__; const s = D.pt112();
    for (const b of D.groupBoxes()) {
      const cx = b.sx + Math.min(b.sw / 2, 40), cy = b.sy + 8;
      if (b.sw > 60 && b.sh > 30 && cx > 220 && cy > 70 && cx < s.rect.width - 240 && cy < s.rect.height - 180 && D.hitAt(cx, cy) === b.id)
        return { id: b.id, x: s.rect.left + cx, y: s.rect.top + cy };
    }
    return null;
  });
const findChip = (p) => H(p, () => {
    const D = window.__EM_DRAG__; const s = D.pt112();
    for (const c of D.pdChips()) {
      const tx = c.x + c.w + 12, ty = c.y + c.h / 2;
      const el = document.elementFromPoint(s.rect.left + tx, s.rect.top + ty);
      if (tx > 140 && ty > 40 && tx < s.rect.width - 40 && ty < s.rect.height - 40 && !D.hitAt(tx, ty)
          && el?.tagName === "CANVAS" && !el.classList.contains("win-overview"))
        return { group: c.group, x: Math.round(s.rect.left + tx), y: Math.round(s.rect.top + ty) };
    }
    return null;
  });
/** a framing with both: nodes a finger can take and empty canvas (TempluMare is dense) */
async function frameGood(p, need = null) {
  const ids = await H(p, () => { const D = window.__EM_DRAG__; const g = new Set(D.groupBoxes().map((x) => x.id)); return window.__EM_SCENE__().nodes.filter((i) => !g.has(i) && D.node(i)); });
  for (let k = 0; k < ids.length; k += need ? 1 : 3) {
    await H(p, (id) => { const D = window.__EM_DRAG__; const n = D.sceneOf(id); D.frameWorld(n.x - 500, n.y - 300, 1000, 600); }, ids[k]);
    if ((await emptySpot(p)) && (await aNode(p)) && (!need || (await need(p)))) return true;
  }
  return false;
}
async function drag(f, id, from, to, steps = 8) {
  await f.down(id, from.x, from.y);
  for (let i = 1; i <= steps; i++) await f.move(id, from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
  await f.up(id);
}
const tap = async (f, at) => { await f.down(0, at.x, at.y); await f.up(0); };

async function rows(engine, kind) {
  const real = engine === "chromium";
  console.log(`— ${engine} ${kind}${real ? " (real touches, CDP)" : " (PointerEvents «touch»)"}`);
  const { browser, ctx, p, errors } = await page(engine, kind);
  const f = await fingersOf(p, ctx, real);
  await open(p, TEMPLU, 100);
  // fit and zoom in a little: nodes big enough to be taken by a finger
  await frameGood(p);
  await p.waitForTimeout(200);
  let s0 = await st(p);
  eq(s0.touchAction, "none", "the canvas is the app's: touch-action none (Safari neither scrolls, zooms nor goes back there)");
  const view0 = await H(p, () => ({ sx: window.scrollX, sy: window.scrollY, vv: window.visualViewport?.scale ?? 1 }));

  // the hint, the first time
  const e1 = await emptySpot(p);
  ok(!!e1, "an empty spot of the canvas found");
  await tap(f, e1);
  await p.waitForTimeout(150);
  const toastTxt = await H(p, () => document.querySelector("#toast:not(.hidden), .toast:not(.hidden)")?.textContent ?? "");
  ok(/Drag to move · pinch to zoom · tap to select/.test(toastTxt), `the first touch says «Drag to move · pinch to zoom · tap to select» (got «${toastTxt.slice(0, 60)}»)`);
  ok(await H(p, () => localStorage.getItem("em.touchHint.seen") === "1"), "…and it is remembered: it does not come back");

  // 1 · one finger on the empty canvas, dragged: the view moves
  s0 = await st(p);
  const u0 = await undoN(p);
  await drag(f, 0, e1, { x: e1.x + 120, y: e1.y + 70 });
  let s1 = await st(p);
  near(s1.vp.x - s0.vp.x, 120, 2, "one finger on the empty, dragged 120 px: the view moved with it (x)");
  near(s1.vp.y - s0.vp.y, 70, 2, "…(y)");
  eq([s1.dragMode, s1.marquee, await undoN(p)], ["none", false, u0], "…no rectangle, nothing in Undo");
  await shot(p, `${engine}-${kind}-pan`);

  // 2 · a tap selects; on the empty it deselects
  const n1 = await aNode(p);
  ok(!!n1, `a node on screen to tap (${n1?.id})`);
  await tap(f, n1);
  eq(await sel(p), [n1.id], "a tap on a node selects it");
  const e2 = await emptySpot(p);
  await sleep(400);   // not a double tap
  await tap(f, e2);
  eq(await sel(p), [], "a tap on the empty deselects");

  // 3 · one finger on a node NOT selected: the view moves, the node stays
  await sleep(400);
  const n2 = await aNode(p);
  const b0 = await sceneBox(p, n2.id);
  s0 = await st(p);
  await drag(f, 0, n2, { x: n2.x - 90, y: n2.y + 40 });
  s1 = await st(p);
  const b1 = await sceneBox(p, n2.id);
  near(s1.vp.x - s0.vp.x, -90, 2, "a finger on a node not selected, dragged: the view moves");
  eq([b1.x, b1.y, await undoN(p), await sel(p)], [b0.x, b0.y, u0, []], "…the node stays where it was, nothing in Undo, nothing selected");

  // 4 · a node ALREADY selected: the finger moves it (one step in Undo)
  await sleep(400);
  const n3 = await aNode(p);
  await tap(f, n3);
  eq(await sel(p), [n3.id], "tapped: selected");
  await sleep(400);
  const c0 = await sceneBox(p, n3.id);
  s0 = await st(p);
  await drag(f, 0, n3, { x: n3.x + 60, y: n3.y + 4 }, 10);
  await p.waitForTimeout(150);
  const c1 = await sceneBox(p, n3.id);
  s1 = await st(p);
  ok(c1 && Math.abs(c1.x - c0.x) > 10, `the finger on the selected node moved IT (Δx ${(c1.x - c0.x).toFixed(1)} world), not the view`);
  eq([s1.vp.x, s1.vp.y], [s0.vp.x, s0.vp.y], "…the view stayed");
  ok((await undoN(p)) === u0 + 1, "…one step in Undo");
  await H(p, () => window.__EM_DRAG__.undo());
  await p.waitForTimeout(150);

  // 5 · two fingers, over the nodes too: move the view; the pinch zooms between them
  const n4 = await aNode(p);
  s0 = await st(p);
  const u1 = await undoN(p);
  const sel0 = await sel(p);
  const A = { x: n4.x - 40, y: n4.y }, B = { x: n4.x + 40, y: n4.y };
  const mid0 = { x: (A.x + B.x) / 2 - s0.rect.left, y: (A.y + B.y) / 2 - s0.rect.top };
  const wMid = { x: (mid0.x - s0.vp.x) / s0.vp.scale, y: (mid0.y - s0.vp.y) / s0.vp.scale };
  await f.down(0, A.x, A.y);
  await f.down(1, B.x, B.y);
  for (let i = 1; i <= 10; i++) {
    await f.move(0, A.x - 6 * i, A.y + 2 * i);
    await f.move(1, B.x + 6 * i, B.y + 2 * i);
  }
  await sleep(80);   // Chromium hands pointer moves aligned to the frame: the last one lands a frame later
  s1 = await st(p);
  const k = s1.vp.scale / s0.vp.scale;
  ok(k > 1.8 && k < 2.8, `two fingers spread 80 → 200 px: the view zoomed ×${k.toFixed(2)}`);
  const mid1 = { x: (A.x - 60 + B.x + 60) / 2 - s1.rect.left, y: A.y + 20 - s1.rect.top };
  near(wMid.x * s1.vp.scale + s1.vp.x, mid1.x, 3, "…the point that was between the fingers is between them (x)");
  near(wMid.y * s1.vp.scale + s1.vp.y, mid1.y, 3, "…(y): the drawing slid with them");
  // 6 · one finger up: the other carries on, the view does not jump
  await f.up(1);
  const s2 = await st(p);
  eq([s2.vp.x, s2.vp.y, s2.vp.scale], [s1.vp.x, s1.vp.y, s1.vp.scale], "a finger lifted: the view does not jump");
  await f.move(0, A.x - 60 + 30, A.y + 20 + 10);
  const s3 = await st(p);
  near(s3.vp.x - s2.vp.x, 30, 1, "…the finger left carries on moving it (x)");
  await f.up(0);
  eq([await undoN(p), await sel(p)], [u1, sel0], "…over the nodes, nothing moved or selected, nothing in Undo");

  // 7 · a third finger: the first two keep the gesture, nothing breaks
  s0 = await st(p);
  const C = await emptySpot(p);
  await f.down(0, C.x - 50, C.y);
  await f.down(1, C.x + 50, C.y);
  await f.down(2, C.x, C.y + 80);
  for (let i = 1; i <= 5; i++) { await f.move(0, C.x - 50 + 4 * i, C.y); await f.move(1, C.x + 50 + 4 * i, C.y); await f.move(2, C.x - 30 * i, C.y + 80); }
  s1 = await st(p);
  near(s1.vp.x - s0.vp.x, 20, 2, "a third finger: the first two still slide the view, the third is ignored");
  await f.up(2); await f.up(1); await f.up(0);
  eq((await st(p)).dragMode, "none", "…all up: no gesture left");

  // 8 · a second finger while the first moves a selected node: the move is dropped, nothing written
  await sleep(400);
  const n5 = await aNode(p);
  await tap(f, n5);
  await sleep(400);
  const d0 = await sceneBox(p, n5.id);
  const u2 = await undoN(p);
  await f.down(0, n5.x, n5.y);
  for (let i = 1; i <= 6; i++) await f.move(0, n5.x + 8 * i, n5.y);
  const dMid = await sceneBox(p, n5.id);
  ok(Math.abs(dMid.x - d0.x) > 5, "the selected node follows the first finger…");
  await f.down(1, n5.x - 100, n5.y + 60);
  await f.move(1, n5.x - 110, n5.y + 70);
  await f.up(1); await f.up(0);
  await p.waitForTimeout(600);   // the node glides back
  const d1 = await sceneBox(p, n5.id);
  eq([d1.x, d1.y, await undoN(p)], [d0.x, d0.y, u2], "…a second finger came: the node is back where it was, nothing in Undo");

  // 9 · a touch the system cancels (pointercancel) during a node's move: nothing written
  await f.down(0, n5.x, n5.y);
  for (let i = 1; i <= 6; i++) await f.move(0, n5.x, n5.y + 8 * i);
  await f.cancel(0);
  await p.waitForTimeout(600);   // the node glides back
  const d2 = await sceneBox(p, n5.id);
  eq([d2.x, d2.y, await undoN(p), (await st(p)).dragMode], [d0.x, d0.y, u2, "none"], "a touch the system cancels: the node back, nothing in Undo, no gesture left");

  // 10 · a finger that leaves the canvas keeps the pan, and its release outside ends it
  await sleep(400);
  const e3 = await emptySpot(p);
  s0 = await st(p);
  await f.down(0, e3.x, e3.y);
  for (let i = 1; i <= 8; i++) await f.move(0, e3.x, e3.y + 120 * i);   // well below the window
  s1 = await st(p);
  ok(s1.vp.y - s0.vp.y > 300, `a finger dragged out of the canvas still pans (Δy ${Math.round(s1.vp.y - s0.vp.y)})`);
  await f.up(0);
  eq((await st(p)).dragMode, "none", "…released outside: the gesture ends");

  // 11 · two taps are the double click: a group entered
  await frameGood(p, findGroup);
  await sleep(400);
  const g = await findGroup(p);
  if (g) {
    const ctx0 = (await st(p)).context;
    await tap(f, g);
    await sleep(120);
    await tap(f, g);
    await p.waitForTimeout(300);
    eq((await st(p)).context, ctx0 + 1, `two taps on a group (${g.id}) enter it, as the double click`);
    // …in the group's canvas, the fingers are the same: one finger pans
    const e4 = await emptySpot(p);
    if (e4) {
      s0 = await st(p);
      await drag(f, 0, e4, { x: e4.x + 50, y: e4.y });
      near((await st(p)).vp.x - s0.vp.x, 50, 2, "…and inside it one finger moves the view");
    }
    await H(p, () => window.__EM_DRAG__.goBack());
    await p.waitForTimeout(300);
  } else console.log("    (no group to double tap on screen)");

  // 12 · the long press: on the empty «Add»; held then dragged, the selection rectangle
  await frameGood(p);
  await sleep(400);
  const e5 = await emptySpot(p);
  await f.down(0, e5.x, e5.y);
  await sleep(650);
  ok(await H(p, () => !!document.querySelector(".addm")), "a long press on the empty opens «Add» (as today)");
  await f.up(0);
  await p.keyboard.press("Escape");
  await H(p, () => document.querySelector(".addm")?.remove());
  await frameGood(p);
  await sleep(400);
  const nA = await aNode(p);
  const rr = (await st(p)).rect;
  let from = null;
  for (const [dx, dy] of [[-60, -40], [-90, -50], [-120, -60], [-60, 40], [-90, 50], [60, -40], [90, -50], [60, 40], [-40, -30], [40, 30], [-150, -80], [150, 80]]) {
    const q = { x: nA.x + dx, y: nA.y + dy };
    const free = await H(p, ([x, y, r]) => { const el = document.elementFromPoint(x, y); return el?.tagName === "CANVAS" && !el.classList.contains("win-overview") && !window.__EM_DRAG__.hitAt(x - r.left, y - r.top); }, [q.x, q.y, rr]);
    if (free) { from = q; break; }
  }
  if (from) {
    const to = { x: from.x + 2 * (nA.x - from.x), y: from.y + 2 * (nA.y - from.y) };
    await H(p, () => window.__EM_DRAG__.select(null));
    const u3 = await undoN(p);
    await f.down(0, from.x, from.y);
    await sleep(650);
    for (let i = 1; i <= 8; i++) await f.move(0, from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8);
    ok((await st(p)).marquee, "…held, then dragged: the selection rectangle is drawn");
    ok(await H(p, () => !document.querySelector(".addm")), "…and «Add» goes");
    await f.up(0);
    const got = await sel(p);
    ok(got.includes(nA.id), `…released: what it covers is selected (${got.length} nodes, ${nA.id} among them)`);
    eq(await undoN(p), u3, "…nothing in Undo");
  } else ok(false, "an empty point to start the marquee from");

  // 13 · a long press on a node: its handle (selected), as today
  await sleep(400);
  await H(p, () => window.__EM_DRAG__.select(null));
  const nB = await aNode(p);
  await f.down(0, nB.x, nB.y);
  await sleep(650);
  await f.up(0);
  eq(await sel(p), [nB.id], "a long press on a node selects it and shows its handle (as today)");

  // 14 · a small target taken by a fingertip: the paradata chip, touched 12 px off
  await frameGood(p, findChip);
  await sleep(400);
  const chip = await findChip(p);
  if (chip) {
    const ctx0 = (await st(p)).context;
    await tap(f, chip);
    await p.waitForTimeout(300);
    eq((await st(p)).context, ctx0 + 1, `a paradata chip touched 12 px beside it is taken (its group soloed: ${chip.group})`);
    await H(p, () => window.__EM_DRAG__.goBack());
    await p.waitForTimeout(300);
  } else console.log("    (no paradata chip with free room beside it on screen)");

  // 15 · the minimap follows a finger
  const mini = await H(p, () => { const m = [...document.querySelectorAll("canvas.win-overview")].find((c) => !c.classList.contains("hidden") && c.getBoundingClientRect().width > 0); if (!m) return null; const r = m.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; });
  if (mini) {
    s0 = await st(p);
    await drag(f, 0, { x: mini.x - 20, y: mini.y }, { x: mini.x + 20, y: mini.y }, 4);
    s1 = await st(p);
    ok(s1.vp.x !== s0.vp.x, "the minimap is dragged with a finger: the view follows");
  }

  // 16 · the Graph view: the same hands
  await H(p, () => window.__EM_DRAG__.setGraphMode("graph"));
  await p.waitForTimeout(500);
  const e6 = await emptySpot(p);
  if (e6) {
    s0 = await st(p);
    await drag(f, 0, e6, { x: e6.x + 70, y: e6.y - 30 });
    s1 = await st(p);
    near(s1.vp.x - s0.vp.x, 70, 2, "Graph view: one finger on the empty moves the view");
    await f.down(0, e6.x - 40, e6.y); await f.down(1, e6.x + 40, e6.y);
    for (let i = 1; i <= 5; i++) { await f.move(0, e6.x - 40 + 6 * i, e6.y); await f.move(1, e6.x + 40 - 6 * i, e6.y); }
    await f.up(0); await f.up(1);
    ok((await st(p)).vp.scale < s1.vp.scale, "…and the pinch closed zooms out");
  }
  await H(p, () => window.__EM_DRAG__.setGraphMode("matrix"));
  await p.waitForTimeout(300);

  // 17 · the Pencil and the mouse as before: a drag on the empty is the rectangle, the view stays
  await frameGood(p);
  await sleep(400);
  const e7 = await emptySpot(p);
  s0 = await st(p);
  await H(p, ([x, y]) => {
    const cv = document.elementFromPoint(x, y);
    const fire = (type, cx, cy) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: "pen", isPrimary: true, clientX: cx, clientY: cy, button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1 }));
    fire("pointerdown", x, y);
    for (let i = 1; i <= 6; i++) fire("pointermove", x + 15 * i, y + 10 * i);
    window.__penMarquee = window.__EM_DRAG__.pt112().marquee;
    fire("pointerup", x + 90, y + 60);
  }, [e7.x, e7.y]);
  s1 = await st(p);
  ok(await H(p, () => window.__penMarquee), "the Pencil on the empty draws the selection rectangle, as the mouse");
  eq([s1.vp.x, s1.vp.y], [s0.vp.x, s0.vp.y], "…the view stays");
  await p.mouse.move(e7.x, e7.y);
  await p.mouse.down();
  await p.mouse.move(e7.x + 80, e7.y + 50, { steps: 5 });
  const mq = (await st(p)).marquee;
  await p.mouse.up();
  s1 = await st(p);
  ok(mq, "the mouse on the empty: the rectangle, as before");
  eq([s1.vp.x, s1.vp.y], [s0.vp.x, s0.vp.y], "…the view stays");

  // 18 · the shortcuts' sheet: the column of the fingers
  await H(p, () => { const b = [...document.querySelectorAll("button, [role=menuitem]")].find((x) => /shortcut/i.test(x.dataset?.act ?? "") ); b?.click(); });
  const sheet = await H(p, () => {
    if (!document.querySelector(".modal.shortcuts")) window.__EM_DRAG__.showShortcuts?.();
    const m = document.querySelector(".modal.shortcuts");
    if (!m) return null;
    const head = [...m.querySelectorAll(".shortcuts-cols th")].map((x) => x.textContent);
    const pan = m.querySelector('tr[data-key="pan"] .shortcuts-touch')?.textContent;
    const wheel = m.querySelector('tr[data-key="wheel"] .shortcuts-touch')?.textContent;
    m.remove();
    return { head, pan, wheel };
  });
  if (sheet) {
    eq(sheet.head, ["Keys · mouse", "What it does", "Touch"], "the shortcuts' sheet has a column for the fingers");
    eq([sheet.pan, sheet.wheel], ["one finger on the empty canvas, or two fingers", "pinch"], "…pan and zoom said for the fingers");
  } else console.log("    (the shortcuts' sheet not reached from here)");

  const view1 = await H(p, () => ({ sx: window.scrollX, sy: window.scrollY, vv: window.visualViewport?.scale ?? 1 }));
  eq(view1, view0, "the page itself neither scrolled nor zoomed through all of it");
  eq(errors, [], `${engine} ${kind}: no page error`);
  await shot(p, `${engine}-${kind}-end`);
  await browser.close();
}

for (const [engine, kind] of [["chromium", "desktop"], ["webkit", "ipad"], ["webkit", "ipad-portrait"]]) await rows(engine, kind);

// a small study, opened and moved with a finger
{
  console.log("— a small study (catena), WebKit iPad");
  const { browser, ctx, p, errors } = await page("webkit", "ipad");
  const f = await fingersOf(p, ctx, false);
  await open(p, SMALL, 3);
  const e = await emptySpot(p);
  const s0 = await st(p);
  await drag(f, 0, e, { x: e.x + 40, y: e.y + 40 });
  near((await st(p)).vp.x - s0.vp.x, 40, 2, "catena: one finger moves the view");
  eq(errors, [], "no page error");
  await browser.close();
}

// the Space: one finger turns, two slide, the pinch zooms (Chromium, real touches)
{
  console.log("— the Space 3D, Chromium, real touches");
  const { browser, ctx, p, errors } = await page("chromium", "desktop");
  const f = await fingersOf(p, ctx, true);
  // spazio.em.json: the proxies of Medioevo include computed ones (convex hulls, spheres): a scene with no file to fetch
  await open(p, join(FE, "testdata/spazio.em.json"), 3);
  await p.click('#workspace-bar .ws-tab[data-ws="space"]');
  let ready = await p.waitForFunction(() => document.querySelector(".scn-host")?.dataset.ready === "1", null, { timeout: 30000 }).then(() => true, () => false);
  // an epoch with something drawn: the bar's «←» / «→» until the «No 3D» card goes
  for (let i = 0; ready && i < 8 && (await H(p, () => !!document.querySelector(".scn-empty:not(.hidden)"))); i++) {
    const moved = await H(p, (k) => {
      const bs = [...document.querySelectorAll(".tile-area button")].filter((b) => (k < 4 ? /^←$/ : /^→$/).test((b.textContent ?? "").trim()) && b.offsetParent && !b.disabled);
      bs[0]?.click();
      return bs.length > 0;
    }, i);
    if (!moved && i >= 4) break;
    await p.waitForTimeout(1200);
  }
  if (await H(p, () => !!document.querySelector(".scn-empty:not(.hidden)"))) { console.log("    (every epoch of the Space empty here)"); ready = false; }
  if (ready) {
    await p.waitForTimeout(800);
    const cam = () => H(p, () => { const c = window.__EM_DRAG__.pt109().scene[0]?.cam; return c ? { pos: [...c.pos], target: [...c.target] } : null; });
    const box = await H(p, () => { const c = document.querySelector(".scn-host canvas"); const r = c.getBoundingClientRect(); for (const fy of [0.8, 0.7, 0.3, 0.9]) { const q = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height * fy) }; if (document.elementFromPoint(q.x, q.y) === c) return q; } return null; });
    ok(!!box, "a free point of the Space's canvas (the «No 3D» card stays out of the way)");
    const dist = (c) => Math.hypot(c.pos[0] - c.target[0], c.pos[1] - c.target[1], c.pos[2] - c.target[2]);
    const c0 = await cam();
    ok(!!c0, "the Space is open, its camera read");
    await shot(p, "space-open");
    console.log("    under the finger:", await H(p, ([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + "." + e.className : null; }, [box.x, box.y]));
    await drag(f, 0, box, { x: box.x + 120, y: box.y + 30 }, 10);
    await p.waitForTimeout(700);
    const c1 = await cam();
    ok(Math.hypot(c1.pos[0] - c0.pos[0], c1.pos[1] - c0.pos[1], c1.pos[2] - c0.pos[2]) > 1e-3, "one finger turns the view (the camera moved)…");
    near(dist(c1), dist(c0), dist(c0) * 0.02, "…around its centre (the distance kept)");
    await f.down(0, box.x - 40, box.y); await f.down(1, box.x + 40, box.y);
    for (let i = 1; i <= 10; i++) { await f.move(0, box.x - 40 + 8 * i, box.y + 6 * i); await f.move(1, box.x + 40 + 8 * i, box.y + 6 * i); }
    await f.up(0); await f.up(1);
    await p.waitForTimeout(700);
    const c2 = await cam();
    ok(Math.hypot(c2.target[0] - c1.target[0], c2.target[1] - c1.target[1], c2.target[2] - c1.target[2]) > 1e-3, "two fingers slide the view (the centre moved)");
    await f.down(0, box.x - 30, box.y); await f.down(1, box.x + 30, box.y);
    for (let i = 1; i <= 10; i++) { await f.move(0, box.x - 30 - 8 * i, box.y); await f.move(1, box.x + 30 + 8 * i, box.y); }
    await f.up(0); await f.up(1);
    await p.waitForTimeout(700);
    const c3 = await cam();
    ok(dist(c3) < dist(c2) * 0.8, `the pinch opened zooms in (distance ${dist(c2).toFixed(2)} → ${dist(c3).toFixed(2)})`);
    await shot(p, "space-touch");
  } else ok(false, "the Space gets ready in this browser");
  eq(errors, [], "the Space: no page error");
  await browser.close();
}

// ── 3 · the real case ────────────────────────────────────────────────────────
const BAS = process.env.BASILICA ?? join(process.env.HOME, "Library/CloudStorage/OneDrive-CNR/0_RACCOLTA_CNR/Basilica Iuilia General/06_EM/Basilica.em.json");
if (existsSync(BAS)) {
  console.log("3 · the real case (read only)");
  for (const [engine, kind] of [["chromium", "desktop"], ["webkit", "ipad"]]) {
    const { browser, ctx, p, errors } = await page(engine, kind, "?perf");
    const f = await fingersOf(p, ctx, engine === "chromium");
    await open(p, BAS, 1000);
    await p.waitForTimeout(1500);
    const s = await st(p);
    const c = { x: s.rect.left + s.rect.width / 2, y: s.rect.top + s.rect.height / 2 };
    const measure = async (what, gesture) => {
      await H(p, () => { if (window.__EM_PERF__) window.__EM_PERF__.samples = {}; });
      await H(p, () => { const w = window; w.__fr = []; let l = performance.now(); w.__frOn = true; const fr = (n) => { w.__fr.push(n - l); l = n; if (w.__frOn) requestAnimationFrame(fr); }; requestAnimationFrame(fr); });
      const t0 = Date.now();
      await gesture();
      await p.waitForTimeout(300);
      const fr = await H(p, () => { window.__frOn = false; return window.__fr.slice(1); });
      const ms = Date.now() - t0;
      const draws = await H(p, () => [...(window.__EM_PERF__?.samples?.draw ?? [])]);
      const ds = [...draws].sort((a, b) => a - b);
      const dMed = ds[Math.floor(ds.length / 2)] ?? 0, dP95 = ds[Math.floor(ds.length * 0.95)] ?? 0;
      console.log(`    ${engine} ${what}: ${ds.length} paints · paint median ${dMed.toFixed(1)} ms · p95 ${dP95.toFixed(1)} ms`);
      const sorted = [...fr].sort((a, b) => a - b);
      const med = sorted[Math.floor(sorted.length / 2)] ?? 0, p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0, worst = sorted[sorted.length - 1] ?? 0;
      console.log(`    ${engine} ${what}: ${fr.length} frames in ${ms} ms · median ${med.toFixed(1)} ms · p95 ${p95.toFixed(1)} ms · worst ${worst.toFixed(1)} ms`);
      return { med, p95, worst, paints: ds.length, dP95 };
    };
    // a whole-graph view (as it opens), then a working zoom
    const pan = await measure("pan, one finger (whole graph)", async () => {
      await f.down(0, c.x - 200, c.y);
      for (let i = 1; i <= 40; i++) { await f.move(0, c.x - 200 + 10 * i, c.y + 3 * i); await sleep(16); }
      await f.up(0);
    });
    const pinch = await measure("pinch, two fingers", async () => {
      await f.down(0, c.x - 40, c.y); await f.down(1, c.x + 40, c.y);
      for (let i = 1; i <= 30; i++) { await f.move(0, c.x - 40 - 5 * i, c.y); await f.move(1, c.x + 40 + 5 * i, c.y); await sleep(16); }
      await f.up(1); await f.up(0);
    });
    const pan2 = await measure("pan, one finger (zoomed in)", async () => {
      await f.down(0, c.x + 200, c.y);
      for (let i = 1; i <= 40; i++) { await f.move(0, c.x + 200 - 10 * i, c.y - 2 * i); await sleep(16); }
      await f.up(0);
    });
    for (const [w, m] of [["pan", pan], ["pinch", pinch], ["pan zoomed in", pan2]])
      ok(m.paints >= 10, `${engine}: the Basilica's ${w} is painted while the fingers move (${m.paints} paints)`);
    for (const [w, m] of [["pan", pan], ["pinch", pinch], ["pan zoomed in", pan2]])
      ok(m.p95 < 50, `${engine}: the Basilica's ${w} — 95% of the frames under 50 ms (p95 ${m.p95.toFixed(1)} ms, median ${m.med.toFixed(1)} ms)`);
    eq(errors, [], `${engine}: no page error`);
    await browser.close();
  }
} else part("private", "the real case: the Basilica's study");

server.close();
rmSync(tmp, { recursive: true, force: true });
console.log(`✓ check-touch-hands: ${checks} checks passed`);
