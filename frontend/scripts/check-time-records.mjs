// MICRO-PT153 (s3Dgraphy MICRO-WRN1) · WHAT A STUDY SAYS ABOUT TIME AND CANNOT BE TRUE
// TOGETHER — executable check. The library decides, the page repeats.
//
//   node scripts/check-time-records.mjs        (SHOTS=<dir>: the photos)
//
//  1 · the rows: every case of testdata/time-records-parity.json (byte for byte the
//      library's own fixture) gives one row per record, with its words in the two
//      languages, its level, its chain and its remedies; nothing of the page's own
//      reading beside them;
//  2 · the reserve: with no records (no bridge, an older library) the page's reading
//      warns in the same studies as the library, and names units of the same knot;
//  3 · the library itself, when it is beside this repository, answers what the fixture says;
//  4 · the built page with the real bridge, IT and EN: the error in the table, said once;
//      «Show the chain in the Matrix»; a remedy chosen by hand, one step of undo;
//  5 · in the same page: `layout.groups` (MICRO-LAY1) is still there after opening,
//      «Layout» and in the file that is saved.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer as webServer } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bench } from "./page-bench.mjs";
import { part } from "./esito.mjs";
import { freshDist } from "./fresh-dist.mjs";

let checks = 0;
const ok = (c, what, info) => { assert.ok(c, `${what}${info !== undefined ? ` — ${JSON.stringify(info).slice(0, 900)}` : ""}`); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got).slice(0, 900)}`); checks++; };
const url = (p) => new URL(p, import.meta.url);
const S3D = url("../../../s3Dgraphy/").pathname, PY = `${S3D}.venv/bin/python`;
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const text = readFileSync(url("../testdata/time-records-parity.json"), "utf8");
const CASES = JSON.parse(text).cases;

const b = await esbuild.build({ stdin: { contents: `export * from "./issues"; export { provIndex, unitsOutsideFirstEpoch } from "./provenance";`, resolveDir: url("../src/").pathname, loader: "ts" },
  bundle: true, format: "esm", write: false, logLevel: "silent", loader: { ".json": "json", ".svg": "text", ".png": "dataurl" }, define: { __EM_LAB__: "false" } });
const M = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
const DATE = M.DATE_OUTSIDE_FIRST_EPOCH;

const rowsOf = (graph, records, italian) => {
  const doc = { header: {}, graph }, got = { cured: [], shown: [] };
  const rows = M.issues({ doc, nodes: graph.nodes, t: (k, p) => `${k}${p ? JSON.stringify(p) : ""}`, isUnit: (t) => /^US|SF|TSU|SE/.test(t ?? ""),
    isProperty: () => false, isEpistemic: () => false, isDocument: () => false, displayName: (id) => id, fixes: { removeRelation: { placeholder: "x", edgeLabel: (x) => x, run() {} } },
    time: { records, italian, showLabel: "show", show: (n) => got.shown.push(n), cureLabel: "cure", cureOf: (r, c) => got.cured.push(c.label), notEnough: "(not enough)" },
    unitDates: { rows: M.unitsOutsideFirstEpoch(M.provIndex(doc)), moveTo() {}, changeDate() {} } });
  return { rows, got };
};
const isTime = (i) => i.rule === "cycle", isDate = (i) => /^issues\.unit(Start|End)/.test(i.txt);

// ── 1 and 2 · the rows and the reserve ───────────────────────────────────────
for (const { name, graph, expect } of CASES) {
  const relations = expect.filter((r) => r.code !== DATE), dates = expect.filter((r) => r.code === DATE);
  for (const italian of [true, false]) {
    const { rows, got } = rowsOf(graph, expect, italian);
    const mine = rows.filter(isTime);
    eq(mine.map((i) => [i.node, i.sev, i.txt]), relations.map((r) => [r.node, r.level === "error" ? "error" : "warn", italian ? r.message : r.message_en]), `${name} · one row per record, in its words`);
    mine.forEach((i, k) => {
      const r = relations[k];
      eq(i.fix.options.map((o) => o.label.replace(" (not enough)", "")), r.cures.map((c) => (italian ? c.label : c.label_en)), `${name} · the remedies are the library's`);
      eq(i.fix.options.map((o) => o.label.endsWith("(not enough)")), r.cures.map((c) => c.resolves === false), `${name} · …and one that is not enough says so`);
      i.action.run();
      eq(got.shown.pop(), [...new Set(r.nodes)], `${name} · the whole chain is shown`);
      i.fix.run("0");
      eq(got.cured.pop(), r.cures[0].label, `${name} · the one chosen is the one done`);
    });
    eq(rows.filter(isDate).map((i) => [i.node, i.fix.options.filter((o) => o.value !== "date").map((o) => o.value.slice(6))]), dates.map((r) => [r.node, r.holding ?? []]), `${name} · the dates outside the first epoch`);
  }
  const { rows } = rowsOf(graph, null, true);
  const mine = rows.filter(isTime), sets = relations.map((r) => new Set([...(r.knot ?? []), ...r.nodes]));
  eq(mine.length > 0, relations.length > 0, `${name} · with no library the page warns in the same studies`);
  ok(mine.every((i) => sets.some((s) => s.has(i.node))) && sets.every((s) => mine.some((i) => s.has(i.node))), `${name} · …on the same units`, mine.map((i) => i.node));
  const key = (r) => `${r.unit ?? r.node}|${r.quale}|${r.year}|${r.epoch}|${(r.holding ?? []).join()}`;
  eq(M.unitsOutsideFirstEpoch(M.provIndex({ header: {}, graph })).map(key).sort(), dates.map(key).sort(), `${name} · the page's own reading of the dates is the library's`);
}
// a record whose relation is gone from the graph says nothing any more
{ const c = CASES[0], first = c.expect[0].chain[0].edges[0].id;
  eq(rowsOf({ ...c.graph, edges: c.graph.edges.filter((e) => e.id !== first) }, c.expect, true).rows.filter(isTime).length, 0, "the relation is taken away: the row goes at once, before the library answers again"); }

// ── 3 · the library ──────────────────────────────────────────────────────────
const LIB = existsSync(PY) && existsSync(`${S3D}tests/fixtures/time-records-parity.json`);
if (!LIB) part("venv", "the library's own answers, and the page: s3Dgraphy (MICRO-WRN1) is not beside this repository");
else {
  ok(readFileSync(`${S3D}tests/fixtures/time-records-parity.json`, "utf8") === text, "the fixture is the library's, byte for byte");
  const dir = mkdtempSync(join(tmpdir(), "pt153-"));
  const kids = [];
  process.on("exit", () => { for (const k of kids) k.kill(); rmSync(dir, { recursive: true, force: true }); });
  const p = await new Promise((r) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const q = s.address().port; s.close(() => r(q)); }); });
  const at = `http://127.0.0.1:${p}`;
  kids.push(spawn(PY, [url("../../tools/em_bridge.py").pathname, "--port", String(p), "--fs-root", dir, "--s3dgraphy", `${S3D}src`],
    { env: { ...process.env, EM_BRIDGE_STATE_DIR: join(dir, "state"), PYTHONDONTWRITEBYTECODE: "1" }, stdio: "ignore" }));
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`${at}/health`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 250)); }
  const answers = await Promise.all(CASES.map(async ({ graph }) => (await (await fetch(`${at}/validate`, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ doc: { header: { format: "em.json", version: "1.1" }, graph } }) })).json()).records));
  CASES.forEach((c, i) => eq(answers[i], c.expect, `${c.name} · the bridge gives the library's records`));

  // ── 4 and 5 · the page ─────────────────────────────────────────────────────
  if (!process.env.PORT) {
    const html = readFileSync(join(freshDist(), "index.html"));
    const web = webServer((_q, a) => { a.writeHead(200, { "Content-Type": "text/html" }); a.end(html); });
    await new Promise((go) => web.listen(0, "localhost", go));
    web.unref();
    process.env.PORT = String(web.address().port);
  }
  const P = await bench("time-records", { only: "the page" });
  if (P) {
    const errors = [];
    const { graph, expect: [rec] } = CASES[0];
    // the same units in an epoch, and the groups of the drawing
    const GROUPS_OF = [{ id: "LG1", name: "to look at", members: ["USM36", "USM44"] }];
    const project = () => ({ header: { format: "em.json", version: "1.1" }, layout: { groups: GROUPS_OF },
      graph: { ...graph, nodes: [{ id: "EP", node_type: "EpochNode", name: "Imperial", description: "", data: { start_time: 0, end_time: 300 } }, ...graph.nodes],
        edges: [...graph.edges, ...graph.nodes.map((n) => ({ id: `${n.id}__fe`, source: n.id, target: "EP", edge_type: "has_first_epoch" }))] } });
    const run = async (lang) => {
      const it = lang === "it", words = it ? rec.message : rec.message_en, cure = rec.cures[0];
      const page = await (await P.browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
      await page.addInitScript((l) => { localStorage.clear(); localStorage.setItem("emstudio.locale", l); }, lang);
      await page.goto(`${P.url}${P.url.includes("?") ? "&" : "?"}bridge=${encodeURIComponent(at)}`);
      await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
      await page.setInputFiles("#file-input", { name: "catena.em.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project())) });
      const D = (f, a) => page.evaluate(([f, a]) => new Function("d", "a", `return ${f}`)(window.__EM_DRAG__, a), [f, a]);
      const time = async () => (await D("d.issues()")).filter((i) => i.rule === "cycle").map((i) => [i.sev, i.txt]);
      const until = async (read, want, what) => { let got; for (let i = 0; i < 100; i++) { got = await read(); if (JSON.stringify(got) === JSON.stringify(want)) break; await page.waitForTimeout(150); } eq(got, want, what); };
      await until(time, [["error", words]], `${lang} · the contradiction is an error, in the library's words`);
      const all = await D("d.issues()");
      eq(all.filter((i) => i.txt.includes(rec.message) || i.txt.includes(rec.message_en)).length, 1, `${lang} · …and it is said once, not again as a sentence of the library`);
      const groups = () => D("(JSON.parse(d.docJson()).layout ?? {}).groups ?? null");
      eq(await groups(), GROUPS_OF, `${lang} · the groups of the drawing are there after opening`);
      await D("d.select(a)", "USM44");
      await page.locator(".insp-issues-open").first().click();
      const row = page.locator('tr.tv-issue[data-rule="cycle"]').first();
      await row.waitFor({ timeout: 15000 });
      ok((await row.innerText()).includes(words) && await row.locator(".sevtag.error").count() === 1, `${lang} · the row of the table says it, as an error`);
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `1-${lang}-table.png`) });
      await row.locator("[data-issue-act]").click();
      await until(async () => [...await D("d.selected()")].sort(), [...rec.nodes].sort(), `${lang} · one click: the whole chain is selected in the Matrix`);
      await page.waitForTimeout(700);
      const seen = await page.evaluate((ids) => { const S = window.__EM_SCENE__(), w = document.querySelector("canvas#canvas, #canvas-wrap canvas, canvas").getBoundingClientRect();
        return ids.map((id) => { const q = S.boxes.find((x) => x.id === id); return !!q && q.x >= -1 && q.y >= -1 && q.x + q.w <= w.width + 1 && q.y + q.h <= w.height + 1; }); }, rec.nodes);
      ok(seen.every(Boolean), `${lang} · …and all of it is in sight`, seen);
      if (SHOTS) await page.screenshot({ path: join(SHOTS, `2-${lang}-chain.png`) });
      const edges = async () => (await D("JSON.parse(d.graphJson()).edges")).map((e) => e.id);
      const whole = (await edges()).length;
      ok((await edges()).includes(cure.edges[0]), `${lang} · nothing is corrected by itself`);
      if (!await row.isVisible()) { await D("d.select(a)", "USM44"); await page.locator(".insp-issues-open").first().click(); await row.waitFor({ timeout: 15000 }); }
      const pick = row.locator("select[data-issue-fix]");
      eq((await pick.locator("option").allTextContents()).slice(1), rec.cures.map((c) => (it ? c.label : c.label_en)), `${lang} · the remedies of the library in the menu`);
      await pick.selectOption({ label: it ? cure.label : cure.label_en });
      await until(async () => [(await edges()).length, (await edges()).includes(cure.edges[0]), (await time()).length], [whole - 1, false, 0], `${lang} · the remedy chosen: that relation is gone, the error too`);
      await D("d.undo()");
      await until(async () => [(await edges()).length, await time()], [whole, [["error", words]]], `${lang} · one step of undo brings both back`);
      const placed = () => D("Object.keys(JSON.parse(d.docJson()).layout.positions ?? {}).length");
      await page.evaluate(() => document.getElementById("btn-layout").click());
      await page.waitForTimeout(1500);
      ok(await placed() >= rec.nodes.length, `${lang} · «Layout» has placed the units`);
      eq(await groups(), GROUPS_OF, `${lang} · …and the groups of the drawing are still there, in the file that is saved`);
      await page.context().close();
    };
    await Promise.all([run("it"), run("en")]);
    eq(errors, [], "no error of the page");
    await P.close();
  }
}
console.log(`time-records: ${checks} checks passed`);
process.exit();   // the bridge and the page's server end with it
