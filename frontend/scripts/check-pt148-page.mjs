// MICRO-PT148 · what the screenshots of PT144 show and its report did not say, on the
// page: a range in the Claims beside an empty value; a dated SE in ONE epoch for the
// Outliner, the table and the Matrix — the one `s3dgraphy.api.entity_epoch` gives; no
// arrowhead of `changed_from` pointing up; the hourglass and its name clear of the
// «PD» chip and of the warning; what an export did not carry, and what a file holds
// that nobody here knows, in sight until it is closed, never under another message.
//
//   node scripts/check-pt148-page.mjs     (SHOTS=<folder> keeps the screenshots)
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { bench } from "./page-bench.mjs";
import { part } from "./esito.mjs";

let checks = 0;
const ok = (c, what, got) => { assert.ok(c, `${what}${got === undefined ? "" : ` — got ${JSON.stringify(got)}`}`); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };
const url = (p) => new URL(p, import.meta.url);
const clone = (x) => JSON.parse(JSON.stringify(x));
const cases = JSON.parse(readFileSync(url("../testdata/event-passage-parity.json"), "utf8")).cases;
const doc = (g) => ({ header: { format: "em.json", version: "1.1" }, graphs: { [g.graph_id]: g }, active_graph_id: g.graph_id });

// ── the rule: every SE of the shared cases, where s3Dgraphy puts it ─────────
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const bundle = await esbuild.build({ stdin: { contents: `export * from "./doc-dating"; export { buildOutline } from "./outline";`,
  resolveDir: url("../src/").pathname, loader: "ts" }, bundle: true, format: "esm", write: false, loader: { ".svg": "text", ".png": "dataurl" } });
const M = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const mine = cases.map((c) => Object.fromEntries(c.graph.nodes.filter((n) => n.node_type === "SE")
  .map((n) => [n.id, M.eventEpochs({ graph: c.graph }).get(n.id)?.epoch ?? null])));
ok(mine.some((m) => Object.values(m).includes(null)) && new Set(mine.flatMap(Object.values)).size >= 4, "the cases hold several epochs and an undated event");
const PY = url("../../../s3Dgraphy/.venv/bin/python").pathname;
if (!existsSync(PY)) part("venv", "the epochs of the events compared with s3Dgraphy's");
else {
  const theirs = JSON.parse(execFileSync(PY, ["-c", `
import json, sys
from s3dgraphy import api
out = []
for c in json.load(open(sys.argv[1]))["cases"]:
    g, _ = api.load_emjson({"version": "1.0", "active_graph_id": "g1", "graphs": {"g1": c["graph"]}})
    out.append({n["id"]: api.entity_epoch(g, n["id"]) for n in c["graph"]["nodes"] if n["node_type"] == "SE"})
print("@@" + json.dumps(out))`, url("../testdata/event-passage-parity.json").pathname], { encoding: "utf8" }).split("@@").pop());
  eq(mine, theirs, "every event in the epoch s3Dgraphy says (api.entity_epoch)");
}

// ── the page ────────────────────────────────────────────────────────────────
const B = await bench("pt148-page");
const SHOTS = process.env.SHOTS;
const errors = [];
const open = async (lang, search = "") => {
  const page = await (await B.browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true })).newPage();
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
  await page.addInitScript((lang) => { localStorage.clear(); localStorage.setItem("emstudio.locale", lang); localStorage.setItem("emstudio.theme", "light"); }, lang);
  await page.goto(B.url + search);
  await page.waitForFunction(() => !!window.__EM_DRAG__?.openAt, null, { timeout: 90000 });
  return page;
};
const show = async (page, g) => {
  await page.evaluate(([d, id]) => window.__EM_DRAG__.openAt(d, `/tmp/pt148/${id}.em.json`), [doc(g), g.graph_id]);
  await page.waitForFunction((id) => (window.__EM_SCENE__?.()?.nodes ?? []).includes(id), "SE1", { timeout: 60000 });
  await page.waitForTimeout(1800);   // the view layout lands and the scene slides to it
};
const shot = (page, name) => SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : null;
/** a table's row by its node: header key → what the cell shows */
const row = (page, id) => page.evaluate((id) => {
  const tr = document.querySelector(`tr[data-row="${id}"]`);
  const heads = [...tr.closest("table").querySelectorAll("th")].map((h) => h.dataset.col ?? "");
  return Object.fromEntries([...tr.children].map((c, i) => [heads[i], (c.querySelector("select")?.selectedOptions[0]?.textContent ?? c.querySelector("input")?.value ?? c.textContent).trim()]));
}, id);
const caseGraph = (start, id) => { const g = clone(cases.find((c) => c.name.startsWith(start)).graph); g.graph_id = id; g.name = id; return g; };
const prop = (g, of, id, name, data) => { g.nodes.push({ id, node_type: "property", name, description: "", data: { property_type: name, ...data } });
  g.edges.push({ id: `${of}_has_property_${id}`, source: of, target: id, edge_type: "has_property" }); };

const page = await open("it");
const g1 = caseGraph("start and end", "g-late");
prop(g1, "VSF1", "P_h", "height", { range: { min: 2.7, max: 3.2 }, unit: "m" });
prop(g1, "VSF1", "P_w", "width", {});
await show(page, g1);

// 2 · one epoch for the event: Matrix, table, Outliner; no warning that it has none
const whereIs = async () => page.evaluate(() => {
  const S = window.__EM_SCENE__(), b = S.boxes.find((x) => x.id === "SE1"), D = window.__EM_DRAG__;
  const L = D.lanes(), y0 = S.vp.y;
  const mid = (b.y + b.h / 2 - y0) / S.vp.scale;
  return { lane: L.find((l) => mid >= l.y && mid < l.y + l.h)?.id, marked: D.noEpochNodes().includes("SE1") };
});
const outlinerEpoch = () => page.evaluate(async () => {
  const host = [...document.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 4 && e.querySelector(".uo-icon"));
  const seen = new Map();
  for (let y = 0; y <= (host?.scrollHeight ?? 0); y += 60) {
    if (host) { host.scrollTop = y; host.dispatchEvent(new Event("scroll")); }
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
    for (const e of document.querySelectorAll(".uo-icon, .uo-row")) {
      const r = e.closest(".uo-row") ?? e.parentElement;
      const top = parseFloat(r.style.top) || r.offsetTop; seen.set(top, r.textContent.replace(/^[▾▸]/, "").trim());
    }
  }
  const rows = [...seen].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const i = rows.findIndex((t) => t.startsWith("SE1"));
  const names = ["today", "medieval", "late", "roman", "undated", "Senza epoca"];
  for (let j = i - 1; i >= 0 && j >= 0; j--) { const n = names.find((x) => rows[j].startsWith(x)); if (n) return n; }
  return { rows };
});
const agree = async (want) => {
  eq(await whereIs(), { lane: want, marked: false }, `the Matrix draws the event in ${want}, without the mark «no epoch»`);
  await page.evaluate(() => window.__EM_DRAG__.select("SE1"));   // the table on the Units
  await page.waitForSelector('tr[data-row="SE1"]', { timeout: 10000 });
  ok((await row(page, "SE1")).EPOCH.startsWith(want), `the table says ${want}`, await row(page, "SE1"));
  eq(await outlinerEpoch(), want, `the Outliner lists it under ${want}`);
};
await agree("late");
ok(/subentra USM2/.test((await row(page, "VSF1")).PV_END), "the end of VSF1 names the unit that takes its place", await row(page, "VSF1"));
await page.evaluate(() => window.__EM_DRAG__.select("SE1"));
await page.waitForTimeout(500);
eq(await page.locator("[data-epoch-by-date]").getAttribute("data-epoch-by-date"), "late", "the Inspector says the same, and why");
eq(await page.getByText("has_first_epoch mancante").count(), 0, "…and does not say that its epoch is missing");
await page.evaluate(() => window.__EM_DRAG__.select(null));
await page.mouse.move(5, 450);

// 3 · under USM2 the lines leave: nothing there is as wide as an arrowhead
const widest = (id, from, to) => page.evaluate(([id, from, to]) => {
  const S = window.__EM_SCENE__(), b = S.boxes.find((x) => x.id === id);
  const cv = [...document.querySelectorAll("canvas")].sort((a, c) => c.width * c.height - a.width * a.height)[0];
  const k = cv.width / cv.clientWidth, y0 = from < 0 ? b.y + from : b.y + b.h + from;
  const x = Math.round((b.x + 4) * k), w = Math.round((b.w - 8) * k);
  let best = 0;
  for (let y = y0; y < y0 + (to - from); y++) {
    const d = cv.getContext("2d").getImageData(x, Math.round(y * k), w, 1).data;
    let run = 0;
    for (let i = 0; i < w; i++) { const dark = d[4 * i] < 170 && d[4 * i + 1] < 170 && d[4 * i + 2] < 170 && d[4 * i + 3] > 0; run = dark ? run + 1 : 0; best = Math.max(best, run / k); }
  }
  return best;
}, [id, from, to]);
const down = await widest("VSF1", -8, -3), up = await widest("USM2", 4, 9);
ok(down >= 4, "the arrowheads on VSF1, the older, point down", down);
ok(up <= 3, "no arrowhead on USM2, the newer", up);
await shot(page, "it-matrix");

// 1 · the range in the Claims, and the empty value beside it
await page.evaluate(() => window.__EM_DRAG__.select("P_h"));
await page.waitForSelector('tr[data-row="P_h"]', { timeout: 10000 });
await page.waitForTimeout(400);
const h = await row(page, "P_h"), w = await row(page, "P_w");
eq([h.VALUE, h.UNITS], ["2,70–3,20 m", "m"], "the Claims show the range and its unit");
eq([w.VALUE, w.UNITS], ["", ""], "…and an empty property stays empty");
await shot(page, "it-claims");

// 2 again · an event of 200 is not in its neighbours' lane
await show(page, caseGraph("the event before the epoch of the newer", "g-roman"));
await agree("roman");

// 4 · an event with paradata AND a warning (no date, no epoch): the hourglass and its name in the clear
const g4 = caseGraph("an event without dates", "g-undated");
prop(g4, "SE1", "P_n", "note", { value: "fire" });
g4.nodes.find((n) => n.id === "SE1").name = "SE1 crollo";
await show(page, g4);
eq((await whereIs()).marked, true, "an event with neither a date nor an epoch: the Matrix marks it");
eq(await outlinerEpoch(), "Senza epoca", "…and the Outliner says the same");
const marks = await page.evaluate(() => {
  const S = window.__EM_SCENE__(), b = S.boxes.find((x) => x.id === "SE1"), k = S.vp.scale;
  const gh = Math.min(b.h / k, 30, b.w / k / 0.75) * k, gw = gh * 0.75, cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  return { chip: window.__EM_DRAG__.pdChips().find((c) => c.unit === "SE1"), warn: window.__EM_DRAG__.warnBadges().find((c) => c.id === "SE1"),
    glyph: { x: cx - gw / 2, y: cy - gh / 2, w: gw, h: gh }, // the widest a name gets under a glyph (renderer.ts: its width + 40)
    name: { x: cx - gw / 2 - 20 * k, y: cy + gh / 2, w: gw + 40 * k, h: 14 * k } };
});
const cross = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
ok(marks.chip && marks.warn, "both the chip and the warning are drawn", marks);
ok(!cross(marks.chip, marks.glyph) && !cross(marks.chip, marks.name), "the «PD» chip covers neither the hourglass nor its name", marks);
{ // the warning is a disc: its distance from the glyph's corner
  const r = marks.warn.w / 2, dx = marks.glyph.x - (marks.warn.x + r), dy = marks.glyph.y - (marks.warn.y + r);
  ok(Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) >= r - 1 && !cross(marks.warn, marks.name), "…nor does the warning", marks);
}
await shot(page, "it-se-marks");
await page.context().close();

// 5 · the notices: said, in sight whatever else is said, gone when closed
const simx = JSON.parse(readFileSync(url("../testdata/foreign/simx.em.json"), "utf8"));
const report = { format: "Turtle", not_carried: { nodes: { "simx:simulation": 2 }, edges: {} }, by_choice: {}, set_aside: {} };
for (const lang of ["it", "en"]) {
  const p = await open(lang, `${B.url.includes("?") ? "&" : "?"}bridge=${encodeURIComponent("http://127.0.0.1:9")}`);
  await p.route("**/export-ttl*", (r) => r.fulfill({ status: 200, body: "# ttl", headers: { "content-type": "text/turtle", "access-control-allow-origin": "*",
    "access-control-expose-headers": "X-EM-Export-Report", "X-EM-Export-Report": JSON.stringify(report) } }));
  await p.evaluate((d) => window.__EM_DRAG__.openAt(d, "/tmp/pt148/simx.em.json"), clone(simx));
  const said = () => p.evaluate(() => {
    const T = document.getElementById("toast"), t = T.classList.contains("hidden") ? null : T.getBoundingClientRect();
    return { toast: t ? T.textContent : null, notices: [...document.querySelectorAll("#notices .notice")].map((n) => {
      const r = n.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 3, r.y + 14);
      return { text: n.innerText, seen: r.width > 200 && n.contains(at), under: !!t && t.top < r.bottom && r.top < t.bottom && t.left < r.right && r.left < t.right && r.top < document.getElementById("notices").getBoundingClientRect().bottom && t.top < document.getElementById("notices").getBoundingClientRect().bottom };
    }) };
  });
  const unknown = lang === "it" ? /non conosce/ : /does not know/, lost = lang === "it" ? /Non portato da Turtle: 2 nodi/ : /Not carried by Turtle: 2 nodes/;
  await p.waitForSelector("#notices .notice", { timeout: 30000 });
  await p.waitForTimeout(1500);
  let s = await said();
  ok(s.toast && s.notices.length === 1 && unknown.test(s.notices[0].text) && s.notices[0].seen && !s.notices[0].under, `${lang} · the warning of the opening is read beside the toast of the studies`, s);
  const box = () => p.evaluate(() => ({ work: document.querySelector("main").getBoundingClientRect().bottom, root: document.getElementById("tile-root").getBoundingClientRect().bottom,
    areas: Math.max(...[...document.querySelectorAll("#tile-root > .tile-area")].map((a) => a.getBoundingClientRect().bottom)),
    band: document.getElementById("notices").getBoundingClientRect().top, bar: document.getElementById("statusbar").getBoundingClientRect().top }));
  const withBand = await box();
  ok(withBand.band >= withBand.work - 0.5 && withBand.areas <= withBand.band + 0.5, `${lang} · the band takes its own room: it covers no window`, withBand);
  await shot(p, `${lang}-open`);
  await p.evaluate(() => document.getElementById("btn-ttl").click());
  await p.waitForFunction(() => document.querySelectorAll("#notices .notice").length === 2, null, { timeout: 15000 });
  await p.waitForTimeout(4500);   // longer than a toast (2,6 s)
  s = await said();
  ok(lost.test(s.notices[0].text) && s.notices[0].seen && !s.notices[0].under, `${lang} · the summary of the export is in sight after the toasts`, s);
  await shot(p, `${lang}-export`);
  await p.evaluate(() => document.getElementById("btn-ttl").click());
  await p.waitForTimeout(1200);
  eq((await said()).notices.length, 2, `${lang} · the same export again takes the place of what it said`);
  await p.locator("#notices .notice-close").first().click();
  s = await said();
  ok(s.notices.length === 1 && unknown.test(s.notices[0].text), `${lang} · closed one by one`, s);
  await p.locator("#notices .notice-close").first().click();
  eq((await said()).notices.length, 0, `${lang} · …and none left`);
  await p.waitForTimeout(300);
  const without = await box();
  ok(without.areas > withBand.areas + 20 && Math.abs(without.bar - without.work) < 1, `${lang} · …and the windows have their room back`, { withBand, without });
  await p.context().close();
}
eq(errors, [], "no error of the page");
await B.close();
console.log(`pt148: ${checks} checks passed`);
