// MICRO-PT134 · «al sicuro» only when it is true — the built page.
// The pure walk through every state of the line is check-where-files.mjs; here
// the window «Where the files are» on the web road (no bridge), in light/English
// and dark/Italian, for two studies the PT133 picture confused:
//   · TempluMare as it is: two web links only → `references_only`, neutral;
//   · TempluMare without them: no file at all → `no_files`, neutral.
// Neither may be green, neither may say «safe». Shots in .claude/wip/reports/pt134.
//
//   node scripts/check-pt134.mjs
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { skip } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const FE = new URL("..", import.meta.url).pathname;
const ROOT = path.resolve(FE, "..");
const SHOTS = path.join(ROOT, ".claude/wip/reports/pt134");
const DIST = path.join(freshDist(), "index.html");
let checks = 0;
const fails = [];
const ok = (c, what) => { checks++; if (!c) fails.push(what); };

async function loadPw() {
  for (const x of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname]) {
    if (!x) continue;
    try { const m = await import(x); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const pw = await loadPw();
if (!pw || !fs.existsSync(DIST)) skip([!pw && "playwright", !fs.existsSync(DIST) && "build"], "the page");
fs.mkdirSync(SHOTS, { recursive: true });
const server = http.createServer((req, res) => { res.writeHead(200, { "Content-Type": "text/html" }); res.end(fs.readFileSync(DIST)); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PAGE = `http://127.0.0.1:${server.address().port}`;
const CHR = `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const tm = JSON.parse(fs.readFileSync(path.join(FE, "testdata/TempluMare.em.json"), "utf8"));
const bare = JSON.parse(JSON.stringify(tm));
bare.graph.nodes = bare.graph.nodes.filter((n) => n.node_type !== "link" && n.node_type !== "resource");
const ids = new Set(bare.graph.nodes.map((n) => n.id));
bare.graph.edges = bare.graph.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
const STUDIES = [{ name: "refs", doc: tm, state: "references_only" }, { name: "empty", doc: bare, state: "no_files" }];
const WORDS = {
  en: { references_only: /no files of its own yet/, no_files: /This study has no files yet/, safe: /Every file is safe/ },
  it: { references_only: /non ha ancora file suoi/, no_files: /Questo studio non ha ancora file/, safe: /al sicuro/ },
};
try {
  for (const R of [{ name: "en-light", lang: "en", theme: "light", w: 1600 }, { name: "it-dark", lang: "it", theme: "dark", w: 1180 }]) {
    for (const S of STUDIES) {
      const ctx = await browser.newContext({ viewport: { width: R.w, height: 900 }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
      await page.addInitScript(([l, th]) => { localStorage.clear(); localStorage.setItem("emstudio.locale", l); localStorage.setItem("emstudio.theme", th); }, [R.lang, R.theme]);
      await page.goto(`${PAGE}/?bridge=${encodeURIComponent("http://127.0.0.1:9")}`);
      await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
      await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt134/TempluMare.em.json"), S.doc);
      await page.waitForTimeout(800);
      await page.evaluate(() => window.__EM_DRAG__.openWhere("graph_files"));
      await page.waitForSelector('.wf-view [data-wf="line"]', { timeout: 60000 });
      await page.waitForFunction(() => !document.querySelector(".wf-line-busy"), null, { timeout: 60000 }).catch(() => {});
      await page.waitForTimeout(600);
      const got = await page.evaluate(() => { const l = document.querySelector('.wf-view [data-wf="line"]');
        return { state: l?.dataset.state, cls: l?.className, text: l?.textContent ?? "", bg: l ? getComputedStyle(l).backgroundColor : "" }; });
      const tag = `${R.name} · ${S.name}`;
      ok(got.state === S.state, `${tag}: the line's state is ${S.state} (got ${got.state})`);
      ok(!/\bok\b/.test(got.cls ?? ""), `${tag}: not green (class «${got.cls}»)`);
      ok(WORDS[R.lang][S.state].test(got.text), `${tag}: the true words («${got.text}»)`);
      ok(!WORDS[R.lang].safe.test(got.text), `${tag}: it never says «safe»`);
      ok(errors.length === 0, `${tag}: no page error (${errors.join(" | ")})`);
      await page.screenshot({ path: path.join(SHOTS, `where-${S.name}-${R.name}.png`) });
      console.log(`· ${tag}: ${got.state} — «${got.text}»`);
      await ctx.close();
    }
  }
} finally { await browser.close(); server.close(); }
if (fails.length) { console.error(`check-pt134: ${fails.length} of ${checks} FAILED\n  - ${fails.join("\n  - ")}`); process.exit(1); }
console.log(`check-pt134: ${checks} checks OK — shots in .claude/wip/reports/pt134`);
