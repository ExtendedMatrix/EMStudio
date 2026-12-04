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
//   3 · the REAL case: the four steps in the tab, Templu Mare in Sarmizegetusa.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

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
const labBlocks = [...i18n.matchAll(/\.\.\.\(LAB_TEXTS \? \{([\s\S]*?)\n  \} : \{\}\),/g)].map((m) => m[1]);
const openI18n = i18n.replace(/\.\.\.\(LAB_TEXTS \? \{[\s\S]*?\n  \} : \{\}\),/g, "");
const keys = ["mode.pattern", "mode.patternTitle", "mode.braces", "mode.matrixBraces", "mode.matrixBracesTitle",
  "lm.zoom.closer", "lm.zoom.farther", "lm.zoom.toMatrix", "lm.zoom.first", "lm.zoom.last", "lm.zoom.stepOf",
  "fm.bubble.title", "fm.bubble.emptyTitle", "fm.bubble.close", "fm.legend.bubble", "fm.legend.empty", "fm.legend.type"];
eq(keys.filter((k) => !(labBlocks.length === 2 && labBlocks.every((b) => b.includes(`"${k}":`)))), [], "PT1's texts in both LAB_TEXTS blocks (EN + IT)");
eq(keys.filter((k) => openI18n.includes(`"${k}"`)), [], "…and none in the open dictionaries");
// A · the name: no «functional unit» left in a visible text of the embargo
// (the relation's own name, «is in functional unit», is the datamodel's)
const left = labBlocks.flatMap((b) => b.split("\n")).filter((l) => /functional units?\b|unità funzional/i.test(l)
  && !/«is in functional unit»|«è nell'unità funzionale»/.test(l) && !/^\s*\/\//.test(l));
eq(left, [], "A · «pattern» in place of «functional unit» in every text under embargo");
ok(!/type = "range"/.test(read("frontend/src/landscape-matrix.ts")), "C · the zoom has no slider any more");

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
  console.log(`check-pattern: ${checks} checks passed (${!pw ? "no playwright-core" : `no s3Dgraphy venv at ${py}`}: the page skipped)`);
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
const H = (page, fn, arg) => page.evaluate(fn, arg);
const shot = async (page, name, sel = ".pt-layer") => {
  if (!SHOTS) return;
  // by its box (the layer redraws on an answer: a held element may be gone)
  const box = await page.evaluate((q) => { const r = document.querySelector(q)?.getBoundingClientRect();
    return r && r.width && r.height ? { x: Math.max(0, r.x), y: Math.max(0, r.y), width: r.width, height: r.height } : null; }, sel);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), ...(box ? { clip: box } : {}) });
};
const tab = (key) => `.win-seg [data-mode="${key}"]`;
const level = (page) => H(page, () => Number(document.querySelector(".pt-layer [data-fm-zoom-label]")?.getAttribute("data-fm-zoom-label") ?? 0));

try {
  // ── 2 · the page ──
  {
    const { ctx, page, errors } = await open([DOC]);
    const win = await H(page, () => window.__EM_DRAG__.activeWinId());
    await page.waitForSelector(tab("pattern"), { timeout: 60000 });
    eq(await H(page, () => [...document.querySelector(".win-seg [data-mode='pattern']").parentElement.querySelectorAll("button[data-mode]")]
      .map((b) => b.dataset.mode)), ["matrix", "braces", "pattern", "graph", "dtc", "graphs"],
       "the tabs: Matrix [graffe] · Pattern · Graph · DTC · Graphs paradata (the braces a switch of the Matrix)");
    eq((await page.locator(tab("pattern")).first().textContent()).trim(), "Pattern", "«Pattern», in Italian too");
    // the selection of the Matrix, then the tab
    await H(page, () => window.__EM_DRAG__.select("USM1"));
    await page.locator(tab("pattern")).first().click();
    await page.waitForSelector('.pt-layer [data-fm-unit]', { timeout: 60000 });
    const st = await H(page, (w) => window.__EM_DRAG__.pattern(w), win);
    eq([st.on, st.mode, st.layer], [true, "matrix", true], "Pattern on: the layer mounted, the window's mode still the Matrix underneath");
    ok(await H(page, () => getComputedStyle(document.querySelector(".tile-area.pt-on > canvas")).display === "none"),
       "…the canvas of the Matrix hidden under it");
    eq(await page.locator(tab("pattern")).first().getAttribute("aria-pressed"), "true", "…the tab pressed");
    ok(await H(page, () => document.querySelectorAll('.pt-layer [data-fm-member="USM1"][data-fm-selected="1"]').length >= 2),
       "the selection of the Matrix found in the tab: USM1 marked in each brace that reads it (villa, castle)");
    // a member of a closed pattern: found in its bubble
    const stores = (await H(page, () => window.__EM_DRAG__.functionalMatrix())).answer.units.find((u) => u.id === "STORES");
    const m = stores.members[0].id;
    await H(page, (x) => window.__EM_DRAG__.select(x), m);
    await page.waitForSelector('.pt-layer [data-fm-unit="STORES"][data-fm-holds-sel="1"]', { timeout: 20000 });
    ok(true, `a member of the closed «magazzini» (${m}) selected: its bubble marked as holding it`);
    await shot(page, "pt-1-villa-castello-bolla");
    // a click on a brace in the tab selects for the Matrix too (the one selection)
    await H(page, () => document.querySelector('.pt-layer [data-fm-unit="VILLA"] .fm-hit')?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await page.waitForFunction(() => window.__EM_DRAG__.selected()?.[0] === "VILLA", null, { timeout: 10000 });
    ok(true, "a click on a brace in the tab selects it (the Matrix's selection)");
    // the window's filter: a type hidden in the Matrix is hidden in the tab
    const usvBefore = await H(page, () => document.querySelectorAll('.pt-layer [data-fm-member="USV6"]').length);
    ok(usvBefore > 0, "the castle's USV6 drawn in the tab");
    const lens = await H(page, (w) => window.__EM_DRAG__.lens(w), win);
    const usvLeaf = await H(page, () => window.__EM_DRAG__.leafOf("USVs"));
    if (lens && usvLeaf) {
      await H(page, ([w, l]) => window.__EM_DRAG__.setLeavesOf(w, l), [win, lens.leaves.filter((x) => x !== usvLeaf)]);
      await page.waitForFunction(() => document.querySelectorAll('.pt-layer [data-fm-member="USV6"]').length === 0, null, { timeout: 10000 });
      ok(true, `the window's filter without ${usvLeaf}: USV6 gone from the tab too`);
      await H(page, ([w, l]) => window.__EM_DRAG__.setLeavesOf(w, l), [win, lens.leaves]);
      await page.waitForFunction(() => document.querySelectorAll('.pt-layer [data-fm-member="USV6"]').length > 0, null, { timeout: 10000 });
      ok(true, "…and back with the filter");
    } else ok(false, `the hooks of the filter (lens ${!!lens}, leafOf ${usvLeaf})`);
    // ← at step 1: the Matrix, the selection along
    const back = page.locator('.pt-layer [data-fm-step="detail"]').first();
    eq(await back.getAttribute("data-fm-step-to"), "matrix", "at step 1, ← is «the Matrix with its units»");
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
    await page.locator(tab("pattern")).first().click();
    await page.waitForSelector(".pt-layer [data-fm-step]", { timeout: 20000 });
    await H(page, () => { window.__EM_PT_ANIM_MS__ = 1600; });
    await page.locator('.pt-layer [data-fm-step="whole"]').first().click();
    await page.waitForFunction(() => document.querySelector(".pt-layer")?.dataset.ptAnim === "out", null, { timeout: 10000 });
    ok(await H(page, () => !!document.querySelector(".pt-layer .pt-burst")), "→ a step farther: the gathering plays (data-pt-anim out, the burst)");
    eq(await level(page), 2, "…on step 2");
    await page.waitForFunction(() => !document.querySelector(".pt-layer")?.dataset.ptAnim, null, { timeout: 10000 });
    ok(true, "…and ends");
    // ← towards the detail: the explosion, three frames
    await page.locator('.pt-layer [data-fm-step="detail"]').first().click();
    await page.waitForFunction(() => document.querySelector(".pt-layer")?.dataset.ptAnim === "in", null, { timeout: 10000 });
    ok(true, "← towards the detail: the explosion (data-pt-anim in)");
    for (const [i, ms] of [[1, 120], [2, 600], [3, 1100]]) {
      await page.waitForTimeout(i === 1 ? ms : ms - [0, 120, 600][i - 1]);
      await shot(page, `pt-3-esplosione-${i}`);
    }
    await page.waitForFunction(() => !document.querySelector(".pt-layer")?.dataset.ptAnim, null, { timeout: 10000 });
    eq(await level(page), 1, "…back on step 1");
    // the keys on the focused tab
    await page.focus(".pt-layer");
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => document.querySelector(".pt-layer [data-fm-zoom-label]")?.getAttribute("data-fm-zoom-label") === "2", null, { timeout: 10000 });
    ok(true, "→ on the focused tab: a step farther");
    await page.focus(".pt-layer");
    await page.keyboard.press("ArrowLeft");
    await page.waitForFunction(() => document.querySelector(".pt-layer [data-fm-zoom-label]")?.getAttribute("data-fm-zoom-label") === "1", null, { timeout: 10000 });
    ok(true, "← back");
    // Graph from the tab: the tab off, the Graph on
    await page.locator(tab("graph")).first().click();
    await page.waitForFunction((w) => { const s = window.__EM_DRAG__.pattern(w); return !s.on && s.mode === "graph"; }, win, { timeout: 10000 });
    ok(true, "Graph from the tab: the tab off, the window in Graph");
    eq(errors, [], "no page error");
    await ctx.close();
  }
  // prefers-reduced-motion: no animation
  {
    const { ctx, page, errors } = await open([DOC], { reduced: true });
    await page.waitForSelector(tab("pattern"), { timeout: 60000 });
    await page.locator(tab("pattern")).first().click();
    await page.waitForSelector(".pt-layer [data-fm-step]", { timeout: 20000 });
    await page.locator('.pt-layer [data-fm-step="whole"]').first().click();
    await page.waitForFunction(() => document.querySelector(".pt-layer")?.dataset.ptAnim === "none", null, { timeout: 10000 });
    ok(await H(page, () => !document.querySelector(".pt-layer .pt-burst")), "prefers-reduced-motion: the step at once, no burst");
    eq(errors, [], "reduced motion: no page error");
    await ctx.close();
  }
  // embargo off: no tab
  {
    const { ctx, page } = await open([DOC], { embargo: false });
    await page.waitForSelector('.win-seg [data-mode="matrix"]', { timeout: 60000 });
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
    await page.waitForSelector(".pt-layer [data-fm-unit]", { timeout: 120000 });
    const a = (await H(page, () => window.__EM_DRAG__.functionalMatrix())).answer;
    const id = Object.fromEntries(a.units.map((u) => [u.name, u.id]));
    // a pattern with sub-patterns, closed: the temple's bubble with its rooms inside
    await H(page, (t) => {
      const el = document.querySelector(`.pt-layer [data-fm-unit="${t}"] .fm-fold`);
      el?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    }, id.tempio);
    await page.waitForSelector(`.pt-layer [data-fm-unit="${id.tempio}"][data-fm-bubble="1"]`, { timeout: 20000 });
    const subs = await H(page, (t) => [...document.querySelectorAll(`.pt-layer [data-fm-unit="${t}"] [data-fm-sub]`)].map((e) => e.getAttribute("data-fm-sub")), id.tempio);
    ok(subs.includes(id.cortile) && subs.includes(id["aedes (podio e cella)"]),
       `the temple closed: a bubble, its sub-patterns circles inside (${subs.length}), the courtyard's platform inside the courtyard`);
    ok(await H(page, ([t, c]) => !!document.querySelector(`.pt-layer [data-fm-unit="${t}"] [data-fm-sub="${c}"] [data-fm-sub]`), [id.tempio, id.cortile]),
       "…circles in the circle: the platform inside the courtyard inside the temple");
    await shot(page, "pt-4-templu-sottopattern", `.pt-layer [data-fm-unit="${id.tempio}"]`);
    await shot(page, "pt-5-passo-1");
    await H(page, (t) => window.__EM_DRAG__.select(t), id.tempio);
    for (const n of [2, 3, 4]) {
      await page.locator('.pt-layer [data-fm-step="whole"]').first().click();
      await page.waitForFunction((x) => document.querySelector(".pt-layer [data-fm-zoom-label]")?.getAttribute("data-fm-zoom-label") === String(x), n, { timeout: 60000 });
      await page.waitForSelector(".pt-layer [data-lm-row]", { timeout: 120000 });
      await page.waitForFunction(() => !document.querySelector(".pt-layer")?.dataset.ptAnim, null, { timeout: 10000 });
      ok(await H(page, () => document.querySelectorAll(".pt-layer [data-lm-bubble]").length > 0), `step ${n}: the handles are bubbles`);
      await shot(page, `pt-5-passo-${n}`);
    }
    eq(await H(page, () => document.querySelectorAll(".pt-layer [data-lm-col]").length), 25, "step 4, the city: the 25 sites of Sarmizegetusa");
    eq(r.errors, [], "the real case: no page error");
    await r.ctx.close();
  } else {
    console.log("  (the real case skipped: the datasets are not on this machine)");
  }
} finally {
  await browser.close();
  stop();
}
console.log(`✓ check-pattern: ${checks} checks passed`);
