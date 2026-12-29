// MICRO-PT135 · the bar of the placement: the model in sight, the commands apart, E.D.'s words.
// In the BUILT page: English on a desktop Chromium at 1440×900 with the mouse, Italian on a
// WebKit at iPad size (1180×820) with touch; no bridge, no room. In every step, in the
// document's viewer and in the Space (with the four components declared, the step PT132's
// iPad picture showed covered):
//   1 · at least half of the scene's height free (the bar below the scene, never over it), the
//       centre of the model NOT under the bar (elementFromPoint: the scene's canvas there);
//       title, state and Skip / Cancel / Place always in sight (elementFromPoint on each);
//   2 · no command's rectangle meets another's (buttons, menus, fields of the bar);
//   3 · the words: «Messa in piano» the component, «Metti in piano» the gesture, «manca la
//       messa in piano» (article and number), no «orizzontamento» on the page;
//   4 · a field carrying a sentence not cut (scrollWidth ≤ clientWidth), a declared component
//       one line, opened again by «Change».
// Screenshots: .claude/wip/reports/pt135/.
//
//   npm run build && node scripts/check-pt135-page.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = path.join(FE, "../.claude/wip/reports/pt135");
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
const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const gOf = (d) => d.graph ?? Object.values(d.graphs ?? {}).find((g) => g.nodes?.some((n) => n.id === "MODEL" || n.node_type === "representation_model")) ?? Object.values(d.graphs ?? {})[0];
// the top face of the box (data frame: z up = glTF y): points well inside it
const TOP = { a: [0.25, -0.5, 0.5], b: [2.45, -0.5, 0.5], l1: [0.4, -0.25, 0.5], l2: [2.3, -0.3, 0.5], l3: [1.4, -0.8, 0.5] };

const WORDS = {
  en: { level: "Levelling", gesture: "Level", missLevel: /: levelling missing\./, missTwo: /orientation and position missing/ },
  it: { level: "Messa in piano", gesture: "Metti in piano", missLevel: /: manca la messa in piano\./, missTwo: /mancano l'orientamento e la posizione/ },
};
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
  const open = async (doc, name) => { await page.evaluate(([d, n]) => window.__EM_DRAG__.openAt(d, `/tmp/pt135/${n}.em.json`), [doc, name]); await page.waitForTimeout(1200); };
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${E.name}-${n}.png`) });
  const hand = async (local) => {
    const at = await page.evaluate((l) => window.__EM_DRAG__.pt132.project(l), local);
    assert.ok(at, `the point ${local} of the model is on the page`);
    if (E.touch) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(600);
  };
  const SEL = (inViewer) => inViewer ? ".scn-placebar.vw-placebar:not(.hidden)" : ".scn-placebar:not(.vw-placebar):not(.hidden)";
  const bar = (inViewer) => page.locator(SEL(inViewer)).first();
  const press = async (inViewer, pm) => { await bar(inViewer).locator(`[data-pm="${pm}"]`).first().click(); await page.waitForTimeout(200); };
  const waitDrawn = () => page.waitForFunction(() => { const s = window.__EM_DRAG__.pmState(); return s?.drawn && s?.settled; }, null, { timeout: 30000 });
  const reachable = () => page.evaluate(() => {
    const out = [];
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
  /** the measures of one step: the scene, the bar, the model's centre, the commands */
  const measure = (inViewer) => page.evaluate(([sel, centre]) => {
    const barEl = document.querySelector(sel);
    const winId = barEl.dataset.pmBar;
    const scene = barEl.classList.contains("vw-placebar") ? barEl.previousElementSibling : document.querySelector(`.scn-host[data-scn="${CSS.escape(winId)}"]`);
    const r = (el) => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
    const S = r(scene), B = r(barEl);
    const overlapY = Math.max(0, Math.min(S.b, B.b) - Math.max(S.y, B.y)) * (Math.min(S.r, B.r) > Math.max(S.x, B.x) ? 1 : 0);
    const union = Math.max(S.b, B.b) - Math.min(S.y, B.y);
    const at = window.__EM_DRAG__.pt132.project(centre);
    const hit = at ? document.elementFromPoint(at.x, at.y) : null;
    const centreFree = !!at && at.y > S.y && at.y < S.b && at.x > S.x && at.x < S.r && !!hit && hit.tagName === "CANVAS" && !barEl.contains(hit);
    // always in sight: the title, the state, Skip / Cancel / Place (whichever the step has)
    const must = [barEl.querySelector(".pm-head b"), barEl.querySelector(".pm-adm"), ...barEl.querySelectorAll('[data-pm="skip"], [data-pm="cancel"], [data-pm="commit"]')].filter(Boolean);
    const unseen = must.filter((el) => { const b = el.getBoundingClientRect(); const h = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !h || !(el === h || el.contains(h)); })
      .map((el) => el.dataset.pm || el.className || el.tagName);
    // no command over another: every visible button / select / input of the bar
    const cmds = [...barEl.querySelectorAll("button, select, input, textarea")].filter((el) => el.offsetParent && el.getClientRects().length);
    const meets = [];
    // (the head and the foot stay in sight over the bar's own scroll, on their opaque ground: what
    // scrolls under them is not «over» them — it is reached by scrolling)
    const pinned = (el) => !!el.closest(".pm-head, .pm-foot");
    for (let i = 0; i < cmds.length; i++) for (let j = i + 1; j < cmds.length; j++) {
      if (pinned(cmds[i]) !== pinned(cmds[j])) continue;
      const a = cmds[i].getBoundingClientRect(), b = cmds[j].getBoundingClientRect();
      const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left), iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ix > 0.5 && iy > 0.5) meets.push(`${cmds[i].dataset.pm || cmds[i].tagName}×${cmds[j].dataset.pm || cmds[j].tagName}`);
    }
    // a field carrying a sentence: not cut
    const cut = [...barEl.querySelectorAll(".pm-how, .pm-fold-line, .pm-note")].filter((el) => el.offsetParent && (el.value || el.textContent)
      && (el.scrollWidth > el.clientWidth + 1 || (el.tagName === "TEXTAREA" && el.scrollHeight > el.clientHeight + 1)))
      .map((el) => (el.value || el.textContent).slice(0, 40));
    return { S, B, free: S.h - overlapY, union, centreFree, at, hit: hit?.tagName ?? null, unseen, meets, cut, n: cmds.length, mustN: must.length };
  }, [SEL(inViewer), [WRONG / 2, -0.5, 0.25]]);
  const checkStep = async (inViewer, label) => {
    // the notice of the opening («this file holds what this EMStudio does not know») is over the
    // foot of the page for a few seconds, then goes: the bar is measured without it
    await page.waitForFunction(() => { const t = document.getElementById("toast"); return !t || t.classList.contains("hidden"); }, null, { timeout: 20000 });
    const m = await measure(inViewer);
    ok(m.free >= 0.5 * m.union && m.centreFree, `${E.name} · ${label} · the model in sight: ${Math.round(m.free)} of ${Math.round(m.union)} px of the scene free, its centre on the canvas (${m.hit})`);
    ok(m.unseen.length === 0 && m.mustN >= 4, `${E.name} · ${label} · title, state and the buttons in sight${m.unseen.length ? `: hidden ${m.unseen.join(", ")}` : ""}`);
    ok(m.meets.length === 0, `${E.name} · ${label} · ${m.n} commands, none over another${m.meets.length ? `: ${m.meets.join(" · ")}` : ""}`);
    ok(m.cut.length === 0, `${E.name} · ${label} · no sentence cut in a field${m.cut.length ? `: ${m.cut.join(" | ")}` : ""}`);
    return m;
  };
  const scaleByHand = async (inViewer) => {
    await press(inViewer, "scale-two");
    const R = await reachable();
    let best = [R[0], R[1]];
    for (const a of R) for (const b of R) if (d2(a, b) > d2(best[0], best[1])) best = [a, b];
    await hand(best[0]); await hand(best[1]);
    await bar(inViewer).locator("[data-pm=scale-dist]").fill("1.000");
    await press(inViewer, "scale-apply");
  };
  const levelByHand = async (inViewer) => {
    await press(inViewer, "step-level");
    await press(inViewer, "level-three");
    const R = await reachable();
    let [a, b] = [R[0], R[1]];
    for (const x of R) for (const y of R) if (d2(x, y) > d2(a, b)) [a, b] = [x, y];
    const off = (p) => { const u = [b[0] - a[0], b[1] - a[1]], v = [p[0] - a[0], p[1] - a[1]]; return Math.abs(u[0] * v[1] - u[1] * v[0]); };
    const c = R.reduce((m, p) => (off(p) > off(m) ? p : m), R[0]);
    await hand(a); await hand(b); await hand(c);
  };
  const declareByWords = async (c, how) => {
    await bar(false).locator(`[data-pm=origin-${c}]`).selectOption("prior");
    await page.waitForTimeout(150);
    await bar(false).locator(`[data-pm=how-${c}]`).fill(how);
    await bar(false).locator(`[data-pm=how-${c}]`).dispatchEvent("change");
    await page.waitForTimeout(200);
  };

  // ── the viewer: every step ───────────────────────────────────────────────
  await open(fixture({ geo: true }), "geo");
  await page.evaluate(() => document.querySelector('#workspace-bar .ws-tab[data-ws="provenance"]')?.click());
  await page.waitForTimeout(700);
  await page.evaluate(() => window.__EM_DRAG__.select("DOC"));
  await page.waitForSelector("[data-vw-place]", { timeout: 30000 });
  const titleAttr = await page.locator("[data-vw-place]").getAttribute("title");
  ok(E.lang === "en" || /metti in piano/.test(titleAttr), `${E.name} · the viewer's «Place…» says the gesture: «${titleAttr}»`);
  await page.locator("[data-vw-place]").click();
  await waitDrawn();
  await checkStep(true, "viewer · 1 · Scale");
  await shot("viewer-1-scale");
  await scaleByHand(true);
  await checkStep(true, "viewer · 2 · Level");
  ok((await bar(true).locator('[data-pm="step-level"]').textContent()).includes(W.gesture) && (await bar(true).locator('[data-pm-comp="levelling"] .pm-comp-name').textContent()) === W.level,
    `${E.name} · the gesture «${W.gesture}», the component «${W.level}»`);
  await levelByHand(true);
  await shot("viewer-2-level");
  await press(true, "step-position");
  await checkStep(true, "viewer · 3 · Position");
  await shot("viewer-3-position");
  ok(await bar(true).locator('[data-pm-comp="levelling"][data-folded="1"]').count() === 1 && await bar(true).locator('[data-pm-comp="scale"][data-folded="1"]').count() === 1,
    `${E.name} · scale and levelling declared: one line each`);
  await press(true, "to-space");
  await waitDrawn();

  // ── the Space: every step, the four declared ─────────────────────────────
  await declareByWords("position", "the stake P3 of the grid, surveyed with the total station of the 2026 campaign");
  await declareByWords("orientation", "the grid's north, from the total station and the two stakes P1 and P2");
  ok((await D()).admission.placement === "placed" && await bar(false).locator("[data-folded='1']").count() === 4, `${E.name} · Space · the four declared: placed, four lines`);
  for (const [s, label] of [["scale", "1 · Scale"], ["level", "2 · Level"], ["position", "3 · Position"], ["epoch", "4 · Epoch"]]) {
    await press(false, `step-${s}`);
    await checkStep(false, `Space · ${label} (four declared)`);
    await shot(`space-${s}-declared`);
  }
  // opened again: the field as wide as the bar, the sentence whole
  await press(false, "step-position");
  await press(false, "open-position");
  ok(await bar(false).locator("[data-pm=how-position]").count() === 1, `${E.name} · «${(await bar(false).locator("[data-pm=open-orientation]").textContent()).trim()}» opens a declared component again`);
  await checkStep(false, "Space · 3 · Position, one opened again");
  await shot("space-position-opened");
  await bar(false).locator("[data-pm=how-position]").dispatchEvent("change");
  await page.waitForTimeout(200);
  // the words of what is missing: one, then two
  await press(false, "open-levelling");
  await bar(false).locator("[data-pm=origin-levelling]").selectOption("none");
  await page.waitForTimeout(250);
  const one = await bar(false).locator(".pm-refused").first().textContent();
  ok(W.missLevel.test(one), `${E.name} · one missing: «${one}»`);
  await checkStep(false, "Space · the refusal in its sentence");
  await shot("space-refused-levelling");
  for (const c of ["position", "orientation"]) {
    await press(false, `open-${c}`);
    await bar(false).locator(`[data-pm=origin-${c}]`).selectOption("none");
    await page.waitForTimeout(200);
  }
  const three = await bar(false).locator(".pm-refused").first().textContent();
  ok(E.lang === "en" ? /levelling, orientation and position missing/.test(three) : /mancano la messa in piano, l'orientamento e la posizione/.test(three), `${E.name} · three missing: «${three}»`);
  const pageText = await page.evaluate(() => document.body.innerText);
  ok(!/orizzontament|raddrizz/i.test(pageText), `${E.name} · no «orizzontamento» / «raddrizza» on the page`);
  await press(false, "cancel");
  ok(errors.length === 0, `${E.name} · no page error${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await browser.close();
}
server.close();
console.log(`check-pt135-page: ${checks} checks passed`);
