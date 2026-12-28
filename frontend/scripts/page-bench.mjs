// MICRO-TESTATE-COERENTI · the bench the page checks share: a Vite of this tree
// (PORT, else one started on a free port), headless Chromium (CHR) or WebKit
// (ENGINE=webkit), the generic study opened (studio-generico.mjs: the repository's Templu
// Mare plus invented things; EM_V9 = a real copy instead). Not a check itself.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { part, skip } from "./esito.mjs";
import { studioFile } from "./studio-generico.mjs";

const FE = fileURLToPath(new URL("..", import.meta.url));
/** the document the bench opens; `REAL`: a copy given by who runs it, not the generic study */
export const REAL = !!process.env.EM_V9;
export const V9 = REAL ? process.env.EM_V9 : studioFile({ files: true }).file;
const CHR = process.env.CHR ??
  `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;

async function loadPw() {
  for (const t of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!t) continue;
    try { const m = await import(t); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const freePort = () => new Promise((res, rej) => {
  const s = createServer();
  s.once("error", rej);
  s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => res(port)); });
});

/** without playwright the check is SKIPPED here (77) — or, `only` naming the part of the
 *  check the page is, partly skipped: null, and the check goes on. `bridge`: the page has a
 *  bridge of its own (BRIDGE, else one started here on a free port, its files the study's
 *  folder); a check that asks for it is skipped without s3Dgraphy's venv */
export async function bench(name, { only = null, bridge = false } = {}) {
  if (!existsSync(V9)) { console.error(`✗ ${name}: EM_V9 is not there: ${V9}`); process.exit(1); }
  const pw = await loadPw();
  if (!pw) { if (!only) skip("playwright", name); part("playwright", only); return null; }
  const PY = join(FE, "../../s3Dgraphy/.venv/bin/python");
  if (bridge && !process.env.BRIDGE && !existsSync(PY)) { if (!only) skip("venv", name); part("venv", only); return null; }
  let vite = null, helper = null, BRIDGE = process.env.BRIDGE ?? null;
  process.on("exit", () => { vite?.kill(); helper?.kill(); });
  if (bridge && !BRIDGE) {
    const p = await freePort();
    BRIDGE = `http://localhost:${p}`;
    helper = spawn(PY, [join(FE, "../tools/em_bridge.py"), "--port", String(p), "--fs-root", dirname(dirname(V9))], { cwd: join(FE, ".."), stdio: "ignore" });
    let up = false;
    for (let i = 0; i < 120 && !up; i++) {
      try { up = (await fetch(`${BRIDGE}/health`)).ok; } catch { /* not yet */ }
      if (!up) await new Promise((r) => setTimeout(r, 500));
    }
    if (!up) { console.error(`✗ ${name}: the bridge did not start (tools/em_bridge.py)`); process.exit(1); }
  }
  let PORT = process.env.PORT;
  if (!PORT) {
    PORT = String(await freePort());
    vite = spawn(process.execPath, [join(FE, "node_modules/vite/bin/vite.js"), "--port", PORT, "--strictPort"], { cwd: FE, stdio: "ignore" });
    for (let i = 0; i < 120; i++) {
      try { if ((await fetch(`http://localhost:${PORT}/em/studio/`)).ok) break; } catch { /* not yet */ }
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  const browser = process.env.ENGINE === "webkit" ? await pw.webkit.launch()
    : await pw.chromium.launch({ executablePath: existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const doc = JSON.parse(readFileSync(V9, "utf8"));
  // MICRO-V · `seed`: localStorage entries the page starts with (a person's
  // preferences); `with`: another document instead of the v9 copy
  const url = `http://localhost:${PORT}/em/studio/${BRIDGE ? `?bridge=${encodeURIComponent(BRIDGE)}` : ""}`;
  const open = async ({ width = 1552, height = 914, ws = null, seed = null, with: other = null } = {}) => {
    const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })).newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
    await page.addInitScript((seed) => { if (!sessionStorage.getItem("probe")) { localStorage.clear(); localStorage.setItem("emstudio.locale", "it"); for (const [k, v] of Object.entries(seed ?? {})) localStorage.setItem(k, v); sessionStorage.setItem("probe", "1"); } }, seed);
    await page.goto(url);
    await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
    await page.evaluate(([d, path]) => window.__EM_DRAG__.openAt(d, path), [other ?? doc, V9]);
    await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes?.length ?? 0) > 50, null, { timeout: 90000 });
    if (ws) { await page.evaluate((w) => document.querySelector(`#workspace-bar .ws-tab[data-ws="${w}"]`)?.click(), ws); await page.waitForTimeout(2500); }
    return { page, errors };
  };
  const close = async () => { await browser.close(); vite?.kill(); helper?.kill(); };
  return { open, close, doc, browser, url };
}
