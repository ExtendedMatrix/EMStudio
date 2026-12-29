// MICRO-PT110 · THE PATHS ON THE WEB: they are there, and they open, with no
// download and no bridge (E.D., 23 Dec 2026, from the iPad on /em/studio/).
//
//   node scripts/check-training-web.mjs
//
//  1. the pure half: the one door (`training-door.ts`) — the web asks the node
//     first, the desktop the bridge; a house that does not answer is passed; a
//     node before the contract (404 without the engine's word) is «old»; an
//     open of a catalogue's entry is {id, sha256} for the node and {url,
//     sha256} for the bridge; the bearer only where `headersFor` says. The
//     window of the web: one column, «Start» / «Continue», the copy's date, a
//     newer copy online, a node «old» said and its buttons off; the desktop's
//     two columns with the node's copy when the network is gone.
//  2. the same answers from the bridge and the node, on the common fixture
//     (frontend/testdata/training-contract.json: tools/training_contract.py
//     replay on a bridge of this tree on a free port, and on the reference
//     node tools/training_node.py) — and on the SEALED steps' right and wrong
//     answers built at run time from em-academy (private: read when it is
//     beside, never written here).
//  3. the BUILT page (dist/) served by the reference node at /em/studio/, no
//     bridge (8765 refused), no network (GitHub refused): «Training paths» in
//     one column, «Start», the four lessons of the ABC finished — the «gesto»
//     steps drawn wrong first (the typical error said) then right, the sealed
//     steps handed in wrong then right — leaving after two and coming back
//     («Continue», the next lesson first); in Chromium 1440×900 (light) and
//     WebKit iPad 1180×820 and 820×1180 with touch (dark): the buttons tapped,
//     a connector drawn with a touch pointer, the panel's «Hand in» on screen
//     and not covered. A node before the contract: one line, buttons off. No
//     token in an address.
// Screenshots: .claude/wip/reports/pt110/.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import * as esbuild from "esbuild";
import { parseHTML } from "linkedom";
import { part } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

const ROOT = path.resolve(new URL("../..", import.meta.url).pathname);
const FE = path.join(ROOT, "frontend");
const SRC = path.join(FE, "src/");
const DIST = freshDist();
const SHOTS = path.join(ROOT, ".claude/wip/reports/pt110");
const S3D = process.env.S3D ?? path.resolve(ROOT, "../s3Dgraphy");
const PY = path.join(S3D, ".venv/bin/python");
// MICRO-PT120 · the published package by default; a package not yet published
// (impacchetta.py --pubblica into a scratch folder) is tried with
// EM_TRAINING_DIR=<that folder> — its dist/ and its catalogo.json
const TRAINING_DIR = process.env.EM_TRAINING_DIR ? path.resolve(process.env.EM_TRAINING_DIR) : path.resolve(ROOT, "../em-training");
const PACKAGE = path.join(TRAINING_DIR, "dist/vr2dch-2027.emtraining");
const CATALOGUE = path.join(TRAINING_DIR, "catalogo.json");
const ACADEMY = path.resolve(ROOT, "../em-academy/training/lezioni");
fs.mkdirSync(SHOTS, { recursive: true });

let checks = 0;
const failures = [];
const ok = (c, what, detail) => { checks++; console.log(`  ${c ? "✓" : "✗"} ${what}${!c && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 500)}` : ""}`); if (!c) failures.push(what); };
const eq = (got, want, what) => ok(JSON.stringify(got) === JSON.stringify(want), what, { got, want });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const touchDrawn = [];
// the first 1.5 s of a step are the page's own writes (main.ts TRAINING_SETTLE_MS): the hand comes after
const settle = () => sleep(1700);

// ── 1 · the pure half ────────────────────────────────────────────────────────
console.log("\n1 · the one door and the window of the web");
{
  const { window, document } = parseHTML("<html><body></body></html>");
  globalThis.window = window; globalThis.document = document; globalThis.HTMLElement = window.HTMLElement;
  const LS = new Map();
  globalThis.localStorage = { getItem: (k) => (LS.has(k) ? LS.get(k) : null), setItem: (k, v) => LS.set(k, String(v)), removeItem: (k) => LS.delete(k) };
  const load = async (entry) => {
    const b = await esbuild.build({ entryPoints: [`${SRC}${entry}`], bundle: true, format: "esm", write: false, define: { __EM_LAB__: "false" } });
    return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
  };
  const TD = await load("training-door.ts");
  const TW = await load("training-catalogue.ts");
  const calls = [];
  const fake = (plan) => async (url, init = {}) => {
    calls.push({ url, method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body });
    const h = url.includes(":8765") ? "bridge" : "node";
    const p = plan[h];
    if (p === "down") throw new TypeError("Failed to fetch");
    if (p === "old") return new Response(JSON.stringify({ detail: "Not Found" }), { status: 404 });
    return new Response(JSON.stringify({ ok: true, engine: "1.1.0", house: h }), { status: 200 });
  };
  const host = (web, plan, node = "https://nodo.test/em") => ({ web, bridge: async () => "http://localhost:8765", node: () => node,
    headersFor: (u) => (u.startsWith("https://nodo.test/") ? { Authorization: "Bearer T" } : {}), fetch: fake(plan) });
  const body = TD.openBodyOf({ id: "vr2dch-2027", url: "https://github.com/x/vr2dch-2027.emtraining", sha256: "a".repeat(64) });

  eq(new TD.TrainingDoor(host(true, {})).order(), ["node", "bridge"], "the web asks the node first, then the bridge");
  eq(new TD.TrainingDoor(host(false, {})).order(), ["bridge", "node"], "the desktop asks the bridge first, then the node");
  eq(new TD.TrainingDoor(host(false, {}, null)).order(), ["bridge"], "…no node configured: the bridge only");
  calls.length = 0;
  let d = new TD.TrainingDoor(host(true, { node: "ok" }));
  let r = await d.post("/training/open", body);
  eq([r.house, calls[0].url, JSON.parse(calls[0].body)], ["node", "https://nodo.test/em/v1/training/open", { id: "vr2dch-2027", sha256: "a".repeat(64) }],
     "the web: POST {node}/v1/training/open {id, sha256} — the node opens it from its store");
  ok(calls[0].headers.Authorization === "Bearer T" && !calls[0].url.includes("token"), "…the bearer in the header, never in the address");
  calls.length = 0;
  d = new TD.TrainingDoor(host(false, { bridge: "ok" }));
  r = await d.post("/training/open", body);
  eq([r.house, calls[0].url, JSON.parse(calls[0].body)], ["bridge", "http://localhost:8765/training/open", { url: "https://github.com/x/vr2dch-2027.emtraining", sha256: "a".repeat(64) }],
     "the desktop: POST {bridge}/training/open {url, sha256}, as before");
  ok(!calls[0].headers.Authorization, "…and no bearer to the bridge");
  calls.length = 0;
  d = new TD.TrainingDoor(host(false, { bridge: "down", node: "ok" }));
  r = await d.post("/training/check", () => ({ data: "{}", ctype: "application/json" }));
  eq([r.house, calls.map((c) => c.url)], ["node", ["http://localhost:8765/training/check", "https://nodo.test/em/v1/training/check"]], "the desktop without its bridge: the node answers the check");
  eq([d.last, d.order()], ["node", ["node", "bridge"]], "…remembered: the next ask goes there first");
  d = new TD.TrainingDoor(host(true, { node: "old", bridge: "down" }));
  let err = null;
  try { await d.post("/training/check", () => ({ data: "{}", ctype: "application/json" })); } catch (e) { err = e; }
  ok(err instanceof TD.DoorDown && err.nodeOld && d.nodeState === "old", "a node before the contract (404 without the engine): «old», said, no house pretends");
  eq(d.order(), ["bridge"], "…and not asked again");
  d = new TD.TrainingDoor(host(true, { node: "down", bridge: "down" }));
  err = null;
  try { await d.post("/training/check", () => ({ data: "{}", ctype: "application/json" })); } catch (e) { err = e; }
  ok(err instanceof TD.DoorDown && !err.nodeOld && d.nodeState === "unreachable", "nobody answers: DoorDown, the node «unreachable»");

  // the window of the web
  const t = (k, v) => (v && Object.keys(v).length ? `${k}${JSON.stringify(v)}` : k);
  const hostEl = document.createElement("div");
  const entry = { id: "vr2dch-2027", title: { it: "Extended Matrix, l'ABC", en: "Extended Matrix, the ABC" }, lessons: 4, url: "https://nodo.test/em/v1/training/vr2dch-2027.emtraining", sha256: "a".repeat(64) };
  let started = null, files = 0;
  const web = (state, extra = {}) => TW.renderTrainingWeb(hostEl, { t, lang: "en", known: TW.knownPaths(), done: (id) => (id === "vr2dch-2027" ? extra.done ?? 0 : 0), state,
    paths: [{ ...entry, ...(extra.newer ? { newer: { release: "training-2027-01-15" } } : {}) }], takenAt: "23 Dec 2026",
    start: (p) => { started = p.id; }, openFile: () => { files++; }, site: () => {}, close: () => {} });
  web("node", { newer: true });
  ok(hostEl.dataset.trwWeb === "1" && hostEl.querySelectorAll("[data-trw-col]").length === 1, "the web: ONE column");
  eq(hostEl.querySelector("[data-trw-from]").textContent, 'pt110.trw.fromNode{"date":"23 Dec 2026"}', "…a discreet line: from this node, copy of 23 Dec");
  ok(hostEl.querySelector("[data-trw-newer]")?.textContent.includes("training-2027-01-15"), "…and the newer copy online said");
  const st = hostEl.querySelector('[data-trw-start="vr2dch-2027"]');
  eq([st.textContent, st.disabled], ["pt110.trw.start", false], "«Start», one button per path");
  ok(!hostEl.querySelector("[data-trw-download], [data-trw-from-address], [data-trw-from-file]") && !/computer|download/i.test(hostEl.textContent),
     "…no «Download», no «computer», no «From a file…» in front");
  ok(hostEl.querySelector("[data-trw-own-file]")?.textContent === "pt110.trw.ownPackage", "a package of one's own: a small line at the bottom");
  st.click(); hostEl.querySelector("[data-trw-own-file]").click();
  eq([started, files], ["vr2dch-2027", 1], "…«Start» opens the path, the line asks for a file");
  web("node", { done: 2 });
  eq([hostEl.querySelector('[data-trw-start="vr2dch-2027"]').textContent, hostEl.querySelector('[data-trw-path="vr2dch-2027"] .trw-meta').textContent],
     ["pt110.trw.continue", 'pt92.trw.progress.other{"done":2,"n":"4"}'], "two lessons done in this browser: «Continue», 2 of 4 (MICRO-PT119: one count, not «4 lessons · 2 of 4 lessons»)");
  web("old");
  ok(hostEl.querySelector('[data-trw-from="old"]')?.textContent === "pt110.trw.nodeOld" && hostEl.querySelector('[data-trw-start="vr2dch-2027"]').disabled,
     "a node before the contract: one line, and the button does not pretend");
  // the desktop: the node's copy when the online catalogue does not answer
  TW.renderTrainingWindow(hostEl, { t, lang: "en", known: [], done: () => 0, catalogue: { from: "node", paths: [entry], takenAt: "23 Dec 2026" },
    openAddress: (u) => { started = u; }, openFile: () => {}, openDialog: () => {}, site: () => {}, close: () => {} });
  ok(hostEl.querySelectorAll("[data-trw-col]").length === 2 && hostEl.querySelector('[data-trw-from="node"]') && !hostEl.querySelector('[data-trw-download="vr2dch-2027"]').disabled,
     "the desktop keeps its two columns; without the network the catalogue is the node's, downloadable");
}

// ── 1b · the list of the node's store and the vocabularies on the web ─────────
{
  const sc = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/scorta.json"), "utf8"));
  const by = Object.fromEntries(sc.items.map((i) => [i.id, i]));
  ok(by.training?.state === "built" && by.vocabularies?.state === "built" && sc.items.every((i) => i.id && i.kind && "travels" in i && i.state),
     "docs/scorta.json: every resource with id, kind, travels, state; training and vocabularies built");
  ok(!/em-academy\.git|github\.com\/[^"]*em-academy/.test(JSON.stringify(sc)) && (by.vocabularies.tiers ?? []).join() === "A,B",
     "…nothing of em-academy to fetch, vocabularies of tiers A and B only");
  const main = fs.readFileSync(path.join(SRC, "main.ts"), "utf8");
  ok((main.match(/nodeBase: \(\) => servingNode\(\) \|\| null/g) ?? []).length === 3,
     "the vocabularies' read routes ask the node that served the page when the bridge does not answer (configured or not)");
}

// ── 2 · the bridge and the node, the same answers ─────────────────────────────
const have = fs.existsSync(PY) && fs.existsSync(PACKAGE);
const procs = [];
const startProc = (args, ready) => new Promise((resolve, reject) => {
  const ch = spawn(PY, args, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
  procs.push(ch);
  let out = "";
  const timer = setTimeout(() => reject(new Error(`no start: ${args.join(" ")} ${out.slice(-400)}`)), 90000);
  const on = (b) => { out += b.toString(); const m = ready(out); if (m) { clearTimeout(timer); resolve(m); } };
  ch.stdout.on("data", on); ch.stderr.on("data", on);
});
process.on("exit", () => { for (const p of procs) try { p.kill(); } catch { /* */ } });

let NODE_PORT = 0, OLD_PORT = 0, store = "";
if (!have) part([!fs.existsSync(PY) && "venv", !fs.existsSync(PACKAGE) && "sibling"], "the bridge and the node: the same answers");
else {
  console.log("\n2 · the bridge and the node: the same answers");
  store = fs.mkdtempSync("/tmp/pt110-store-");
  fs.copyFileSync(PACKAGE, path.join(store, "vr2dch-2027.emtraining"));
  fs.copyFileSync(CATALOGUE, path.join(store, "catalogo.json"));
  fs.writeFileSync(path.join(store, "scorta.meta.json"), JSON.stringify({ taken_at: "2026-12-23T19:40:00Z",
    online: { "vr2dch-2027": { sha256: "b".repeat(64), release: "training-2027-01-15" } } }));
  const nodeArgs = (old) => ["tools/training_node.py", "--store", store, "--dist", DIST, "--s3dgraphy", path.join(S3D, "src"), ...(old ? ["--old"] : [])];
  const portOf = (o) => { const m = /\{"port": (\d+)/.exec(o); return m ? Number(m[1]) : 0; };
  NODE_PORT = await startProc(nodeArgs(false), portOf);
  OLD_PORT = await startProc(nodeArgs(true), portOf);
  const BP = 9700 + Math.floor(Math.random() * 200);
  const fsroot = fs.mkdtempSync("/tmp/pt110-fs-");
  await startProc(["tools/em_bridge.py", "--port", String(BP), "--s3dgraphy", path.join(S3D, "src"), "--fs-root", fsroot], (o) => (/serving|listening|bridge/i.test(o) ? true : false)).catch(() => {});
  for (let i = 0; i < 60; i++) { try { const h = await (await fetch(`http://127.0.0.1:${BP}/health`)).json(); if (h.service === "em_bridge") break; } catch { /* */ } await sleep(1000); }
  const replay = (args) => { const r = spawnSync(PY, ["tools/training_contract.py", "replay", ...args], { cwd: ROOT, encoding: "utf8" }); try { return JSON.parse(r.stdout.trim().split("\n").pop()); } catch { return { err: r.stderr.slice(-600) }; } };
  const rb = replay(["--base", `http://127.0.0.1:${BP}`, "--house", "bridge"]);
  const rn = replay(["--base", `http://127.0.0.1:${NODE_PORT}/em`, "--prefix", "/v1", "--house", "node"]);
  ok(rb.cases >= 29 && rb.bad?.length === 0, `the bridge of this tree gives the fixture's answers (${rb.cases} cases)`, rb);
  ok(rn.cases >= 30 && rn.bad?.length === 0, `the reference node gives the fixture's answers (${rn.cases} cases)`, rn);
  const fx = JSON.parse(fs.readFileSync(path.join(FE, "testdata/training-contract.json"), "utf8"));
  ok(!JSON.stringify(fx).includes("soluzione.em.json") && fx.cases.every((c) => !c.body?.selected?.length),
     "the fixture writes no sealed solution (no selection, no solution file)");
  // the sealed steps, right and wrong, from em-academy when it is beside: bridge and node compared
  if (fs.existsSync(ACADEMY)) {
    const pack = await (await fetch(`http://127.0.0.1:${NODE_PORT}/em/v1/training/open`, { method: "POST", body: JSON.stringify({ id: "vr2dch-2027" }) })).json();
    let same = 0, n = 0, rightAll = 0, wrongNone = 0;
    for (const l of pack.lezioni) {
      const sol = JSON.parse(fs.readFileSync(path.join(ACADEMY, l.id, "soluzione.em.json"), "utf8"));
      l.lezione.passi.forEach((p, i) => { if (p.sigillato) l._sealed = [...(l._sealed ?? []), i]; });
      for (const i of l._sealed ?? []) {
        const p = l.lezione.passi[i];
        const ids = Object.fromEntries(sol.graph.nodes.map((x) => [x.id, x]));
        const units = sol.graph.nodes.filter((x) => x.node_type !== "EpochNode").map((x) => x.id);
        // right: the solution, each selection tried (the answer is never written here)
        const rights = p.verifica.some((c) => "selezione" in c) ? units.map((u) => [u]) : [[]];
        const wrong = JSON.parse(JSON.stringify(sol));
        wrong.graph.edges = wrong.graph.edges.map((e) => (e.edge_type === "has_first_epoch" ? e : { ...e, source: e.target, target: e.source }));
        for (const [doc, sels, isRight] of [[sol, rights, true], [wrong, [[]], false]]) {
          let any = false;
          for (const sel of sels) {
            const body = JSON.stringify({ doc, conditions: p.verifica, selected: sel, sale: pack.manifest.sale, bravo: p.bravo_chiuso ?? null });
            const a = await (await fetch(`http://127.0.0.1:${BP}/training/check`, { method: "POST", body })).json();
            const b = await (await fetch(`http://127.0.0.1:${NODE_PORT}/em/v1/training/check`, { method: "POST", body })).json();
            n++; if (JSON.stringify(a) === JSON.stringify(b)) same++;
            if (a.all) any = true;
          }
          if (isRight && any) rightAll++;
          if (!isRight && !any) wrongNone++;
          void ids;
        }
      }
    }
    ok(n > 0 && same === n, `the sealed steps from em-academy (built at run time): ${same}/${n} answers identical, bridge and node`);
    eq([rightAll, wrongNone], [4, 4], "…the 4 sealed steps close with the solution and stay open with its relations reversed");
  } else part("sibling", "em-academy: the sealed steps' right answers");
}

// ── 3 · the built page ───────────────────────────────────────────────────────
async function loadPw() {
  for (const t of [process.env.PLAYWRIGHT_CORE, "playwright-core",
    path.join(ROOT, ".claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js")]) {
    if (!t) continue;
    try { const m = await import(t); return m.chromium ? m : m.default; } catch { /* next */ }
  }
  return null;
}
const pw = have ? await loadPw() : null;
if (!have || !pw || !fs.existsSync(path.join(DIST, "index.html"))) {
  part([have && !pw && "playwright", !fs.existsSync(PY) && "venv", !fs.existsSync(PACKAGE) && "sibling", !fs.existsSync(path.join(DIST, "index.html")) && "build"], "the built page, served by the node");
} else {
  console.log("\n3 · the built page, served by the node, without the bridge");
  const sol = (lid) => (fs.existsSync(ACADEMY) ? JSON.parse(fs.readFileSync(path.join(ACADEMY, lid, "soluzione.em.json"), "utf8")) : null);
  const CHR = process.env.CHR ?? `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
  const RUNS = [
    { name: "mac", engine: "chromium", scheme: "light", ctx: { viewport: { width: 1440, height: 900 } } },
    { name: "ipad", engine: "webkit", scheme: "dark", ctx: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false } },
    { name: "ipad-portrait", engine: "webkit", scheme: "dark", ctx: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false } },
  ];
  for (const R of RUNS) {
    console.log(`\n  · ${R.name} (${R.engine} ${R.ctx.viewport.width}×${R.ctx.viewport.height}, ${R.scheme})`);
    const browser = R.engine === "webkit" ? await pw.webkit.launch()
      : await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
    const ctx = await browser.newContext({ ...R.ctx, colorScheme: R.scheme });
    const asked = [];
    await ctx.route(/localhost:8765|127\.0\.0\.1:8765|githubusercontent|github\.com/, (r) => { asked.push(r.request().url()); return r.abort(); });
    const page = await ctx.newPage();
    const errors = [];
    let phase = "start";
    page.on("pageerror", (e) => errors.push(`${String(e)} [${phase}] ${String(e.stack ?? "").split("\n").slice(0, 3).join(" | ")}`));
    page.on("request", (q) => { if (/[?&](access_)?token=/.test(q.url())) errors.push(`token in an address: ${q.url()}`); });
    const APP = `http://127.0.0.1:${NODE_PORT}/em/studio/`;
    const E = (fn, arg) => page.evaluate(fn, arg);
    const tr = () => E(() => window.__EM_DRAG__.training());
    const touch = !!R.ctx.hasTouch;
    // a press where the finger or the mouse lands (the panel redraws itself: an element handle may go stale)
    const press = async (sel) => {
      await page.waitForSelector(sel, { state: "visible", timeout: 20000 });
      const c = await page.evaluate((q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; }, sel);
      if (!c) throw new Error(`no ${sel}`);
      if (touch) await page.touchscreen.tap(c.x, c.y); else await page.mouse.click(c.x, c.y);
    };
    const until = async (fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);

    await page.goto(APP);
    await until(() => !!window.__EM_DRAG__?.trainingWindow, null, 90000);
    await E(() => window.__EM_DRAG__.trainingWindow());
    const got = await until(() => document.querySelector('[data-trw-from="node"]'));
    const win = await E(() => ({ web: !!document.querySelector("[data-trw-web]"), cols: document.querySelectorAll("[data-trw-col]").length,
      from: document.querySelector("[data-trw-from]")?.textContent ?? "", newer: !!document.querySelector("[data-trw-newer]"),
      start: document.querySelector('[data-trw-start="vr2dch-2027"]')?.textContent ?? null, download: !!document.querySelector("[data-trw-download]") }));
    ok(got && win.web && win.cols === 1 && win.start && !win.download, "«Training paths» on the web: one column, «Start», nothing to download", win);
    ok(/23/.test(win.from) && win.newer, "…«from this node, copy of 23 Dec», and the newer copy online said", win);
    await page.screenshot({ path: path.join(SHOTS, `${R.name}-window.png`) });
    await press('[data-trw-start="vr2dch-2027"]');
    await until(() => window.__EM_DRAG__.training()?.lesson === "L01-tela");
    let s = await tr();
    eq([s?.lesson, s?.door], ["L01-tela", { last: "node", node: "serves" }], "«Start»: the first lesson, opened by the node (no bridge)");
    await settle();

    // the lessons: the gesture of a step written as the hand would, through the hooks
    // the attempt as the check reads it: the lesson's names (the epochs are shown translated)
    const doc = () => E(() => JSON.parse(window.__EM_DRAG__.trainingAttemptCanon()));
    const idOf = (d, name) => d.graph.nodes.find((n) => n.name === name)?.id;
    const unit = async (name, type, epoch) => {
      const d = await doc();
      let id = idOf(d, name);
      if (!id) id = (await E(([ty, nm]) => window.__EM_DRAG__.born(ty, nm)?.id ?? null, [type, name])) ?? idOf(await doc(), name);
      const ep = idOf(await doc(), epoch);
      if (id && ep) await E(([i, e]) => window.__EM_DRAG__.setFirstEpoch([i], e), [id, ep]);
      return id;
    };
    const edge = async (type, a, b) => { const d = await doc(); return E(([s0, t0, ty]) => window.__EM_DRAG__.addEdgeRaw(s0, t0, ty), [idOf(d, a), idOf(d, b), type]); };
    const dropEdges = async (type, a, b) => {
      const d = await doc();
      const ids = d.graph.edges.filter((e) => e.edge_type === type && e.source === idOf(d, a) && e.target === idOf(d, b)).map((e) => e.id);
      await E((xs) => { for (const x of xs) window.__EM_DRAG__.undoEdge?.(x); }, ids);
      return ids.length;
    };
    void dropEdges;
    // the first 1.5 s of a step are the page's own writes (TRAINING_SETTLE_MS): the hand comes after
    const stepIs = async (lesson, step) => { const r = await until(([l, st]) => { const x = window.__EM_DRAG__.training(); return x && x.lesson === l && (x.step === st || x.finished); }, [lesson, step], 20000);
      if (!r) {
        const d = await doc();
        const nm = Object.fromEntries(d.graph.nodes.map((n) => [n.id, n.name]));
        console.log("    (attempt)", JSON.stringify({ nodes: d.graph.nodes.map((n) => [n.node_type, n.name]), edges: d.graph.edges.map((e) => [e.edge_type, nm[e.source], nm[e.target]]), header: d.header }));
        const why = await E(async (base) => {
          const D = window.__EM_DRAG__;
          const x = JSON.parse(D.trainingAttemptCanon());
          const r2 = await fetch(base + "/v1/training/check", { method: "POST", body: JSON.stringify({ doc: x, conditions: [{ nodo: { tipo: "US", nome: "SU001" } }, { in_epoca: { nodo: "SU001", epoca: "II A.D." } }] }) });
          return r2.json();
        }, `http://127.0.0.1:${NODE_PORT}/em`);
        console.log("    (asked directly)", JSON.stringify(why).slice(0, 600));
      }
      await settle(); return r; };
    const handIn = async () => {
      const r0 = await E(() => { const b = document.querySelector("[data-tr-hand-in]"); if (!b) return null; const r = b.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { x: r.left, y: r.top, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight, covered: !!top && top !== b && !b.contains(top) }; });
      if (r0) handInSeen.push(r0);
      if (r0) {
        const on = await until(() => !document.querySelector("[data-tr-hand-in]")?.disabled, null, 6000);
        if (on) await press("[data-tr-hand-in]"); else handInOff.push(await E(() => document.querySelector("[data-tr-hand-in]")?.dataset.trBlocked ?? "?"));
      }
      else await E(() => window.__EM_DRAG__.trainingHandIn());
      await sleep(400);
    };
    const handInSeen = [];
    let unsavedAsked = 0, nextPressed = 0, askedOnNext = 0;
    const handInOff = [];
    const said = async () => (await tr())?.said ?? [];
    const finishLesson = async (lid) => until((l) => { const x = window.__EM_DRAG__.training(); return x?.lesson === l && x.finished; }, lid, 20000);
    const nextLesson = async () => {
      const b = await E(() => !!document.querySelector("[data-tr-next]"));
      if (b) nextPressed++;
      if (b) await press("[data-tr-next]"); else { const s0 = await tr(); await E((i) => window.__EM_DRAG__.trainingLesson(i), (["L01-tela", "L02-freccia", "L03-contemporaneita", "L04-rilievo-matrix"].indexOf(s0.lesson)) + 1); }
      // the attempt not kept: asked (MICRO-PT70) — let go, as a student who goes on
      if (await until(() => !!document.querySelector('[data-app-dialog="training-unsaved"] [data-dialog-choice="discard"]'), null, 2500)) {
        unsavedAsked++;
        if (b) askedOnNext++;
        await press('[data-app-dialog="training-unsaved"] [data-dialog-choice="discard"]');
      }
    };
    // the sealed steps: the solution of em-academy, read now (never written here)
    const drawSolution = async (lid, reversed = false) => {
      const so = sol(lid);
      const names = Object.fromEntries(so.graph.nodes.map((n) => [n.id, n]));
      for (const n of so.graph.nodes) if (n.node_type !== "EpochNode") {
        const ep = so.graph.edges.find((e) => e.edge_type === "has_first_epoch" && e.source === n.id);
        await unit(n.name, n.node_type, ep ? names[ep.target].name : null);
      }
      const d = await doc();
      for (const e of so.graph.edges) {
        if (e.edge_type === "has_first_epoch") continue;
        const [a, b] = reversed ? [names[e.target].name, names[e.source].name] : [names[e.source].name, names[e.target].name];
        if (!d.graph.edges.some((x) => x.edge_type === e.edge_type && x.source === idOf(d, a) && x.target === idOf(d, b))) await edge(e.edge_type, a, b);
      }
    };
    const clearRelations = async () => E(() => {
      const x = JSON.parse(window.__EM_DRAG__.trainingAttemptText());
      return x.graph.edges.filter((e) => e.edge_type !== "has_first_epoch").length;
    });
    void clearRelations;

    // a sealed step: its relations drawn reversed (the typical error), handed in
    // — not closed, said —, then the reversed ones deleted and the right ones drawn
    const sealedWrongThenRight = async (lid, tag) => {
      await drawSolution(lid, true);
      await handIn();
      let x = await tr();
      ok(!x.finished && x.said.length > 0, `${tag} · the representation with its relations reversed, handed in: not closed, said`, x.said);
      const d = await doc();
      const so = sol(lid);
      const nm = Object.fromEntries(so.graph.nodes.map((n) => [n.id, n.name]));
      for (const e of so.graph.edges) {
        if (e.edge_type === "has_first_epoch" || nm[e.source] === nm[e.target]) continue;
        const bad = d.graph.edges.find((y) => y.edge_type === e.edge_type && y.source === idOf(d, nm[e.target]) && y.target === idOf(d, nm[e.source]));
        if (bad) await E((i) => window.__EM_DRAG__.deleteEdge(i), bad.id);
      }
      await drawSolution(lid);
      await handIn();
    };
    // the «Add» menu opened by the finger: its US entry on screen, not under the panel, lit by the lesson
    {
      phase = "add-menu";
      const hasBtn = await E(() => [...document.querySelectorAll('button[data-act="add-menu"]')].some((b) => !b.hidden && b.getBoundingClientRect().width > 0));
      ok(hasBtn, "during the lesson «Add» stays in the graph window's bar (not folded into «⋯»)", await E(() => [...document.querySelectorAll('button[data-act="add-menu"]')].map((b) => ({ hidden: b.hidden, folded: b.dataset.hdrFolded ?? null, fold: b.dataset.hdrFold ?? null, parent: b.parentElement?.className, fit: b.closest(".tile-bar")?.dataset.hdrFit, body: document.body.className.includes("training-on"),
        kids: [...(b.closest(".tile-bar")?.children ?? [])].map((k) => `${k.className}${k.hidden ? "(h)" : ""}`).join(" | "), w: b.closest(".tile-bar")?.clientWidth, sw: b.closest(".tile-bar")?.scrollWidth }))));
      if (hasBtn) {
        await press('button[data-act="add-menu"]:not([hidden])');
        await sleep(600);
        const m = await E(() => {
          // the entry, or its family's row when the family is not open yet («Stratigraphy ▸»), as the glow does
          const item = document.querySelector('.addm .addm-item[data-key="US"]');
          const vis = (e) => !!e && e.getBoundingClientRect().width > 0;
          const it = vis(item) ? item : item?.closest(".addm-cat") ?? null;
          if (!vis(it)) return null;
          const r = it.getBoundingClientRect();
          const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { on: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, covered: !!top && top !== it && !it.contains(top),
            top: top ? `${top.tagName}.${top.className}#${top.id}` : null, ir: [r.left, r.top, r.width, r.height].map(Math.round),
            tb: (() => { const q = document.getElementById("toolbar")?.getBoundingClientRect(); return q ? [q.left, q.top, q.width, q.height].map(Math.round) : null; })(),
            menu: (() => { const q = document.querySelector(".addm")?.getBoundingClientRect(); return q ? [q.left, q.top, q.width, q.height].map(Math.round) : null; })(),
            addBtn: (() => { const q = document.querySelector('button[data-act="add-menu"]:not([hidden])')?.getBoundingClientRect(); return q ? [q.left, q.top, q.width, q.height].map(Math.round) : null; })(),
            z: getComputedStyle(document.querySelector(".addm")).zIndex + "/" + getComputedStyle(document.getElementById("toolbar")).zIndex, it: `${it.className}[${it.dataset.key ?? ""}]`, glow: window.__EM_DRAG__.training().glow.map((g) => g.ptr) };
        });
        ok(m && m.on && !m.covered && m.glow.some((g) => g.startsWith("palette:")), "the «Add» menu opened by a tap: the unit's entry on screen, not covered, lit by the lesson", m);
        await page.keyboard.press("Escape");
        await sleep(300);
      }
      phase = "lessons";
    }
    // L01 · step 1-2 gesto: a wrong epoch first, then right
    await unit("SU001", "US", "Post antiquity");
    await sleep(1500);
    s = await tr();
    ok(s.step === 0 && !s.finished, "L01 · SU001 in the wrong epoch: the step stays", s.said);
    await unit("SU001", "US", "II A.D.");
    ok(await stepIs("L01-tela", 1), "L01 · SU001 in II A.D.: the step closes (the node's check)");
    await unit("SU020", "US", "XX sec");
    ok(await stepIs("L01-tela", 2), "L01 · SU020 in XX sec");
    // step 3 · domanda (sealed): every unit tried, the wrong one said, then the right one
    if (sol("L01-tela")) {
      const d = await doc();
      let closed = false, wrongSaid = false;
      for (const u of d.graph.nodes.filter((n) => n.node_type === "US")) {
        await E((i) => window.__EM_DRAG__.select(i), u.id);
        await handIn();
        const x = await tr();
        if (x.finished) { closed = true; break; }
        if ((x.said ?? []).length) wrongSaid = true;
      }
      ok(closed && wrongSaid, "L01 · the question (sealed): a wrong selection said, the right one closes the lesson");
    }
    ok(await finishLesson("L01-tela"), "L01 finished");
    await page.screenshot({ path: path.join(SHOTS, `${R.name}-L01-done.png`) });
    await nextLesson();
    ok(await until(() => window.__EM_DRAG__.training()?.lesson === "L02-freccia"), "L02 opens");
    await settle();
    // L02 · step 1: the arrow reversed (the typical error), then right — on the iPad drawn with a TOUCH pointer
    await edge("is_after", "SU019", "SU020");
    await sleep(1500);
    s = await tr();
    ok(s.step === 0 && s.said.length > 0, "L02 · the arrow reversed: the step stays and its correction is said", s.said);
    // MICRO-PT124 · the reversed one goes FIRST (as the person would delete it):
    // with it in the graph the right arrow would close a cycle in time, and the
    // guardian refuses it (offering «Turn it round», which is the same gesture)
    {
      const d = await doc();
      const rev = d.graph.edges.find((e) => e.edge_type === "is_after" && e.source === idOf(d, "SU019") && e.target === idOf(d, "SU020"));
      if (rev) await E((i) => window.__EM_DRAG__.deleteEdge(i), rev.id);
    }
    phase = "touch";
    if (touch) {
      // the connector by touch: from SU020's maniglia to SU019, pointerType «touch»
      const drew = await E(() => {
        const D = window.__EM_DRAG__;
        const x = JSON.parse(D.trainingAttemptCanon());
        const id = (nm) => x.graph.nodes.find((n) => n.name === nm)?.id;
        const cands = [D.activeWinId?.(), ...((D.wins?.() ?? []).map((w) => (typeof w === "string" ? w : w?.id)))].filter(Boolean);
        const w = cands.find((c) => D.handleOf(c, id("SU020")));
        const h = w ? D.handleOf(w, id("SU020")) : null;
        const box = w ? D.winScene(w)?.boxes?.find((b) => b.id === id("SU019")) : null;
        const to = box ? { px: box.x + box.w / 2, py: box.y + box.h / 2 } : null;
        if (!h || !to) return { h, to: !!to, w, cands };
        const cv = document.elementFromPoint(h.x, h.y);
        const ev = (type, px, py) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: "touch", isPrimary: true, clientX: px, clientY: py, buttons: type === "pointerup" ? 0 : 1 }));
        ev("pointerdown", h.x, h.y);
        for (let i = 1; i <= 8; i++) ev("pointermove", h.x + (to.px - h.x) * i / 8, h.y + (to.py - h.y) * i / 8);
        ev("pointerup", to.px, to.py);
        return { ok: true };
      });
      await sleep(800);
      // a menu of the connector may open (a release on a node asks which relation): choose «is_after»
      const menu = await E(() => !!document.querySelector('.addm .addm-item[data-key$="|is_after"], button[data-edge="is_after"]'));
      if (menu) await press('.addm .addm-item[data-key$="|is_after"], button[data-edge="is_after"]');
      await sleep(800);
      const d = await doc();
      const byTouch = d.graph.edges.some((e) => e.edge_type === "is_after" && e.source === idOf(d, "SU020") && e.target === idOf(d, "SU019"));
      ok(byTouch || !drew?.ok, "L02 · on the iPad a connector drawn with a touch pointer, SU020 → SU019", { drew, menu });
      touchDrawn.push({ run: R.name, drew, menu, byTouch });
      if (!byTouch) await edge("is_after", "SU020", "SU019");
    } else await edge("is_after", "SU020", "SU019");
    phase = "after-touch";
    ok(await stepIs("L02-freccia", 1), "L02 · SU020 → SU019 drawn: the step closes", await said());
    await edge("is_after", "SU019", "SU001");
    ok(await stepIs("L02-freccia", 2), "L02 · SU019 → SU001");
    if (sol("L02-freccia")) await sealedWrongThenRight("L02-freccia", "L02");
    ok(await finishLesson("L02-freccia"), "L02 finished");

    // leave, and come back: the progress stays in this browser
    if (R.name === "mac") {
      await E(() => window.__EM_DRAG__.trainingClose());
      await page.reload();
      await until(() => !!window.__EM_DRAG__?.trainingWindow, null, 90000);
      await E(() => window.__EM_DRAG__.trainingWindow());
      await until(() => document.querySelector('[data-trw-from="node"]'));
      const back = await E(() => ({ btn: document.querySelector('[data-trw-start="vr2dch-2027"]')?.textContent ?? "", meta: document.querySelector('[data-trw-path="vr2dch-2027"] .trw-meta')?.textContent ?? "" }));
      ok(/Continue|Continua/.test(back.btn) && /2/.test(back.meta), "left after two lessons and back: «Continue», 2 of 4", back);
      await page.screenshot({ path: path.join(SHOTS, `${R.name}-continue.png`) });
      await press('[data-trw-start="vr2dch-2027"]');
      ok(await until(() => window.__EM_DRAG__.training()?.lesson === "L03-contemporaneita"), "…«Continue» opens the first lesson not done, L03");
    await settle();
    } else {
      await nextLesson();
      ok(await until(() => window.__EM_DRAG__.training()?.lesson === "L03-contemporaneita"), "L03 opens");
    await settle();
    }
    // L03 · step 1 gesto: a sequence first (the typical error), then the same time
    await edge("is_after", "SU100", "SU101");
    await sleep(1500);
    s = await tr();
    ok(s.step === 0 && s.said.length > 0, "L03 · a sequence instead of the same time: said", s.said);
    {
      const d = await doc();
      const bad = d.graph.edges.find((e) => e.edge_type === "is_after" && e.source === idOf(d, "SU100"));
      if (bad) await E((i) => window.__EM_DRAG__.deleteEdge(i), bad.id);
    }
    await edge("has_same_time", "SU100", "SU101");
    ok(await stepIs("L03-contemporaneita", 1), "L03 · SU100 has the same time as SU101");
    if (sol("L03-contemporaneita")) await sealedWrongThenRight("L03-contemporaneita", "L03");
    ok(await finishLesson("L03-contemporaneita"), "L03 finished");
    await nextLesson();
    ok(await until(() => window.__EM_DRAG__.training()?.lesson === "L04-rilievo-matrix"), "L04 opens");
    await settle();
    await page.screenshot({ path: path.join(SHOTS, `${R.name}-L04.png`) });
    {
      const cap = await E(() => [...document.querySelectorAll("#training-panel figcaption")].map((f) => f.textContent).join(" | "));
      ok(touch ? !/click|clic/i.test(cap) && /Tap|Tocca/.test(cap) : true, touch ? "on the iPad the gestures are said as taps, never «right click»" : "(the mouse's gestures on the Mac)", cap);
    }
    if (sol("L04-rilievo-matrix")) await sealedWrongThenRight("L04-rilievo-matrix", "L04");
    ok(await finishLesson("L04-rilievo-matrix"), "L04 finished: the four lessons of the ABC, from the node");
    await page.screenshot({ path: path.join(SHOTS, `${R.name}-L04-done.png`) });
    s = await tr();
    eq(Object.keys(s.progress?.["vr2dch-2027"] ?? {}).length, 4, "the progress in this browser: 4 of 4");
    ok(nextPressed > 0 && askedOnNext === 0, `MICRO-PT116 · «Next lesson» after a lesson finished well never asks to save the attempt (${nextPressed} pressed, ${askedOnNext} asked)`);
    ok(handInSeen.every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= r.vw && r.y + r.h <= r.vh && !r.covered), "«Hand in» always on screen and not covered", handInSeen.filter((r) => r.covered || r.x + r.w > r.vw || r.y + r.h > r.vh));
    ok(!handInOff.length, "«Hand in» ready each time a change was drawn", handInOff);
    const door = await E(() => window.__EM_DRAG__.trainingDoor());
    eq(door.last, "node", "every check answered by the node");
    ok(!errors.length, "no page error, no token in an address", errors);
    await ctx.close();

    // a node before the contract
    if (R.name !== "ipad-portrait") {
      const ctx2 = await browser.newContext({ ...R.ctx, colorScheme: R.scheme });
      await ctx2.route(/localhost:8765|127\.0\.0\.1:8765|githubusercontent|github\.com/, (r) => r.abort());
      const p2 = await ctx2.newPage();
      await p2.goto(`http://127.0.0.1:${OLD_PORT}/em/studio/`);
      await p2.waitForFunction(() => !!window.__EM_DRAG__?.trainingWindow, null, { timeout: 90000 });
      await p2.evaluate(() => window.__EM_DRAG__.trainingWindow());
      const old = await p2.waitForFunction(() => document.querySelector('[data-trw-from="old"]'), null, { timeout: 20000 }).then(() => true, () => false);
      const st2 = await p2.evaluate(() => ({ line: document.querySelector("[data-trw-from]")?.textContent ?? "", off: [...document.querySelectorAll("[data-trw-start]")].every((b) => b.disabled) }));
      ok(old && st2.off && /v1\/training/.test(st2.line), "a node before the contract: one line says it and how to update it; «Start» off", st2);
      await p2.screenshot({ path: path.join(SHOTS, `${R.name}-old-node.png`) });
      await ctx2.close();
    }
    await browser.close();
  }
  if (touchDrawn.length) console.log("  touch:", JSON.stringify(touchDrawn));
}

for (const p of procs) try { p.kill(); } catch { /* */ }
if (failures.length) { console.log(`\ncheck-training-web: ${failures.length} FAILED of ${checks}:\n  - ${failures.join("\n  - ")}`); process.exit(1); }
console.log(`\ncheck-training-web: ${checks} checks passed`);
process.exit(0);
