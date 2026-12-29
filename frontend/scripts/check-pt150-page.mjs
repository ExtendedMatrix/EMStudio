// MICRO-PT150 (E.D., 29 Dec 2026) · the short name on the tab, the date against the first
// epoch, the periodizations in the Turtle:
//   1  at 1440 every space of the community shows its name whole, IT and EN; the tab says
//      «Studio» / «Study», the tooltip, the Window menu and the help the whole name;
//   2  a unit whose own date is outside its first epoch: a warning with the two things and
//      two cures, each one step of undo; the unit stays in its lane. The dates, the birth
//      and the epochs' bounds are compared with s3Dgraphy's (which has no such warning:
//      the day it has one, the comparison is with it);
//   3  «Turtle» sends the study with its periodizations; the bridge writes them where
//      s3Dgraphy knows how, and with the pinned release that does not, the study as before.
//
//   node scripts/check-pt150-page.mjs     (SHOTS=<folder> keeps the screenshots)
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer as webServer } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bench } from "./page-bench.mjs";
import { part } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

let checks = 0;
const ok = (c, what, got) => { assert.ok(c, `${what}${got === undefined ? "" : ` — got ${JSON.stringify(got)}`}`); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };
const url = (p) => new URL(p, import.meta.url);
const S3D = url("../../../s3Dgraphy/").pathname, PY = `${S3D}.venv/bin/python`, VENV = existsSync(PY);
/** Python on a text, given as a FILE (sys.argv[1]): through execFileSync's `input` the end of
 *  stdin sometimes never arrived, and the check stood still (seen 29 Dec 2026, several at once) */
let handed = 0;
const python = (code, text) => {
  const dir = mkdtempSync(join(tmpdir(), "pt150-in-")), f = join(dir, `${handed++}.txt`);
  try { writeFileSync(f, text); return execFileSync(PY, ["-c", code, f], { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8", maxBuffer: 1 << 26, timeout: 60000 }); }
  finally { rmSync(dir, { recursive: true, force: true }); }
};
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

// ── the study of the check ──────────────────────────────────────────────────
const N = (id, node_type, name = id, data = {}, description = "") => ({ id, node_type, name, description, data });
const L = (source, edge_type, target) => ({ id: `${source}__${edge_type}__${target}`, source, target, edge_type });
const EPOCHS = [N("EP_R", "EpochNode", "roman", { start_time: 0, end_time: 300 }), N("EP_L", "EpochNode", "late", { start_time: 300, end_time: 600 }),
  N("EP_M", "EpochNode", "medieval", { start_time: 600, end_time: 1400 }), N("EP_L2", "EpochNode", "late II", { start_time: 400, end_time: 600 }), N("EP_X", "EpochNode", "undated")];
// [unit, type, its epoch, start, end, warned]
const UNITS = [
  ["US1", "US", "EP_R", 450, null, true], ["US2", "US", "EP_R", 120, null, false], ["US3", "US", "EP_L", 100, 450, true],
  ["US4", "US", "EP_R", null, 450, false],          // it ends later than it was born: nothing wrong
  ["US5", "US", "EP_L", null, 200, true], ["US6", "US", "EP_R", 300, null, false], ["US7", "US", "EP_X", 450, null, false],
  ["USV8", "USVs", "EP_R", 5000, null, true], ["SF9", "SF", "EP_M", "450", null, true], ["US10", "US", "EP_R", null, null, false],
  ["SE1", "SE", "EP_R", 450, null, false], ["BR1", "BR", "EP_R", 450, null, false], ["US11", "US", null, 450, null, false]];
const study = (id = "pt150") => {
  const nodes = [...EPOCHS], edges = [L("EP_L", "has_sub_epoch", "EP_L2")];
  for (const [u, ty, ep, s, e] of UNITS) {
    nodes.push(N(u, ty));
    if (ep) edges.push(L(u, "has_first_epoch", ep));
    for (const [q, v] of [["absolute_time_start", s], ["absolute_time_end", e]]) if (v != null) {
      nodes.push(N(`${u}_${q}`, "property", q, { property_type: q, value: v }, String(v)));
      edges.push(L(u, "has_property", `${u}_${q}`));
    }
  }
  return { graph_id: id, name: id, nodes, edges };
};
const PERIODS = { graph_id: "periodizations", name: "Periodizations", data: { em_collection: "Periodizations", active_periodization: "PER" },
  nodes: [N("PER", "periodization", "Orizzonti di prova"), N("H1", "horizon", "H1 · primo", { start_time: 0, end_time: 300, order: 0, enabled: true }),
    N("H2", "horizon", "H2 · secondo", { start_time: 300, end_time: 600, order: 1, enabled: true })],
  edges: [L("H1", "is_in_periodization", "PER"), L("H2", "is_in_periodization", "PER")] };
const project = (id = "pt150", periods = false) => ({ header: { format: "em.json", version: "1.1" }, active_graph_id: id,
  graphs: { [id]: study(id), ...(periods ? { periodizations: structuredClone(PERIODS) } : {}) } });

// ── 2 · the rule, beside the library's readings ─────────────────────────────
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const bundle = await esbuild.build({ stdin: { contents: `export * from "./provenance";`, resolveDir: url("../src/").pathname, loader: "ts" },
  bundle: true, format: "esm", write: false, loader: { ".svg": "text", ".png": "dataurl" } });
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const rowsOf = (graph) => M.unitsOutsideFirstEpoch(M.provIndex({ graph })).map((r) => [r.unit, r.year, r.quale, r.epoch, r.lo, r.hi]).sort();
const mine = M.unitsOutsideFirstEpoch(M.provIndex({ graph: study() }));
eq(mine.map((r) => r.unit).sort(), UNITS.filter((u) => u[5]).map((u) => u[0]).sort(), "the units warned are the ones whose date and first epoch disagree");
eq(mine.find((r) => r.unit === "US1").holding, ["EP_L2", "EP_L"], "the epochs that hold the date, the narrowest first");
eq(mine.find((r) => r.unit === "USV8").holding, [], "a date in no epoch: none to propose");
if (!VENV) part("venv", "the dates and the epochs compared with s3Dgraphy's");
else {
  const TM = JSON.parse(readFileSync(url("../testdata/TempluMare.em.json"), "utf8"));
  const files = [project(), TM, JSON.parse(readFileSync(url("../testdata/foreign/simx.em.json"), "utf8"))];
  const theirs = JSON.parse(python(`
import json, sys
from s3dgraphy import api
from s3dgraphy.attribution import dating_warnings
from s3dgraphy.resolvers.provenance import _ix
from s3dgraphy.unit_life import _bears_life, _birth_of, _starts_ends, FIRST
from s3dgraphy.resolvers.builtin_rules import _node_temporal_property as own
out = []
for doc in json.load(open(sys.argv[1], encoding="utf-8")):
    g, _ = api.load_emjson(doc)
    ix = _ix(g, None); starts, ends = _starts_ends(g, ix); rows = []
    for nid, n in ix.nodes.items():
        ep = _birth_of(ix, nid, starts) if _bears_life(n) else None
        if ep is None: continue
        # own() walks every edge of the graph: asked only of the units that have such a property
        kinds = {k for t in ix.targets(nid, "has_property") for k in (ix.node(t).name, getattr(ix.node(t), "property_type", None))}
        s, e = (own(g, n, q) if q in kinds else None for q in ("absolute_time_start", "absolute_time_end"))
        firsts = [t for t in ix.targets(nid, FIRST) if ix.is_epoch(t)]
        lo = lambda t: starts.get(t, float("-inf")); hi = lambda t: ends.get(t, float("inf"))
        wrong = (not any(lo(t) <= s <= hi(t) for t in firsts)) if s is not None else (e is not None and all(e < lo(t) for t in firsts))
        if wrong: rows.append([nid, s if s is not None else e, "absolute_time_start" if s is not None else "absolute_time_end", ep, starts.get(ep), ends.get(ep)])
    said = [w["rule"] for w in (dating_warnings(g) if not out else ()) if "epoch" in w["rule"] and w["rule"] not in ("event_outside_epoch",)]
    out.append({"rows": sorted(rows), "said": said})
print("@@" + json.dumps(out))`, JSON.stringify(files)).split("@@").pop());
  const graphs = files.map((d) => d.graph ?? d.graphs[d.active_graph_id] ?? Object.values(d.graphs)[0]);
  eq(graphs.map(rowsOf), theirs.map((x) => x.rows), "the same dates, first epochs and bounds as s3Dgraphy's");
  eq(theirs[0].said, [], "s3Dgraphy has no warning of its own for this: when it has, repeat that one");
}

// ── the page ────────────────────────────────────────────────────────────────
// the built page of the community: its bar is the one point 1 is about
if (!process.env.PORT) {
  const html = readFileSync(join(freshDist(), "index.html"));
  const web = webServer((_q, a) => { a.writeHead(200, { "Content-Type": "text/html" }); a.end(html); });
  await new Promise((go) => web.listen(0, "localhost", go));
  web.unref();
  process.env.PORT = String(web.address().port);
}
const B = await bench("pt150-page");
const errors = [];
const open = async (lang, { width = 1440, height = 900, search = "", theme = "light" } = {}) => {
  const page = await (await B.browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, acceptDownloads: true })).newPage();
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  await page.addInitScript(([lang, theme]) => { localStorage.clear(); localStorage.setItem("emstudio.locale", lang); localStorage.setItem("emstudio.theme", theme); }, [lang, theme]);
  await page.goto(B.url + search);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
  return page;
};
const show = async (page, d) => {
  await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt150/pt150.em.json"), d);
  await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes ?? []).includes("US1"), null, { timeout: 60000 });
  await page.waitForTimeout(1800);
};
const shot = (page, name, clip) => SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, ...(clip ? { clip } : {}) }) : null;

// the warnings are computed on the frame after a change: wait for the state, not for a time
const settles = async (read, want, what) => {
  let got;
  for (let i = 0; i < 100; i++) { got = await read(); if (JSON.stringify(got) === JSON.stringify(want)) break; await new Promise((r) => setTimeout(r, 200)); }
  eq(got, want, what);
};

// 1 · the bar
const NAMES = { it: ["Studio", "Impostazioni dello studio"], en: ["Study", "Study setup"] };
const inLanguage = async (lang) => {
  const page = await open(lang);
  await show(page, project());
  const [short, whole] = NAMES[lang];
  await page.evaluate(() => document.fonts.ready);
  for (const id of await page.evaluate(() => [...document.querySelectorAll("#workspace-bar .ws-tab[data-ws]")].map((b) => b.dataset.ws))) {
    await page.locator(`#workspace-bar .ws-tab[data-ws="${id}"]`).click();
    await page.waitForTimeout(150);
    const s = await page.evaluate(() => { const bar = document.getElementById("workspace-bar"), r = bar.getBoundingClientRect();
      return { cls: bar.className, over: bar.scrollWidth - bar.clientWidth, tabs: [...bar.querySelectorAll(".ws-tab[data-ws]")].map((b) => { const l = b.querySelector(".ws-lb"), k = l.getBoundingClientRect();
        return { id: b.dataset.ws, name: l.textContent, title: b.title, whole: k.width > 8 && l.scrollWidth <= l.clientWidth + 1 && k.left >= r.left - 1 && k.right <= r.right + 1 && getComputedStyle(l).position !== "absolute" }; }) }; });
    ok(s.tabs.length === 8 && s.tabs.every((x) => x.whole) && s.over <= 0 && !/ws-/.test(s.cls), `${lang} · at 1440, «${id}» open: the eight spaces show their name whole`, s);
    const st = s.tabs.find((x) => x.id === "setup");
    ok(st.name === short && st.title.startsWith(`${whole} — `), `${lang} · the tab says «${short}», the tooltip «${whole}»`, st);
  }
  await page.locator('#workspace-bar .ws-tab[data-ws="setup"]').click();
  await page.waitForTimeout(500);
  await shot(page, `1-${lang}-bar-1440`);
  await page.evaluate(() => document.getElementById("btn-help-workspaces").click());
  ok((await page.locator(".modal button.link").allTextContents()).includes(whole), `${lang} · the help says «${whole}»`);
  await page.keyboard.press("Escape");
  await page.click("#dd-window .dd-toggle");
  await page.click('#dd-window .dd-sub[data-sub="workspaces"] .dd-sub-toggle');
  eq(await page.locator('#dd-window .dd-dyn[data-dyn="setup"] .dd-label-text').textContent(), whole, `${lang} · …and so does Window ▸ Workspaces`);
  await page.keyboard.press("Escape"); await page.mouse.click(700, 890);

  // 2 · the warning and its cures
  await page.locator('#workspace-bar .ws-tab[data-ws="canvas"]').click();
  await page.waitForTimeout(800);
  const D = (f, a) => page.evaluate(([f, a]) => { const d = window.__EM_DRAG__; return new Function("d", "a", `return ${f}`)(d, a); }, [f, a]);
  const warned = async (u) => (await D("d.issues()")).filter((i) => i.node === u && i.rule === "dating" && i.fix?.options?.includes("date"));
  const lane = (u) => page.evaluate((u) => { const S = window.__EM_SCENE__(), b = S.boxes.find((x) => x.id === u); const mid = (b.y + b.h / 2 - S.vp.y) / S.vp.scale;
    return window.__EM_DRAG__.lanes().find((l) => mid >= l.y && mid < l.y + l.h)?.id; }, u);
  const w1 = await warned("US1");
  eq(w1.map((i) => i.txt), [lang === "it" ? "US1 comincia nel 450, fuori da roman (0–300), la sua prima epoca: cambia l'epoca o la data"
    : "US1 begins in 450, outside roman (0–300), its first epoch: change the epoch or the date"], `${lang} · the warning says the two things and the cures`);
  eq(w1[0].fix.options, ["epoch:EP_L2", "epoch:EP_L", "date"], `${lang} · …in one menu`);
  eq((await warned("US5")).length + (await warned("US4")).length, 1, `${lang} · an end before the epoch is said, an end after it is not`);
  eq((await warned("SE1")).length, 0, `${lang} · an event is not judged: its date is its epoch`);
  eq(await lane("US1"), "EP_R", `${lang} · the Matrix keeps US1 in its first epoch`);
  await D("d.select(a)", "US1");
  await page.waitForTimeout(600);
  ok((await page.locator(".insp-issues").first().innerText()).includes(w1[0].txt), `${lang} · the Inspector says it on the unit`);
  await shot(page, `2-${lang}-inspector`);
  const first = (u) => page.evaluate((u) => window.__EM_DRAG__.nodeInfo(u) && JSON.parse(window.__EM_DRAG__.docJson()), u).then((d) => { const g = d.graph ?? d.graphs.pt150; return g.edges.filter((e) => e.source === u && e.edge_type === "has_first_epoch").map((e) => e.target); });
  await D("d.runIssueFix('US1', 'US1', 'epoch:EP_L')");
  await settles(async () => [await first("US1"), (await warned("US1")).length, await lane("US1")], [["EP_L"], 0, "EP_L"], `${lang} · «Change the epoch»: the unit is in the epoch of its date, the warning gone`);
  await D("d.undo()");
  await settles(async () => [await first("US1"), (await warned("US1")).length], [["EP_R"], 1], `${lang} · …one step of undo`);
  // the date, through the table of the warnings, as a person does
  await page.locator(".insp-issues-open").first().click();
  await page.waitForTimeout(900);
  const sel = page.locator('select[data-issue-fix]:has(option[value="date"])').first();
  await sel.waitFor({ timeout: 10000 });
  await sel.scrollIntoViewIfNeeded();
  if (SHOTS) {   // taller, so that the message at the bottom does not cover the rows
    await page.setViewportSize({ width: 1440, height: 1300 }); await page.waitForTimeout(9000);
    await shot(page, `2-${lang}-warnings`);
    await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(600);
  }
  const row = await sel.evaluate((e) => e.closest("tr").textContent);
  const u = UNITS.map((x) => x[0]).find((x) => new RegExp(`\\b${x} `).test(row) || row.includes(x));
  await sel.selectOption("date");
  const input = page.locator(".modal[data-app-dialog] input").first();
  await input.waitFor({ timeout: 10000 });
  await shot(page, `2-${lang}-date`);
  await input.fill("abc"); await input.press("Enter"); await page.waitForTimeout(500);
  eq((await warned(u)).length, 1, `${lang} · a word is not a year: nothing written`);
  await page.locator('select[data-issue-fix]:has(option[value="date"])').first().selectOption("date");
  await input.waitFor({ timeout: 10000 });
  const good = { EP_R: "150", EP_L: "350", EP_M: "700" }[UNITS.find((x) => x[0] === u)[2]];
  await input.fill(good); await input.press("Enter");
  await settles(async () => (await warned(u)).length, 0, `${lang} · «Change the date» of ${u}: the warning is gone`);
  await D("d.undo()");
  await settles(async () => (await warned(u)).length, 1, `${lang} · …one step of undo`);
  await page.context().close();
};

// ── 3 · the Turtle, with the library beside this repository and with the pinned one ─
const turtle = async () => {
  if (!VENV) { part("venv", "the periodizations in the Turtle"); return; }
  const PIN = /^s3dgraphy\[[^\]]*\]==(\S+)/m.exec(readFileSync(url("../../tools/requirements.txt"), "utf8"))[1];
  const dir = mkdtempSync(join(tmpdir(), "pt150-"));
  const kids = [];
  process.on("exit", () => { for (const k of kids) k.kill(); rmSync(dir, { recursive: true, force: true }); });
  const port = () => new Promise((r) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
  const bridge = async (src) => {
    const p = await port(), at = `http://127.0.0.1:${p}`;
    kids.push(spawn(PY, [url("../../tools/em_bridge.py").pathname, "--port", String(p), "--fs-root", dir, "--s3dgraphy", src],
      { env: { ...process.env, EM_BRIDGE_STATE_DIR: join(dir, `state-${p}`), PYTHONDONTWRITEBYTECODE: "1" }, stdio: "ignore" }));
    for (let i = 0; i < 240; i++) { try { const h = await (await fetch(`${at}/health`)).json(); return { at, h }; } catch { await new Promise((r) => setTimeout(r, 250)); } }
    throw new Error("the bridge did not start");
  };
  const knows = (src) => execFileSync(PY, ["-c", "import inspect,sys; sys.path.insert(0, sys.argv[1]); from s3dgraphy import api; print('container' in inspect.signature(api.project_ttl_with_report).parameters)", src], { encoding: "utf8" }).trim() === "True";
  const triples = (ttl) => JSON.parse(python("import json,sys,rdflib; g=rdflib.Graph(); g.parse(sys.argv[1], format='turtle'); print(json.dumps(sorted(' '.join(x.n3() for x in t) for t in g)))", ttl));
  const post = async (at, body) => { const r = await fetch(`${at}/export-ttl`, { method: "POST", headers: { "Content-Type": "application/json" }, body }); return [r.status, await r.text()]; };
  const libs = [["the library beside", `${S3D}src`]];
  try { execFileSync("sh", ["-c", 'git -C "$1" archive "v$2" src | tar -x -C "$3"', "sh", S3D, PIN, dir], { stdio: "pipe" }); libs.push([`the pinned ${PIN}`, join(dir, "src")]); }
  catch { part("venv", `the Turtle with the pinned s3dgraphy ${PIN}: its tag is not here`); }
  await Promise.all(libs.map(async ([what, src]) => {
    const b = await bridge(src), carries = knows(src);
    const page = await open("it", { search: `${B.url.includes("?") ? "&" : "?"}bridge=${encodeURIComponent(b.at)}` });
    let sent = null;
    page.on("request", (r) => { if (/\/export-ttl/.test(r.url()) && r.method() === "POST") sent = r.postData(); });
    const press = async (d) => {
      await show(page, d); sent = null;
      const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }).catch(async () => assert.fail(`${what} · no Turtle: ${await page.locator("#toast").textContent()} | ${await page.locator(".modal[data-app-dialog]").allInnerTexts()}`)), page.evaluate(() => document.getElementById("btn-ttl").click())]);
      return { file: readFileSync(await dl.path(), "utf8"), body: JSON.parse(sent), raw: sent };
    };
    const bare = await press(project("pt150"));
    ok(bare.body.graph && !bare.body.graphs, `${what} · without periodizations the page sends the study as it did`);
    const full = await press(project("pt150p", true));
    eq([Object.keys(full.body.graphs), full.body.active_graph_id], [["pt150p", "periodizations"], "pt150p"], `${what} · with them, the study and the periodizations`);
    const alone = JSON.stringify({ header: full.body.header, graph: full.body.graphs.pt150p });
    const [st, text] = await post(b.at, alone);
    eq(st, 200, `${what} · the study alone`);
    const A = triples(text), F = triples(full.file), said = /H1 · primo/.test(full.file);
    if (carries) {
      ok(said && F.length > A.length, `${what} · the horizons are in the Turtle`, [A.length, F.length]);
      const have = new Set(F);
      eq(A.filter((x) => !have.has(x)), [], `${what} · …and every triple of the study is as it was`);
    } else eq([said, F], [false, A], `${what} · does not know them: the same Turtle as before, no error`);
    console.log(`  ${what}: study ${A.length} triples, with the periodizations ${F.length}`);
    eq(await page.locator("#toast").evaluate((e) => /non riuscit|failed/i.test(e.textContent)), false, `${what} · no failure said`);
    await page.context().close();
  }));
};
await Promise.all([inLanguage("it"), inLanguage("en"), turtle()]);
eq(errors, [], "no error of the page");
await B.close();
console.log(`pt150: ${checks} checks passed`);
process.exit();   // the bridges and the page server of this check end with it
