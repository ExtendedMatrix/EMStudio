// MICRO-PT111 (E.D., 23 Dec 2026, iPad) · OPENING A FILE REACTS AT ONCE.
//
//   node scripts/check-open-file.mjs
//   (PLAYWRIGHT_CORE / CHR as check-apertura; BASILICA=<em.json> adds the real
//    case — read only, never copied; SHOTS=<dir> keeps pictures; the port 8765
//    is refused to the page: the bridge of the person at the desk is not asked)
//
//   1 · the PURE parts: the kind from the content (open-kind.ts), the long
//       sheet cut in slices (row-slices.ts), the piece asked again once
//       (piece-retry.ts), the weight said;
//   2 · the PAGE, the production build (community), Chromium 1180×820 and
//       WebKit as an iPad Pro 11 (1180×820 and 820×1180, touch):
//       the card painted at once with the name and the weight, and gone when
//       the graph is there; TempluMare and a small study open as before; a
//       broken JSON, a wrong file, an empty file, a file the system does not
//       hand over, a read that does not come (Cancel), a second file while the
//       first opens, a cancelled choice — each SAID (card, Log), nothing
//       opened; `accept` off on the iPad; a missing piece said; a sheet of
//       900 units in slices (200, more when scrolled, all for a sort, the
//       selected row written); Save on the web says a COPY was downloaded;
//   3 · the REAL case (BASILICA): the time to the drawing and the longest
//       task, Chromium (long tasks) and WebKit (frame gaps).
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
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

// ── 1 · the pure parts ───────────────────────────────────────────────────────
const tmp = mkdtempSync(join(tmpdir(), "open-file-"));
const bundle = async (entry) => {
  const out = join(tmp, entry.replace(/\W/g, "_") + ".mjs");
  await esbuild.build({ entryPoints: [join(FE, "src", entry)], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "silent" });
  return import(pathToFileURL(out).href);
};
const K = await bundle("open-kind.ts");
const S = await bundle("row-slices.ts");
const P = await bundle("piece-retry.ts");
const C = await bundle("load-card.ts");
console.log("1 · the pure parts");
eq([K.sniffOpenKind("a.em.json", '{"graph":{}}'), K.sniffOpenKind("a.json", "\uFEFF  {\"graphs\":{}}"),
    K.sniffOpenKind("x.graphml", '<?xml version="1.0"?><graphml>'), K.sniffOpenKind("x.txt", "<graphml"),
    K.sniffOpenKind("p.empath.json", '{"kind":"em-path"}'), K.sniffOpenKind("p.json", '{ "kind": "em-path", "version": 1 }'),
    K.sniffOpenKind("e.em.json", ""), K.sniffOpenKind("e.em.json", "  \n"),
    K.sniffOpenKind("photo.em.json", "\x89PNG\r\n"), K.sniffOpenKind("notes.txt", "hello")],
   ["emjson", "emjson", "graphml", "graphml", "empath", "empath", "empty", "empty", "other", "other"],
   "the kind from the content: an object, XML, an EM path (by name or by «kind»), empty, other");
eq([K.greysUnknownExtensions({ userAgent: "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)" }),
    K.greysUnknownExtensions({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 5 }),
    K.greysUnknownExtensions({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 0 }),
    K.greysUnknownExtensions({ userAgent: "Mozilla/5.0 (X11; Linux x86_64)" })],
   [true, true, false, false], "iPadOS (also when it says «Macintosh» with touch) is told from a desktop");
eq(K.localLocators([{ data: { url: "proxies/US1.glb" } }, { data: { url: "https://x.org/a.jpg" } }, { data: { url: "C:/d/b.png" } },
                    { data: { url: "data:image/png;base64,AA" } }, { data: {} }, {}]), 2,
   "the addresses beside the file: relative and local counted, web and inline data not");
eq([C.formatBytes(512), C.formatBytes(4667025), C.formatBytes(2048)], ["512 B", "4.5 MB", "2 KB"], "the weight said");

const row = (i, extra = "") => `<tr data-row="u${i}"><td>U${i}</td><td>${extra}</td></tr>`;
const table = (n, attach = []) => `<div class="bar"></div><table class="emdata-table"><thead><tr><th>Name</th><th>x</th></tr></thead><tbody>` +
  Array.from({ length: n }, (_, i) => row(i, "y".repeat(60)) + (attach.includes(i) ? `<tr class="note"><td colspan="2">note ${i}</td></tr>` : "")).join("") +
  `</tbody></table><p>after</p>`;
eq(S.sliceRows(table(300)), null, "a sheet of 300 rows: written whole");
const sl = S.sliceRows(table(900, [199, 500]));
ok(sl && sl.total === 900 && sl.rest.length === 700 && sl.tbodyIndex === 0, "a sheet of 900 rows: 200 written, 700 waiting");
ok(sl.html.includes('data-row="u199"') && sl.html.includes("note 199") && !sl.html.includes('data-row="u200"'),
   "…the note attached to the last row written travels with it");
ok(sl.html.endsWith("</tbody></table><p>after</p>") && sl.html.startsWith('<div class="bar"></div><table'), "…what is around the table is kept");
ok(sl.rest[300].includes('data-row="u500"') && sl.rest[300].includes("note 500"), "…and a waiting row keeps its note");
eq([S.restIndexOf(sl.rest, "u850", (x) => x), S.restIndexOf(sl.rest, "u10", (x) => x)], [650, -1], "a row found among the waiting ones by its id");
eq(sl.rest.join("").length + sl.html.length, table(900, [199, 500]).length, "nothing dropped: the waiting rows and the written ones are the renderer's HTML");
const nested = `<table><tbody>${Array.from({ length: 500 }, (_, i) => `<tr data-id="n${i}"><td><table><tbody><tr><td>${"z".repeat(40)}</td></tr></tbody></table></td></tr>`).join("")}</tbody></table>`;
const sn = S.sliceRows(nested);
ok(sn && sn.total === 500 && sn.rest[0].startsWith('<tr data-id="n200">') && sn.rest[0].endsWith("</td></tr>"), "a table inside a cell does not cut its row");
{
  let n = 0, said = 0;
  const v = await P.importWithRetry(async () => { if (n++ === 0) throw new TypeError("Failed to fetch dynamically imported module: http://x/em/studio/src/emcore.ts"); return 42; }, () => said++, 5);
  eq([v, n, said], [42, 2, 1], "a piece that did not arrive: said, asked again once, taken");
  let m = 0;
  await assert.rejects(P.importWithRetry(async () => { m++; throw new Error("boom"); }, () => {}, 5));
  eq(m, 1, "…another failure is not asked again");
  eq([P.isMissingPiece(new TypeError("Importing a module script failed.")), P.isMissingPiece(new TypeError("Load failed")),
      P.isMissingPiece(new Error("error loading dynamically imported module"))], [true, false, true],
     "the three engines' words for a missing module (a fetch that failed is not one)");
}

// ── 2 · the page ─────────────────────────────────────────────────────────────
const tries = [process.env.PLAYWRIGHT_CORE, "playwright-core",
  new URL("../../.claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js", import.meta.url).pathname];
let pw = null;
for (const t of tries) {
  if (!t) continue;
  try { const m = t.startsWith("/") ? await import(t) : require(t); pw = m.chromium ? m : m.default; break; } catch { /* next */ }
}
if (!pw) { part("playwright", "the page"); console.log(`check-open-file: ${checks} checks passed`); rmSync(tmp, { recursive: true, force: true }); process.exit(0); }

const out = join(tmp, "build");
console.log("2 · the page — vite build (community) →", out);
{
  const { build } = await import(pathToFileURL(require.resolve("vite", { paths: [FE] })).href);
  await build({ root: FE, configFile: join(FE, "vite.config.ts"), logLevel: "warn", build: { outDir: out, emptyOutDir: false } });
}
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

const files = {
  templu: join(FE, "testdata/TempluMare.em.json"),
  small: join(FE, "testdata/catena.em.json"),
  broken: join(tmp, "broken.em.json"),
  wrong: join(tmp, "photo.em.json"),
  empty: join(tmp, "empty.em.json"),
  notEm: join(tmp, "settings.json"),
  big: join(tmp, "nine-hundred.em.json"),
};
writeFileSync(files.broken, '{"graph": {"nodes": [ {"id": "a", ');
writeFileSync(files.wrong, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]));
writeFileSync(files.empty, "");
writeFileSync(files.notEm, JSON.stringify({ theme: "dark", fontSize: 12 }));
{
  const nodes = [{ id: "ep1", node_type: "EpochNode", name: "Epoch 1", data: { start_time: 100, end_time: 200 } }];
  const edges = [];
  for (let i = 0; i < 900; i++) {
    nodes.push({ id: `us${i}`, node_type: "US", name: `US${String(i).padStart(3, "0")}`, description: `unit ${i}` });
    edges.push({ id: `e${i}`, source: `us${i}`, target: "ep1", edge_type: "has_first_epoch" });
  }
  writeFileSync(files.big, JSON.stringify({ graph: { graph_id: "nine-hundred", name: "Nine hundred", nodes, edges } }));
}

async function page(engine, kind = "desktop") {
  const browser = await pw[engine].launch(engine === "chromium" && existsSync(CHR) ? { executablePath: CHR } : {});
  const dev = kind === "ipad" ? pw.devices["iPad Pro 11 landscape"] : kind === "ipad-portrait" ? pw.devices["iPad Pro 11"] : { viewport: { width: 1180, height: 820 } };
  const ctx = await browser.newContext({ ...dev, acceptDownloads: true });
  const p = await ctx.newPage();
  await p.route(/:8765\//, (r) => r.abort());
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  p.on("dialog", (d) => d.accept());
  await p.goto(URL_APP);
  await p.waitForFunction(() => !!window.__EM_DRAG__, null, { timeout: 60000 });
  return { browser, ctx, p, errors };
}
const H = (p, fn, arg) => p.evaluate(fn, arg);
const logHas = (p, re) => H(p, (src) => window.__EM_DRAG__.log().some((e) => new RegExp(src).test(e.message)), re.source);
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, `${name}.png`) }); };
/** choose a file as the person does: File ▸ Open… is the hidden input */
const choose = (p, f) => p.setInputFiles("#file-input", f);
const nodesNow = (p) => H(p, () => window.__EM_SCENE__?.()?.nodes?.length ?? 0);
const waitOpen = (p, min = 5) => p.waitForFunction((m) => !document.querySelector(".load-veil") && (window.__EM_SCENE__?.()?.nodes?.length ?? 0) >= m, min, { timeout: 60000 });
const cardText = (p) => H(p, () => document.querySelector(".load-card")?.textContent ?? "");
const files0 = (p) => H(p, () => window.__EM_DRAG__.wins().length);

async function failCase(p, f, re, what) {
  await choose(p, f);
  await p.waitForSelector(".load-card.failed", { timeout: 20000 });
  const txt = await cardText(p);
  ok(re.test(txt), `${what}: the card says it — «${txt.slice(0, 90)}…»`);
  ok(await logHas(p, re), "…and the Log too");
  await p.click('.load-card [data-a="ok"]');
  ok(!(await H(p, () => !!document.querySelector(".load-veil"))), "…OK closes it");
}

for (const [engine, kind] of [["chromium", "desktop"], ["webkit", "ipad"], ["webkit", "ipad-portrait"]]) {
  console.log(`— ${engine} ${kind}`);
  const { browser, p, errors } = await page(engine, kind);
  const ipad = kind !== "desktop";
  eq(await H(p, () => document.getElementById("file-input").hasAttribute("accept")), !ipad,
     ipad ? "iPad: no `accept` on the picker (iPadOS greys out .graphml): every file can be chosen" : "desktop: the picker keeps its `accept`");

  // the card at once, then TempluMare
  await choose(p, files.templu);
  const at = await H(p, () => ({ card: !!document.querySelector(".load-card"), name: document.querySelector(".load-card-name")?.textContent, w: document.querySelector(".load-card-weight")?.textContent }));
  ok(at.card && at.name === "TempluMare.em.json" && /\d\s?(kB|KB|MB)/.test(at.w ?? ""), `the card is there as soon as the file is chosen: «${at.name}» ${at.w}`);
  await shot(p, `${engine}-${kind}-card`);
  await waitOpen(p);
  ok((await nodesNow(p)) > 100, `TempluMare opens: ${await nodesNow(p)} nodes drawn, the card gone`);
  ok(await logHas(p, /TempluMare\.em\.json.*opened in/), "the Log says the open and its time");
  await shot(p, `${engine}-${kind}-templu`);

  // a small study beside it
  await choose(p, files.small);
  await p.waitForFunction(() => !document.querySelector(".load-veil") && /catena/i.test(document.getElementById("info")?.textContent ?? "") , null, { timeout: 30000 }).catch(() => {});
  ok(await logHas(p, /catena\.em\.json.*opened in/), "a small study (catena) opens too");

  // the failures, each said
  await failCase(p, files.broken, /broken|rotto/, "a broken JSON");
  await failCase(p, files.wrong, /not a file EMStudio opens|non è un file/, "a picture named .em.json");
  await failCase(p, files.empty, /empty|vuoto/, "an empty file (a OneDrive file not downloaded)");
  await failCase(p, files.notEm, /not an em\.json|non un documento/, "a JSON that is not an em.json");

  // a file the system does not hand over / a read that does not come
  await H(p, () => {
    const real = File.prototype.text;
    File.prototype.text = function () {
      if (this.name === "refused.em.json") return Promise.reject(new DOMException("The requested file could not be read", "NotReadableError"));
      if (this.name === "slow.em.json") return new Promise(() => {});
      return real.call(this);
    };
  });
  const drop = (name) => H(p, (n) => {
    const input = document.getElementById("file-input");
    const dt = new DataTransfer();
    dt.items.add(new File(['{"graph":{"nodes":[]}}'], n, { type: "application/json" }));
    input.files = dt.files;
    input.dispatchEvent(new Event("change"));
  }, name);
  await drop("refused.em.json");
  await p.waitForSelector(".load-card.failed", { timeout: 10000 });
  ok(/could not be read|non si è potuto leggere/.test(await cardText(p)) && /On My iPad|Sul mio iPad/.test(await cardText(p)),
     "a file the system does not hand over: said, with what to do on an iPad");
  await p.click('.load-card [data-a="ok"]');
  const wins = await files0(p);
  await drop("slow.em.json");
  await p.waitForSelector('.load-card [data-a="cancel"]', { timeout: 15000 });
  ok(/not handed over the file yet|non ha ancora consegnato/.test(await cardText(p)), "a read that does not come: said after a while, with Cancel");
  await drop("second.em.json");
  ok(await logHas(p, /is still opening|si sta ancora aprendo/), "a second file while the first opens: said, left");
  await shot(p, `${engine}-${kind}-slow`);
  await p.click('.load-card [data-a="cancel"]');
  ok(!(await H(p, () => !!document.querySelector(".load-veil"))) && await logHas(p, /cancelled|annullata/), "Cancel: the card goes, the Log says it");
  eq(await files0(p), wins, "…nothing opened");
  // a cancelled choice: a change with no file
  await H(p, () => { const i = document.getElementById("file-input"); i.value = ""; i.dispatchEvent(new Event("change")); });
  ok(!(await H(p, () => !!document.querySelector(".load-veil"))), "a cancelled choice: nothing happens");

  // a piece of the page that did not arrive
  await H(p, () => { void Promise.reject(new TypeError("Failed to fetch dynamically imported module: http://x/em/studio/src/emcore.ts")); });
  await p.waitForTimeout(200);
  ok(await logHas(p, /did not arrive from the server|non è arrivato dal server/), "a missing piece of the page (a failed import()): said, with Reload");

  if (!ipad) {
    // the long sheet in slices
    await choose(p, files.big);
    await waitOpen(p, 300);
    const tw = (await H(p, () => window.__EM_DRAG__.wins())).find((w) => w.type === "table");
    if (tw) {
      await H(p, (id) => { const w = window.__EM_DRAG__; w.setSheet?.(id, "Units"); }, tw.id);
      await p.waitForTimeout(300);
      const r0 = await H(p, (id) => window.__EM_DRAG__.tableRows(id), tw.id);
      const more = await H(p, () => document.querySelector(".emdata-more")?.textContent ?? "");
      ok(r0.rows <= 205 && /900/.test(more), `900 units: ${r0.rows} rows written, «${more.slice(0, 60)}…»`);
      await H(p, () => { const b = document.querySelector(".emdata-more")?.closest(".tile-tablebody"); if (b) b.scrollTop = b.scrollHeight; });
      await p.waitForTimeout(600);
      const r1 = await H(p, (id) => window.__EM_DRAG__.tableRows(id), tw.id);
      ok(r1.rows > r0.rows, `scrolled to the end: more rows (${r0.rows} → ${r1.rows})`);
      await H(p, () => window.__EM_DRAG__.select("us850"));
      await p.waitForTimeout(400);
      ok(await H(p, () => !!document.querySelector('tr[data-row="us850"]')), "a unit selected further down: its row is written (and marked)");
      await H(p, () => document.querySelector(".tile-tablebody table.emdata-table .tt-sort")?.click());
      await p.waitForTimeout(400);
      const r2 = await H(p, (id) => window.__EM_DRAG__.tableRows(id), tw.id);
      ok(r2.rows >= 900 && !(await H(p, () => !!document.querySelector(".emdata-more"))), `a sort: every row first (${r2.rows}), the line «of 900» gone`);
      await H(p, () => document.querySelector(".tile-tablebody table.emdata-table .tt-sort")?.click());
    } else ok(true, "(no Tabular in this workspace: the slices skipped)");

    // Save on the web: a COPY, said so
    const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 15000 }).catch(() => null),
      p.mouse.click(600, 12).then(() => p.keyboard.press("ControlOrMeta+s"))]);
    ok(!!dl, `Save on the web: a download (${dl?.suggestedFilename()})`);
    ok(await logHas(p, /copy .* was downloaded|copia .* scaricata/i), "…and it says a COPY was downloaded, the original not written");
  }
  // the failed import() thrown on purpose above is the one page error expected
  eq(errors.filter((e) => !/http:\/\/x\/em\/studio\/src\/emcore\.ts/.test(e)), [], `${engine} ${kind}: no page error`);
  await browser.close();
}

// ── 3 · the real case ────────────────────────────────────────────────────────
const BAS = process.env.BASILICA ?? join(process.env.HOME, "Library/CloudStorage/OneDrive-CNR/0_RACCOLTA_CNR/Basilica Iuilia General/06_EM/Basilica.em.json");
if (existsSync(BAS)) {
  console.log("3 · the real case (read only)");
  for (const [engine, kind] of [["chromium", "desktop"], ["webkit", "ipad"]]) {
    const { browser, p, errors } = await page(engine, kind);
    await H(p, () => {
      const w = window; w.__fg = []; w.__lt = [];
      let lf = performance.now();
      const fr = (n) => { if (n - lf > 120) w.__fg.push(Math.round(n - lf)); lf = n; requestAnimationFrame(fr); };
      requestAnimationFrame(fr);
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__lt.push(Math.round(e.duration)); }).observe({ type: "longtask" }); } catch { /* WebKit */ }
    });
    const t0 = Date.now();
    await choose(p, BAS);
    const card = await H(p, () => !!document.querySelector(".load-card"));
    await waitOpen(p, 1000);
    const ms = Date.now() - t0;
    await p.waitForTimeout(2500);
    const fg = await H(p, () => window.__fg), lt = await H(p, () => window.__lt);
    const worst = Math.max(0, ...(lt.length ? lt : fg));
    console.log(`    ${engine} ${kind}: drawn in ${ms} ms · ${lt.length ? "long tasks" : "frame gaps"} ${JSON.stringify(lt.length ? lt : fg)}`);
    ok(card, `${engine}: the Basilica's card at once`);
    ok(ms < 5000, `${engine}: the Basilica drawn in ${(ms / 1000).toFixed(1)} s (< 5 s)`);
    ok(worst < 1000, `${engine}: the page never still for a second (longest ${worst} ms)`);
    eq(errors, [], `${engine}: no page error`);
    await shot(p, `${engine}-${kind}-basilica`);
    await browser.close();
  }
} else part("private", "the real case: the Basilica's study");

server.close();
rmSync(tmp, { recursive: true, force: true });
console.log(`✓ check-open-file: ${checks} checks passed`);
