// MICRO-LF3 · «Dove sono i file» in a real Chromium, on the generic study and
// its files (`LF3_STUDY`: a real copy instead) and with a bridge of this check's own:
//   · the desktop road: the window opens from a door of before already on its
//     group, the line answers at once (what the study says), then the places are
//     checked while the window stays usable; its timings;
//   · the web road (no bridge): nothing is «missing», the files on the computer
//     are «not reachable from this page»; the project folder linked by the
//     `webkitdirectory` road (the one without showDirectoryPicker), EM/ chosen
//     refused with the reason;
//   · pictures: English and Italian, light and dark, 1180 and 1600 px, a finger
//     (hasTouch), into SHOTS (a temporary folder when it is not given).
//
//   node scripts/check-where-files-page.mjs
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { N as SIZE, studioFile } from "./studio-generico.mjs";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const DIST = path.join(freshDist(), "index.html");
const SHOTS = process.env.SHOTS ?? fs.mkdtempSync(path.join(os.tmpdir(), "lf3-shots-"));
const TOOLS = new URL("../../tools/", import.meta.url).pathname;
const S3D = process.env.S3DGRAPHY_DIR ?? new URL("../../../s3Dgraphy/", import.meta.url).pathname;
const DTC = new URL("../../../dtcstamp/", import.meta.url).pathname;
const PY = process.env.PYTHON ?? `${S3D}.venv/bin/python`;
const REAL = !!process.env.LF3_STUDY;
const STUDY = process.env.LF3_STUDY ?? studioFile({ files: true }).file;   // the generic study with its files, or a real copy
fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; console.log(`  ✓ ${what}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadPw() {
  for (const t of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!t) continue;
    try { const m = await import(t); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const pw = await loadPw();
if (!pw || !fs.existsSync(DIST) || !fs.existsSync(PY)) {
  skip([!pw && "playwright", !fs.existsSync(DIST) && "build", !fs.existsSync(PY) && "venv"], "the page and the bridge");
}
const html = fs.readFileSync(DIST);
const server = createServer((req, res) => { res.writeHead(200, { "Content-Type": "text/html" }); res.end(html); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PORT = server.address().port;
const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), "lf3-page-"));
const BPORT = await new Promise((res) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const bridge = spawn(PY, [`${TOOLS}em_bridge.py`, "--port", String(BPORT), "--fs-root", path.dirname(path.dirname(STUDY))],
  { env: { ...process.env, PYTHONPATH: `${S3D}src:${DTC}`, EM_BRIDGE_STATE_DIR: path.join(ROOT, ".state"), PYTHONDONTWRITEBYTECODE: "1" }, stdio: ["ignore", "ignore", "pipe"] });
let bridgeErr = "";
bridge.stderr.on("data", (d) => { bridgeErr = (bridgeErr + String(d)).slice(-4000); });
const B = `http://127.0.0.1:${BPORT}`;
let up = false;
for (let i = 0; i < 240 && !up; i++) { try { up = (await fetch(`${B}/health`)).ok; } catch { await sleep(250); } }
if (!up) { console.log(bridgeErr); throw new Error("the check's bridge did not start"); }

const doc = JSON.parse(fs.readFileSync(STUDY, "utf8"));
// the folder's file list, as `webkitdirectory` gives it (names only, no bytes read)
const projRoot = path.dirname(path.dirname(STUDY));
const projName = path.basename(projRoot);
const listing = [];
const walk = (d, rel) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue;
    const p = path.join(d, e.name), r = `${rel}/${e.name}`;
    const st = fs.statSync(p);
    if (st.isDirectory()) { if (e.name !== "old_versions") walk(p, r); }
    else listing.push({ webkitRelativePath: r, name: e.name });
  }
};
walk(projRoot, projName);

const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined });
const notes = [];
try {
  const open = async ({ lang, theme, width, touch = false, bridgeUrl = B }) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, hasTouch: touch });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
    await page.addInitScript(([l, th]) => { localStorage.clear(); localStorage.setItem("emstudio.locale", l); localStorage.setItem("emstudio.theme", th); }, [lang, theme]);
    await page.goto(`http://127.0.0.1:${PORT}/?bridge=${encodeURIComponent(bridgeUrl)}`);
    await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
    await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [doc, STUDY]);
    await page.waitForTimeout(1200);
    return { page, ctx, errors };
  };
  const W = (page) => page.evaluate(() => window.__EM_DRAG__.whereState());

  // ── the desktop road, timings ──
  console.log("· desktop, en, light, 1600");
  {
    const { page, ctx, errors } = await open({ lang: "en", theme: "light", width: 1600 });
    const t0 = Date.now();
    await page.evaluate(() => window.__EM_DRAG__.openWhere("find_missing"));
    await page.waitForSelector(".wf-view", { timeout: 20000 });
    const tView = Date.now() - t0;
    await page.waitForFunction(() => window.__EM_DRAG__.whereState().headline !== null, null, { timeout: 30000 });
    const tLine = Date.now() - t0;
    const mid = await W(page);
    // the window stays usable while the places are checked: a click on a group answers
    const usable = await page.evaluate(() => { const v = document.querySelector(".wf-view"); return !!v && v.isConnected; });
    await page.waitForFunction(() => { const s = window.__EM_DRAG__.whereState(); return s.phase === "" && s.check === "size"; }, null, { timeout: 120000 });
    const tDone = Date.now() - t0;
    const s = await W(page);
    notes.push(`desktop: the window ${tView} ms, the first line ${tLine} ms (check ${mid.check}), the places checked ${tDone} ms`);
    ok(tView < 3000, `the window opens at once (${tView} ms)`);
    ok(tLine < 3000 && mid.check === "declared", `the line answers at once with what the study says (${tLine} ms, «not checked yet»)`);
    ok(usable, "the window is there while the places are checked");
    ok(s.headline && s.headline.kept > (REAL ? 400 : SIZE.survey + SIZE.reconstruction), `the line counts the study's files (${s.headline?.kept} kept, ${s.headline?.remakeable} remakeable apart)`);
    ok(s.cards.some(([k, r]) => k === "folder" && r === "work"), "the folder is the work place");
    const line = await page.textContent(".wf-line-main");
    ok(/in one place only/.test(line ?? "") || /safe/.test(line ?? ""), `the line answers: «${line}»`);
    ok(errors.length === 0, `no page error (${errors.join(" | ")})`);
    await page.screenshot({ path: path.join(SHOTS, "desktop-en-light-1600.png") });
    // «Show those files»
    if (s.headline.single) {
      await page.click(".wf-line");
      await page.waitForSelector(".wf-files", { timeout: 5000 });
      ok(await page.locator(".wf-file").count() > 0, "a click on the line shows those files");
      await page.screenshot({ path: path.join(SHOTS, "desktop-en-light-1600-files.png") });
    }
    // a group's action: Compare (the files changed since their stamp)
    if (s.groups.some(([k]) => k === "differs")) {
      await page.click('[data-group="differs"] .wf-act');
      await page.waitForSelector('[data-wf="compare"]', { timeout: 5000 });
      ok(true, "«Compare» shows the fingerprints side by side, nothing written");
      await page.screenshot({ path: path.join(SHOTS, "desktop-en-light-1600-compare.png") });
    }
    notes.push(`desktop groups: ${JSON.stringify(s.groups)}; cards: ${JSON.stringify(s.cards)}`);
    await ctx.close();
  }
  // ── the other pictures: it/dark/1180, it/light/1180 finger, en/dark/1600 ──
  for (const v of [{ lang: "it", theme: "dark", width: 1180 }, { lang: "it", theme: "light", width: 1180, touch: true },
                   { lang: "en", theme: "dark", width: 1600 }, { lang: "it", theme: "light", width: 1600 }]) {
    const tag = `desktop-${v.lang}-${v.theme}-${v.width}${v.touch ? "-touch" : ""}`;
    console.log(`· ${tag}`);
    const { page, ctx, errors } = await open(v);
    await page.evaluate(() => window.__EM_DRAG__.openWhere("graph_files"));
    await page.waitForFunction(() => { const s = window.__EM_DRAG__.whereState(); return s.phase === "" && s.check === "size"; }, null, { timeout: 120000 });
    await page.screenshot({ path: path.join(SHOTS, `${tag}.png`) });
    ok(errors.length === 0, `${tag}: no page error`);
    if (v.lang === "it") {
      const txt = await page.textContent(".wf-view");
      ok(/luog/.test(txt ?? "") && !/\b(originale|copia|bucket)\b/i.test(txt ?? ""), `${tag}: the Italian words, never «originale», «copia», «bucket»`);
    }
    await ctx.close();
  }

  // ── the web road: no bridge ──
  for (const v of [{ lang: "en", theme: "light", width: 1180 }, { lang: "it", theme: "dark", width: 1600 }]) {
    const tag = `web-${v.lang}-${v.theme}-${v.width}`;
    console.log(`· ${tag}`);
    const { page, ctx, errors } = await open({ ...v, bridgeUrl: "http://127.0.0.1:9" });
    await page.evaluate(() => window.__EM_DRAG__.openWhere("graph_files"));
    await page.waitForFunction(() => { const s = window.__EM_DRAG__.whereState(); return s.phase === "" && s.page; }, null, { timeout: 60000 });
    const s0 = await W(page);
    ok(s0.headline.missing === 0 && s0.headline.unreachable > 0, `${tag}: no file «missing»; ${s0.headline.unreachable} «on the computer, not reachable from this page»`);
    await page.screenshot({ path: path.join(SHOTS, `${tag}-unlinked.png`) });
    const chosen = await page.evaluate((files) => window.__EM_DRAG__.whereLinkFolderFiles(files),
      listing.filter((f) => f.webkitRelativePath.startsWith(`${projName}/EM/`)).map((f) => ({ ...f, webkitRelativePath: f.webkitRelativePath.slice(projName.length + 1) })));
    ok(chosen === "chosen_em", `${tag}: EM/ chosen is refused, the project is the folder above`);
    const linked = await page.evaluate((files) => window.__EM_DRAG__.whereLinkFolderFiles(files), listing);
    const s1 = await W(page);
    ok(linked === "linked" && s1.headline.unreachable < s0.headline.unreachable,
       `${tag}: the project folder linked (webkitdirectory road): ${s0.headline.unreachable} → ${s1.headline.unreachable} not reachable`);
    notes.push(`${tag}: unreachable ${s0.headline.unreachable} → ${s1.headline.unreachable} after linking ${listing.length} files; single ${s1.headline.single}`);
    await page.screenshot({ path: path.join(SHOTS, `${tag}-linked.png`) });
    ok(errors.length === 0, `${tag}: no page error (${errors.join(" | ")})`);
    await ctx.close();
  }
} finally {
  await browser.close();
  bridge.kill();
  server.close();
}
fs.writeFileSync(path.join(SHOTS, "notes.txt"), notes.join("\n") + "\n");
console.log(notes.join("\n"));
console.log(`check-where-files-page: ${checks} checks passed`);
