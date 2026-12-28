// MICRO-PT1 (E.D., 2 + 4 Dec 2026) · THE PATTERN — under embargo
// (features.ts: functional-matrix), the lab build only.
//
//   node scripts/check-pattern.mjs
//   (own Vite + own bridge; PLAYWRIGHT_CORE / CHR as check-functional-matrix;
//    skipped, and said, without them. SARMI / TEMPLU_FU add the real case:
//    Sarmizegetusa's landscape with a copy of Templu Mare's test file under
//    the name the landscape cites. SHOTS=<dir> keeps the pictures: the steps
//    1–4 in the tab, three frames of the explosion, a pattern with its
//    sub-patterns.)
//
//   1 · the RULES: the tab's texts only in the LAB_TEXTS blocks (EN + IT), the
//       tab behind PT_ON = FM_ON; no input range left in the steps;
//   2 · the PAGE (villa → castle + stable): the graph window's tabs Matrix
//       [graffe] · Pattern · Graph · DTC · Graphs paradata; «Pattern» mounts
//       the Functional Matrix in the window (the canvas hidden, the mode still
//       the Matrix); the selection shared both ways (a unit of the Matrix found
//       in its brace, a member of a closed pattern in its bubble); ← at step 1
//       lands in the Matrix with the selection; → a step farther with the
//       explosion (data-pt-anim, the burst), none with prefers-reduced-motion;
//       the window's filter hides a type in the tab too; Graph turns it off;
//       embargo off: no tab;
//   3 · the REAL case: Templu Mare in Sarmizegetusa — its scales, and the
//       landscape's city as the step «territory».
//   4 · MICRO-PT2 (E.D. 4 Dec 2026): the symbol READ from the visual rules
//       (em_visual_rules 1.6.51); the steps ARE the declared scales; a
//       network (a unit in every pattern it belongs to, with their number,
//       lit in all, one burst); the role an open vocabulary (Inspector, the
//       double border); closed ≠ empty; Porta Nord and the landscape graph of
//       Sarmizegetusa (the high steps). PORTA overrides the Porta Nord file.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
// MICRO-PT37 · the Palimpsest and the Landscape Matrix are read from their scene (lab hooks), no longer from an SVG
import { clickHit, count, find, geoms, has, lm, waitHits, waitLm } from "./scene-probe.mjs";
import { part } from "./esito.mjs";

const FE = new URL("..", import.meta.url).pathname;
const ROOT = path.resolve(FE, "..");
let checks = 0;
const trace = process.env.CHECK_TRACE ? (w) => console.error(`· ${w}`) : () => {};
const ok = (c, what) => { assert.ok(c, what); checks++; trace(what); };
const eq = (a, b, what) => { assert.deepEqual(a, b, `${what} — got ${JSON.stringify(a)}`); checks++; trace(what); };
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

// ── 1 · the rules ────────────────────────────────────────────────────────────
const main = read("frontend/src/main.ts");
ok(/const PT_ON = FM_ON;/.test(main), "main.ts: the tab Pattern behind PT_ON = FM_ON (functional-matrix, embargo)");
const i18n = read("frontend/src/i18n.ts");
const labBlocks = [...i18n.matchAll(/^  \.\.\.\(LAB_TEXTS \? \{([\s\S]*?)\n  \} : \{\}\),/gm)].map((m) => m[1]);
const openI18n = i18n.replace(/^  \.\.\.\(LAB_TEXTS \? \{[\s\S]*?\n  \} : \{\}\),/gm, "");
const keys = ["mode.pattern", "mode.patternTitle", "mode.braces", "mode.matrixBraces", "mode.matrixBracesTitle",
  "lm.zoom.closer", "lm.zoom.farther", "lm.zoom.toMatrix", "lm.zoom.first", "lm.zoom.last", "lm.zoom.stepOf",
  "fm.bubble.title.one", "fm.bubble.title.other", "fm.bubble.emptyTitle", "fm.bubble.close", "fm.legend.bubble", "fm.legend.empty", "fm.legend.type",
  "fm.shared.one", "fm.shared.other", "fm.steps.aria", "fm.steps.hint", "fm.steps.widest", "fm.role.title", "fm.role.hint",
  "fm.role.none", "fm.role.exemplar", "fm.role.type", "fm.role.other",
  // MICRO-PT3 · the two roles more, the scale's field, the double scale
  "fm.role.variety", "fm.role.variant", "fm.scaleField.title", "fm.scaleField.hint", "fm.scaleField.none",
  "fm.scaleMode.label", "fm.scaleMode.aria", "fm.scaleMode.manual", "fm.scaleMode.manualHint", "fm.scaleMode.distance",
  "fm.scaleMode.distanceHint", "fm.scaleMode.noSpace"];
eq(keys.filter((k) => !(labBlocks.length === 2 && labBlocks.every((b) => b.includes(`"${k}":`)))), [], "PT1's texts in both LAB_TEXTS blocks (EN + IT)");
eq(keys.filter((k) => openI18n.includes(`"${k}"`)), [], "…and none in the open dictionaries");
// A · the name: no «functional unit» left in a visible text of the embargo
// (the relation's own name, «is in functional unit», is the datamodel's)
const left = labBlocks.flatMap((b) => b.split("\n")).filter((l) => /functional units?\b|unità funzional/i.test(l)
  && !/«is in functional unit»|«è nell'unità funzionale»/.test(l) && !/^\s*\/\//.test(l));
eq(left, [], "A · «pattern» in place of «functional unit» in every text under embargo");
ok(!/type = "range"/.test(read("frontend/src/landscape-matrix.ts")), "C · the zoom has no slider any more");
// MICRO-PT2 · the symbol is the rules', not a view's
const rules = JSON.parse(read("frontend/src/assets/em_visual_rules.json"));
const fuRule = rules.node_styles?.FunctionalUnitNodeGroup;
ok(rules.version.localeCompare("1.6.52", "en", { numeric: true }) >= 0 && !!fuRule && !!rules.edge_style?.is_in_functional_unit,
   "PT2/PT3 · em_visual_rules ≥ 1.6.52 vendored: node_styles.FunctionalUnitNodeGroup and edge_style.is_in_functional_unit");
const fmSrc = read("frontend/src/functional-matrix.ts");
ok(!/#8c8c8c/i.test(fmSrc) && !/fill-opacity="0\.1[24]"/.test(fmSrc) && /patternRules\(\)/.test(fmSrc),
   "PT2 · functional-matrix.ts draws from patternRules() (no symbol grey, no veil, no radius cabled)");
ok(/node_styles[\s\S]{0,200}FunctionalUnitNodeGroup/.test(read("frontend/src/pattern-rules.ts")), "PT2 · pattern-rules.ts reads node_styles.FunctionalUnitNodeGroup");
const dmNodes = JSON.parse(read("frontend/src/assets/s3Dgraphy_node_datamodel.json"));
const roleRule = dmNodes.group_nodes.GroupNode.subtypes.FunctionalUnitNodeGroup.properties.pattern_role;
eq([Object.keys(roleRule.values), roleRule.open], [["exemplar", "type", "variety", "variant"], true], "PT2/PT3 · the role: an open vocabulary of the datamodel (exemplar, type, variety, variant)");
eq(["type", "variety", "variant"].map((k) => fuRule.role_modifiers[k].inner_style), ["solid", "dashed", "dotted"],
   "PT3 · the inner line of the double border: type solid, variety dashed, variant dotted (role_modifiers.inner_style)");

// ── 2 · 3 · the page ─────────────────────────────────────────────────────────
const S3D = process.env.S3D ?? path.resolve(ROOT, "../s3Dgraphy");
const py = path.join(S3D, ".venv/bin/python");
let pw = null;
for (const t of [process.env.PLAYWRIGHT_CORE, "playwright-core",
  path.join(ROOT, ".claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js")]) {
  if (!t) continue;
  try { const m = await import(t); pw = m.chromium ? m : m.default; break; } catch { /* next */ }
}
if (!fs.existsSync(py) || !pw) {
  part([!pw && "playwright", !fs.existsSync(py) && "venv"], "the page");
  console.log(`check-pattern: ${checks} checks passed`);
  process.exit(0);
}
const CHR = process.env.CHR ?? `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pattern-")));
const DOC = path.join(dir, "villa-castello.em.json");
fs.copyFileSync(path.join(FE, "testdata/functional-matrix.em.json"), DOC);
const DS = path.resolve(ROOT, "../_datasets");
const SARMI = process.env.SARMI ?? path.join(DS, "Sarmizegetusa/06_EM/LandscapeMatrix/sarmizegetusa-landscape.em.json");
const TEMPLU_FU = process.env.TEMPLU_FU ?? path.join(DS, "templumare-v11/TempluMare_v11_fu-prova.em.json");
let REAL = null;
if (fs.existsSync(SARMI) && fs.existsSync(TEMPLU_FU)) {
  // copies (the datasets are read, never written), the composition's relative path kept
  const land = path.join(dir, "Sarmizegetusa/06_EM/LandscapeMatrix/sarmizegetusa-landscape.em.json");
  fs.mkdirSync(path.dirname(land), { recursive: true });
  fs.mkdirSync(path.join(dir, "templumare-v11"), { recursive: true });
  fs.copyFileSync(SARMI, land);
  fs.copyFileSync(TEMPLU_FU, path.join(dir, "templumare-v11/TempluMare_v11.em.json"));
  REAL = { land, temple: path.join(dir, "templumare-v11/TempluMare_v11.em.json") };
}
const PORTA = process.env.PORTA ?? path.join(DS, "Sarmizegetusa/06_EM/PortaNord/stratiminer_2026-11-21_run1/porta-nord-funzionale.em.json");
let PORTA_COPY = null;
if (fs.existsSync(PORTA)) { PORTA_COPY = path.join(dir, "porta-nord-funzionale.em.json"); fs.copyFileSync(PORTA, PORTA_COPY); }
else part("private", "the North Gate of Sarmizegetusa");
const SHOTS = process.env.SHOTS ?? null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const machine = { S3DGRAPHY_CONSOLE_DIR: path.join(dir, "m/console"), S3DGRAPHY_PROFILES_DIR: path.join(dir, "m/profiles"),
  S3DGRAPHY_EXTENSIONS_DIR: path.join(dir, "m/extensions"), S3DGRAPHY_PLUGINS_DIR: path.join(dir, "m/plugins"),
  EM_VOCABULARIES_DIR: path.join(dir, "m/vocab"), EM_BRIDGE_STATE_DIR: path.join(dir, "m/state") };
const bport = await freePort();
const bridge = spawn(py, [path.join(ROOT, "tools/em_bridge.py"), "--port", String(bport), "--fs-root", dir, "--s3dgraphy", path.join(S3D, "src")],
  { env: { ...process.env, ...machine }, stdio: ["ignore", "ignore", "pipe"] });
const B = `http://127.0.0.1:${bport}`;
let vite = null;
let PORT = process.env.PORT;
if (!PORT) {
  PORT = String(await freePort());
  vite = spawn(process.execPath, [path.join(FE, "node_modules/vite/bin/vite.js"), "--port", PORT, "--strictPort"],
    { cwd: FE, stdio: "ignore", env: { ...process.env, EM_PROFILE: "lab" } });
}
const stop = () => { try { bridge.kill(); } catch { /* gone */ } try { vite?.kill(); } catch { /* gone */ } };
process.on("exit", stop);
for (let i = 0; i < 240; i++) {
  let up = 0;
  try { if ((await fetch(`${B}/health`)).ok) up++; } catch { /* not yet */ }
  try { if ((await fetch(`http://localhost:${PORT}/em/studio/`)).ok) up++; } catch { /* not yet */ }
  if (up === 2) break;
  await new Promise((r) => setTimeout(r, 500));
}

const browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
async function open(files, { embargo = true, lang = "it", reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, reducedMotion: reduced ? "reduce" : "no-preference" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  await page.addInitScript(([on, l]) => {
    if (on) window.__EM_EMBARGO__ = true;
    if (!sessionStorage.getItem("pt-probe")) {
      localStorage.clear();
      localStorage.setItem("emstudio.locale", l);
      sessionStorage.setItem("pt-probe", "1");
    }
  }, [embargo, lang]);
  await page.goto(`http://localhost:${PORT}/em/studio/?bridge=${encodeURIComponent(B)}`);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 120000 });
  for (const f of files) {
    const doc = JSON.parse(fs.readFileSync(f, "utf8"));
    const before = await page.evaluate(() => window.__EM_DRAG__.activeSlot?.().slots.length ?? 0);
    await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [doc, f]);
    await page.waitForFunction((n) => (window.__EM_DRAG__.activeSlot?.().slots.length ?? 1) > n, before, { timeout: 120000 });
  }
  await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes?.length ?? 0) > 5, null, { timeout: 120000 });
  return { ctx, page, errors };
}
// MICRO-PT36 · the Palimpsest is a SCENE (palimpsest-scene.ts): a click is a POINT
// of the page, asked to the scene's geometry (`fmGeom()`), and the drawing's
// hit test finds what is there — an event with no point touches nothing (a point out of
// view is clicked as the old element was, on the drawing that holds it)
const sceneClick = (page, q, n = 1) => page.evaluate(([q, n]) => {
  const g = window.__EM_DRAG__.fmGeom();
  const h = g?.hits.find((x) => x.id === q.id && x.kind === q.kind && !(q.master && x.appearance) && (q.lane == null || (x.box ?? "").startsWith(q.lane + "|")));
  const p = h ? (q.at === "fold" ? h.fold : h.grab) : null;
  if (!p) return false;
  // the drawing that holds the scene (as fmGeom: the first one on screen) takes the click at that point
  // (asked again for each click: a selection draws it anew)
  const wrap = () => [...document.querySelectorAll(".fm-on-scene, .fm-scroll")].find((w) => w.__fmScene && !w.__fmScene.pal.lm && w.offsetWidth > 0);
  for (let i = 0; i < n; i++) wrap().dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: p.x, clientY: p.y }));
  return true;
}, [q, n]);
// MICRO-PT37 · the geometry of the tab's drawing (fold default, scale step) with its hits
const ptGeoms = (page) => geoms(page, ".pt-layer");
const H = (page, fn, arg) => page.evaluate(fn, arg);
const shot = async (page, name, sel = ".pt-layer") => {
  if (!SHOTS) return;
  // by its box (the layer redraws on an answer: a held element may be gone);
  // MICRO-PT37 · a query of the scene (a work): its page box, with a margin
  const box = typeof sel === "string" ? await page.evaluate((q) => { const r = document.querySelector(q)?.getBoundingClientRect();
    return r && r.width && r.height ? { x: Math.max(0, r.x), y: Math.max(0, r.y), width: r.width, height: r.height } : null; }, sel)
    : await (async () => { const h = (await find(page, sel))[0]; return h ? { x: Math.max(0, h.page.x - 40), y: Math.max(0, h.page.y - 30), width: h.page.w + 80, height: h.page.h + 60 } : null; })();
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), ...(box ? { clip: box } : {}) });
};
// MICRO-PT4 · the tab opens on circles: «Open all» gives the braces of PT1–PT3
const openAll = async (page) => {
  const b = page.locator('.pt-layer [data-fm-fold-all="open"]').first();
  if (!(await b.count())) return;
  await b.click();
  await page.waitForSelector('.pt-layer .fm-scroll[data-fm-fold-default="open"], .pt-layer .lm-scroll', { timeout: 10000 }).catch(() => {});
};
// MICRO-PT11 · the tabs are a VIEW SELECTOR now (← name ▾ →, a list): «tab(k)» waits
// for the selector, «goTab» picks the view; the braces a toggle beside it
// MICRO-PT143 · …and the selector is the FACETS: the bar chooses the facet, the
// second row its view — Pattern is the Work facet's second view («Works»)
const tab = () => '.tile-bar .facet-chip[data-facet="work"]';
const VIEW_OF = { pattern: ["work", "pattern"], matrix: ["matrix", "matrix"], graphs: ["matrix", "graphs"], graph: ["graph", null], dtc: ["dtc", null], landscape: ["landscape", null] };
const goTab = async (page, key) => {
  const [facet, view] = VIEW_OF[key];
  await page.evaluate((f) => { const c = document.querySelector(`.tile-bar .facet-chip[data-facet="${f}"]`); if (c && c.getAttribute("aria-pressed") !== "true") c.click(); }, facet);
  if (!view) return;
  await page.waitForSelector(`.facet-row-host [data-facet-view-to="${view}"]`, { timeout: 20000 });
  await page.evaluate((v) => { const b = document.querySelector(`.facet-row-host [data-facet-view-to="${v}"]`); if (b && b.getAttribute("aria-pressed") !== "true") b.click(); }, view);
};
const curView = (page) => H(page, () => document.querySelector(".facet-row-host .win-facet-view")?.dataset.facetView ?? null);
const level = (page) => H(page, () => document.querySelector(".pt-on [data-fm-zoom-label]")?.getAttribute("data-fm-zoom-label") ?? null);
const waitStep = (page, x, timeout = 20000) => page.waitForFunction((v) => document.querySelector(".pt-on [data-fm-zoom-label]")?.getAttribute("data-fm-zoom-label") === v, x, { timeout });

try {
  // ── 2 · the page ──
  {
    const { ctx, page, errors } = await open([DOC]);
    const win = await H(page, () => window.__EM_DRAG__.activeWinId());
    await page.waitForSelector(tab("pattern"), { timeout: 60000 });
    eq(await H(page, () => [...document.querySelectorAll(".tile-bar .facet-chip")].map((o) => o.dataset.facet)),
       ["matrix", "graph", "hdt", "dtc", "work", "landscape"],
       "PT143 · the facets in the bar: Matrix · Grafo · HDT · DTC · Work · Landscape (the views are their options)");
    eq(await H(page, () => [...document.querySelectorAll(".facet-row-host [data-facet-view-to]")].map((b) => b.dataset.facetViewTo)), ["matrix", "graphs"],
       "PT143 · the Matrix's views in the second row: by epochs · Paradata graph (PT32)");
    ok(await H(page, () => !!document.querySelector(".facet-row-host [data-braces]") && !document.querySelector('[data-facet="braces"], [data-facet-view-to="braces"]')),
       "PT11 · the braces are not a view: a toggle of the Matrix among its options");
    // the selection of the Matrix, then the tab
    await H(page, () => window.__EM_DRAG__.select("USM1"));
    await goTab(page, "pattern");
    eq(await H(page, () => document.querySelector('.facet-row-host [data-facet-view-to="pattern"]')?.textContent.trim()), "Works", "«Works» (MICRO-PT44: the view of the works; «Pattern» is kept for the catalogue of the patterns), in Italian too — the Work facet's second view (PT143)");
    await waitHits(page, { scope: ".pt-layer", kind: "unit" }, { timeout: 60000 });
    const st = await H(page, (w) => window.__EM_DRAG__.pattern(w), win);
    eq([st.on, st.mode, st.layer], [true, "matrix", true], "Pattern on: the layer mounted, the window's mode still the Matrix underneath");
    ok(await H(page, () => getComputedStyle(document.querySelector(".tile-area.pt-on > canvas")).display === "none"),
       "…the canvas of the Matrix hidden under it");
    eq(await curView(page), "pattern", "…the second row says the view Works (Pattern)");
    // MICRO-PT2 · the steps are the scales the patterns declare, from the widest
    eq(await H(page, () => document.querySelector(".pt-on [data-fm-scale-steps]")?.getAttribute("data-fm-scale-steps")), "building room",
       "PT2 · villa → castle: two steps, «edificio» and «ambiente» (the scales declared)");
    eq([await level(page), await H(page, () => { const e = document.querySelector(".pt-on .lm-zoom-label"); return (e?.tagName === "SELECT" ? e.selectedOptions[0]?.textContent : e?.textContent)?.trim(); })], ["building", "edificio"],
       "…the first one the widest, named by the vocabulary (fm.scale.building)");
    // MICRO-PT4 · the scale selector in the window's HEAD (← name ▾ →), none left in the layer
    ok(await H(page, () => !!document.querySelector(".pt-on .facet-row-host [data-fm-head-steps] select[data-fm-scale-pick]") && !document.querySelector(".pt-layer .fm-zoombar")),
       "PT4 · the scale selector is in the window's head (a list between ← and →), the layer has no row of steps");
    ok(await H(page, () => !document.querySelector(".pt-layer .fm-legend-fold")), "PT4 · no legend strip in the layer (it is a section of the legend panel)");
    // MICRO-PT4 · the patterns of the step are CIRCLES until opened
    ok(await has(page, { scope: ".pt-layer", kind: "bubble", id: "CASTLE" })
       && !(await ptGeoms(page)).some((g) => g.wrap.foldDefault === "closed" && g.hits.some((h) => h.kind === "brace" && h.id === "CASTLE")),
       "PT4 · at «edificio» the castle is a circle (the patterns of the step closed by default)");
    // MICRO-PT6 (E.D.: the circles are nodes) · ONE click selects the circle, it stays a circle
    ok(await sceneClick(page, { id: "CASTLE", kind: "bubble" }), "PT36 · the castle's circle is in the scene (fmGeom), clicked at its point");
    await waitHits(page, { scope: ".pt-layer", kind: "bubble", id: "CASTLE", facts: { selected: true } }, { timeout: 10000 });
    ok(true, "PT6 · a click on the circle SELECTS it (a node like a unit), it stays a circle");
    // …two clicks in time open it into its braces (the selection redraws: the double click by time)
    await sceneClick(page, { id: "CASTLE", kind: "bubble" }, 2);
    await waitHits(page, { scope: ".pt-layer", kind: "brace", id: "CASTLE" }, { timeout: 10000 });
    ok(true, "PT6 · two clicks on the circle (a double click) open it into its braces");
    // the clicks selected the castle: the Matrix's selection (USM1) back for what follows
    await H(page, () => window.__EM_DRAG__.select("USM1"));
    await page.locator('.pt-layer [data-fm-fold-all="close"]').click();
    await waitHits(page, { scope: ".pt-layer", kind: "bubble", id: "CASTLE" }, { timeout: 10000 });
    ok(true, "PT4 · «Close all»: the castle a circle again");
    await page.focus(".pt-layer");
    await page.keyboard.press("+");
    await page.waitForFunction(() => (window.__EM_DRAG__.fmGeomAll(".pt-layer") ?? []).some((g) => g.wrap.foldDefault === "open" && g.hits.some((h) => h.kind === "brace" && h.id === "CASTLE")), null, { timeout: 10000 });
    ok(true, "PT4 · + (the focus on the tab) = «Open all»: every pattern of the step in its braces");
    // the legend panel: its section «Pattern», no relations
    await page.locator(".pt-on .graph-legend-btn").first().click();
    await page.waitForSelector('.pt-on .graph-legend [data-gl-section="pattern"] [data-fm-legend="bubble"]', { timeout: 10000 });
    ok(await H(page, () => !document.querySelector(".pt-on .graph-legend .gl-list")), "PT4 · the legend panel has the section «Pattern» (the strip's items), no relations listed");
    await page.locator(".pt-on .graph-legend .gl-close").click();
    ok((await count(page, { scope: ".pt-layer", kind: "bubble", id: "HALL" })) + (await count(page, { scope: ".pt-layer", kind: "bubble", id: "TOWER" })) === 2,
       "…opened, at «edificio» the rooms are bubbles inside the castle (← explodes them)");
    ok((await count(page, { scope: ".pt-layer", kind: "inst", id: "USM1", facts: { selected: true } })) >= 2,
       "the selection of the Matrix found in the tab: USM1 marked in each brace that reads it (villa, castle)");
    // a member of a closed pattern: found in its bubble
    const stores = (await H(page, () => window.__EM_DRAG__.functionalMatrix())).answer.units.find((u) => u.id === "STORES");
    const m = stores.members[0].id;
    await H(page, (x) => window.__EM_DRAG__.select(x), m);
    await waitHits(page, { scope: ".pt-layer", kind: "unit", id: "STORES", facts: { holdsSel: true } }, { timeout: 20000 });
    ok(true, `a member of the closed «magazzini» (${m}) selected: its bubble marked as holding it`);
    await shot(page, "pt-1-villa-castello-bolla");
    // a click on a brace in the tab selects for the Matrix too (the one selection)
    await sceneClick(page, { id: "VILLA", kind: "brace", master: true });
    await page.waitForFunction(() => window.__EM_DRAG__.selected()?.[0] === "VILLA", null, { timeout: 10000 });
    ok(true, "a click on a brace in the tab selects it (the Matrix's selection)");
    // the window's filter: a type hidden in the Matrix is hidden in the tab
    const usvBefore = await count(page, { scope: ".pt-layer", kind: "inst", id: "USV6" });
    ok(usvBefore > 0, "the castle's USV6 drawn in the tab");
    const lens = await H(page, (w) => window.__EM_DRAG__.lens(w), win);
    const usvLeaf = await H(page, () => window.__EM_DRAG__.leafOf("USVs"));
    if (lens && usvLeaf) {
      await H(page, ([w, l]) => window.__EM_DRAG__.setLeavesOf(w, l), [win, lens.leaves.filter((x) => x !== usvLeaf)]);
      await waitHits(page, { scope: ".pt-layer", kind: "inst", id: "USV6" }, { op: "==", n: 0, timeout: 10000 });
      ok(true, `the window's filter without ${usvLeaf}: USV6 gone from the tab too`);
      await H(page, ([w, l]) => window.__EM_DRAG__.setLeavesOf(w, l), [win, lens.leaves]);
      await waitHits(page, { scope: ".pt-layer", kind: "inst", id: "USV6" }, { timeout: 10000 });
      ok(true, "…and back with the filter");
    } else ok(false, `the hooks of the filter (lens ${!!lens}, leafOf ${usvLeaf})`);
    // ← from «edificio»: «ambiente»; then ← is the Matrix, the selection along
    await page.locator('.pt-on [data-fm-step="detail"]').first().click();
    await waitStep(page, "room");
    await page.waitForFunction(() => !document.querySelector(".pt-layer")?.dataset.ptAnim, null, { timeout: 10000 });
    ok(await has(page, { scope: ".pt-layer", kind: "brace", id: "TOWER" }) || await has(page, { scope: ".pt-layer", kind: "brace", id: "STORES" }),
       "PT2 · ← «ambiente»: the rooms are the roots now, open with their members");
    const back = page.locator('.pt-on [data-fm-step="detail"]').first();
    eq(await back.getAttribute("data-fm-step-to"), "matrix", "at the closest scale, ← is «the Matrix with its units»");
    ok(/Matrix/.test(await back.getAttribute("aria-label")), "…and says so");
    await H(page, () => window.__EM_DRAG__.select("USM2"));
    await back.click();
    await page.waitForFunction((w) => !window.__EM_DRAG__.pattern(w).on, win, { timeout: 10000 });
    const landed = await H(page, (w) => window.__EM_DRAG__.pattern(w), win);
    eq([landed.on, landed.mode, landed.layer], [false, "matrix", false], "← landed in the Matrix: the tab off, its layer gone");
    eq(await H(page, () => window.__EM_DRAG__.selected()), ["USM2"], "…the selection brought along");
    ok(await H(page, () => getComputedStyle(document.querySelector(".tile-area > canvas:not(.win-overview)")).display !== "none"),
       "…the Matrix's canvas back");
    // → a step farther, with the explosion
    await goTab(page, "pattern");
    await page.waitForSelector(".pt-on [data-fm-step]", { timeout: 20000 });
    await H(page, () => { window.__EM_PT_ANIM_MS__ = 1600; });
    await page.locator('.pt-on [data-fm-step="whole"]').first().click();
    await page.waitForFunction(() => document.querySelector(".pt-layer")?.dataset.ptAnim === "out", null, { timeout: 10000 });
    ok(await H(page, () => !!document.querySelector(".pt-layer .pt-burst")), "→ a step farther: the gathering plays (data-pt-anim out, the burst)");
    eq(await level(page), "building", "…on «edificio»");
    await page.waitForFunction(() => !document.querySelector(".pt-layer")?.dataset.ptAnim, null, { timeout: 10000 });
    ok(true, "…and ends");
    // ← towards the detail: the explosion, three frames
    await page.locator('.pt-on [data-fm-step="detail"]').first().click();
    await page.waitForFunction(() => document.querySelector(".pt-layer")?.dataset.ptAnim === "in", null, { timeout: 10000 });
    ok(true, "← towards the detail: the explosion (data-pt-anim in)");
    for (const [i, ms] of [[1, 120], [2, 600], [3, 1100]]) {
      await page.waitForTimeout(i === 1 ? ms : ms - [0, 120, 600][i - 1]);
      await shot(page, `pt-3-esplosione-${i}`);
    }
    await page.waitForFunction(() => !document.querySelector(".pt-layer")?.dataset.ptAnim, null, { timeout: 10000 });
    eq(await level(page), "room", "…back on «ambiente»");
    // the keys on the focused tab
    await page.focus(".pt-layer");
    await page.keyboard.press("ArrowRight");
    await waitStep(page, "building", 10000);
    ok(true, "→ on the focused tab: a step farther");
    await page.focus(".pt-layer");
    await page.keyboard.press("ArrowLeft");
    await waitStep(page, "room", 10000);
    ok(true, "← back");
    // Graph from the tab: the tab off, the Graph on
    await goTab(page, "graph");
    await page.waitForFunction((w) => { const s = window.__EM_DRAG__.pattern(w); return !s.on && s.mode === "graph"; }, win, { timeout: 10000 });
    ok(true, "Graph from the tab: the tab off, the window in Graph");
    eq(errors, [], "no page error");
    await ctx.close();
  }
  // prefers-reduced-motion: no animation
  {
    const { ctx, page, errors } = await open([DOC], { reduced: true });
    await page.waitForSelector(tab("pattern"), { timeout: 60000 });
    await goTab(page, "pattern");
    await page.waitForSelector(".pt-on [data-fm-step]", { timeout: 20000 });
    await page.locator('.pt-on [data-fm-step="detail"]').first().click();
    await page.waitForFunction(() => document.querySelector(".pt-layer")?.dataset.ptAnim === "none", null, { timeout: 10000 });
    ok(await H(page, () => !document.querySelector(".pt-layer .pt-burst")), "prefers-reduced-motion: the step at once, no burst");
    eq(errors, [], "reduced motion: no page error");
    await ctx.close();
  }
  // embargo off: no tab
  {
    const { ctx, page } = await open([DOC], { embargo: false });
    await page.waitForSelector('.tile-bar .facet-chip[data-facet="matrix"]', { timeout: 60000 });   // MICRO-PT143 · the facets
    eq(await page.locator('[data-mode="pattern"], [data-mode="braces"], .pt-layer').count(), 0, "embargo off: no tab Pattern, no braces");
    ok(await H(page, () => typeof window.__EM_DRAG__.pattern === "undefined"), "embargo off: no hook");
    await ctx.close();
  }

  // ── 3 · the real case: the four steps in the tab ──
  if (REAL) {
    const r = await open([REAL.temple, REAL.land]);
    const page = r.page;
    // the temple active, its window to the tab
    await H(page, () => { const D = window.__EM_DRAG__; D.activateSlot(D.activeSlot().slots.find((s) => s.graphId === "6af9866e-96a9-5c99-a6b1-78524ae2e2c2").id); });
    const win = await H(page, () => window.__EM_DRAG__.activeWinId());
    await H(page, (w) => window.__EM_DRAG__.setPattern(w, true), win);
    await waitHits(page, { scope: ".pt-layer", kind: "unit" }, { timeout: 120000 });
    await openAll(page);   // MICRO-PT4 · the old cases read the patterns of the step open
    const a = (await H(page, () => window.__EM_DRAG__.functionalMatrix())).answer;
    const id = Object.fromEntries(a.units.map((u) => [u.name, u.id]));
    // a pattern with sub-patterns, closed: the temple's bubble with its rooms inside
    await sceneClick(page, { id: id.tempio, kind: "brace", master: true, at: "fold" });
    await waitHits(page, { scope: ".pt-layer", kind: "bubble", id: id.tempio }, { timeout: 20000 });
    const subs = (await find(page, { scope: ".pt-layer", kind: "sub", in: id.tempio })).map((h) => h.id);
    ok(subs.includes(id.cortile) && subs.includes(id["aedes (podio e cella)"]),
       `the temple closed: a bubble, its sub-patterns circles inside (${subs.length}), the courtyard's platform inside the courtyard`);
    ok((await find(page, { scope: ".pt-layer", kind: "sub", in: id.cortile })).some((h) => h.within.includes(id.tempio)),
       "…circles in the circle: the platform inside the courtyard inside the temple");
    await shot(page, "pt-4-templu-sottopattern", { scope: ".pt-layer", kind: "bubble", id: id.tempio });
    await shot(page, "pt-5-passo-1");
    await H(page, (t) => window.__EM_DRAG__.select(t), id.tempio);
    // MICRO-PT2 · Templu Mare declares building · room · component; the landscape
    // open gives the territory (its city), as the Cube does
    eq(await H(page, () => document.querySelector(".pt-on [data-fm-scale-steps]")?.getAttribute("data-fm-scale-steps")),
       "territory building room component", "PT2 · Templu Mare in Sarmizegetusa: territorio (the landscape) · edificio · ambiente · componente");
    await page.locator('.pt-on [data-fm-step="whole"]').first().click();
    await waitStep(page, "territory", 60000);
    await waitLm(page, ".pt-layer", "(g) => g.rows.length > 0", 120000);
    await page.waitForFunction(() => !document.querySelector(".pt-layer")?.dataset.ptAnim, null, { timeout: 10000 });
    ok((await lm(page, ".pt-layer")).rows.some((r) => r.facts.bubble === true), "«territorio»: the landscape's handles are bubbles");
    await shot(page, "pt-5-passo-territorio");
    eq((await lm(page, ".pt-layer")).columns.length, 25, "«territorio», the city: the 25 sites of Sarmizegetusa");
    for (const [sc, name] of [["building", "edificio"], ["room", "ambiente"], ["component", "componente"]]) {
      await page.locator('.pt-on [data-fm-step="detail"]').first().click();
      await waitStep(page, sc, 60000);
      await page.waitForFunction(() => !document.querySelector(".pt-layer")?.dataset.ptAnim, null, { timeout: 10000 });
      ok((await ptGeoms(page)).some((g) => g.wrap.scaleStep === sc && g.hits.some((h) => h.kind === "bubble" || h.kind === "brace")), `← «${name}»: its patterns drawn`);
      await shot(page, `pt-5-passo-${name}`);
    }
    eq(await page.locator('.pt-on [data-fm-step="detail"]').first().getAttribute("data-fm-step-to"), "matrix", "…and after «componente» the Matrix");
    eq(r.errors, [], "the real case: no page error");
    await r.ctx.close();
  } else {
    part("private", "the real case: the datasets");
  }

  // ── 4 · MICRO-PT2 ──
  // 4a · closed ≠ empty (villa → castle): the castle at «edificio» holds the
  //      hall and the tower (no member read: «?», no fill) and the stores
  //      (closed by the zoom: a veil, the number)
  {
    const { ctx, page, errors } = await open([DOC]);
    const win = await H(page, () => window.__EM_DRAG__.activeWinId());
    await H(page, (w) => window.__EM_DRAG__.setPattern(w, true), win);
    await waitHits(page, { scope: ".pt-layer", kind: "unit", id: "CASTLE" }, { timeout: 60000 });
    await openAll(page);   // MICRO-PT4 · the old cases read the patterns of the step open
    const look = {};
    for (const u of ["HALL", "TOWER", "STORES"]) {
      const f = (await find(page, { scope: ".pt-layer", kind: "bubble", id: u }))[0]?.facts;
      // the disc's dash as the SVG wrote it (none: null)
      look[u] = f ? { empty: f.empty === true, fill: f.fill, op: Number(f.fillOpacity), dash: f.dash || null, n: f.count } : null;
    }
    ok(look.HALL?.empty && look.HALL.fill === "none" && look.HALL.n === "?" && look.TOWER?.empty,
       `4a · the hall and the tower: content not known — no fill, «?» (${JSON.stringify(look.HALL)})`);
    ok(look.STORES && !look.STORES.empty && look.STORES.fill !== "none" && Math.abs(look.STORES.op - fuRule.pattern.closed.fill_opacity) < 1e-6 && /^\d+$/.test(look.STORES.n),
       `4a · the stores: closed by the zoom — the veil of the rules (${fuRule.pattern.closed.fill_opacity}) and the number ${look?.STORES?.n}`);
    ok(look.HALL.dash !== look.STORES.dash || look.HALL.fill !== look.STORES.fill, "4a · the two read apart at a glance (fill and mark differ)");
    await shot(page, "pt2-4a-chiusa-e-vuota", { scope: ".pt-layer", kind: "unit", id: "CASTLE" });
    // 4b · the role, written from the Inspector (an open vocabulary)
    await H(page, () => window.__EM_DRAG__.select("STORES"));
    const roleSel = '[data-insp-pattern-role="STORES"] select';
    await page.waitForSelector(roleSel, { timeout: 20000 });
    eq(await H(page, (q) => [...document.querySelector(q).options].map((o) => o.value), roleSel), ["", "exemplar", "type", "variety", "variant"],
       "4b · the Inspector's role: «— not said» and the terms of the datamodel's vocabulary");
    await page.selectOption(roleSel, "type");
    await waitHits(page, { scope: ".pt-layer", kind: "unit", id: "STORES", facts: { double: true } }, { timeout: 20000 });
    const docRole = await H(page, () => JSON.parse(window.__EM_DRAG__.docJson()).graphs.VC.nodes.find((n) => n.id === "STORES").data.pattern_role);
    eq(docRole, "type", "4b · «tipo» chosen: data.pattern_role written, the bubble with the double border (role_modifiers.type)");
    await shot(page, "pt2-4b-tipo", { scope: ".pt-layer", kind: "unit", id: "CASTLE" });
    await page.selectOption(roleSel, "");
    await waitHits(page, { scope: ".pt-layer", kind: "unit", id: "STORES", facts: { double: true } }, { op: "==", n: 0, timeout: 20000 });
    ok(true, "4b · «— not said»: the key removed, a single border again");
    // 4d · MICRO-PT3 · «variety»: the double border, the inner line dashed
    await page.selectOption(roleSel, "variety");
    await waitHits(page, { scope: ".pt-layer", kind: "unit", id: "STORES", facts: { double: true } }, { timeout: 20000 });
    eq((await find(page, { scope: ".pt-layer", kind: "unit", id: "STORES", facts: { double: true } }))[0]?.facts.innerDash, "4 2.5",
       "4d · PT3 · «varietà»: the double border, the inner line dashed");
    await shot(page, "pt3-4d-varieta", { scope: ".pt-layer", kind: "unit", id: "CASTLE" });
    await page.selectOption(roleSel, "");
    // 4e · MICRO-PT3 · the scale's field in the Inspector of the pattern
    const scaleSel = '[data-insp-pattern-scale="STORES"] select';
    await page.waitForSelector(scaleSel, { timeout: 20000 });
    eq(await H(page, (q) => [...document.querySelector(q).options].map((o) => o.value), scaleSel), ["", "region", "territory", "settlement", "complex", "building", "room", "component"],
       "4e · PT3 · the Inspector's scale: «— not declared» and the seven classes of the datamodel (PT6: «region» above territory; PT10, deliberate: «settlement» between territory and complex)");
    eq(await H(page, (q) => document.querySelector(q).value, scaleSel), "room", "4e · …showing the declared scale of the stores");
    // 4f · MICRO-PT3 · «Scale: manual · from the distance» in the tab's row
    const sw = await H(page, () => { const b = document.querySelector(".pt-on [data-fm-scale-mode]");
      return b ? { mode: b.dataset.fmScaleMode, space: b.dataset.fmScaleModeSpace, to: [...b.querySelectorAll("[data-fm-scale-mode-to]")].map((x) => x.dataset.fmScaleModeTo) } : null; });
    eq(sw, { mode: "manual", space: "0", to: ["manual", "distance"] }, "4f · PT3 · the switch of the row: manual by default, no Space open");
    const pick = await H(page, async () => {
      const m = await import("/em/studio/src/functional-matrix.ts");
      const st = ["building", "room", "component"];
      return [m.fmStepFromShares(st, { building: [0.9], room: [0.5, 0.3], component: [0.4] }, null),
              m.fmStepFromShares(st, { building: [0.6], room: [0.3], component: [0.1] }, null),
              m.fmStepFromShares(st, { building: [0.3], room: [0.1], component: [0.02] }, null),
              m.fmStepFromShares(st, { building: [0.1], room: [0.03], component: [0.01] }, null),
              m.fmStepFromShares(st, { building: [0.6], room: [0.22], component: [0.1] }, "room"),
              m.fmStepFromShares(st, { building: [0.6], room: [0.27], component: [0.27] }, "room")];
    });
    eq(pick, ["component", "room", "building", "building", "room", "room"],
       "4f · PT3 · the step from the screen: the narrowest scale filling a quarter, a margin around the current one");
    // MICRO-SP6 p.3 · above the widest declared scale the landscape's city
    // (a first step that measures nothing): every declared scale is passed
    // first, the city under HALF the threshold, a margin to come back
    const land = await H(page, async () => {
      const m = await import("/em/studio/src/functional-matrix.ts");
      const st = ["territory", "building", "room", "component"];
      return [m.fmStepFromShares(st, { building: [0.2], room: [0.1], component: [0.02] }, "room"),
              m.fmStepFromShares(st, { building: [0.1], room: [0.04], component: [0.01] }, "building"),
              m.fmStepFromShares(st, { building: [0.15], room: [0.05], component: [0.01] }, "territory"),
              m.fmStepFromShares(st, { building: [0.2], room: [0.07], component: [0.01] }, "territory"),
              m.fmStepFromShares(["room"], { room: [0.01] }, "room"),
              m.fmScaleMode("no-such-window"), m.fmScaleModeChosen("no-such-window")];
    });
    eq(land, ["building", "territory", "territory", "building", "room", "manual", false],
       "4f · SP6 · from the distance: room → building before the city; the city under half the threshold, back with a margin; one scale stays; no Space open → manual, not chosen");
    // MICRO-SP6 p.3 · ONE declared scale (the stores of the villa are «room», the castle «building»: two; here a
    // single-scale answer is read on the switch's words): the switch's reason and «create one…» exist in both languages
    ok(await H(page, async () => { const i = await import("/em/studio/src/i18n.ts");
      return ["fm.scaleMode.singleLine", "fm.scaleMode.single", "fm.scaleMode.create"].every((k) => i.t(k) !== k); }),
       "4f · SP6 · the off switch's words are there");
    eq(errors, [], "4a–4b: no page error");
    await ctx.close();
  }
  // 4c · a NETWORK, not a tree: Templu Mare fu-prova (SU003 in four patterns)
  if (REAL) {
    const { ctx, page, errors } = await open([REAL.temple]);
    const win = await H(page, () => window.__EM_DRAG__.activeWinId());
    await H(page, (w) => window.__EM_DRAG__.setPattern(w, true), win);
    await waitHits(page, { scope: ".pt-layer", kind: "unit" }, { timeout: 120000 });
    await openAll(page);   // MICRO-PT4 · the old cases read the patterns of the step open
    const a = (await H(page, () => window.__EM_DRAG__.functionalMatrix())).answer;
    const real = JSON.parse(fs.readFileSync(REAL.temple, "utf8"));
    const byName = Object.fromEntries(Object.values(real.graphs)[0].nodes.map((n) => [n.name, n.id]));
    const su003 = byName.SU003;
    const readers = a.readers[su003] ?? [];
    const shared = Object.entries(a.readers).filter(([, r]) => r.length > 1);
    eq(readers.length, 4, "4c · SU003 is read by four patterns (rudere, tempio restaurato, portico, cortile)");
    console.log(`  measure · Templu Mare fu-prova: ${shared.length} units in more than one pattern (max ${Math.max(...shared.map(([, r]) => r.length))})`);
    // at «edificio»: SU003 in the ruin and in the restored temple
    eq(await level(page), "building", "4c · the first step «edificio»");
    let inst = (await find(page, { scope: ".pt-layer", kind: "inst", id: su003 })).map((h) => (h.facts.shared == null ? null : String(h.facts.shared)));
    ok(inst.length >= 2 && inst.every((x) => x === "4"), `4c · «edificio»: SU003 in each building that reads it (${inst.join(",")} patterns)`);
    // MICRO-PT22 (visual rules 1.6.64, shared_member.mark none) · no number on the instances
    eq(await count(page, { scope: ".pt-layer", kind: "inst", facts: { sharedMark: true } }), 0, "4c · PT22: no number drawn on any instance");
    await H(page, (u) => window.__EM_DRAG__.select(u), su003);
    await waitHits(page, { scope: ".pt-layer", kind: "inst", id: su003, facts: { selected: true } }, { n: 2, timeout: 20000 });
    const lit = { sel: await count(page, { scope: ".pt-layer", kind: "inst", id: su003, facts: { selected: true } }),
      all: await count(page, { scope: ".pt-layer", kind: "inst", id: su003 }),
      holds: (await find(page, { scope: ".pt-layer", facts: { holdsSel: true } })).map((h) => h.id) };
    ok(lit.sel === lit.all && lit.holds.length >= 2,
       `4c · selected: lit in every drawing (${lit.sel}/${lit.all}) and every closed pattern holding it ringed (${lit.holds.length})`);
    await shot(page, "pt2-4c-condivisa-edificio");
    // the explosion treats it as one unit: ONE burst
    await H(page, () => { window.__EM_PT_ANIM_MS__ = 1600; });
    await page.locator('.pt-on [data-fm-step="detail"]').first().click();
    await page.waitForFunction(() => document.querySelector(".pt-layer")?.dataset.ptAnim === "in", null, { timeout: 10000 });
    eq(await H(page, () => document.querySelectorAll(".pt-layer .pt-burst").length), 1, "4c · ← with the shared unit selected: one burst, not one per drawing");
    await page.waitForFunction(() => !document.querySelector(".pt-layer")?.dataset.ptAnim, null, { timeout: 10000 });
    await waitStep(page, "room");
    inst = (await find(page, { scope: ".pt-layer", kind: "inst", id: su003, facts: { selected: true } })).map((h) => h.fu);
    ok(inst.length >= 2, `4c · «ambiente»: SU003 in the portico and in the courtyard, lit in both (${inst.length})`);
    await shot(page, "pt2-4c-condivisa-ambiente");
    // and the landing: ONE unit in the Matrix
    await page.locator('.pt-on [data-fm-step="detail"]').first().click();
    await waitStep(page, "component");
    await page.locator('.pt-on [data-fm-step="detail"]').first().click();
    await page.waitForFunction((w) => !window.__EM_DRAG__.pattern(w).on, win, { timeout: 10000 });
    eq(await H(page, () => window.__EM_DRAG__.selected()), [su003], "4c · the landing in the Matrix: SU003, one unit, selected");
    eq(errors, [], "4c: no page error");
    await ctx.close();
  }
  // 4d · the steps of Porta Nord (complex · building · component, a pattern without scale)
  if (PORTA_COPY) {
    const { ctx, page, errors } = await open([PORTA_COPY]);
    const win = await H(page, () => window.__EM_DRAG__.activeWinId());
    await H(page, (w) => window.__EM_DRAG__.setPattern(w, true), win);
    await page.waitForSelector(".pt-on [data-fm-scale-steps]", { timeout: 120000 });
    await openAll(page);   // MICRO-PT4 · the old cases read the patterns of the step open
    eq(await H(page, () => document.querySelector(".pt-on [data-fm-scale-steps]").getAttribute("data-fm-scale-steps")), "complex building component",
       "4d · Porta Nord: complesso · edificio · componente");
    const a = (await H(page, () => window.__EM_DRAG__.functionalMatrix())).answer;
    const shared = Object.entries(a.readers).filter(([, r]) => r.length > 1);
    console.log(`  measure · Porta Nord: ${shared.length} units in more than one pattern (max ${Math.max(0, ...shared.map(([, r]) => r.length))})`);
    for (const [sc, name] of [["complex", "complesso"], ["building", "edificio"], ["component", "componente"]]) {
      if (sc !== "complex") { await page.locator('.pt-on [data-fm-step="detail"]').first().click(); await waitStep(page, sc); }
      await page.waitForFunction(() => !document.querySelector(".pt-layer")?.dataset.ptAnim, null, { timeout: 10000 });
      await shot(page, `pt2-4d-porta-${name}`);
    }
    const none = a.units.find((u) => !u.scale);
    ok(!!none && await has(page, { scope: ".pt-layer", kind: "unit", id: none.id }),
       `4d · «${none?.name}» says no scale: drawn at the closest step (not said ≠ dropped)`);
    ok(await has(page, { scope: ".pt-layer", kind: "inst", facts: { shared: true } }), "4d · the shared units are known (facts.shared, the old data-fm-shared; not drawn: PT22)");
    eq(errors, [], "4d: no page error");
    await ctx.close();
  }
  // 4e · the high steps: the landscape graph of Sarmizegetusa itself
  if (REAL) {
    const { ctx, page, errors } = await open([REAL.land]);
    const win = await H(page, () => window.__EM_DRAG__.activeWinId());
    await H(page, (w) => window.__EM_DRAG__.setPattern(w, true), win);
    await page.waitForSelector(".pt-on [data-fm-scale-steps]", { timeout: 120000 });
    await openAll(page);   // MICRO-PT4 · the old cases read the patterns of the step open
    const steps = (await H(page, () => document.querySelector(".pt-on [data-fm-scale-steps]").getAttribute("data-fm-scale-steps"))).split(" ");
    eq(steps.slice(0, 2), ["territory", "complex"], `4e · Sarmizegetusa declares the high scales: ${steps.join(" · ")}`);
    for (const [i, sc] of steps.entries()) {
      if (i) { await page.locator('.pt-on [data-fm-step="detail"]').first().click(); await waitStep(page, sc, 60000); }
      await page.waitForFunction(() => !document.querySelector(".pt-layer")?.dataset.ptAnim, null, { timeout: 10000 });
      ok((await ptGeoms(page)).some((g) => g.wrap.scaleStep === sc && g.hits.some((h) => h.kind === "bubble" || h.kind === "brace")), `4e · «${sc}»: its patterns`);
      await shot(page, `pt2-4e-sarmizegetusa-${sc}`);
    }
    eq(errors, [], "4e: no page error");
    await ctx.close();
  }
} finally {
  await browser.close();
  stop();
}
console.log(`✓ check-pattern: ${checks} checks passed`);
