// MICRO-PT147 p.11, p.12 (E.D., 28 Dec 2026) · the facets' row does not move, and is in view:
//
//  11 · «Aggiungi ▾» is in the head of EVERY facet (Matrix, Grafo, HDT, DTC, and the lab's Work
//       and Landscape) and of the paradata view, so each facet stands at the same x, to the
//       pixel, whichever is chosen; the menu offers what can be added THERE, nothing that
//       cannot, and says so when it is nothing;
//  12 · an iPad in landscape: the facets are in view, name and bar without the number (which
//       stays in the tooltip and for a screen reader), 44 px targets, «vuota» still said; the
//       drop-down menu only where they do not fit.
// The pure rule (`add-menu.ts` placeCategories) and the page (page-bench). Screenshots in
// .claude/wip/reports/pt147/ (SHOTS=0: none).
//
//   node scripts/check-facets-add.mjs   (EM_PROFILE=community: the community's page)
import fs from "node:fs";
import path from "node:path";
import { bench } from "./page-bench.mjs";

const FE = new URL("..", import.meta.url).pathname;
const SHOTS = process.env.SHOTS === "0" ? null : path.join(FE, "../.claude/wip/reports/pt147");
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const PROFILE = process.env.EM_PROFILE === "community" ? "community" : "lab";
let checks = 0;
const failures = [];
const ok = (c, what, d) => { checks++; console.log(`  ${c ? "✓" : "✗"} ${what}${!c && d !== undefined ? ` — ${JSON.stringify(d).slice(0, 900)}` : ""}`); if (!c) failures.push(what); };

const B = await bench("check-facets-add");
const A = '.tile-area[data-win="canvas:1"]';
const open = async (ctxOpts, lang, theme) => {
  const ctx = await B.browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  await page.addInitScript(([l, th, lab]) => { if (!sessionStorage.getItem("probe")) { localStorage.clear(); localStorage.setItem("emstudio.locale", l); localStorage.setItem("emstudio.theme", th); if (lab) localStorage.setItem("emstudio.embargo", "1"); sessionStorage.setItem("probe", "1"); } }, [lang, theme, PROFILE === "lab"]);
  await page.goto(B.url);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
  await page.evaluate((d) => window.__EM_DRAG__.openAt(d, "studio.em.json"), B.doc);
  await page.waitForFunction(() => (window.__EM_SCENE__?.()?.nodes?.length ?? 0) > 50, null, { timeout: 90000 });
  await page.waitForTimeout(900);
  return { ctx, page, errors };
};
const read = (page) => page.evaluate((a) => {
  const bar = document.querySelector(`${a} > .tile-bar`);
  const vis = (e) => !!e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().width > 0;
  const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.x * 10) / 10, Math.round(b.width * 10) / 10]; };
  return {
    on: bar.querySelector(".facet-chip.on")?.dataset.facet ?? bar.querySelector(".facet-select")?.value,
    add: vis(bar.querySelector('[data-act="add-menu"]')), select: vis(bar.querySelector(".facet-select")),
    right: bar.getBoundingClientRect().right, over: bar.scrollWidth > bar.clientWidth + 1,
    chips: [...bar.querySelectorAll(".facet-chip")].filter(vis).map((c) => ({ id: c.dataset.facet, at: r(c), h: Math.round(c.getBoundingClientRect().height), r: c.getBoundingClientRect().right,
      name: c.querySelector(".facet-name")?.textContent, word: vis(c.querySelector(".facet-word")) ? c.querySelector(".facet-word").textContent : null, all: c.querySelector(".facet-word")?.textContent,
      bar: vis(c.querySelector(".facet-bar")), empty: c.classList.contains("empty"), look: [getComputedStyle(c).borderTopStyle, getComputedStyle(c.querySelector(".facet-name")).color].join(), title: c.title, aria: c.getAttribute("aria-label") })),
  };
}, A);
const pick = async (page, f) => { await page.evaluate(([a, f]) => document.querySelector(`${a} > .tile-bar .facet-chip[data-facet="${f}"]`)?.click(), [A, f]); await page.waitForTimeout(700); };
const menu = async (page) => {
  await page.evaluate((a) => document.querySelector(`${a} > .tile-bar [data-act="add-menu"]`)?.click(), A);
  await page.waitForTimeout(250);
  const m = await page.evaluate(() => { const x = document.querySelector(".addm"); return x && { cats: [...x.querySelectorAll(".addm-cat")].map((c) => c.dataset.cat), items: [...x.querySelectorAll(".addm-item")].map((c) => c.querySelector(".addm-l")?.textContent), foot: x.querySelector(".addm-foot")?.textContent ?? "", text: x.textContent }; });
  return m;
};
const close = async (page) => { await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.waitForTimeout(150); };
const shot = async (page, name, h = 330) => { if (!SHOTS) return; const r = await page.evaluate((a) => document.querySelector(a).getBoundingClientRect().toJSON(), A); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), clip: { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, h) } }); };

async function still(tag, ctxOpts, lang, theme, shots) {
  const { ctx, page, errors } = await open(ctxOpts, lang, theme);
  const first = await read(page);
  const ids = first.chips.map((c) => c.id);
  ok(ids.join() === (PROFILE === "lab" ? "matrix,graph,hdt,dtc,work,landscape" : "matrix,graph,hdt,dtc") && !first.select, `11 · ${tag}: the facets in view (${ids.join(" · ")})`, first);
  const at = {}, adds = {}, menus = {};
  for (const f of ids) {
    await pick(page, f);
    const s = await read(page);
    adds[f] = s.add && s.on === f;
    at[f] = s.chips.map((c) => c.at);
    menus[f] = await menu(page);
    if (shots) await shot(page, `11-aggiungi-${PROFILE}-${f}`);
    await close(page);
  }
  ok(Object.values(adds).every(Boolean), `11 · ${tag}: «${lang === "it" ? "Aggiungi" : "Add"} ▾» in every facet`, adds);
  ok(Object.values(at).every((x) => JSON.stringify(x) === JSON.stringify(at[ids[0]])), `11 · ${tag}: each facet at the same x and as wide, whichever is chosen (${at[ids[0]].map((x) => x[0]).join(", ")})`, at);
  const said = (f) => menus[f] && (menus[f].cats.length || menus[f].items.length || /non si aggiunge niente|Nothing is added/.test(menus[f].text));
  ok(ids.every(said), `11 · ${tag}: every menu offers something, or says that nothing is added`, menus);
  ok(menus.hdt.cats.length === 1 && menus.dtc.cats.some((c) => /DTC/.test(c)) && !menus.hdt.cats.some((c) => menus.dtc.cats.includes(c)), `11 · ${tag}: HDT offers «${menus.hdt.cats}», DTC «${menus.dtc.cats}»`, { h: menus.hdt, d: menus.dtc });
  ok(!ids.some((f) => /non (si può|per) aggiung|not here/i.test(menus[f].cats.join())), `11 · ${tag}: no greyed category`, menus);
  if (PROFILE === "lab") ok(menus.landscape.cats.length === 1 && !menus.work.cats.length && menus.work.items.length <= 1 && !!menus.work.text, `11 · ${tag}: Work offers «${menus.work.items}», Landscape «${menus.landscape.cats}»`, { w: menus.work, l: menus.landscape });
  await pick(page, "matrix");
  await page.evaluate((a) => document.querySelector(`${a} [data-facet-view-to="graphs"]`)?.click(), A);
  await page.waitForTimeout(700);
  const g = await read(page), gm = await menu(page);
  ok(g.add && JSON.stringify(g.chips.map((c) => c.at)) === JSON.stringify(at[ids[0]]) && !gm.cats.length && !gm.items.length && /niente|Nothing/.test(gm.text), `11 · ${tag}: the paradata view: «Aggiungi» there, and it says nothing is added`, { g, gm });
  if (shots) await shot(page, `11-aggiungi-${PROFILE}-paradata`);
  ok(!errors.length, `11 · ${tag}: no page error`, errors);
  await ctx.close();
}
async function ipad(lang, theme) {
  const tag = `iPad 1180×820 ${lang} ${theme}`;
  const { ctx, page, errors } = await open({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, lang, theme);
  const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  ok(coarse, `12 · ${tag}: a coarse pointer, as on the iPad`);
  const s = await read(page);
  const four = s.chips.filter((c) => ["matrix", "graph", "hdt", "dtc"].includes(c.id));
  ok(!s.select && four.length === 4 && s.chips.every((c) => c.r <= s.right + 0.5) && !s.over, `12 · ${tag}: the facets in view, no menu (${s.chips.map((c) => c.name).join(" · ")})`, s);
  ok(s.chips.every((c) => c.bar && (c.empty || c.word === null)), `12 · ${tag}: name and bar, no number`, s.chips);
  // six facets (the lab) leave no room for the word: there an empty one is told by its broken border and its muted name
  const full = new Set(s.chips.filter((c) => !c.empty).map((c) => c.look));
  ok(s.chips.some((c) => c.empty) && s.chips.filter((c) => c.empty).every((c) => (PROFILE === "lab" || !!c.word) && /^(dashed|dotted)/.test(c.look) && !full.has(c.look)), `12 · ${tag}: an empty facet is told apart (${s.chips.filter((c) => c.empty).map((c) => `${c.name}: ${c.word ?? "broken border, muted name"}`).join("; ")})`, s.chips);
  ok(s.chips.filter((c) => !c.empty).every((c) => c.all && (c.title + (c.aria ?? "")).includes(c.all) && (c.aria ?? "").includes(c.all)), `12 · ${tag}: the number in the tooltip and for a screen reader`, s.chips);
  ok(s.chips.every((c) => c.h >= 44), `12 · ${tag}: 44 px targets`, s.chips.map((c) => c.h));
  await shot(page, `12-ipad-${PROFILE}-${lang}-${theme}`, 220);
  const at = [];
  for (const c of s.chips) { await pick(page, c.id); const x = await read(page); at.push(JSON.stringify(x.chips.map((k) => k.at))); }
  ok(new Set(at).size === 1, `12 · ${tag}: the row does not move`, at);
  await pick(page, "matrix");
  await page.evaluate((a) => { document.querySelector(a).style.width = "420px"; }, A);
  await page.waitForTimeout(700);
  const n = await read(page);
  ok(n.select && !n.chips.length, `12 · ${tag}: a window of 420 px: there, the menu`, n);
  ok(!errors.length, `12 · ${tag}: no page error`, errors);
  await ctx.close();
}
const D = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
await Promise.all([still("1440 it light", D, "it", "light", true), still("1440 en dark", D, "en", "dark", false)]);
await Promise.all([ipad("it", "light"), ipad("en", "dark")]);
await B.close();
if (failures.length) { console.log(`check-facets-add: ${failures.length} FAILED of ${checks}`); process.exit(1); }
console.log(`check-facets-add: ${checks} checks passed (${PROFILE})`);
process.exit(0);
