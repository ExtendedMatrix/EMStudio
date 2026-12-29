// MICRO-PT116 (E.D., 24 Dec 2026, PT110 question 2) · «Add» is the LAST verb to
// fold into «⋯», always — not only during a lesson. In the built page
// (dist/index.html), no bridge (:8765 refused), no room, no lesson: the heads
// of the graph windows read at narrowing sizes, on Chromium and on WebKit at
// iPad size with touch (landscape and portrait):
//   · whenever the Matrix's head has folded anything, «Add ▾» is still in the
//     bar unless the head folded everything else first (`data-hdr-fit` =
//     «fold-add»: the last rung);
//   · at least one size folds something (the check is not empty).
// (The Matrix's «Add ▾» is the only «Add» of the graph windows: the Graph view
// has none; the Space's «+ ▾» of shapes is not a graph window's and is untouched.)
//
//   npm run build && node scripts/check-add-last.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
let checks = 0;
const ok = (c, what, info) => { assert.ok(c, `${what}${info ? ` — ${JSON.stringify(info).slice(0, 600)}` : ""}`); checks++; console.log(`  ✓ ${what}`); };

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
const html = fs.readFileSync(DIST);
const server = createServer((req, res) => { res.writeHead(200, { "Content-Type": "text/html" }); res.end(html); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PORT = server.address().port;
const DOC = JSON.parse(fs.readFileSync(path.join(FE, "testdata/TempluMare.em.json"), "utf8"));

const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const IPAD_UA = "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
const runs = [
  { name: "mac", engine: "chromium", sizes: [[1440, 900], [1180, 800], [960, 800], [760, 800], [600, 800], [460, 800], [380, 800]], ctx: { deviceScaleFactor: 1 } },
  { name: "ipad", engine: "webkit", sizes: [[1180, 820], [820, 1180]], ctx: { deviceScaleFactor: 2, hasTouch: true, isMobile: false, userAgent: IPAD_UA } },
];
let foldedSomewhere = 0;
for (const R of runs) {
  console.log(`· ${R.name} (${R.engine})`);
  const browser = R.engine === "webkit" ? await pw.webkit.launch()
    : await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined });
  const ctx = await browser.newContext({ ...R.ctx, viewport: { width: R.sizes[0][0], height: R.sizes[0][1] } });
  await ctx.route(/:(8765)\//, (r) => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  // (WebKit's notice «ResizeObserver loop…» is no error of the page: as in the other checks)
  page.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(String(e))) errors.push(String(e).slice(0, 300)); });
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem("emstudio.locale", "en"); });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
  await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt116/TempluMare.em.json"), DOC);
  await page.waitForTimeout(1500);
  ok(!(await page.evaluate(() => document.body.classList.contains("training-on"))), `${R.name} · no lesson open`);
  // the heads at a size, and a set of narrower areas: the Inspector beside the Matrix squeezes its head further
  const read = () => page.evaluate(() => [...document.querySelectorAll(".tile-bar")].map((bar) => {
    const add = bar.querySelector(':scope > button[data-act="add-menu"]');
    const folded = [...bar.querySelectorAll("[data-hdr-folded]")].filter((x) => x !== add).length;
    const visible = [...bar.querySelectorAll(":scope > .win-act, :scope > [data-hdr-fold]")].filter((x) => x !== add && !x.hidden && !x.classList.contains("win-max")).length;
    return { w: bar.clientWidth, fit: bar.dataset.hdrFit ?? "", add: add ? { hidden: add.hidden, folded: !!add.dataset.hdrFolded } : null,
             folded, visible };
  }));
  for (const [W, H] of R.sizes) {
    await page.setViewportSize({ width: W, height: H });
    await page.waitForTimeout(700);
    const heads = await read();
    const mats = heads.filter((h) => h.add);
    ok(mats.length >= 1, `${R.name} ${W}×${H} · a Matrix head with «Add ▾»`, heads);
    for (const h of mats) {
      if (h.folded) foldedSomewhere++;
      ok(!h.add.hidden || h.fit === "fold-add", `${R.name} ${W}×${H} · the Matrix head (${h.w}px, fit «${h.fit}», ${h.folded} folded): «Add» ${h.add.hidden ? "folded LAST (fold-add)" : "in the bar"}`, h);
      ok(!h.add.hidden || h.visible === 0, `${R.name} ${W}×${H} · …«Add» folded only with no other verb left in the bar`, h);
    }
  }
  ok(errors.length === 0, `${R.name} · no page error${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await browser.close();
}
ok(foldedSomewhere > 0, `the narrow heads folded verbs into «⋯» at some size (${foldedSomewhere} heads): the check is not empty`);
server.close();
console.log(`add-last: ${checks} checks passed`);
