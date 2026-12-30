// MICRO-PT145 (E.D., 28 Dec 2026) · the working notes (`comment`, the Comment
// Node of the EM manual).
//
//  1. src/notes.ts against s3Dgraphy's own cases (testdata/notes-parity.json, a
//     copy of its tests/fixtures: the two are compared): the list, the open
//     ones, the table; the life of the units with the notes and without;
//  2. the page (page-bench, the generic study): a note from the menu, from a
//     node, from a warning, one step of undo each; attached to a unit, an epoch
//     and a group by dragging its handle, and detached; moved, resized; resolved,
//     hidden; the unit removed and the note that stays; the table «Note» and its
//     files; the drawing out without them; and the Matrix that does not move;
//  3. a GraphML with yellow boxes (this check's own): the notes beside their
//     nodes; the same notes recovered in a study already open, the plan first;
//  4. the Turtle and the package for Zenodo: without the notes, with them when asked.
//
// Run: node scripts/check-notes.mjs     (SHOTS=<folder>: its screenshots)
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bench } from "./page-bench.mjs";
import { part } from "./esito.mjs";

const SRC = new URL("../src/", import.meta.url).pathname;
let checks = 0;
const fails = [];
const ok = (c, what, got) => { if (c) { checks++; console.log(`  ✓ ${what}`); } else { fails.push(what); console.log(`  ✗ ${what}${got === undefined ? "" : ` — ${JSON.stringify(got).slice(0, 500)}`}`); } };
const eq = (a, b, what) => { let same = true; try { assert.deepEqual(a, b); } catch { same = false; } ok(same, what, same ? undefined : a); };

// ── 1 · the rule ────────────────────────────────────────────────────────────
console.log("1 · notes.ts, s3Dgraphy's cases");
const b = await esbuild.build({ stdin: { contents: `export * from "./notes"; export { provIndex, unitLife } from "./provenance";`,
  resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "silent", loader: { ".json": "json" } });
const N = await import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
const FIX = readFileSync(new URL("../testdata/notes-parity.json", import.meta.url), "utf8");
{
  const lib = new URL("../../../s3Dgraphy/tests/fixtures/notes-parity.json", import.meta.url).pathname;
  if (!existsSync(lib)) part("sibling", "the comparison with s3Dgraphy's own file");
  else ok(readFileSync(lib, "utf8") === FIX, "the cases are s3Dgraphy's, byte for byte");
}
const { cases, columns } = JSON.parse(FIX);
eq([...N.NOTE_COLUMNS], columns, "the columns of the table");
for (const c of cases) {
  const doc = { graph: c.graph };
  const strip = (rows) => JSON.parse(JSON.stringify(rows));
  eq(strip(N.notesOf(doc)), c.notes, `${c.case}: the list`);
  eq(N.notesOf(doc, "open").map((r) => r.id), c.open, `${c.case}: the open ones`);
  eq(N.notesTable(N.notesOf(doc)), c.table, `${c.case}: the table`);
  const life = (d) => Object.keys(c.units).map((u) => N.unitLife(N.provIndex(d), u).epochs);
  eq(life(doc), life(N.withoutNotes(doc)), `${c.case}: the units live the same without the notes`);
  eq(life(doc).map((x) => [...x].sort()), Object.values(c.units).map((u) => [...u.epochs].sort()), `${c.case}: …and as the library says`);
}
{ // the word E.D. does not want, anywhere in what this repository writes
  const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "src", "../crates", "../tools", "index.html"], { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" })
    .split("\n").filter((f) => /\.(ts|rs|py|html|css)$/.test(f));
  const bad = files.filter((f) => /post-?it\b/i.test(readFileSync(new URL(`../${f}`, import.meta.url), "utf8")));
  eq(bad, [], "a trade mark is not the name of the note, in no source");
}

// ── 2 · the page ────────────────────────────────────────────────────────────
console.log("2 · the page, and 3 · the notes of a GraphML");
const SHOTS = process.env.SHOTS || null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const B = await bench("notes", { bridge: true });
const D = (page, fn, ...a) => page.evaluate(`((D, ...a) => (${fn.toString()})(D, ...a))(window.__EM_DRAG__, ...${JSON.stringify(a)})`);
const graph = async (page) => JSON.parse(await D(page, (d) => d.graphJson()));
const notes = async (page) => (await graph(page)).nodes.filter((n) => n.node_type === "comment");
const about = async (page, id) => (await graph(page)).edges.filter((e) => e.source === id && e.edge_type === "is_about" && !e.attributes?.removed).map((e) => e.target).sort();
const box = (page, id) => page.evaluate((id) => {
  const cv = [...document.querySelectorAll("canvas")].filter((c) => c.offsetWidth > 300).sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0].getBoundingClientRect();
  const x = window.__EM_SCENE__().boxes.find((n) => n.id === id);
  return x ? { x: x.x + cv.left, y: x.y + cv.top, w: x.w, h: x.h, left: cv.left, top: cv.top } : null;
}, id);
const places = (page) => page.evaluate(() => Object.fromEntries(window.__EM_SCENE__().nodes.map((id) => { const n = window.__EM_DRAG__.sceneOf(id); return [id, [n.x, n.y]]; })));
const drag = async (page, from, to) => {
  await page.mouse.move(from.x, from.y); await page.waitForTimeout(80);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(from.x + (to.x - from.x) * k / 8, from.y + (to.y - from.y) * k / 8);
  await page.waitForTimeout(60);
  await page.mouse.up(); await page.waitForTimeout(500);
};
const frame = async (page, id, pad = 200) => {
  await page.evaluate(([id, pad]) => { const s = window.__EM_SCENE__(), v = s.vp, n = s.boxes.find((x) => x.id === id);
    window.__EM_DRAG__.frameWorld((n.x - v.x) / v.scale, (n.y - v.y) / v.scale, n.w / v.scale, n.h / v.scale, pad); }, [id, pad]);
  await page.waitForTimeout(500);
};
const write = async (page, text) => {
  await page.locator(".note-form .note-text").fill(text);
  await page.locator('.note-form [data-note-act="save"]').click();
  await page.waitForTimeout(700);
};
const partPage = async () => {
  const { page, errors } = await B.open({ width: 1440, height: 900 });
  // settled: the drawing and the warnings the same for a second (a loaded machine takes longer)
  for (let i = 0, last = ""; i < 30; i++) {
    const now = JSON.stringify([await places(page), await page.evaluate(() => window.__EM_DRAG__.issues().length)]);
    if (now === last && i > 2) break;
    last = now; await page.waitForTimeout(1000);
  }
  const g0 = await graph(page);
  const before = await places(page);
  const unit = g0.nodes.find((n) => n.node_type === "US" && before[n.id] && !g0.edges.some((e) => e.source === n.id && /is_part_of|is_in_activity/.test(e.edge_type))) ?? g0.nodes.find((n) => n.node_type === "US" && before[n.id]);
  // what is counted and computed, before any note (MICRO p.7)
  const tally = () => page.evaluate(() => ({ facets: [...document.querySelectorAll("[data-facet]")].map((x) => x.textContent.replace(/\s+/g, " ").trim()),
    info: document.querySelector("#info")?.textContent.replace(/ · \d+ (note|nota|notes)\b/, "") ?? "",
    outliner: document.querySelector(".nl-count")?.textContent ?? "",
    warnings: window.__EM_DRAG__.issues().filter((i) => i.rule !== "note").map((i) => `${i.rule}|${i.node}|${i.txt}`).sort() }));
  const tally0 = await tally();
  // from the node's menu
  await frame(page, unit.id);
  let u = await box(page, unit.id);
  await page.mouse.click(u.x + u.w / 2, u.y + u.h / 2, { button: "right" });
  await page.locator('.ctx-menu [data-cmd="note-add"]').click();
  await write(page, "Verificare il rapporto con il muro a nord: sembra tagliato.");
  let ns = await notes(page);
  eq(ns.length, 1, "a note from a node's menu");
  const id = ns[0].id;
  eq([ns[0].description, ns[0].data.state, /^\d{4}-\d\d-\d\d$/.test(ns[0].data.date), !!ns[0].data.lang], ["Verificare il rapporto con il muro a nord: sembra tagliato.", "open", true, true], "its text, open, its day, its language");
  ok(!["x", "y", "w", "h", "position"].some((k) => k in ns[0].data), "no place in the node's data", ns[0].data);
  eq(await about(page, id), [unit.id], "it is about the unit");
  ok((await graph(page)).edges.some((e) => e.id === `${id}_is_about_${unit.id}`), "the edge has the library's id");
  ok(!!(await D(page, (d, id) => d.stored(id), id)), "its place is in the layout");
  const after = await places(page);
  const moved = Object.keys(before).filter((k) => after[k] && (Math.abs(after[k][0] - before[k][0]) > 1 || Math.abs(after[k][1] - before[k][1]) > 1));
  eq(moved, [], "no unit, group or epoch moved");
  const tally1 = await tally();
  ok(tally0.facets.length > 1 && tally0.info.length > 5, "the facets and the status bar are read", tally0.facets);
  for (const k of ["facets", "info", "outliner"]) eq(tally1[k], tally0[k], `a note changes no count: ${k}`);
  eq({ more: tally1.warnings.filter((x) => !tally0.warnings.includes(x)), less: tally0.warnings.filter((x) => !tally1.warnings.includes(x)) }, { more: [], less: [] }, "a note changes no other warning");
  ok(/1 not[ae]/.test(await page.locator("#info").textContent()), "the status bar names it apart");
  await D(page, (d, id) => d.select(id), id); await page.waitForTimeout(300);
  eq(await page.locator('.insp-epochs, h3[data-sect="time"], h3[data-sect="rights"]').count(), 0, "a note has no epoch, no dates, no rights in the Inspector");
  await D(page, (d) => d.undo()); await page.waitForTimeout(400);
  eq((await notes(page)).length, 0, "one step of undo takes it away whole");
  ok(!(await graph(page)).edges.some((e) => e.source === id), "…with its edges");
  await D(page, (d) => d.redo()); await page.waitForTimeout(400);
  eq((await notes(page)).length, 1, "and gives it back");
  // the drawing: the visual rules' yellow, not picked and picked
  const pixel = (id) => page.evaluate((id) => { const cv = [...document.querySelectorAll("canvas")].filter((c) => c.offsetWidth > 300).sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0];
    const n = window.__EM_SCENE__().boxes.find((x) => x.id === id), k = cv.width / cv.offsetWidth;
    return [...cv.getContext("2d").getImageData((n.x + n.w * .7) * k, (n.y + n.h * .8) * k, 1, 1).data].slice(0, 3); }, id);
  await frame(page, id);
  await D(page, (d) => d.select(null)); await page.mouse.move(5, 5); await page.waitForTimeout(400);   // (the selection washes every node it picks)
  eq(await pixel(id), [255, 242, 179], "drawn in the yellow of the visual rules, #FFF2B3");
  // move and resize
  const p0 = await box(page, id);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/check-nota.png` });
  await drag(page, { x: p0.x + 20, y: p0.y + 10 }, { x: p0.x + 80, y: p0.y + 50 });
  const p1 = await box(page, id);
  ok(Math.abs(p1.x - p0.x - 60) < 4 && Math.abs(p1.y - p0.y - 40) < 4, "dragged, it stays where it is left", [p0, p1]);
  await drag(page, { x: p1.x + p1.w - 3, y: p1.y + p1.h - 3 }, { x: p1.x + p1.w + 57, y: p1.y + p1.h + 27 });
  const p2 = await box(page, id);
  ok(Math.abs(p2.w - p1.w - 60) < 4 && Math.abs(p2.h - p1.h - 30) < 4 && Math.abs(p2.x - p1.x) < 2, "its corner resizes it", [p1, p2]);
  eq((await graph(page)).nodes.find((n) => n.id === id).data, ns[0].data, "moved and resized: nothing written in the node");
  // attach: another unit, an epoch
  const near = await page.evaluate(([id, unit]) => { const s = window.__EM_SCENE__(), g = JSON.parse(window.__EM_DRAG__.graphJson()); const ty = Object.fromEntries(g.nodes.map((n) => [n.id, n.node_type]));
    const me = s.boxes.find((b) => b.id === id);
    return s.boxes.filter((b) => ["US", "USVs", "USVn", "SF", "VSF"].includes(ty[b.id]) && b.id !== unit).filter((b) => b.x > me.x + me.w + 10 || b.x + b.w < me.x || b.y > me.y + me.h + 4 || b.y + b.h < me.y)   // not under the note
      .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0]?.id; }, [id, unit.id]);
  const line = async (toPt) => { const n = await box(page, id); await page.mouse.move(n.x + n.w / 2, n.y + n.h / 2); await page.waitForTimeout(120); await drag(page, { x: n.x + n.w + 6, y: n.y + n.h / 2 }, toPt); };
  await page.evaluate(([a, b]) => { const s = window.__EM_SCENE__(), v = s.vp; const n = [a, b].map((i) => s.boxes.find((x) => x.id === i)); const x0 = Math.min(...n.map((q) => q.x)), y0 = Math.min(...n.map((q) => q.y)), x1 = Math.max(...n.map((q) => q.x + q.w)), y1 = Math.max(...n.map((q) => q.y + q.h));
    window.__EM_DRAG__.frameWorld((x0 - v.x) / v.scale, (y0 - v.y) / v.scale, (x1 - x0) / v.scale, (y1 - y0) / v.scale, 120); }, [id, near]);
  await page.waitForTimeout(500);
  let t = await box(page, near);
  await line({ x: t.x + t.w / 2, y: t.y + t.h / 2 });
  eq(await about(page, id), [unit.id, near].sort(), "its handle dragged onto another unit: about both");
  { const l = (await D(page, (d) => d.lanes()))[0], p = await D(page, (d, id) => d.sceneOf(id), id);   // the epochs' names and the note on one screen
    void l; await D(page, (d, p) => d.frameWorld(p.x - 500, p.y - 300, p.w + 700, p.h + 600, 10), p); await page.waitForTimeout(400); }
  const lane = await page.evaluate(() => { const D = window.__EM_DRAG__, v = window.__EM_SCENE__().vp; const cv = [...document.querySelectorAll("canvas")].filter((c) => c.offsetWidth > 300).sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0].getBoundingClientRect();
    for (const l of D.lanes()) { const a = Math.max(l.y * v.scale + v.y, 60), z = Math.min((l.y + l.h) * v.scale + v.y, cv.height - 40); if (z - a > 60) for (let y = a + 20; y < z - 10; y += 12) if (!D.hitAt(90, y)) return { id: l.id, x: cv.left + 90, y: cv.top + y }; } return null; });
  ok(!!lane, "an epoch's name free of nodes on the screen");
  if (lane) await line(lane);
  ok((await about(page, id)).includes(lane?.id), "…onto an epoch's name: about the epoch too", [lane, await about(page, id)]);
  // a group, at its header
  const grp = await page.evaluate((id) => { const D = window.__EM_DRAG__, me = D.sceneOf(id);
    const g = D.groups().filter((x) => !x.folded && x.headerH).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
    if (!g) return null;
    const x0 = Math.min(g.x, me.x), y0 = Math.min(g.y, me.y);
    D.frameWorld(x0, y0, Math.max(g.x + g.w, me.x + me.w) - x0, Math.max(g.y + g.headerH, me.y + me.h) - y0, 90); return g; }, id);
  ok(!!grp, "a group on the canvas");
  if (grp) {
    await page.waitForTimeout(400);
    const at = await page.evaluate((g) => { const D = window.__EM_DRAG__, v = window.__EM_SCENE__().vp; const cv = [...document.querySelectorAll("canvas")].filter((c) => c.offsetWidth > 300).sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0].getBoundingClientRect();
      const y = (g.y + g.headerH / 2) * v.scale + v.y; for (let x = g.x + 30; x < g.x + g.w; x += 12) { const sx = x * v.scale + v.x; if (sx > 130 && D.hitAt(sx, y) === g.id) return { x: cv.left + sx, y: cv.top + y }; } return null; }, grp);
    if (at) await line(at);
    ok((await about(page, id)).includes(grp.id), "…onto a group's header: about the group", [at, await about(page, id)]);
  }
  // resolve, hide
  await D(page, (d, id) => d.select(id), id); await page.waitForTimeout(400);
  eq(await page.locator(`.insp-notes[data-notes-of="${id}"] [data-note-act="detach"]`).count(), (await about(page, id)).length, "the Inspector lists them, each with its ×");
  const nAbout = (await about(page, id)).length;
  await page.locator(`.insp-notes[data-notes-of="${id}"] [data-note-act="detach"]`).first().click(); await page.waitForTimeout(400);
  eq((await about(page, id)).length, nAbout - 1, "× detaches one");
  await page.locator(`.insp-notes[data-notes-of="${id}"] [data-note-act="state"]`).click(); await page.waitForTimeout(400);
  eq((await notes(page))[0].data.state, "resolved", "«Risolvi»");
  await page.locator(`.insp-notes [data-note-act="hide"]`).click(); await page.waitForTimeout(500);
  eq(await box(page, id), null, "the resolved ones hidden: not drawn");
  await page.locator(`.insp-notes [data-note-act="hide"]`).click(); await page.waitForTimeout(500);
  ok(!!(await box(page, id)), "…and shown again");
  await page.locator(`.insp-notes[data-notes-of="${id}"] [data-note-act="state"]`).click(); await page.waitForTimeout(400);
  eq((await notes(page))[0].data.state, "open", "«Riapri»");
  // the warnings
  await D(page, (d) => d.openIssuesTable()); await page.waitForTimeout(1200);
  eq(await page.locator(`tr.tv-issue[data-rule="note"][data-id="${id}"]`).count(), 1, "the open note is an entry of its own among the warnings");
  const other = page.locator('tr.tv-issue:not([data-rule="note"]):not([hidden]) [data-issue-note]').first();
  if (await other.count()) {
    await other.click();
    const pre = await page.locator(".note-form .note-text").inputValue();
    ok(pre.length > 5, "«+ Nota» on a warning: its words are the first draft");
    await write(page, pre);
    eq((await notes(page)).length, 2, "…a second note, from a warning");
  } else ok(false, "a warning to write a note from");
  // the sheet
  await page.evaluate(() => { const w = window.__EM_DRAG__; w.setTableSheet?.("Notes"); });
  if (!(await page.locator("table.tv-notes").count())) {
    await page.locator('[data-sheet-menu], .sheet-toggle, [data-bar="sheet"]').first().click({ timeout: 3000 }).catch(() => {});
    await page.locator('[data-sheet="Notes"]').first().click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(800);
  }
  eq(await page.locator("table.tv-notes tbody tr[data-id]").count(), 2, "the sheet «Note»: a row each");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/check-scheda.png` });
  for (const fmt of ["csv", "xlsx"]) {
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }).catch(() => null), page.locator(`[data-notes-act="${fmt}"]`).click()]);
    const f = dl ? await dl.path() : null;
    ok(!!f && (fmt === "xlsx" ? readFileSync(f).subarray(0, 2).toString() === "PK" : readFileSync(f, "utf8").replace(/^\ufeff/, "").startsWith(columns.join(","))), `the table as ${fmt}, the library's`);
  }
  await page.locator(`table.tv-notes tr[data-id="${id}"] .tv-notetext`).click(); await page.waitForTimeout(600);
  eq(await D(page, (d) => d.selected()), [id], "a click on a row picks it in the graph");
  // public exports
  const svgOut = async (include) => {
    await page.evaluate(() => document.getElementById("btn-svg").click());
    const dlg = page.locator('.app-dialog[data-app-dialog="notes-out"]');
    await dlg.waitFor({ timeout: 5000 });
    if (include) await dlg.locator('[data-note-act="include"]').check();
    const [dl] = await Promise.all([page.waitForEvent("download"), dlg.locator("button.primary, .modal-foot button").last().click()]);
    return readFileSync(await dl.path(), "utf8");
  };
  await page.evaluate(() => { const c = [...document.querySelectorAll("canvas")].filter((c) => c.offsetWidth > 300)[0]; c?.focus?.(); });
  ok(!(await svgOut(false)).includes("#FFF2B3"), "the SVG leaves the notes out unless asked");
  ok(/#FFF2B3/i.test(await svgOut(true)), "…and has them when asked");
  // the unit goes, the note stays
  await D(page, (d, id) => d.select(id), id);
  const left = (await about(page, id));
  const victim = left.find((x) => x !== lane?.id);
  await page.evaluate(([v]) => { const st = window.__EM_DRAG__; st.selectMany([v]); }, [victim]);
  await page.keyboard.press("Escape"); await D(page, (d, v) => d.select(v), victim);
  await page.evaluate(() => { document.activeElement?.blur?.(); });
  await page.keyboard.press("Backspace"); await page.waitForTimeout(1500);
  const confirm = page.locator('[data-role="delete-confirm"] [data-action="trace"]');
  if (await confirm.count()) { await confirm.click(); await page.waitForTimeout(700); }
  ok((await notes(page)).some((n) => n.id === id), "its unit removed, the note stays");
  const said = await page.locator("#toast").textContent();
  ok(/not[ae] rest/i.test(said ?? ""), "…and the message says so", said);
  const rows = N.notesOf({ graph: await graph(page) });
  ok(!rows.find((r) => r.id === id).about.some((a) => a.id === victim), "it is no longer about the unit removed");
  eq(errors, [], "no error on the page");
  await page.close();
};

// ── 3 · a GraphML ───────────────────────────────────────────────────────────
const partGraphml = async () => {
  const shape = (i, text, fill, border, x, y, w = 90, h = 30) => `<node id="${i}"><data key="d6"><y:ShapeNode><y:Geometry height="${h}" width="${w}" x="${x}" y="${y}"/><y:Fill color="${fill}" transparent="false"/><y:BorderStyle color="${border}" type="line" width="4.0"/><y:NodeLabel>${text}</y:NodeLabel><y:Shape type="rectangle"/></y:ShapeNode></data></node>`;
  const line = (i, s, t, style) => `<edge id="${i}" source="${s}" target="${t}"><data key="d10"><y:PolyLineEdge><y:LineStyle color="#000000" type="${style}" width="1.0"/></y:PolyLineEdge></data></edge>`;
  const sheet = '<?xml version="1.0" encoding="UTF-8"?><graphml xmlns="http://graphml.graphdrawing.org/xmlns" xmlns:y="http://www.yworks.com/xml/graphml"><key for="node" id="d6" yfiles.type="nodegraphics"/><key for="edge" id="d10" yfiles.type="edgegraphics"/><key attr.name="description" attr.type="string" for="node" id="d5"/><graph edgedefault="directed" id="G">'
    + shape("n0", "US1", "#FFFFFF", "#9B3333", 0, 0) + shape("n1", "US2", "#FFFFFF", "#9B3333", 0, 200)
    + shape("n3", "da rivedere", "#FFCC00", "#000000", 150, 10, 200, 70) + shape("n5", "sola", "#FFCC00", "#000000", 130, 190, 80, 40)
    + line("e0", "n0", "n1", "line") + line("e2", "n3", "n0", "dashed") + "</graph></graphml>";
  const file = join(tmpdir(), `note-${process.pid}.graphml`);
  writeFileSync(file, sheet);
  const { page, errors } = await B.open({ width: 1440, height: 900 });
  const choose = async (btn) => { const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.evaluate((b) => document.getElementById(b).click(), btn)]); await fc.setFiles(file); };
  await choose("btn-import-graphml");
  await page.waitForFunction(() => /US2/.test(window.__EM_DRAG__.graphJson() ?? "") , null, { timeout: 30000 });
  await page.locator(".app-dialog .modal-foot button").first().click({ timeout: 8000 }).catch(() => {});   // the em.json's name: not now
  await page.waitForTimeout(2500);
  const g = await graph(page);
  const by = (t) => g.nodes.find((n) => n.description === t);
  const u1 = g.nodes.find((n) => n.name === "US1");
  eq(g.nodes.filter((n) => n.node_type === "comment").length, 2, "the yellow boxes are notes");
  ok(!("note_boxes" in g), "nothing of the sheet's coordinates in the document");
  // MICRO-PT153 (s3Dgraphy MICRO-COL12) · where a note was taken from: the name of the file, never its path
  const src = by("da rivedere").data.imported_from;
  eq([src?.file, src?.yed_id, /^sha256:/.test(src?.digest ?? "")], [`note-${process.pid}.graphml`, "n3", true], "the note says the file it was taken from");
  await D(page, (d, id) => d.select(id), by("da rivedere").id);
  await page.waitForFunction((f) => document.body.innerText.includes(f), `: note-${process.pid}.graphml`, { timeout: 8000 });
  checks++;
  const pn = await D(page, (d, id) => d.stored(id), by("da rivedere").id), pu = await D(page, (d, id) => d.stored(id), u1.id);
  eq([Math.round(pn.x - pu.x), Math.round(pn.y - pu.y), pn.w, pn.h], [150, 10, 200, 70], "beside its unit as in yEd, and as big");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/check-graphml.png` });
  // the study already open: without them, then recovered
  for (const n of g.nodes.filter((x) => x.node_type === "comment")) { await D(page, (d, id) => d.select(id), n.id); await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press("Delete"); await page.waitForTimeout(500); }
  const bare = await graph(page);
  eq(bare.nodes.filter((n) => n.node_type === "comment").length, 0, "the study without notes");
  await choose("btn-recover-notes");
  const dlg = page.locator('.app-dialog[data-app-dialog="recover-notes"]');
  await dlg.waitFor({ timeout: 20000 });
  eq(await dlg.locator('ul[data-status="add"] li').count(), 2, "the plan first: two to add");
  eq((await graph(page)).nodes.length, bare.nodes.length, "…and nothing written yet");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/check-piano.png` });
  await dlg.locator(".modal-foot button").last().click();
  await page.waitForFunction(() => JSON.parse(window.__EM_DRAG__.graphJson()).nodes.filter((n) => n.node_type === "comment").length === 2, null, { timeout: 20000 });
  await page.waitForTimeout(500);
  const back = (await graph(page)).nodes.find((n) => n.description === "da rivedere");
  const pb = await D(page, (d, id) => d.stored(id), back.id);
  eq([Math.round(pb.x - pu.x), Math.round(pb.y - pu.y), pb.w, pb.h], [150, 10, 200, 70], "recovered beside the same unit");
  await D(page, (d) => d.undo()); await page.waitForTimeout(400);
  const un = await graph(page);
  eq([un.nodes.length, un.edges.length], [bare.nodes.length, bare.edges.length], "one step of undo");
  await choose("btn-recover-notes"); await dlg.waitFor({ timeout: 20000 });
  await dlg.locator(".modal-foot button").last().click(); await page.waitForTimeout(1500);
  await choose("btn-recover-notes"); await dlg.waitFor({ timeout: 20000 });
  eq(await dlg.locator('ul[data-status="present"] li').count(), 2, "a second time: already here");
  eq(errors, [], "no error on the page (GraphML)");
};
// ── 4 · what is made for others ─────────────────────────────────────────────
const partOut = async () => {
  const c = cases.find((x) => x.notes.length > 1) ?? cases.find((x) => x.notes.length);
  const doc = { header: { format: "em.json", version: "1.1" }, graphs: { g1: { graph_id: "g1", name: "Notes out", ...c.graph } }, active_graph_id: "g1" };
  const bridge = new URL(B.url).searchParams.get("bridge");
  const text = c.notes.map((n) => n.text ?? n.title).find((x) => x && x.length > 4);
  const ttl = async (q) => { const res = await fetch(`${bridge}/export-ttl${q}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(doc) }); return [res.status, await res.text()]; };
  const [[s0, bare], [s1, full]] = await Promise.all([ttl(""), ttl("?include_notes=1")]);
  eq([s0, s1], [200, 200], "the Turtle of a study with notes");
  ok(!!text && !bare.includes(text) && full.includes(text), "Turtle: without the notes, with them when asked", text);
  const dir = mkdtempSync(join(tmpdir(), "note-out-"));
  writeFileSync(join(dir, "s.em.json"), JSON.stringify(doc));
  const py = new URL("../../../s3Dgraphy/.venv/bin/python", import.meta.url).pathname;
  const count = (include) => JSON.parse(execFileSync(py, ["-c", `import json,sys; sys.path.insert(0, sys.argv[1]); import em_places as P
d = json.load(open(sys.argv[2])); r = P.export_folder({"dest_dir": sys.argv[3], "name": sys.argv[4], "em_json": sys.argv[2], "doc": d, "fixed": True, "zenodo": True, "include_notes": sys.argv[4] == "with"})
print(json.dumps({"left": sum(n.get("node_type") == "comment" for g in json.load(open(r["em_json"]))["graphs"].values() for n in g["nodes"]), "out": r["notes_out"], "form": bool(r.get("zenodo"))}))`,
    new URL("../../tools", import.meta.url).pathname, join(dir, "s.em.json"), dir, include ? "with" : "without"], { encoding: "utf8" }).trim().split("\n").pop());
  const total = c.graph.nodes.filter((n) => n.node_type === "comment").length;
  const a = count(false), z = count(true);
  ok(a.left === 0 && a.out > 0 && a.form, "the package for Zenodo: the notes out, and how many said", a);
  ok(z.left === total && z.out === 0, "…in it when asked", z);
  rmSync(dir, { recursive: true, force: true });
};
await Promise.all([partPage(), partGraphml(), partOut()]);   // two pages, nothing in common: together
await B.close();
console.log(`${checks} checks, ${fails.length} failed`);
if (fails.length) { console.error(fails.map((f) => `✗ ${f}`).join("\n")); process.exit(1); }
process.exit(0);
