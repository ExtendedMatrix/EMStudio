// MICRO-PT92 (E.D., 21 Dec 2026) · «lo studio che nasce, le faccette che si
// accendono»: the study born at the open, the US properties, «Look as» in the
// head's flow, the Work facet's bands, Space without the Palimpsest tab (its
// Cube a mode, lab only), the «Training paths» window of the Doors.
//
//  1. the pure modules (esbuild + linkedom): study-birth, unit-properties,
//     work-bands, facet-row (compact, the dashed empty facet, HDT → «crown a
//     work»), training-catalogue, workspace (no Palimpsest tab, parked, the
//     «+» models), the words (EN and IT; the lab's inside LAB_TEXTS);
//  2. the bridge's /work-lives on TempluMare_v15 (a bench bridge, its own port);
//  3. the page (lab) on a COPY of TempluMare_v15 (OneDrive only read): the
//     study born, its authors and date proposed, «Annulla» undoes it; the
//     properties bar and its per-field selection; «Look as» not over the
//     commands; the Work facet with bands; Space without Palimpsest, the
//     Cube's mode in the lab only (switch off: none).
//
// Run: node scripts/check-studio-faccette.mjs  (PORT=<lab vite> to reuse one;
// TEMPLU_V15=<em.json> for another copy; CHR=<chromium>)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import * as esbuild from "esbuild";
import { parseHTML } from "linkedom";

const FE = new URL("..", import.meta.url).pathname;
const ROOT = path.resolve(FE, "..");
const SRC = path.join(FE, "src/");
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (a, b, what) => { assert.deepEqual(a, b, `${what} — got ${JSON.stringify(a)}`); checks++; };
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

const { window } = parseHTML("<!doctype html><html><body></body></html>");
globalThis.window ??= window;
globalThis.document ??= window.document;
globalThis.HTMLElement ??= window.HTMLElement;
globalThis.Option ??= function Option(text, value) { const o = window.document.createElement("option"); o.textContent = text; o.value = value; return o; };
const mem = new Map();
globalThis.localStorage ??= { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const STUB_ICONS = {
  name: "stub-icons",
  setup(b) {
    b.onResolve({ filter: /node-icons/ }, () => ({ path: "node-icons", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
      contents: `export const ICON_NODE_TYPES = new Set();
export const imageFor = () => null;
export const imageForUrl = () => null;
export const dtcGlyphUrl = () => null;
export const iconUrl = () => null;`, loader: "ts" }));
  },
};
const load = async (entry, lab = true) => {
  const b = await esbuild.build({ entryPoints: [`${SRC}${entry}`], bundle: true, format: "esm", write: false,
    plugins: [STUB_ICONS], define: { __EM_LAB__: lab ? "true" : "false" }, banner: { js: "globalThis.__EM_EMBARGO__ = true;" },
    loader: { ".glb": "empty", ".png": "empty", ".svg": "text" } });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const t = (k, v) => (v ? `${k}${JSON.stringify(v)}` : k);

// ── 1 · the pure modules ─────────────────────────────────────────────────────
console.log("1 · study-birth, unit-properties, work-bands, facet-row, training-catalogue, workspace, words");
const SB = await load("study-birth.ts");
{
  const doc = { header: { format: "em.json", modified_at: "2025-06-02T10:00:00Z" },
    graph: { graph_id: "g", name: "Temple", code: "GT16", nodes: [
      { id: "a1", node_type: "author", name: "Rossi", data: {} },
      { id: "a2", node_type: "author_ai", name: "AI.01", data: {} },
      { id: "u1", node_type: "US", name: "US1", data: {} }], edges: [] } };
  const plan = SB.birthPlan(doc);
  ok(plan && plan.title === "Temple", "S1 · a file with a title and no study: the study is born with its title");
  eq(plan?.code ?? null, "GT16", "…and the code the file carries");
  eq(SB.proposedAuthors(doc), ["Rossi", "AI.01"], "S2 · the authors proposed from the graph's AuthorNodes, people first");
  ok(/^20\d\d$/.test(SB.proposedDate(doc)), "S2 · the date proposed: a year from the file");
  const withStudy = { ...doc, graph: { ...doc.graph, nodes: [...doc.graph.nodes, { id: "s", node_type: "StudyNode", name: "S", data: { hdto_role: "study" } }] } };
  eq(SB.birthPlan(withStudy), null, "…a graph with its study: nothing is born");
  eq(SB.birthPlan({ graph: { graph_id: "g", nodes: [{ id: "u1", node_type: "US", name: "US1", data: {} }], edges: [] } }), null,
     "…neither title nor code: nothing is born (the window offers «Fai nascere lo studio»)");
}
const WB = await load("work-bands.ts");
{
  const w = WB.workLivesOf({ ok: true, lanes: [{ id: "e3", name: "XX", start: 1801, end: 2026 }, { id: "e2", name: "Post", start: 200, end: 1800 }, { id: "e1", name: "II", start: 100, end: 199 }],
    works: [{ work: "W", name: "Temple", life: [100, 1800], from: "declared", first: ["e1"], survive: ["e2"], lanes: ["e2", "e1"], children: ["C"],
              members: [{ id: "u1", name: "US1", lane: "e1" }, { id: "u9", name: "US9", lane: "e3" }], crowned: true },
            { work: "C", name: "Cella", life: [100, 199], from: "proposed", first: ["e1"], survive: [], lanes: ["e1"], children: [], members: [], crowned: false }] });
  ok(w && w.works.length === 2, "F4 · the bridge's answer read");
  eq(WB.bandOrder(w).map((x) => [x.life.work, x.depth]), [["W", 0], ["C", 1]], "…parents first, each followed by its sub-works");
  const host = document.createElement("div");
  WB.renderWorkBands(host, w, { t, select: () => {}, laneColour: () => null });
  const band = host.querySelector('[data-wb-band="W"]');
  ok(band && band.dataset.wbLanes === "e2 e1", "F4 · a work is a band across its epochs, first to survive");
  ok(band.classList.contains("wb-crowned"), "…the crowned work has the gold border");
  ok(host.querySelector('[data-wb-band="C"]').classList.contains("wb-proposed"), "…a proposed life is dashed");
  ok(host.querySelector('[data-wb-member="u1"]') && host.querySelector('[data-wb-member="u9"]'), "…the members inside the band (one outside its life, marked)");
  eq(host.querySelectorAll("[data-wb-lane]").length, 3, "…the epochs are the rows");
}
const FR = await load("facet-row.ts");
{
  const doc = { graph: { graph_id: "g", nodes: [{ id: "W", node_type: "FunctionalUnitNodeGroup", name: "Temple", data: {} },
    { id: "u1", node_type: "US", name: "US1", data: {} }], edges: [{ id: "e", source: "u1", target: "W", edge_type: "is_part_of" }] } };
  const fills = FR.facetFills(doc);
  const hdt = fills.find((f) => f.id === "hdt");
  ok(hdt && hdt.empty && hdt.gesture === "crown-work", "F3 · HDT empty with works: its gesture is «incorona un work»");
  const host = document.createElement("div");
  FR.renderFacetRow(host, fills, "matrix", { t, pick: () => {}, gesture: () => {} });
  const chip = host.querySelector('[data-facet="hdt"]');
  ok(chip.classList.contains("empty") && chip.dataset.facetFills === "crown-work", "F3 · the empty facet stays visible, dashed, its gesture said");
  FR.renderFacetRow(host, fills, "matrix", { t, pick: () => {}, gesture: () => {} }, true);
  ok(host.dataset.facetRow === "compact" && host.querySelector("select[data-facet-select]"), "F1 · a narrow window: «Look as» is a drop-down menu");
  eq(FR.FACET_ROW_COMPACT_PX, 560, "…under 560 px");
  const css = fs.readFileSync(`${SRC}style.css`, "utf8");
  ok(/\.facet-row-host \{[^}]*flex: 0 0 auto/.test(css) && !/\.facet-row-host \{[^}]*position: absolute/.test(css), "F1 · the row is in the head's flow (it pushes the commands down)");
  ok(/\.facet-chip\.empty[^{]*\{[^}]*dashed/.test(css) && /\[data-facet="landscape"\][^{]*\{[^}]*dotted/.test(css), "F3 · empty dashed, the lab's Landscape dotted");
}
const TW = await load("training-catalogue.ts");
{
  eq(TW.catalogueOf({ paths: [{ id: "p", url: "https://x/p.emtraining", title: { it: "P" }, lessons: 2 }] }).map((p) => p.id), ["p"], "T1 · a catalogue as em-academy would publish it");
  eq(TW.catalogueOf({ nope: 1 }), null, "…anything else is not one");
  TW.rememberPath({ id: "vr2dch-2027", title: { it: "ABC" }, lessons: 4, source: "https://x/vr.emtraining" });
  const host = document.createElement("div");
  TW.renderTrainingWindow(host, { t, lang: "it", known: TW.knownPaths(), done: () => 1, catalogue: { from: "carried", paths: [...TW.TRAINING_CATALOGUE] },
    openAddress: () => {}, openFile: () => {}, openDialog: () => {}, site: () => {}, close: () => {} });
  eq([...host.querySelectorAll("[data-trw-col]")].map((c) => c.dataset.trwCol), ["app", "catalogue"], "T1 · two columns: in the app, em-academy");
  ok(host.querySelector('[data-trw-known="vr2dch-2027"]') && host.querySelector('[data-trw-download="vr2dch-2027"]'), "…the path opened before on the left, the catalogue's downloadable on the right");
  ok(host.querySelector("[data-trw-site]")?.getAttribute("href") === TW.TRAINING_SITE, "…and the catalogue on the site");
}
{
  const W = await load("workspace.ts");
  eq([W.WORKSPACES.some((w) => w.id === "functional"), W.PARKED_WORKSPACES.some((w) => w.id === "functional"),
      W.WORKSPACE_TEMPLATES.some((w) => w.id === "functional-desk")], [false, true, true], "P1 · lab: no Palimpsest tab; parked, its desk a «+» model");
  const WC = await load("workspace.ts", false);
  eq([WC.WORKSPACES.some((w) => w.id === "functional"), WC.PARKED_WORKSPACES.some((w) => w.id === "functional")], [false, false], "P1 · community: none of it");
  const main = read("frontend/src/main.ts");
  ok(/if \(LC_ON && \(type === "scene" \|\| type === "data-cube"\)\) frag\.appendChild\(pt92SpaceModes\(win\)\)/.test(main),
     "P1 · Space's three modes in the head, the Cube under its embargo (LC_ON)");
  ok(/pt92BirthAtOpen\(loaded, sourceName, fromRoom\)/.test(main), "S1 · the study is born in loadDocument");
  ok(!/Confirm \{code\}|"insp\.hdtConfirmCode"/.test(read("frontend/src/study-panel.ts").replace(/^\s*\/\/.*$/gm, "")), "S1 · no «Confirm GT16» in the study panel");
}
{
  const I = await load("i18n.ts");
  const IC = await load("i18n.ts", false);
  for (const lang of ["en", "it"]) {
    I.setLocale(lang);
    for (const k of ["pt92.born", "pt92.undo", "pt92.thing", "desk.complete.props", "pt92.trw.title", "pt92.trw.doors", "fgo.crown-work", "pt92.modeCube"])
      ok(I.t(k) !== k, `words · ${k} in ${lang}`);
  }
  I.setLocale("de");
  ok(I.t("pt92.born") !== "pt92.born", "words · another language falls back to EN");
  IC.setLocale("en");
  eq([IC.t("pt92.modeCube"), IC.t("pt92.toolPalimpsest")], ["pt92.modeCube", "pt92.toolPalimpsest"], "words · the Cube's and the Palimpsest's words are the lab's only (LAB_TEXTS)");
  ok(IC.t("pt92.trw.title") !== "pt92.trw.title", "…the training window's are everybody's");
}

// ── 2 · the bridge · 3 · the page ────────────────────────────────────────────
const S3D = path.resolve(ROOT, "../s3Dgraphy");
const py = path.join(S3D, ".venv/bin/python");
let pw = null;
for (const p of [process.env.PLAYWRIGHT_CORE, path.join(ROOT, ".claude/wip/reports/2026-10-08-audit-interazioni/node_modules/playwright-core/index.js"), "playwright-core"].filter(Boolean)) {
  try { const m = await import(p); pw = m.chromium ? m : m.default; break; } catch { /* next */ }
}
const V15 = process.env.TEMPLU_V15 ?? path.join(os.homedir(),
  "Library/CloudStorage/OneDrive-CNR/Dottorato Bucarest/14_EM_1.6_lavoro/TempluMare_v2_for_3DR_2026-10-06/EM/TempluMare_v15.em.json");
if (!pw || !fs.existsSync(py) || !fs.existsSync(V15)) {
  console.log(`check-studio-faccette: ${checks} checks passed (${!pw ? "no playwright-core" : !fs.existsSync(py) ? "no s3Dgraphy venv" : "TempluMare_v15 not on this machine"}: the bridge and the page skipped)`);
  process.exit(0);
}
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "studio-faccette-")));
const DOC = path.join(dir, "TempluMare_v15.em.json");
fs.copyFileSync(V15, DOC);   // a copy: OneDrive only read
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const bport = await freePort();
const machine = { S3DGRAPHY_CONSOLE_DIR: path.join(dir, "m/console"), S3DGRAPHY_PROFILES_DIR: path.join(dir, "m/profiles"),
  S3DGRAPHY_EXTENSIONS_DIR: path.join(dir, "m/extensions"), S3DGRAPHY_PLUGINS_DIR: path.join(dir, "m/plugins"),
  EM_VOCABULARIES_DIR: path.join(dir, "m/vocab"), EM_BRIDGE_STATE_DIR: path.join(dir, "m/state") };
const bridge = spawn(py, [path.join(ROOT, "tools/em_bridge.py"), "--port", String(bport), "--fs-root", dir, "--s3dgraphy", path.join(S3D, "src")],
  { env: { ...process.env, ...machine }, stdio: ["ignore", "ignore", "pipe"] });
let berr = "";
bridge.stderr.on("data", (d) => { berr += d; });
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
console.log("2 · the bridge's /work-lives on TempluMare_v15");
{
  const doc = JSON.parse(fs.readFileSync(DOC, "utf8"));
  const a = await (await fetch(`${B}/work-lives`, { method: "POST", body: JSON.stringify({ doc }) })).json();
  ok(a.ok && a.lanes.length === 3, `bridge · /work-lives: the three epochs of v15 (${berr.slice(-200)})`);
  ok(a.works.length > 0 && a.works.every((w) => Array.isArray(w.lanes) && "crowned" in w), "…each work with its lanes and its crown (s3Dgraphy's rules)");
}

console.log("3 · the page (lab) on a copy of TempluMare_v15");
const CHR = process.env.CHR ?? `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
async function open({ embargo = true, width = 1680 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 960 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  await page.addInitScript(([on]) => {
    if (on) window.__EM_EMBARGO__ = true;
    if (!sessionStorage.getItem("sf-probe")) { localStorage.clear(); localStorage.setItem("emstudio.locale", "it"); sessionStorage.setItem("sf-probe", "1"); }
  }, [embargo]);
  await page.goto(`http://localhost:${PORT}/em/studio/?bridge=${encodeURIComponent(B)}`);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 120000 });
  const doc = JSON.parse(fs.readFileSync(DOC, "utf8"));
  await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [doc, DOC]);
  await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes?.length ?? 0) > 5, null, { timeout: 120000 });
  await page.keyboard.press("Escape");
  return { ctx, page, errors };
}
const H = (page, fn, arg) => page.evaluate(fn, arg);
const tab = (page, id) => H(page, (x) => document.querySelector(`.ws-tab[data-ws="${x}"]`)?.click(), id);
try {
  const { ctx, page, errors } = await open();
  // S1 · S2 · the study born, its authors and date proposed, «Annulla»
  await tab(page, "setup");
  await page.waitForSelector("[data-pt92-born]", { timeout: 60000 });
  const born = await H(page, () => window.__EM_PT92__.born());
  eq([born?.title, born?.code], ["Temple", "GT16"], "S1 · TempluMare_v15: the study is born, title and code from the old EM-ID");
  ok(await H(page, () => /Annulla/.test(document.querySelector("[data-pt92-born]")?.textContent ?? "")), "…the green line says so, with «Annulla»");
  eq(await H(page, () => [...document.querySelectorAll("button")].filter((b) => /Conferma GT16|Confirm GT16/.test(b.textContent ?? "")).length), 0, "…no «Confirm GT16»");
  ok(await H(page, () => document.querySelectorAll(".pt92-proposed[data-proposed]").length >= 2), "S2 · authors and date proposed, «da confermare» in orange");
  ok(await H(page, () => /Demetrescu/.test([...document.querySelectorAll(".pt92-proposed")].map((x) => x.textContent || x.value).join(" "))), "…the authors from the graph (TempluMare's four)");
  // S3 · the thing, no tick, no «HDT of this study»
  ok(await H(page, () => !!document.querySelector('[data-study-sect="setup-hdt"]') && !document.querySelector('label input[data-hdto="declared"]')), "S3 · the head «Il bene · work incoronato», no tick");
  ok(await H(page, () => !/HDT di questo studio|HDT of this study/.test(document.body.innerText)), "S3 · «HDT of this study» is gone");
  // S5 · the order
  const order = await H(page, () => [...document.querySelectorAll(".study-sect:not(.study-sub)")].filter((s) => !s.parentElement?.closest(".study-sect")).map((s) => s.dataset.studySect));
  ok(order.indexOf("frame") < order.indexOf("setup-hdt") && order.indexOf("setup-hdt") < order.indexOf("bib-study") && order.indexOf("bib-study") < order.indexOf("desk-dash")
     && order.at(-1) === "pt92-file", `S5 · the study, the thing, the bibliography, the completeness, «Il file» last (${order.join(",")})`);
  // S4 · the properties bar and its per-field selection
  ok(await H(page, () => !!document.querySelector('[data-desk-bar="props"], [data-bar="props"], [data-desk-props]')), "S4 · the bar «Proprietà delle US» with its detail");
  const missing = await H(page, () => document.querySelector("[data-desk-prop-missing]")?.dataset.deskPropMissing ?? null);
  ok(missing, "…a field some US lack");
  await H(page, () => { const d = document.querySelector("[data-desk-props]"); if (d) d.open = true; document.querySelector("[data-desk-prop-missing]")?.click(); });
  await page.waitForTimeout(400);
  const picked = await H(page, () => window.__EM_DRAG__.selected());
  const lacking = await H(page, (fid) => window.__EM_PT92__.props()?.fields.find((f) => f.fid === fid)?.missing ?? [], missing);
  ok(picked.length > 0 && picked.every((id) => lacking.includes(id)), `…a click selects the US that miss it (${picked.length})`);
  // «Annulla» undoes the birth
  await H(page, () => document.querySelector("[data-pt92-undo]")?.click());
  await page.waitForSelector("[data-pt92-no-study]", { timeout: 30000 });
  eq(await H(page, () => window.__EM_DRAG__.allNodes().some((n) => n.data?.hdto_role === "study")), false, "S1 · «Annulla»: the study is gone (an undoable step)");
  // F1 · «Look as» above the commands, never over them
  await tab(page, "canvas");
  await page.waitForSelector("[data-facet-row]", { timeout: 30000 });
  const cover = await H(page, () => {
    const row = document.querySelector("[data-facet-row]");
    const area = row.closest(".tile-area");
    const r = row.getBoundingClientRect();
    const bar = area.querySelector(":scope > .tile-bar").getBoundingClientRect();
    const hit = [...area.querySelectorAll(":scope > .tile-bar button")].filter((b) => b.offsetParent).map((b) => {
      const q = b.getBoundingClientRect();
      const top = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2);
      return !top || b.contains(top) || top.closest(".tile-bar") === b.closest(".tile-bar");
    });
    return { overlap: r.top < bar.bottom - 1 && r.bottom > bar.top + 1, allReachable: hit.every(Boolean), inFlow: getComputedStyle(row).position !== "absolute" };
  });
  eq(cover, { overlap: false, allReachable: true, inFlow: true }, "F1 · «Guarda come» in the head's flow: it covers no command");
  // F4 · the Work facet with bands
  await H(page, () => window.__EM_PT86__.pickFacet("work"));
  await page.waitForSelector("[data-wb-band]", { timeout: 90000 });
  ok(await H(page, () => document.querySelectorAll("[data-wb-band]").length > 3 && document.querySelectorAll("[data-wb-lane]").length === 3), "F4 · Work: the works as bands across the three epochs");
  ok(await H(page, () => !!document.querySelector('[data-wb-tool="palimpsest"]')), "…the Palimpsest among its tools (lab)");
  // P1 · Space: no Palimpsest tab, three modes
  eq(await H(page, () => !!document.querySelector('.ws-tab[data-ws="functional"]')), false, "P1 · no tab «Palinsesto»");
  await tab(page, "space");
  await page.waitForSelector("[data-space-modes]", { timeout: 60000 });
  eq(await H(page, () => [...document.querySelector("[data-space-modes]").querySelectorAll("[data-space-mode]")].map((b) => b.dataset.spaceMode)), ["3d", "map", "cube"], "P1 · Space: 3D, Mappa, Cubo dei dati (lab)");
  await H(page, () => document.querySelector('[data-space-modes] [data-space-mode="cube"]').click());
  await page.waitForFunction(() => window.__EM_DRAG__.wins().some((w) => w.type === "data-cube"), null, { timeout: 30000 });
  await H(page, () => document.querySelector('[data-space-modes] [data-space-mode="3d"]').click());
  await page.waitForFunction(() => !window.__EM_DRAG__.wins().some((w) => w.type === "data-cube"), null, { timeout: 30000 });
  ok(true, "…the Cube is a mode of the same window, and back");
  eq(errors, [], "no page error");
  await ctx.close();
  // the switch off (as the community): no Cube mode
  const o = await open({ embargo: false });
  await tab(o.page, "space");
  await o.page.waitForTimeout(4000);
  eq(await H(o.page, () => [!!document.querySelector("[data-space-modes]"), !!document.querySelector('.ws-tab[data-ws="functional"]')]), [false, false], "P1 · switch off: no Cube mode, no Palimpsest");
  await o.ctx.close();
} finally {
  await browser.close();
  stop();
}
console.log(`check-studio-faccette: ${checks} checks passed`);
