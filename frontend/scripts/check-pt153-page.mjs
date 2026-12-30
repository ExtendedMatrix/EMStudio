// MICRO-PT153 (s3Dgraphy MICRO-LOS1) · THE REASON BESIDE A VALUE — in the built page.
//
//   node scripts/check-pt153-page.mjs          (UFFICIO=<a copy of a real study>; SHOTS=<dir>)
//
//  «1400 — Set by the office: to be checked.»: the study is opened as a person opens it,
//  the start of the epoch is changed in the Inspector, the file is saved and opened again:
//  the reason is there, beside the new value, and nothing else of the study has moved.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createServer as webServer } from "node:http";
import { join } from "node:path";
import { bench } from "./page-bench.mjs";
import { freshDist } from "./fresh-dist.mjs";

let checks = 0;
const ok = (c, what, info) => { assert.ok(c, `${what}${info !== undefined ? ` — ${JSON.stringify(info).slice(0, 900)}` : ""}`); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got).slice(0, 900)}`); checks++; };
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const WHY = "Data messa d'ufficio: da ricontrollare.";
const P = (id, quale, v) => ({ id, node_type: "property", name: quale, description: `${v} — ${WHY}`, data: { property_type: quale, value: v } });
const small = () => ({ header: { format: "em.json", version: "1.1" }, graph: { graph_id: "los1", name: "los1",
  nodes: [{ id: "EP", node_type: "EpochNode", name: "Medieval", description: "", data: { start_time: 1000, end_time: 1400 } }, P("EP_s", "absolute_time_start", "1000"), P("EP_e", "absolute_time_end", "1400"),
    { id: "US1", node_type: "US", name: "US1", description: "", data: {} }, { ...P("M1", "material", "tufo"), description: "seen on site, dry" }],
  edges: [["EP", "has_property", "EP_s"], ["EP", "has_property", "EP_e"], ["US1", "has_first_epoch", "EP"], ["US1", "has_property", "M1"]].map(([source, edge_type, target]) => ({ id: `${source}_${edge_type}_${target}`, source, target, edge_type })) } });
const studies = [["a small study", small()]];
if (process.env.UFFICIO) {
  if (!existsSync(process.env.UFFICIO)) { console.error(`✗ pt153-page: UFFICIO is not there: ${process.env.UFFICIO}`); process.exit(1); }
  studies.push(["the study given", JSON.parse(readFileSync(process.env.UFFICIO, "utf8"))]);
}

if (!process.env.PORT) {
  const html = readFileSync(join(freshDist(), "index.html"));
  const web = webServer((_q, a) => { a.writeHead(200, { "Content-Type": "text/html" }); a.end(html); });
  await new Promise((go) => web.listen(0, "localhost", go));
  web.unref();
  process.env.PORT = String(web.address().port);
}
const B = await bench("pt153-page");
const errors = [];
/** every property that says more than its value: [value, text] by id */
const reasons = (g) => Object.fromEntries(g.nodes.filter((n) => n.node_type === "property" && n.description && !/^geometry$/.test(n.data?.property_type ?? "") && String(n.data?.value ?? "") !== n.description)
  .map((n) => [n.id, [String(n.data?.value ?? ""), n.description]]));
const graphIn = (d) => d.graph ?? d.graphs[d.active_graph_id] ?? Object.values(d.graphs)[0];
const story = async ([what, doc]) => {
  const page = await (await B.browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage();
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  await page.route(/:(8765)\//, (r) => r.abort());
  await page.addInitScript(() => { localStorage.clear(); localStorage.setItem("emstudio.locale", "it"); });
  const start = async (d) => {
    await page.goto(B.url);
    await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
    await page.setInputFiles("#file-input", { name: "ragioni.em.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(d)) });
    await page.waitForFunction((n) => { try { return JSON.parse(window.__EM_DRAG__.graphJson()).nodes.length >= n; } catch { return false; } }, graphIn(d).nodes.length, { timeout: 60000 });
    await page.waitForTimeout(800);
  };
  const graph = () => page.evaluate(() => JSON.parse(window.__EM_DRAG__.graphJson()));
  await start(doc);
  const before = reasons(graphIn(doc)), opened = reasons(await graph());
  ok(Object.keys(before).length > 0, `${what} · there are reasons in it`);
  eq(opened, before, `${what} · opening takes away none of the ${Object.keys(before).length}`);
  const dates = async () => { const x = await graph(), p = new Set(x.nodes.filter((n) => /^absolute_time_/.test(n.data?.property_type ?? "")).map((n) => n.id)); return p.size; };
  const nDates = await dates();
  if (doc.graph?.graph_id === "los1") eq(nDates, 2, `${what} · the epoch's own dates, in no group, are its dates: no second pair is born`);
  // the start of an epoch, in the Inspector
  const g = graphIn(doc);
  const s = g.nodes.find((n) => before[n.id]?.[1].includes(" — ") && n.data.property_type === "absolute_time_start");
  const ep = g.edges.find((e) => e.target === s.id && e.edge_type === "has_property").source;
  const was = before[s.id], year = String(Number(was[0]) + 7), now = [year, was[1].replace(was[0], year)];
  await page.evaluate((id) => window.__EM_DRAG__.select(id), ep);
  const box = page.locator('[data-epoch-bound="start"] input').first();
  await box.waitFor({ timeout: 15000 });
  eq(await box.inputValue(), was[0], `${what} · the field says the value, not the reason`);
  await box.fill(year);
  await box.press("Enter");
  await box.blur().catch(() => {});
  for (let i = 0; i < 60 && reasons(await graph())[s.id]?.[0] !== year; i++) await page.waitForTimeout(100);
  eq(reasons(await graph()), { ...before, [s.id]: now }, `${what} · the value is changed, its reason stays, the others are as they were`);
  eq(await dates(), nDates, `${what} · …the same date, not another beside it`);
  await page.evaluate((id) => window.__EM_DRAG__.select(id), s.id);
  const why = page.locator(`[data-prop-reason="${s.id}"]`).first();
  await why.waitFor({ timeout: 15000 });
  eq(await why.inputValue(), now[1], `${what} · the Inspector of the property shows the reason`);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `reason-${studies.findIndex((x) => x[0] === what)}.png`) });
  // saved as a file, opened again
  const down = page.waitForEvent("download", { timeout: 30000 });
  down.catch(() => {});
  await page.evaluate(() => document.getElementById("btn-save-as").click());
  // a question may come first (the relative paths of a study with files): yes
  let dl = null;
  for (let i = 0; i < 40 && !dl; i++) {
    dl = await Promise.race([down, page.waitForTimeout(500).then(() => null)]);
    if (!dl && i % 2) await page.locator("[data-app-dialog] [data-dialog-ok]").first().click({ timeout: 400 }).catch(() => {});
  }
  ok(dl, `${what} · the file is saved`, await page.evaluate(() => [...document.querySelectorAll("[data-app-dialog]")].map((d) => d.dataset.appDialog + ": " + d.innerText.slice(0, 300))));
  const saved = JSON.parse(readFileSync(await dl.path(), "utf8"));
  eq(reasons(graphIn(saved)), { ...before, [s.id]: now }, `${what} · in the file`);
  await start(saved);
  eq(reasons(await graph()), { ...before, [s.id]: now }, `${what} · and when it is opened again`);
  eq(Number((await graph()).nodes.find((n) => n.id === ep).data?.start_time ?? year), Number(year), `${what} · the epoch has its new start`);
  await page.context().close();
};
await Promise.all(studies.map(story));
eq(errors, [], "no error of the page");
await B.close();
console.log(`pt153-page: ${checks} checks passed`);
process.exit();
