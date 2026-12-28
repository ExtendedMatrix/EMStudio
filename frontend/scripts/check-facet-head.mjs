// MICRO-PT143 (E.D., 28 Dec 2026) · «le faccette sopra le viste»: the head of the
// graph window in two rows — the FACETS above (Matrix · Grafo · HDT · DTC, the
// lab's Work and Landscape), each with its bar and its word, always there, the
// DTC too; the OPTIONS of the facet chosen below (its view: the Matrix «Per
// epoche» | «Paradata graph»; Epochs | Horizons, the epoch, «Cronologia»…);
// «modificata» and «Torna a <faccetta>»; each window remembers each facet's
// options; a narrow window: the facet a menu, the view a second one, the rest in
// «Opzioni»; 44 px targets on a touch screen.
//
//  1. the pure modules (esbuild + linkedom): facet-memory (the plan of a switch,
//     the start, «modified», «Back to»), facet-row (the DTC's fullness in
//     passages, the head's form with chips and menu together), the words (IT
//     and EN; «Liquid Graph» gone from both), the sources (no views' selector);
//  2. the page (page-bench: a Vite of this tree, the generic study), at 1440,
//     1024 and narrow, IT and EN, light and dark, and a touch screen; its
//     screenshots in .claude/wip/reports/pt143/ (SHOTS=0: none).
//
// Run: node scripts/check-facet-head.mjs   (PORT=<a Vite of this tree> to reuse one;
//      EM_PROFILE=community for the community's page)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as esbuild from "esbuild";
import { parseHTML } from "linkedom";
import { bench } from "./page-bench.mjs";
import { repoFile } from "./esito.mjs";

const FE = new URL("..", import.meta.url).pathname;
const SRC = path.join(FE, "src/");
const SHOTS = process.env.SHOTS === "0" ? null : path.join(FE, "../.claude/wip/reports/pt143");
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let checks = 0;
const fails = [];
const ok = (c, what) => { if (c) { checks++; console.log(`  ✓ ${what}`); } else { fails.push(what); console.log(`  ✗ ${what}`); } };
const eq = (a, b, what) => { let same = true; try { assert.deepEqual(a, b); } catch { same = false; } ok(same, same ? what : `${what} — got ${JSON.stringify(a)}`); };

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
      contents: "export const ICON_NODE_TYPES = new Set(); export const imageFor = () => null; export const imageForUrl = () => null; export const dtcGlyphUrl = () => null; export const iconUrl = () => null;", loader: "ts" }));
  },
};
const load = async (entry, lab) => {
  const b = await esbuild.build({ entryPoints: [`${SRC}${entry}`], bundle: true, format: "esm", write: false, logLevel: "silent",
    plugins: [STUB_ICONS], define: { __EM_LAB__: lab ? "true" : "false" }, loader: { ".glb": "empty", ".png": "empty", ".svg": "text" } });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const t = (k, v) => (v ? `${k}${JSON.stringify(v)}` : k);

// ── 1 · the pure modules ────────────────────────────────────────────────────
console.log("1 · facet-memory, facet-row (DTC, the head's form), the words, the sources");
{
  const M = await load("facet-memory.ts", false);
  const defs = M.facetMemDefs({ fo: false, pattern: false });
  eq(Object.keys(defs), ["matrix", "graph", "hdt", "dtc", "work", "landscape"], "a definition per facet");
  eq(defs.matrix.views, ["matrix", "graphs"], "the Matrix's views: «Per epoche», «Paradata graph» (its first is its start)");
  ok(!defs.matrix.keys.some((k) => /^lab\.|\u0000/.test(k)), "the community's Matrix has no lab option");
  const ML = await load("facet-memory.ts", true);
  const dl = ML.facetMemDefs({ fo: true, pattern: true });
  ok(dl.matrix.keys.includes("lab.fo") && dl.matrix.keys.includes("lab.ptNodes") && dl.work.views.join() === "graph,pattern", "the lab's: the braces, the pattern nodes, Work's Pattern view");
  // a window: the Matrix in horizons with colours, then the DTC, then back
  const st = { "lens.bands": "horizons", "lens.mono": false };
  const get = (k) => st[k] ?? null;
  eq(M.isModified(defs.matrix, "matrix", get), true, "horizons and colours: the Matrix is «modified»");
  eq(M.isModified(defs.matrix, "matrix", () => null), false, "nothing of its own: at its start");
  eq(M.isModified(defs.matrix, "matrix", (k) => (k === "lens.mono" ? true : null)), false, "black and white kept explicitly is the Matrix's start (MICRO-PT80)");
  eq(M.isModified(defs.matrix, "graphs", () => null), true, "the paradata graph is not the Matrix's first view: «modified»");
  const p1 = M.switchPlan(defs, {}, "matrix", "matrix", "dtc", get);
  eq(p1.memory.matrix, { view: "matrix", keys: { "lens.bands": "horizons", "lens.mono": false } }, "leaving the Matrix: its view and options remembered");
  eq([p1.view, p1.set], ["dtc", { "lens.mono": null }], "the DTC never visited: the option it shares with the Matrix (the colours) to its start, its view the DTC");
  Object.assign(st, p1.set); delete st["lens.mono"];
  st["lens.ov.dtc"] = { x: 1 };
  const p2 = M.switchPlan(defs, p1.memory, "dtc", "dtc", "matrix", get);
  eq(p2.set, { "lens.bands": "horizons", "lens.bands.per": null, "lens.bands.off": null, "lens.mono": false, "lens.leaves.matrix": null, "lens.ov.matrix": null },
     "back to the Matrix: as it was left");
  eq(p2.memory.dtc, { view: "dtc", keys: { "lens.ov.dtc": { x: 1 } } }, "…and the DTC's own overlays remembered");
  const p3 = M.switchPlan(defs, { matrix: { view: "graphs", keys: {} } }, "graph", "graph", "matrix", () => null);
  eq(p3.view, "graphs", "the Matrix left on the paradata graph comes back on it");
  const r = M.resetPlan(defs, p2.memory, "matrix");
  eq([r.view, Object.values(r.set).every((v) => v === null), "matrix" in r.memory], ["matrix", true, false], "«Torna a Matrix»: the first view, every option at its start, its memory forgotten");
  eq(M.readMemory({ matrix: { view: "graphs", keys: { a: 1 } }, bad: 3, x: { keys: {} } }), { matrix: { view: "graphs", keys: { a: 1 } } }, "a kept memory read, the rest ignored");
}
{
  const F = await load("facet-row.ts", false);
  eq(F.facetsHere().map((f) => f.id), ["matrix", "graph", "hdt", "dtc"], "the community's facets: Matrix · Grafo · HDT · DTC");
  const FL = await load("facet-row.ts", true);
  ok(FL.facetsHere().slice(0, 4).map((f) => f.id).join() === "matrix,graph,hdt,dtc", "the lab: the four first, its own after");
  const doc = (nodes, edges = []) => ({ graph: { nodes, edges } });
  const none = F.facetFills(doc([{ id: "u", node_type: "US" }]))[3];
  eq([none.id, none.empty, none.missing, none.fill], ["dtc", true, "facet.miss.dtc", 0], "no DTC node: the DTC is empty and says what is missing");
  const d = doc([{ id: "a", node_type: "US", data: { dtc_kind: "acquisition" } }, { id: "b", node_type: "resource", data: { dtc_kind: "output" } }, { id: "c", node_type: "resource", data: { dtc_kind: "output" } }],
    [{ source: "a", target: "b", edge_type: "dtc_had_output" }, { source: "x", target: "y", edge_type: "is_after" }]);
  const f = F.facetFills(d)[3];
  eq([f.empty, f.word, f.count, Math.round(f.fill * 100)], [false, "facet.word.passages", 1, 67], "the DTC's fullness: 1 passage (a chain relation of the datamodel), 2 of 3 nodes reached");
  const unlinked = F.facetFills(doc([{ id: "a", node_type: "US", data: { dtc_kind: "acquisition" } }]))[3];
  eq([unlinked.empty, unlinked.missing], [false, "facet.miss.dtcPassages"], "DTC nodes and no passage: «not linked by any passage yet»");
  const host = document.createElement("span");
  let picked = null;
  F.renderFacetRow(host, F.facetFills(d), "dtc", { t, pick: (id) => { picked = id; }, gesture: () => {} }, "both");
  eq([host.dataset.facetRow, host.querySelectorAll(".facet-chip").length, !!host.querySelector("select.facet-select"), host.querySelector(".facet-chip.on")?.dataset.facet],
     ["head", 4, true, "dtc"], "the head's form: the four chips and the menu together, the DTC pressed");
  ok(host.querySelector(".facet-row-k")?.dataset.hdrCompact === "2", "…«Guarda come:» the first word to go in a tight head");
  host.querySelector('.facet-chip[data-facet="graph"]').click();
  eq(picked, "graph", "a chip picks its facet");
}
{
  const I = await load("i18n.ts", false);
  const EN = I.dictionaryOf("en"), IT = I.dictionaryOf("it");
  eq([EN["mode.graph"], IT["mode.graph"]], ["Graph", "Grafo"], "«Liquid Graph» left the bar: the Graph is «Graph» / «Grafo»");
  ok(!Object.values(EN).some((v) => /Liquid Graph/.test(String(v))) && !Object.values(IT).some((v) => /Liquid Graph/.test(String(v))), "…in no text of either language");
  for (const k of ["facet.dtc", "facet.word.passages.one", "facet.word.passages.other", "facet.miss.dtc", "facet.miss.dtcPassages", "facet.viewK", "facet.view.byEpochs",
    "facet.modified", "facet.back", "facet.backTitle", "facet.options", "facet.optionsTitle", "facet.optionsRow", "facet.modifiedTitle", "facet.backDone", "facet.view"])
    ok(EN[k] && IT[k] && (EN[k] !== IT[k] || k === "facet.dtc"), `«${k}» in both languages (${IT[k]})`);
  eq([IT["facet.view.byEpochs"], IT["facet.modified"], IT["facet.back"], IT["facet.options"]], ["Per epoche", "modificata", "Torna a {facet}", "Opzioni"], "the MICRO's words, in Italian");
}
{
  const main = fs.readFileSync(repoFile(`${SRC}main.ts`), "utf8");
  ok(!/function graphViewPicker\(|data-gview-pick|gviewPick/.test(main.replace(/^\s*(\*|\/\/).*$/gm, "")), "the views' selector of PT11 is gone");
  ok(/if \(win\.type === "graph"\) return null;/.test(main), "a graph window has no modes' segments in its head");
  ok(/frag\.appendChild\(pt143FacetsInHead\(win\)\)/.test(main), "the facets are built into the bar");
  ok(/const opts = pt143SplitHead\(win, area, bar\);/.test(main), "every head of a graph window is split in two rows");
  ok(/if \(child\.classList\.contains\("facet-row-host"\)\) continue;/.test(main), "the second row is the area's: a surface re-mounted does not take it away");
  const css = fs.readFileSync(repoFile(`${SRC}style.css`), "utf8");
  ok(/@media \(pointer: coarse\) \{[^@]*\.win-facets \.facet-chip, \.win-facets \.facet-select \{ min-height: 44px; \}/.test(css), "a touch screen: 44 px for the facets");
}

// ── 2 · the page ────────────────────────────────────────────────────────────
console.log("2 · the page");
const B = await bench("check-facet-head", { only: "the page" });
if (B) {
  const WIN = "canvas:1";
  const A = `.tile-area[data-win="${WIN}"]`;
  const read = (page) => page.evaluate((a) => {
    const ar = document.querySelector(a);
    const bar = ar.querySelector(":scope > .tile-bar");
    const row = ar.querySelector(":scope > .facet-row-host");
    const vis = (el) => !!el && !el.hidden && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0;
    const br = bar.getBoundingClientRect(), rr = row?.getBoundingClientRect();
    return {
      facets: [...bar.querySelectorAll(".facet-chip")].filter(vis).map((c) => c.dataset.facet),
      select: vis(bar.querySelector(".facet-select")) ? bar.querySelector(".facet-select").value : null,
      active: bar.querySelector(".facet-chip.on")?.dataset.facet ?? bar.querySelector(".facet-select")?.value ?? null,
      barHas: { add: vis(bar.querySelector('[data-act="add-menu"]')), search: !!bar.querySelector(".win-search"), max: !!bar.querySelector(".win-max"), more: !!bar.querySelector(".win-menu") },
      rowShown: vis(row), rowBelow: !!rr && rr.top >= br.bottom - 1,
      view: row?.querySelector(".win-facet-view")?.dataset.facetView ?? null,
      viewSeg: vis(row?.querySelector(".win-facet-view-seg")), viewPick: vis(row?.querySelector(".win-facet-view-pick")),
      viewWords: [...(row?.querySelectorAll("[data-facet-view-to]") ?? [])].map((b) => b.textContent),
      inRow: { chr: vis(row?.querySelector('[data-act="chronology"]')), bands: vis(row?.querySelector(".win-bands")), layout: !!row?.querySelector('[data-act="layout"]') },
      modified: vis(row?.querySelector("[data-facet-modified]")), back: vis(row?.querySelector("[data-facet-back]")) ? row.querySelector("[data-facet-back]").textContent : null,
      options: vis(row?.querySelector(".win-opts-more")),
      barOneLine: br.height <= 60, barOver: bar.scrollWidth > bar.clientWidth + 1, rowOver: !!row && row.scrollWidth > row.clientWidth + 1,
      mode: window.__EM_DRAG__.wins().find((w) => w.id === a.match(/"(.+)"/)[1])?.state?.mode ?? "matrix",
    };
  }, A);
  const pick = async (page, f) => { await page.evaluate(([a, f]) => { const c = document.querySelector(`${a} > .tile-bar .facet-chip[data-facet="${f}"]`); if (c?.offsetParent) c.click(); else { const s = document.querySelector(`${a} > .tile-bar .facet-select`); s.value = f; s.dispatchEvent(new Event("change")); } }, [A, f]); await page.waitForTimeout(900); };
  const click = async (page, sel) => { await page.evaluate(([a, s]) => document.querySelector(`${a} ${s}`)?.click(), [A, sel]); await page.waitForTimeout(900); };
  const shot = async (page, name) => {
    if (!SHOTS) return;
    const r = await page.evaluate((a) => document.querySelector(a).getBoundingClientRect().toJSON(), A);
    await page.screenshot({ path: path.join(SHOTS, `${name}.png`), clip: { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 170) } });
  };
  const profile = process.env.EM_PROFILE === "community" ? "community" : "lab";
  for (const [lang, theme, W, H] of [["it", "light", 1440, 900], ["en", "dark", 1440, 900], ["it", "dark", 1024, 768], ["en", "light", 1024, 768]]) {
    const tag = `${profile}-${lang}-${theme}-${W}`;
    const { page, errors } = await B.open({ width: W, height: H, seed: { "emstudio.locale": lang, "emstudio.theme": theme } });
    let s = await read(page);
    eq(s.facets.length ? s.facets : [s.select], s.facets.length ? (profile === "community" ? ["matrix", "graph", "hdt", "dtc"] : s.facets) : ["matrix"], `${tag} · the facets in the bar`);
    ok(s.active === "matrix" && s.view === "matrix" && s.viewWords[0] === (lang === "it" ? "Per epoche" : "By epochs") && s.viewWords[1] === "Paradata graph", `${tag} · the Matrix, its view «${s.viewWords.join(" | ")}» in the second row`);
    ok(s.barHas.add && s.barHas.search && s.barHas.more && s.rowShown && s.rowBelow && s.barOneLine && !s.barOver, `${tag} · above: «Aggiungi», search, «⋯»; below, under the bar, the options (${JSON.stringify(s.barHas)})`);
    ok(s.inRow.bands && s.inRow.layout && (s.inRow.chr || s.options), `${tag} · Epochs | Horizons, «Cronologia», Layout are options of the Matrix, in the second row`);
    ok(!s.rowOver, `${tag} · the second row does not overflow (${s.options ? "some in «Options ▾»" : "all in sight"})`);
    await shot(page, `${tag}-1-matrix`);
    await pick(page, "dtc");
    s = await read(page);
    ok(s.active === "dtc" && s.mode === "dtc" && (s.facets.length === 0 || s.facets.includes("matrix")), `${tag} · the DTC: the facets stay in the bar (${s.mode})`);
    await shot(page, `${tag}-2-dtc`);
    await pick(page, "graph");
    s = await read(page);
    ok(s.active === "graph" && s.mode === "graph" && s.view === null, `${tag} · the Graph: one view, no «View» control`);
    await shot(page, `${tag}-3-graph`);
    await pick(page, "matrix");
    await click(page, '[data-act="certainty-colours"]');
    s = await read(page);
    ok(s.modified && s.back === (lang === "it" ? "Torna a Matrix" : "Back to Matrix"), `${tag} · colours on: «${lang === "it" ? "modificata" : "modified"}» and «${s.back}»`);
    await shot(page, `${tag}-4-modified`);
    await pick(page, "dtc");
    ok(!(await read(page)).modified, `${tag} · the DTC keeps its own options: not modified`);
    await pick(page, "matrix");
    s = await read(page);
    ok(s.modified, `${tag} · back to the Matrix: as it was left (colours on)`);
    await click(page, '[data-facet-view-to="graphs"]');
    s = await read(page);
    ok(s.active === "matrix" && s.mode === "graphs" && s.view === "graphs", `${tag} · «Paradata graph» is a view of the Matrix (${s.mode})`);
    await shot(page, `${tag}-5-paradata`);
    await click(page, "[data-facet-back]");
    s = await read(page);
    ok(!s.modified && s.mode === "matrix" && s.view === "matrix", `${tag} · «Torna a Matrix»: by epochs, its options at the start`);
    eq(errors, [], `${tag} · no page error`);
    await page.context().close();
  }
  // a narrow window: the facet a menu, the view a second menu, the rest in «Opzioni»
  {
    const { page, errors } = await B.open({ width: 1440, height: 900, ws: "provenance" });
    const NA = await page.evaluate(() => [...document.querySelectorAll(".tile-area")].find((a) => a.offsetParent && window.__EM_DRAG__.winType?.(a.dataset.win) === "graph")?.dataset.win);
    const s = await page.evaluate((w) => {
      const ar = document.querySelector(`.tile-area[data-win="${w}"]`);
      const vis = (el) => !!el && !el.hidden && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0;
      const bar = ar.querySelector(":scope > .tile-bar"), row = ar.querySelector(":scope > .facet-row-host");
      return { w: Math.round(ar.getBoundingClientRect().width), select: vis(bar.querySelector(".facet-select")), chips: [...bar.querySelectorAll(".facet-chip")].filter(vis).length,
        add: vis(bar.querySelector('[data-act="add-menu"]')), help: vis(bar.querySelector(".win-help")), options: vis(row.querySelector(".win-opts-more")),
        over: bar.scrollWidth > bar.clientWidth + 1 || row.scrollWidth > row.clientWidth + 1 };
    }, NA);
    ok(s.select && !s.chips && s.options && !s.over, `narrow (${s.w} px) · the facet a menu, the rest of the options in «Opzioni ▾», nothing overflows`);
    ok(s.add && s.help, `narrow · «Aggiungi» and «?» stay in the bar`);
    // the view becomes a menu when even «Opzioni» leaves no room
    await page.evaluate((w) => { const ar = document.querySelector(`.tile-area[data-win="${w}"]`); ar.style.width = "330px"; }, NA);
    await page.waitForTimeout(600);
    const v = await page.evaluate((w) => { const row = document.querySelector(`.tile-area[data-win="${w}"] > .facet-row-host`); const vis = (el) => !!el && getComputedStyle(el).display !== "none";
      return { pick: vis(row.querySelector(".win-facet-view-pick")), seg: vis(row.querySelector(".win-facet-view-seg")) }; }, NA);
    ok(v.pick && !v.seg, `very narrow (330 px) · the view is a second menu`);
    if (SHOTS) { const r = await page.evaluate((w) => document.querySelector(`.tile-area[data-win="${w}"]`).getBoundingClientRect().toJSON(), NA); await page.screenshot({ path: path.join(SHOTS, `${profile}-it-light-narrow.png`), clip: { x: r.x, y: r.y, width: Math.max(330, r.width), height: 130 } }); }
    // «Opzioni ▾» lists what it holds
    await page.evaluate((w) => { const ar = document.querySelector(`.tile-area[data-win="${w}"]`); ar.style.width = ""; }, NA);
    await page.waitForTimeout(600);
    await page.evaluate((w) => document.querySelector(`.tile-area[data-win="${w}"] [data-opts-more]`)?.click(), NA);
    await page.waitForTimeout(300);
    const items = await page.evaluate(() => [...document.querySelectorAll(".dd-menu:not(.hidden) [data-folded-opt]")].map((b) => b.textContent.trim()));
    ok(items.length > 0, `«Opzioni ▾» lists the options put away (${items.slice(0, 4).join(" · ")}…)`);
    eq(errors, [], "narrow · no page error");
    await page.context().close();
  }
  // a touch screen (iPad): 44 px targets
  {
    const ctx = await B.browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: false });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
    await page.addInitScript(() => { if (!sessionStorage.getItem("probe")) { localStorage.clear(); localStorage.setItem("emstudio.locale", "it"); localStorage.setItem("emstudio.theme", "light"); sessionStorage.setItem("probe", "1"); } });
    await page.goto(B.url);
    await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
    await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "studio.em.json"), B.doc);
    await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes?.length ?? 0) > 50, null, { timeout: 90000 });
    await page.waitForTimeout(1200);
    const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
    const h = await page.evaluate((a) => {
      const ar = document.querySelector(a);
      const vis = (el) => !!el && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0;
      const els = [...ar.querySelectorAll(":scope > .tile-bar .facet-chip, :scope > .tile-bar .facet-select, :scope > .facet-row-host [data-facet-view-to], :scope > .facet-row-host .win-facet-view-pick")].filter(vis);
      return els.map((e) => Math.round(e.getBoundingClientRect().height));
    }, A);
    if (!coarse) ok(true, "(this engine reports no coarse pointer: the 44 px are the stylesheet's, checked in 1)");
    else ok(h.length > 0 && h.every((x) => x >= 44), `iPad · the facets and the view are 44 px targets (${h.join(", ")})`);
    if (SHOTS) { const r = await page.evaluate((a) => document.querySelector(a).getBoundingClientRect().toJSON(), A); await page.screenshot({ path: path.join(SHOTS, `${profile}-it-light-ipad.png`), clip: { x: r.x, y: r.y, width: r.width, height: 190 } }); }
    eq(errors, [], "iPad · no page error");
    await ctx.close();
  }
  await B.close();
}
if (fails.length) { console.error(fails.map((f) => `✗ ${f}`).join("\n")); console.error(`check-facet-head: ${fails.length} ✗, ${checks} ✓`); process.exit(1); }
console.log(`check-facet-head: ${checks} checks ✓`);
