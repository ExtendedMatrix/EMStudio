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
// MICRO-PT93 (E.D., 21 Dec 2026, «ok a tutte» on PT92's questions) · the
// checks grow: the works' FRAMES of the Matrix facet (work-frames.ts: open,
// closed, crowned, a proposed life dashed, sub-works inside, what a closed
// frame hides; on the page a real click on a plate, «Apri tutti» / «Chiudi
// tutti»), the Inspector's tab «Proposte» reached from Modifica ▸ Proposte and
// from F3 (the Review has no tab of its own any more), the «+» with the
// Palimpsest desk only, a workspace saved from the old model A reopened on it.
//
// MICRO-PT96 (E.D., 22 Dec 2026) · «la cornice chiusa diventa un nodo»: a
// closed work is ONE node (em-core's compact layout, the lanes closed up),
// its lines ×N, the units in between in amber, a life over more epochs with
// the continuity node's sign, the border saying three things (evidence,
// life, crown) from the visual rules; on a copy of TempluMare_v17 the
// MICRO's numbers, reopening exact, the file untouched; a doc built here
// (from v17) for the unit in two works, the lives with and without rhombus,
// the crown, the colours and the lines.
//
// Run: node scripts/check-studio-faccette.mjs  (PORT=<lab vite> to reuse one;
// TEMPLU_V15=<em.json> / TEMPLU_V17=<em.json> for other copies; CHR=<chromium>)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import * as esbuild from "esbuild";
import { parseHTML } from "linkedom";
import { part } from "./esito.mjs";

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
const load = async (entry, lab = true, fresh = "") => {
  const b = await esbuild.build({ entryPoints: [`${SRC}${entry}`], bundle: true, format: "esm", write: false,
    plugins: [STUB_ICONS], define: { __EM_LAB__: lab ? "true" : "false" }, banner: { js: `globalThis.__EM_EMBARGO__ = true;${fresh ? ` /* ${fresh} */` : ""}` },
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
  const opened = [];
  const input = (from) => ({ t, lang: "it", known: TW.knownPaths(), done: () => 1, catalogue: { from, paths: [...TW.TRAINING_CATALOGUE], why: "timeout" },
    openAddress: (...a) => opened.push(a), openFile: () => {}, openDialog: () => {}, site: () => {}, close: () => {} });
  TW.renderTrainingWindow(host, input("online"));
  eq([...host.querySelectorAll("[data-trw-col]")].map((c) => c.dataset.trwCol), ["app", "catalogue"], "T1 · two columns: in the app, the catalogue");
  ok(host.querySelector('[data-trw-known="vr2dch-2027"]') && host.querySelector('[data-trw-download="vr2dch-2027"]'), "…the path opened before on the left, the catalogue's downloadable on the right");
  ok(host.querySelector("[data-trw-site]")?.getAttribute("href") === TW.TRAINING_SITE, "…and the catalogue on the site");
  // MICRO-PT95 · the public repository em-training, a release by its tag, the sha256
  eq([TW.TRAINING_CATALOGUE_URL, TW.TRAINING_RELEASE], ["https://raw.githubusercontent.com/ExtendedMatrix/em-training/main/catalogo.json",
     "https://github.com/ExtendedMatrix/em-training/releases/download/training-2026-12-25"], "PT95/PT108 · the catalogue on em-training's main, the packages of a release by its tag (never «latest»)");
  ok(TW.TRAINING_CATALOGUE.every((p) => p.url.startsWith(TW.TRAINING_RELEASE + "/") && /^[0-9a-f]{64}$/.test(p.sha256 ?? "") && p.release === TW.TRAINING_RELEASE_TAG),
     "…the list carried aboard: each path at that release, with its sha256");
  host.querySelector('[data-trw-download="vr2dch-2027"]').click();
  eq(opened.pop(), [TW.TRAINING_CATALOGUE[0].url, TW.TRAINING_CATALOGUE[0].url, TW.TRAINING_CATALOGUE[0].sha256], "…«Download» hands the bridge the address AND the sha256");
  eq(TW.catalogueOf({ paths: [{ id: "p", url: "https://x/p.emtraining", sha256: "AB".repeat(32), release: "training-2027-01-01" }, { id: "q", url: "https://x/q", sha256: "nope" }] }).map((p) => [p.sha256, p.release ?? null]),
     [["ab".repeat(32), "training-2027-01-01"], [undefined, null]], "PT95 · catalogueOf reads the sha256 (64 hex, lowercase) and the release; a malformed sha256 is none");
  TW.renderTrainingWindow(host, input("unreachable"));
  const src = host.querySelector("[data-trw-from]");
  const dl = host.querySelector('[data-trw-download="vr2dch-2027"]');
  eq([src?.dataset.trwFrom, /pt95\.trw\.unreachable/.test(src?.textContent ?? ""), /timeout/.test(src?.textContent ?? ""), dl?.disabled, dl?.title],
     ["unreachable", true, true, true, "pt95.trw.downloadOff"], "PT95 · the catalogue not answering: one line says it (and why), «Download» does not pretend");
  dl.click();
  eq(opened.length, 0, "…a click on it opens nothing");
  TW.renderTrainingWindow(host, input("asking"));
  eq(host.querySelector('[data-trw-download="vr2dch-2027"]')?.disabled, true, "…nor while the catalogue is being asked");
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
// MICRO-PT93 · the works' frames (pure geometry from the bridge's answer)
const WF = await load("work-frames.ts");
{
  const lives = { lanes: [{ id: "e2", name: "Post", start: 200, end: 1800 }, { id: "e1", name: "II", start: 100, end: 199 }], works: [
    { work: "W", name: "TempluMare", life: [100, 199], from: "declared", first: ["e1"], survive: [], lanes: ["e1"], children: ["C"], crowned: true,
      members: [{ id: "u1", name: "US1", lane: "e1" }, { id: "u2", name: "US2", lane: "e1" }, { id: "u9", name: "US9", lane: "e2" }] },
    { work: "C", name: "Cella", life: [100, 199], from: "proposed", first: [], survive: [], lanes: ["e1"], children: [], crowned: false,
      members: [{ id: "u2", name: "US2", lane: "e1" }] },
    { work: "T", name: "TempluMare (twin)", life: [100, 199], from: "declared", first: ["e1"], survive: [], lanes: ["e1"], children: [], crowned: false,
      members: [{ id: "u1", name: "US1", lane: "e1" }, { id: "u2", name: "US2", lane: "e1" }] }] };
  const box = (id, x, y) => ({ id, x, y, w: 40, h: 20 });
  const nodes = [box("u1", 10, 150), box("u2", 200, 160), box("u9", 10, 30), box("x", 400, 150)];
  const scene = { lanes: [{ id: "e2", y: 0, height: 100 }, { id: "e1", y: 100, height: 200 }], nodes, byId: new Map(nodes.map((n) => [n.id, n])) };
  const fr = WF.workFrames(lives, scene, new Set(), 1);
  const W = fr.frames.find((f) => f.work === "W"), C = fr.frames.find((f) => f.work === "C");
  ok(W && C && fr.frames.every((f) => f.lane === "e1"), "F4 · Matrix: each work a frame in the lane of its life where its members are drawn");
  ok(C.x > W.x && C.y > W.y && C.x + C.w < W.x + W.w && C.y + C.h <= W.y + W.h, "…the sub-work's frame inside its parent's");
  ok(W.x <= 10 && W.x + W.w >= 240 && W.inside.includes("u1") && W.inside.includes("u2") && !W.inside.includes("x"), "…the members inside, not the others");
  eq([W.crowned, W.from, C.from, W.count, W.outside], [true, "declared", "proposed", 3, 1], "…crowned, declared, proposed (the bridge's words); the count; a member out of the life not framed");
  const cl = WF.workFrames(lives, scene, new Set(["W"]), 1);
  eq([...WF.hiddenNodes(cl)].sort(), ["u1", "u2"], "…a closed frame hides what it holds (its sub-works' members too)");
  ok(cl.frames.find((f) => f.work === "C").hidden && cl.frames.find((f) => f.work === "T").hidden, "…its sub-work's frame is not drawn, nor a twin's whose units it took");
  const Wc = cl.frames.find((f) => f.work === "W");
  const p = WF.plateOf(Wc, 1, (n) => `${n} members`);
  ok(/TempluMare · 3 members$/.test(p.text) && p.text.startsWith("♛"), `…closed: the plate says the name and the number of members (${p.text})`);
  eq([WF.frameAt(cl, p.x + 5, p.y + p.h / 2, 1)?.part, WF.frameAt(cl, p.x + 40, p.y + p.h / 2, 1)?.part, WF.frameAt(cl, p.x - 30, p.y - 30, 1)], ["toggle", "head", null],
     "…the plate: «▸/▾» toggles, the name selects, elsewhere nothing");
  const k = WF.workFrames(lives, scene, new Set(), 0.1).frames.find((f) => f.work === "W");
  ok(WF.plateOf(k, 0.1).h === 180, "…the chrome keeps its screen size at any zoom (the plate 18 px at 1:10)");
  const src = fs.readFileSync(`${SRC}work-frames.ts`, "utf8").replace(/^\s*(\/\/|\*).*$/gm, "");
  ok(!/has_first_epoch|survive_in_epoch|start_time|declared_life|proposed_life/.test(src), "…no rule of s3Dgraphy ported: the life is the bridge's answer");
  const main = read("frontend/src/main.ts");
  ok(/return sc && winId \? pt93SceneCut\(winId, mode, sc\) : sc;/.test(main) && /drawWorkPlates\(c, pt93Fr/.test(main), "…main: the scene cut by the closed frames, the plates drawn over the Matrix");
  ok(/FRAME_INK = WORK_GREY/.test(fs.readFileSync(`${SRC}work-frames.ts`, "utf8")), "…the frame's ink is the work's border of the visual rules (work-style.ts, MICRO-PT96)");
}
// MICRO-PT96 · the border of a work from the visual rules; the closed work's plan (pure)
const WS = await load("work-style.ts");
const WC96 = await load("work-closed.ts");
{
  const RULES = JSON.parse(fs.readFileSync(`${SRC}assets/em_visual_rules.json`, "utf8"));
  const col = (t) => RULES.node_styles[t].style.border_color;
  const want = { stratigraphic: col("US"), documentary: col("USD"), reconstructive: col("USVs") };
  const lines = { declared: ["solid", 0], proposed: ["dashed", 2], null: ["dotted", 2] };
  let n = 0;
  for (const [ev, c] of Object.entries(want)) for (const [from, [css, dashes]] of Object.entries(lines)) {
    const b = WS.workBorder({ evidence: ev, from: from === "null" ? null : from });
    if (b.colour === c && b.css === css && b.dash.length === dashes) n++;
  }
  eq(n, 9, "B · the border: three colours (US, USD, USV/s from the rules' evidence_modifiers) × three lines (declared full, proposed dashed, missing dotted)");
  const grey = WS.workBorder({ evidence: "symbol", from: "declared" });
  eq([grey.colour, grey.css], [RULES.node_styles.FunctionalUnitNodeGroup.evidence_modifiers.symbol.border_color, "solid"], "…no unit: grey, and the grey is not dotted (its line says the life)");
  eq([WS.CROWN_GOLD, WS.CROWN_GAP_PX > 0], [RULES.render_modes.work_crown.frame.colour, true], "…the crown's gold, a second outer line (render_modes.work_crown.frame)");
  eq(RULES.version.localeCompare("1.6.75", "en", { numeric: true }) >= 0, true, "…visual rules 1.6.75 synced (work_crown.frame, work_life, work_closed)");
  const strip = (f) => fs.readFileSync(`${SRC}${f}`, "utf8").replace(/^\s*(\/\/|\*).*$/gm, "");
  ok(!/FRAME_GOLD|#c9a227/i.test(strip("work-frames.ts") + strip("work-bands.ts") + strip("work-closed.ts")), "…no FRAME_GOLD, no gold written in the frames, the bands, the closed works");
  ok(!/^\.wb-band[^{\n]*\{[^}]*(#c9a227|dashed|dotted)/m.test(fs.readFileSync(`${SRC}style.css`, "utf8")), "…the bands' CSS has no gold nor dashes of its own: the rules' (vars set by work-bands.ts)");
  // a small Matrix: W (with its sub-work C) and S, a unit u5 in C and in S
  const L = (id, n0, n1) => ({ id, name: id, start: n0, end: n1 });
  const lives = { lanes: [L("e3", 1801, 2026), L("e2", 200, 1800), L("e1", 100, 199)], works: [
    { work: "W", name: "Tempio", life: [100, 199], from: "declared", first: ["e1"], survive: [], lanes: ["e1"], children: ["C"], crowned: true, evidence: "stratigraphic",
      members: ["u1", "u2", "u3", "u4", "u5"].map((id) => ({ id, name: id, lane: "e1" })) },
    { work: "C", name: "Cella", life: [100, 199], from: "declared", first: ["e1"], survive: [], lanes: ["e1"], children: [], crowned: false, evidence: "stratigraphic",
      members: [{ id: "u4", name: "u4", lane: "e1" }, { id: "u5", name: "u5", lane: "e1" }] },
    { work: "S", name: "Scala", life: [100, 199], from: "proposed", first: ["e1"], survive: [], lanes: ["e1"], children: [], crowned: false, evidence: "reconstructive",
      members: [{ id: "u5", name: "u5", lane: "e1" }, { id: "u6", name: "u6", lane: "e1" }] },
    { work: "V", name: "Viva", life: [100, 2026], from: "declared", first: ["e1"], survive: ["e3"], lanes: ["e3", "e2", "e1"], children: [], crowned: false, evidence: "stratigraphic",
      members: [{ id: "u7", name: "u7", lane: "e1" }] },
    { work: "F", name: "Finita", life: [100, 1800], from: "declared", first: ["e1"], survive: ["e2"], lanes: ["e2", "e1"], children: [], crowned: false, evidence: "stratigraphic",
      members: [{ id: "u8", name: "u8", lane: "e1" }] }] };
  const U = (id) => ({ id, node_type: "US", name: id });
  const E = (s, t, ty = "is_after") => ({ id: `${s}-${ty}-${t}`, source: s, target: t, edge_type: ty });
  const graph = { nodes: [..."123456789".split("").map((k) => U(`u${k}`)), U("x"), U("y"), U("m"), { id: "p1", node_type: "US", name: "p1" },
                          { id: "pd", node_type: "ParadataNodeGroup", name: "PD" }, { id: "d1", node_type: "document", name: "D.01" }, { id: "act", node_type: "ActivityNodeGroup", name: "A" }],
    edges: [E("x", "u1"), E("x", "u2"), E("u3", "y"), E("u2", "m"), E("m", "u3"), E("p1", "u1", "is_part_of"), E("u1", "pd", "has_paradata_nodegroup"),
            E("d1", "pd", "is_in_paradata_nodegroup"), E("u4", "act", "is_in_activity"), E("u5", "act", "is_in_activity"), E("u6", "y", "abuts")] };
  const opts = { isUnit: (t) => t === "US" };
  const p = WC96.closedPlan(lives, new Set(["W"]), graph, opts);
  const w = p.works.find((x) => x.work === "W");
  eq([p.works.map((x) => x.work), w.units.length, w.parts.length], [["W"], 5, 1], "N · W closed: one node, its units (its sub-work's too) and its part inside");
  ok(p.owner.get("pd") === "W" && p.owner.get("d1") === "W", "…the paradata group and what it holds go inside (no orphan)");
  const xin = w.lines.find((l) => l.other === "x");
  eq([xin?.dir, xin?.relations.length, w.lines.some((l) => l.other === "y" && l.dir === "out")], ["in", 2, true], "A · one line per unit outside and direction, ×2 when two relations");
  eq(w.between.map((b) => [b.unit, b.after, b.before]), [["m", 1, 1]], "I · m after a member and before another: in between, not an arrow");
  ok(p.keep.has("u5"), "S · u5 in W and in S (open): its S instance stays drawn (shared_member)");
  const p2 = WC96.closedPlan(lives, new Set(["W", "S"]), graph, opts);
  eq([p2.works.map((x) => x.work).sort(), p2.keep.has("u5")], [["S", "W"], false], "…both closed: each takes its own instance, no number");
  ok(p2.works.find((x) => x.work === "S").lines.some((l) => l.type === "abuts" && l.other === "y") && p2.works.find((x) => x.work === "W").lines.some((l) => l.type === "is_after" && l.other === "y"),
     "…each keeps its own arrows (S's physical «abuts», W's «è dopo», to the same unit)");
  const p3 = WC96.closedPlan(lives, new Set(["W", "C"]), graph, opts);
  eq(p3.works.map((x) => x.work), ["W"], "…a nested work drawn once, in its innermost container: closed inside a closed W it is W's");
  const l1 = WC96.closeLevel(lives, new Set());
  eq([[...l1].sort(), [...WC96.closeLevel(lives, l1)].sort(), [...WC96.openLevel(lives, new Set(["W", "C", "S"]))].sort()],
     [["C", "F", "S", "V"], ["C", "F", "S", "V", "W"], ["C"]], "C · «Chiudi tutti» from the sub-works up, «Apri tutti» back down (the outermost first: W and S)");
  const pl = WC96.closedPlan(lives, new Set(["V", "F"]), graph, opts);
  const box = { x: 0, y: 500, w: 150, h: 44 };
  const lanesY = [{ id: "e3", y: 0, height: 100 }, { id: "e2", y: 100, height: 100 }, { id: "e1", y: 200, height: 400 }];
  const lv = WF.lifeLineOf(box, pl.works.find((x) => x.work === "V"), lanesY), lf = WF.lifeLineOf(box, pl.works.find((x) => x.work === "F"), lanesY);
  eq([lv?.rhombus, lv && lv.top < 100, lf?.rhombus, lf && lf.top >= 100 && lf.top < 200], [false, true, true, true],
     "L · a life over more epochs: the line to the top when it still lives, a rhombus where it stops");
  eq([...WC96.emptiedContainers(graph.edges, (id) => ["u4", "u5"].includes(id))], ["act"], "…a container all of whose members went goes too");
  const src = read("frontend/src/main.ts");
  ok(/const dup = pt96SameWork\(p\.name, members\)/.test(src) && /const dup = members\.length \? pt96SameWork\(name, members\)/.test(src) && /const dup = pt96SameWork\(name, members\);\n\s*if \(dup\) \{ pt96RefuseDuplicate\(dup\); return true; \}/.test(src),
     "D · no duplicates: accepting a proposal (fwAccept), a group/selection made a work (ptCreate, jarReadAs) find the same work first");
  ok(!/pt96[^\n]*setFirstEpoch|pt96[^\n]*survive_in_epoch.*addEdge/.test(src), "…no BR, no epoch written for a closed work");
}
// MICRO-PT93 · the «+» with the desk only; a workspace saved from the old A opens on the desk
{
  const W = await load("workspace.ts");
  eq(W.WORKSPACE_TEMPLATES.filter((w) => /^functional/.test(w.id)).map((w) => w.id), ["functional-desk"], "P · the «+»: the Palimpsest desk only (A and B gone)");
  const OLD_A = '{"wins":[{"name":"fm","type":"graph","state":{"mode":"matrix","view":"pattern"}},{"name":"canvas","type":"graph","state":{"mode":"matrix"}},{"name":"land","type":"graph","state":{"mode":"matrix","view":"landscape"}},{"name":"inspector","type":"inspector"},{"name":"coherence","type":"table","state":{"current.table.sheet":"Issues"}}],"active":"fm","layout":{"dir":"col","ratio":0.7,"a":{"dir":"row","ratio":0.34,"a":{"win":"canvas"},"b":{"dir":"row","ratio":0.48,"a":{"win":"fm"},"b":{"win":"land"}}},"b":{"dir":"row","ratio":0.56,"a":{"win":"inspector"},"b":{"win":"coherence"}}}}';
  mem.set("emstudio.workspaces.custom", JSON.stringify([
    { id: "ws9", label: "Il mio A", icon: "{}", windowType: "graph", hintKey: "ws.qFunctional", arrangement: JSON.parse(OLD_A) },
    { id: "ws10", label: "Mio", icon: "□", windowType: "graph", arrangement: JSON.parse(OLD_A) }]));
  const W2 = await load("workspace.ts", true, "fresh-registry");
  const ws9 = W2.WORKSPACES.find((w) => w.id === "ws9"), ws10 = W2.WORKSPACES.find((w) => w.id === "ws10");
  const desk = W2.WORKSPACE_TEMPLATES.find((w) => w.id === "functional-desk").arrangement;
  ok(W2.REOPENED_ON_DESK.has("ws9") && JSON.stringify(ws9.arrangement) === JSON.stringify(desk) && ws9.label === "Il mio A",
     "P · a workspace made from the old model A opens on the desk (its name kept)");
  ok(!W2.REOPENED_ON_DESK.has("ws10") && ws10.arrangement.wins.some((w) => w.name === "land"), "…a workspace of the person's own, not of a model, is left as it is");
  mem.delete("emstudio.workspaces.custom");
  const M = read("frontend/src/menu-table.ts");
  ok(/cmd\("rvShowProposals", "pt93\.showProposals", "btn-rv-show-proposals"/.test(M), "P · Modifica ▸ Proposte ▸ «Mostra le proposte» (F3 finds it)");
}
{
  const I = await load("i18n.ts");
  const IC = await load("i18n.ts", false);
  for (const lang of ["en", "it"]) {
    I.setLocale(lang);
    for (const k of ["pt93.frames", "pt93.framesOpenAll", "pt93.framesCloseAll", "pt93.framesMembers", "pt93.tabProposals", "pt93.showProposals", "pt93.openDesk"])
      ok(I.t(k) !== k, `words · ${k} in ${lang}`);
    for (const k of ["pt96.units", "pt96.parts", "pt96.closedSays", "pt96.open", "pt96.lineIn.other", "pt96.lineOut.one", "pt96.relMember", "pt96.betweenSays", "pt96.betweenAsk",
                     "pt96.betweenRefused", "pt96.chooseTitle", "pt96.chooseOpen", "pt96.duplicate", "pt96.lineNoDelete"])
      ok(I.t(k) !== k, `words · ${k} in ${lang}`);
  }
  I.setLocale("it");
  eq([I.t("pt93.openDesk"), I.t("pt93.tabProposals"), I.t("pt93.framesCloseAll")], ["Apri la scrivania del palinsesto", "Proposte", "Chiudi tutti"], "words · IT: the desk's action, the tab, the frames' row");
  IC.setLocale("en");
  eq([IC.t("pt93.tabProposals"), IC.t("pt93.openDesk")], ["pt93.tabProposals", "pt93.openDesk"], "words · the Proposals' and the desk's words are the lab's only");
  // MICRO-PT119 · the works are under embargo (PT106): their frames' and closed works' words are the lab's too
  eq([IC.t("pt93.frames"), IC.t("pt96.closedSays"), IC.t("pt92.crownNone")], ["pt93.frames", "pt96.closedSays", "pt92.crownNone"], "…the frames', the closed works' and the crown's are the lab's only (MICRO-PT119)");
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
  part([!pw && "playwright", !fs.existsSync(py) && "venv", !fs.existsSync(V15) && "private"], "the bridge and the page, on Templu Mare v15");
  console.log(`check-studio-faccette: ${checks} checks passed`);
  process.exit(0);
}
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "studio-faccette-")));
const DOC = path.join(dir, "TempluMare_v15.em.json");
fs.copyFileSync(V15, DOC);   // a copy: OneDrive only read
// MICRO-PT93 · a crowned variant: a valuation in force «values» TempluMare (the frame turns gold)
const CROWNED = path.join(dir, "TempluMare_v15_crowned.em.json");
{
  const d = JSON.parse(fs.readFileSync(DOC, "utf8"));
  const g = d.graphs[d.active_graph_id];
  const tm = g.nodes.find((n) => n.name === "TempluMare" && /work|functional/i.test(n.node_type ?? n.type ?? ""));
  g.nodes.push({ id: "HV-PT93", node_type: "heritage_valuation", name: "HV.01", description: "check: a valuation in force", data: { valuation_kind: "institution" } });
  g.edges.push({ id: "e-HV-PT93", source: "HV-PT93", target: tm?.id ?? "6160c484-cb6f-41ec-bfa7-41a10fdeeb6c", edge_type: "values" });
  fs.writeFileSync(CROWNED, JSON.stringify(d));
}
// MICRO-PT96 · TempluMare_v17 (a copy: OneDrive only read) and a doc built from it for the cases v17 has not
const V17 = process.env.TEMPLU_V17 ?? path.join(path.dirname(V15), "TempluMare_v17.em.json");
const DOC17 = path.join(dir, "TempluMare_v17.em.json");
const DOC96 = path.join(dir, "TempluMare_v17_pt96.em.json");
const HAS17 = fs.existsSync(V17);
// v17 as E.D. keeps it (since PT97 the three series stand in Temple: Temple 22, TempluMare 57), and,
// for PT96's cases, v17 as PT96 read it: the same copy without the three series → Temple (TempluMare 54)
const DOC17V = path.join(dir, "TempluMare_v17_as_is.em.json");
if (HAS17) {
  fs.copyFileSync(V17, DOC17V);
  {
    const d = JSON.parse(fs.readFileSync(DOC17V, "utf8"));
    const g = d.graphs[d.active_graph_id ?? Object.keys(d.graphs)[0]];
    const temple = g.nodes.find((x) => x.name === "Temple" && x.node_type === "FunctionalUnitNodeGroup")?.id;
    const ser = new Set(g.nodes.filter((x) => ["USV145", "USV148", "USV131"].includes(x.name)).map((x) => x.id));
    g.edges = g.edges.filter((e) => !(e.edge_type === "is_in_functional_unit" && e.target === temple && ser.has(e.source)));
    fs.writeFileSync(DOC17, JSON.stringify(d));
  }
  const d = JSON.parse(fs.readFileSync(DOC17, "utf8"));
  const g = d.graphs[d.active_graph_id ?? Object.keys(d.graphs)[0]];
  const byName = (n) => g.nodes.find((x) => x.name === n && x.node_type === "FunctionalUnitNodeGroup")?.id;
  const ep = (n) => g.nodes.find((x) => x.node_type === "EpochNode" && x.name === n)?.id;
  const E = (source, target, edge_type) => g.edges.push({ id: `pt96-${g.edges.length}`, source, target, edge_type });
  // the crown: a valuation in force values TempluMare (as PT93)
  g.nodes.push({ id: "HV-PT96", node_type: "heritage_valuation", name: "HV.01", description: "check: a valuation in force", data: { valuation_kind: "institution" } });
  E("HV-PT96", byName("TempluMare"), "values");
  // a life over more epochs: Courtyard stops in Post antiquity (rhombus), Columnade lives to the XX century (to the top)
  E(byName("Courtyard"), ep("Post antiquity"), "survive_in_epoch");
  E(byName("Columnade"), ep("XX sec"), "survive_in_epoch");
  // a unit in two works: a member of Temple is also Courtyard's
  const temple = byName("Temple");
  const shared = g.edges.find((e) => e.edge_type === "is_in_functional_unit" && e.target === temple && /^US|^SU/.test(g.nodes.find((n) => n.id === e.source)?.node_type ?? ""))?.source;
  E(shared, byName("Courtyard"), "is_in_functional_unit");
  // a life proposed (no declared epoch): Lintel of the columnade
  const lintel = byName("Lintel of the columnade");
  g.edges = g.edges.filter((e) => !(e.source === lintel && e.edge_type === "has_first_epoch"));
  fs.writeFileSync(DOC96, JSON.stringify(d));
  process.env.PT96_SHARED = shared;
}
// MICRO-PT97 · v17 with the three series (USV145, USV148, USV131, serUSVn) in Temple, as E.D. will write them
const DOC97 = path.join(dir, "TempluMare_v17_pt97.em.json");
if (HAS17) {
  const d = JSON.parse(fs.readFileSync(DOC17, "utf8"));
  const g = d.graphs[d.active_graph_id ?? Object.keys(d.graphs)[0]];
  const temple = g.nodes.find((x) => x.name === "Temple" && x.node_type === "FunctionalUnitNodeGroup")?.id;
  for (const n of ["USV145", "USV148", "USV131"]) {
    const s = g.nodes.find((x) => x.name === n)?.id;
    g.edges.push({ id: `${s}__is_in_functional_unit__${temple}`, source: s, target: temple, edge_type: "is_in_functional_unit" });
  }
  fs.writeFileSync(DOC97, JSON.stringify(d));
}
// MICRO-PT98 · the arrow of changed_from: the Great Temple's chain as it is (EXAMPLES, only read: a copy),
// and the same chain drawn the other way round (every changed_from turned)
const TEMPLE = process.env.TEMPLE ?? path.resolve(ROOT, "../EXAMPLES_EM_AI_WORKFLOW/GreatTemple/Temple.em.json");
const HAS_TEMPLE = fs.existsSync(TEMPLE);
const DOC98 = path.join(dir, "Temple.em.json");
const DOC98R = path.join(dir, "Temple_reversed.em.json");
if (HAS_TEMPLE) {
  fs.copyFileSync(TEMPLE, DOC98);
  const d = JSON.parse(fs.readFileSync(DOC98, "utf8"));
  const g = d.graph ?? d.graphs[d.active_graph_id ?? Object.keys(d.graphs)[0]];
  for (const e of g.edges) if (e.edge_type === "changed_from") [e.source, e.target] = [e.target, e.source];
  fs.writeFileSync(DOC98R, JSON.stringify(d));
}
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
  ok(a.works.every((w) => typeof w.evidence === "string"), "bridge · /work-lives answers each work's evidence (s3Dgraphy functional_units.work_evidence, level 108)");
  if (HAS17) {
    const b = await (await fetch(`${B}/work-lives`, { method: "POST", body: JSON.stringify({ doc: JSON.parse(fs.readFileSync(DOC17, "utf8")) }) })).json();
    const ev = Object.fromEntries(b.works.map((w) => [w.name, w.evidence]));
    eq([ev.TempluMare, ev.Temple, ev["Columnade at the entrance"], ev.Courtyard], ["stratigraphic", "stratigraphic", "stratigraphic", "reconstructive"],
       "…v17: TempluMare, Temple, Columnade at the entrance stratigraphic (sub-works included), Courtyard reconstructive");
  }
}

// MICRO-PT98 · /validate answers chain_reversed (s3Dgraphy functional_units.changed_from_reversed, level 109)
{
  const val = async (file) => (await (await fetch(`${B}/validate`, { method: "POST", body: JSON.stringify({ doc: JSON.parse(fs.readFileSync(file, "utf8")) }) })).json());
  if (HAS_TEMPLE) {
    const a = await val(DOC98);
    ok(Array.isArray(a.chain_reversed) && a.chain_reversed.length === 0,
       "PT98 · Temple as it is: no changed_from drawn the other way (USM5000-A of the XX century changed from USD5000-B, from SF5000-C of the II century)");
    const r = await val(DOC98R);
    eq(r.chain_reversed.map((x) => x.edge_type).sort(), ["changed_from", "changed_from", "changed_from"],
       "PT98 · Temple with its three changed_from turned: three proposals to turn them back");
  }
  if (HAS17) {
    const v = await val(DOC17V);
    eq(v.chain_reversed, [], "PT98 · TempluMare_v17: no new warning (no changed_from drawn the other way)");
  }
}

console.log("3 · the page (lab) on a copy of TempluMare_v15");
const CHR = process.env.CHR ?? `${process.env.HOME}/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell`;
const browser = await pw.chromium.launch({ executablePath: fs.existsSync(CHR) ? CHR : undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
async function open({ embargo = true, width = 1680, file = DOC } = {}) {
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
  const doc = JSON.parse(fs.readFileSync(file, "utf8"));
  await page.evaluate(([d, p]) => window.__EM_DRAG__.openAt(d, p), [doc, file]);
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
  // MICRO-PT143 · the facets IN the head's first row (the bar), the facet's
  // view and options in the second row, in the flow under it: nothing covered
  await tab(page, "canvas");
  await page.waitForSelector("[data-facet-row]", { timeout: 30000 });
  const cover = await H(page, () => {
    const facets = document.querySelector("[data-facet-row]");
    const area = facets.closest(".tile-area");
    const barEl = area.querySelector(":scope > .tile-bar");
    const rowEl = area.querySelector(":scope > .facet-row-host.win-opts");
    const r = rowEl.getBoundingClientRect();
    const bar = barEl.getBoundingClientRect();
    const hit = [...area.querySelectorAll(":scope > .tile-bar button, :scope > .facet-row-host button")].filter((b) => b.offsetParent).map((b) => {
      const q = b.getBoundingClientRect();
      const top = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2);
      return !top || b.contains(top) || top.closest(".tile-bar, .facet-row-host") === b.closest(".tile-bar, .facet-row-host");
    });
    return { inBar: barEl.contains(facets), overlap: r.top < bar.bottom - 1 && r.bottom > bar.top + 1, allReachable: hit.every(Boolean), inFlow: getComputedStyle(rowEl).position !== "absolute" };
  });
  eq(cover, { inBar: true, overlap: false, allReachable: true, inFlow: true }, "F1 · «Guarda come» in the head's first row, the options in the second, in the flow: it covers no command");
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
  // MICRO-PT93 · the works' frames on the crowned copy (Matrix facet): open, closed by a real click, crowned
  {
    const c = await open({ file: CROWNED });
    const P = (fn, arg) => c.page.evaluate(fn, arg);
    await tab(c.page, "canvas");
    await c.page.waitForTimeout(2000);
    await P(() => window.__EM_PT86__.pickFacet("matrix"));
    await c.page.waitForFunction(() => (window.__EM_PT93__?.frames()?.frames.length ?? 0) > 3, null, { timeout: 90000 });
    let f = await P(() => window.__EM_PT93__.frames());
    const tm = f.frames.find((x) => x.crowned);
    ok(f.on && tm?.name === "TempluMare" && tm.depth === 0 && tm.count > 20, `F4 · Matrix: the works' frames; TempluMare crowned (gold), ${tm?.count} members`);
    ok(f.frames.some((x) => x.depth === 1) && f.frames.some((x) => x.from === "proposed" || x.from === "declared"), "…sub-works inside; the life declared or proposed from /work-lives");
    ok(await P(() => { const r = document.querySelector(".pt93-frame-tools"); return !!r && r.offsetParent && getComputedStyle(r).position !== "absolute" && !!r.querySelector('[data-pt93-frames="close-all"]'); }),
       "…the row «Cornici dei work · Apri tutti · Chiudi tutti» in the head's flow");
    const drawn0 = f.drawn;
    const sub = f.frames.find((x) => x.depth === 1 && !x.hidden);
    await c.page.mouse.click(sub.toggle.x, sub.toggle.y);
    // MICRO-PT96 · closed, a work is a node of em-core's compact layout (computed, then drawn)
    await c.page.waitForFunction((w) => window.__EM_PT96__.scene()?.works.some((x) => x.work === w), sub.work, { timeout: 60000 });
    f = await P(() => window.__EM_PT93__.frames());
    ok(f.closed.includes(sub.work) && f.drawn < drawn0, `…a real click on the plate's «▾» closes the sub-work: one node, ${drawn0 - f.drawn} boxes fewer`);
    const par = f.frames.find((x) => x.work === tm.work && x.lane === tm.lane);
    await c.page.mouse.click(par.toggle.x, par.toggle.y);
    await c.page.waitForFunction((w) => window.__EM_PT96__.scene()?.works.some((x) => x.work === w), tm.work, { timeout: 60000 });
    f = await P(() => window.__EM_PT93__.frames());
    const pc = await P(() => window.__EM_PT96__.plan());
    ok(f.closed.includes(tm.work) && !f.frames.some((x) => x.work === tm.work) && pc.length === 1 && pc[0].crowned && pc[0].units > 20,
       `…the crowned frame closed: one node (♛ TempluMare, ${pc[0]?.units} units), the inner frames gone`);
    await P(() => document.querySelector('[data-pt93-frames="open-all"]').click());
    await c.page.waitForTimeout(500);
    await P(() => document.querySelector('[data-pt93-frames="open-all"]').click());
    await c.page.waitForTimeout(500);
    f = await P(() => window.__EM_PT93__.frames());
    const nOpen = f.closed.length;
    await P(() => document.querySelector('[data-pt93-frames="close-all"]').click());
    await c.page.waitForTimeout(500);
    f = await P(() => window.__EM_PT93__.frames());
    eq([nOpen, f.closed.length > 0 && !f.closed.includes(tm.work)], [0, true], "…«Apri tutti» / «Chiudi tutti» (one level a time, from the sub-works: MICRO-PT96)");
    await P(() => window.__EM_PT96__.setClosed([]));
    // P · the Proposals: a tab of the Inspector from Modifica ▸ Proposte (its command) and from F3
    await P(() => document.getElementById("btn-rv-show-proposals")?.click());
    await c.page.waitForTimeout(1500);
    let ip = await P(() => window.__EM_PT93__.inspectorPanels());
    ok(ip.some((x) => x.panel === "proposals"), "P · Modifica ▸ Proposte ▸ «Mostra le proposte»: the Inspector on its tab «Proposte»");
    ok(await P(() => !!document.querySelector('[data-panel-tab="proposals"]') && !document.querySelector("[data-review-tab]")), "…a tab of the Inspector; the Review has no tab of its own");
    await P(() => document.querySelector('[data-panel-tab="inspector"]')?.click());
    await c.page.waitForTimeout(400);
    await c.page.keyboard.press("F3");
    await c.page.waitForSelector(".cmd-search-q", { timeout: 10000 });
    await c.page.fill(".cmd-search-q", "mostra le proposte");
    await c.page.waitForTimeout(400);
    await c.page.keyboard.press("Enter");
    await c.page.waitForTimeout(1500);
    ip = await P(() => window.__EM_PT93__.inspectorPanels());
    ok(ip.some((x) => x.panel === "proposals"), "…and from F3 «mostra le proposte»");
    // P · the «+»: the Palimpsest desk only
    await P(() => document.querySelector(".ws-tab.ws-add")?.click());
    await c.page.waitForTimeout(500);
    const plus = await P(() => [...document.querySelectorAll("[data-ws-add-menu] [data-ws-add]")].map((x) => x.dataset.wsAdd));
    ok(plus.includes("functional-desk") && !plus.some((x) => /^functional-[ab]$/.test(x)), `P · the «+»: the desk, not A nor B (${plus.join(", ")})`);
    await c.page.keyboard.press("Escape");
    eq(c.errors, [], "no page error (frames, Proposals)");
    await c.ctx.close();
  }
  // MICRO-PT96 · the closed work becomes a node, on the v17 copy
  if (HAS17) {
    const c = await open({ file: DOC17 });
    const P = (fn, arg) => c.page.evaluate(fn, arg);
    await tab(c.page, "canvas");
    await c.page.waitForTimeout(2000);
    await P(() => window.__EM_PT86__.pickFacet("matrix"));
    await c.page.waitForFunction(() => (window.__EM_PT93__?.frames()?.frames.length ?? 0) > 3, null, { timeout: 90000 });
    await c.page.waitForTimeout(1500);
    const works = await P(() => Object.fromEntries(window.__EM_PT93__.frames().frames.map((x) => [x.name, x.work])));
    const lane = (sc) => sc.lanes.find((l) => l.id.startsWith("c36f2263"))?.height;
    const s0 = await P(() => window.__EM_PT96__.scene());
    const g0 = await P(() => window.__EM_DRAG__.graphJson());
    const hash = () => fs.readFileSync(DOC17, "utf8").length + ":" + fs.statSync(DOC17).mtimeMs;
    const h0 = hash();
    const close = async (ids) => {
      const t0 = Date.now();
      await P((ids) => window.__EM_PT96__.setClosed(ids), ids);
      await c.page.waitForFunction((n) => { const s = window.__EM_PT96__.scene(); return n ? s?.compact && s.works.length === n : !s?.compact; }, ids.length, { timeout: 60000, polling: 50 });
      return Date.now() - t0;
    };
    const ms = await close([works.TempluMare]);
    const tm = (await P(() => window.__EM_PT96__.plan()))[0];
    const s1 = await P(() => window.__EM_PT96__.scene());
    eq([tm.units, tm.parts, tm.relations, tm.external, tm.lines, s1.strat, tm.between.map((b) => b.name).sort()],
       [54, 24, 18, 11, 14, 38, ["USV131", "USV145", "USV148"]],
       "N · v17: TempluMare closed: 54 units and 24 parts in the node, 18 relations to 11 units outside, 14 lines, 38 units stay; USV131, USV145, USV148 in between");
    ok(s1.works.length === 1 && s1.works[0].lane?.startsWith("c36f2263"), "…one node, in its lane (II A.D.)");
    ok(lane(s1) < lane(s0) * 0.7, `…the lane closes up: II A.D. ${Math.round(lane(s0))} → ${Math.round(lane(s1))}`);
    console.log(`  · TempluMare closed in ${ms} ms (em-core ${Math.round(await P(() => window.__EM_PT96__.layoutMs()))} ms)`);
    // a line clicked: the Inspector lists the real relations; the in-between asks
    const many = s1.lines.find((l) => l.n > 1) ?? s1.lines[0];
    await P((k) => window.__EM_PT96__.selectLine(k), many.id.replace(/^pt96:/, ""));
    await c.page.waitForTimeout(600);
    eq(await P(() => document.querySelectorAll(".pt96-line .pt96-rel[data-pt96-rel]").length), many.n, "A · a line clicked: the Inspector lists its real relations, each with its member");
    const usv = await P(() => window.__EM_DRAG__.allNodes().find((n) => n.name === "USV131")?.id);
    await P((id) => window.__EM_DRAG__.select(id), usv);
    await c.page.waitForTimeout(600);
    ok(await P(() => !!document.querySelector(".pt96-between[data-pt96-between]") && (!!document.querySelector("[data-pt96-add]") || !!document.querySelector("[data-pt96-refused]"))),
       "I · a unit in between: the Inspector asks whether it belongs to the work (or says the datamodel does not admit its type)");
    // MICRO-PT97 (E.D., 22 Dec 2026) · USV131 is a series of USV/n (serUSVn): since connections 1.6.79 the
    // datamodel admits it as a member — «Aggiungi a TempluMare», not «non ammesso»
    eq(await P(() => [!!document.querySelector("[data-pt96-add]"), document.querySelector("[data-pt96-refused]")?.dataset.pt96Refused ?? null]),
       [true, null], "PT97 · the series in between (serUSVn) may enter the work: the Inspector offers «Aggiungi»");
    // reopened by a real click on «▸»
    const tg = (await P(() => window.__EM_PT96__.scene())).works[0];
    await P(([x, y, w, h]) => window.__EM_DRAG__.frameWorld(x - 200, y - 120, w + 400, h + 240, 20), [tg.box.x, tg.box.y, tg.box.w, tg.box.h]);
    await c.page.waitForTimeout(800);
    const tp = (await P(() => window.__EM_PT96__.scene())).works[0].page.toggle;
    const t1 = Date.now();
    await c.page.mouse.click(tp.x, tp.y);
    await c.page.waitForFunction(() => !window.__EM_PT96__.scene()?.compact, null, { timeout: 30000, polling: 50 });
    console.log(`  · reopened in ${Date.now() - t1} ms`);
    const s2 = await P(() => window.__EM_PT96__.scene());
    const moved = Object.keys(s0.positions).filter((k) => JSON.stringify(s0.positions[k]) !== JSON.stringify(s2.positions[k]));
    eq([moved.length, JSON.stringify(s2.lanes) === JSON.stringify(s0.lanes)], [0, true], "R · a real click on «▸» reopens it: every unit where it was, the lanes as they were");
    eq([await P(() => window.__EM_DRAG__.graphJson()) === g0, await P(() => window.__EM_DRAG__.dirty()), hash() === h0], [true, false, true], "…the compact layout never written: the graph, the dirty flag, the file as they were");
    // Temple closed inside an open TempluMare
    await close([works.Temple]);
    const te = (await P(() => window.__EM_PT96__.plan()))[0];
    eq([te.units, te.parts, te.relations, te.lines], [19, 14, 10, 9], "N · Temple closed inside an open TempluMare: 19 units, 14 parts, 10 relations, 9 lines");
    // per study, on this computer
    const mem = await P(() => [window.__EM_PT96__.studyKey(), JSON.parse(localStorage.getItem("emstudio.closedWorks") ?? "{}")]);
    eq(mem[1][mem[0]], [works.Temple], "R · what is closed is remembered on this computer, per study");
    // decision 10 · an arrow released on a closed work: which unit? (search, «Apri … e scegli lì»)
    await P(([f, w]) => window.__EM_PT96__.connectTo(f, w), [usv, works.Temple]);
    await c.page.waitForSelector('[data-app-dialog="pt96-choose"] [data-pt96-choice]', { timeout: 10000 });
    const rows = await P(() => document.querySelectorAll('[data-app-dialog="pt96-choose"] [data-pt96-choice]').length);
    await c.page.fill('[data-app-dialog="pt96-choose"] [data-pt96-search]', "zzzz-nothing");
    const none = await P(() => document.querySelectorAll('[data-app-dialog="pt96-choose"] [data-pt96-choice]').length);
    await P(() => document.querySelector('[data-app-dialog="pt96-choose"] [data-dialog-choice="open"]')?.click());
    await c.page.waitForFunction(() => !window.__EM_PT96__.scene()?.compact, null, { timeout: 30000 });
    eq([rows, none, await P(() => window.__EM_PT96__.closed())], [19, 0, []], "W · an arrow on a closed work: «quale unità?» with its 19 units and a search; «Apri Temple e scegli lì» opens it");
    eq(await P(() => window.__EM_DRAG__.graphJson()) === g0, true, "…no arrow written on the work itself");
    // no duplicates: the same name and members find the work that exists
    const tmMembers = await P((w) => JSON.parse(window.__EM_DRAG__.graphJson()).edges.filter((e) => e.edge_type === "is_in_functional_unit" && e.target === w).map((e) => e.source), works.Temple);
    eq(await P(([m]) => window.__EM_PT96__.sameWork(" temple ", m), [tmMembers]), works.Temple, "D · a work with the same name and members is found (and selected), not made twice");
    // «Chiudi tutti» one level a time
    await P(() => document.querySelector('[data-pt93-frames="close-all"]')?.click());
    await c.page.waitForTimeout(1500);
    const lv1 = await P(() => window.__EM_PT96__.closed());
    await P(() => document.querySelector('[data-pt93-frames="close-all"]')?.click());
    await c.page.waitForTimeout(1500);
    const lv2 = await P(() => window.__EM_PT96__.closed());
    await P(() => document.querySelector('[data-pt93-frames="open-all"]')?.click());
    await c.page.waitForTimeout(1500);
    const lv3 = await P(() => window.__EM_PT96__.closed());
    eq([lv1.length, lv1.includes(works.TempluMare), lv2.length, lv3.length, lv3.includes(works.TempluMare)], [6, false, 7, 6, false],
       "C · «Chiudi tutti» from the six rooms, then TempluMare; «Apri tutti» back one level");
    await P(() => window.__EM_PT96__.setClosed([]));
    eq(c.errors, [], "no page error (closed works on v17)");
    await c.ctx.close();
    // the doc built here: a unit in two works, lives over more epochs, a proposed life, the crown
    const d = await open({ file: DOC96 });
    const Q = (fn, arg) => d.page.evaluate(fn, arg);
    await tab(d.page, "canvas");
    await d.page.waitForTimeout(2000);
    await Q(() => window.__EM_PT86__.pickFacet("matrix"));
    await d.page.waitForFunction(() => (window.__EM_PT93__?.frames()?.frames.length ?? 0) > 3, null, { timeout: 90000 });
    await d.page.waitForTimeout(1500);
    const w96 = await Q(() => Object.fromEntries(window.__EM_PT93__.frames().frames.map((x) => [x.name, x.work])));
    await Q((ids) => window.__EM_PT96__.setClosed(ids), [w96.Courtyard, w96.Columnade]);
    await d.page.waitForFunction(() => window.__EM_PT96__.scene()?.works.length === 2, null, { timeout: 60000 });
    const sc = await Q(() => window.__EM_PT96__.scene());
    const life = Object.fromEntries(sc.works.map((w) => [w.work, w.life]));
    eq([life[w96.Courtyard]?.rhombus, life[w96.Columnade]?.rhombus, life[w96.Columnade]?.top < life[w96.Courtyard]?.top],
       [true, false, true], "L · v17 + lives: Courtyard stops in Post antiquity (a rhombus), Columnade lives to the XX century (the line to the top)");
    ok(sc.works.every((w) => w.lane?.startsWith("c36f2263")), "…each node in its birth epoch; no BR written");
    const sh = process.env.PT96_SHARED;
    const pl = await Q(() => window.__EM_PT96__.plan());
    ok(sh in sc.positions && pl.find((x) => x.work === w96.Courtyard).units > 0, "S · a unit in Temple and Courtyard: Courtyard closed takes only its own instance, Temple's stays drawn");
    await Q((ids) => window.__EM_PT96__.setClosed(ids), [w96.TempluMare]);
    await d.page.waitForFunction((w) => window.__EM_PT96__.scene()?.works[0]?.work === w, w96.TempluMare, { timeout: 60000 });
    const crown = (await Q(() => window.__EM_PT96__.plan()))[0];
    eq([crown.crowned, crown.evidence, crown.from], [true, "stratigraphic", "declared"], "B · the crowned TempluMare closed: gold outer line and ♛ on its plate, stratigraphic, declared");
    await Q((ids) => window.__EM_PT96__.setClosed(ids), [w96["Lintel of the columnade"]]);
    await d.page.waitForFunction((w) => window.__EM_PT96__.scene()?.works[0]?.work === w, w96["Lintel of the columnade"], { timeout: 60000 });
    const li = (await Q(() => window.__EM_PT96__.plan()))[0];
    eq([li.from, li.evidence], ["proposed", "reconstructive"], "B · Lintel without its declared epoch: a proposed life (dashed), USV/s colour");
    await Q(() => window.__EM_PT96__.setClosed([]));
    eq(d.errors, [], "no page error (the doc built here)");
    await d.ctx.close();
    // MICRO-PT97 · the series enter the works: v17 with USV145, USV148, USV131 in Temple
    const e = await open({ file: DOC97 });
    const E = (fn, arg) => e.page.evaluate(fn, arg);
    await tab(e.page, "canvas");
    await e.page.waitForTimeout(2000);
    await E(() => window.__EM_PT86__.pickFacet("matrix"));
    await e.page.waitForFunction(() => (window.__EM_PT93__?.frames()?.frames.length ?? 0) > 3, null, { timeout: 90000 });
    await e.page.waitForTimeout(1500);
    const w97 = await E(() => Object.fromEntries(window.__EM_PT93__.frames().frames.map((x) => [x.name, x.work])));
    eq(await E((t) => JSON.parse(window.__EM_DRAG__.graphJson()).edges.filter((x) => x.target === t && x.edge_type === "generic_connection").length, w97.Temple), 0,
       "PT97 · the three series → Temple read as is_in_functional_unit, none generic");
    const closeE = async (ids) => {
      await E((ids) => window.__EM_PT96__.setClosed(ids), ids);
      await e.page.waitForFunction((n) => window.__EM_PT96__.scene()?.compact && window.__EM_PT96__.scene().works.length === n, ids.length, { timeout: 60000, polling: 50 });
      return (await E(() => window.__EM_PT96__.plan()))[0];
    };
    const tm97 = await closeE([w97.TempluMare]);
    eq([tm97.units, tm97.between.map((b) => b.name)], [57, []], "PT97 · TempluMare closed: 57 units, nothing left in between");
    await E(() => window.__EM_PT96__.setClosed([]));
    await e.page.waitForFunction(() => !window.__EM_PT96__.scene()?.compact, null, { timeout: 30000 });
    const te97 = await closeE([w97.Temple]);
    eq([te97.units, te97.between.map((b) => b.name)], [22, ["USV118"]], "PT97 · Temple closed: 22 units, USV118 alone in between");
    await E(() => window.__EM_PT96__.setClosed([]));
    // the jar (the Matrix's drag calls it): a series is not refused
    const ser = await E(() => window.__EM_DRAG__.allNodes().filter((n) => n.name === "USV145").map((n) => n.id));
    await E(([m, w]) => window.__EM_DRAG__.jarAdd(m, w), [ser, w97.Courtyard]);
    await e.page.waitForTimeout(600);
    eq(await E(() => { const j = window.__EM_DRAG__.jar().last; return [j?.added.length, j?.refused.length]; }), [1, 0],
       "PT97 · the jar puts a series in a work (not refused by type)");
    eq(e.errors, [], "no page error (PT97)");
    await e.ctx.close();
  }
  // MICRO-PT98 · the proposal among the warnings, and its gesture (one undo step); the community too
  if (HAS_TEMPLE) {
    const f = await open({ file: DOC98R, embargo: false });
    const F = (fn, arg) => f.page.evaluate(fn, arg);
    await f.page.waitForFunction(() => window.__EM_DRAG__.issues().filter((i) => i.rule === "chain").length === 3, null, { timeout: 90000 });
    const rows = await F(() => window.__EM_DRAG__.issues().filter((i) => i.rule === "chain"));
    ok(rows.every((i) => i.sev === "warn" && /Girare la freccia\? Decidi tu\./.test(i.txt) && i.fix?.label === "Gira la freccia"),
       "PT98 · three warnings «… Girare la freccia? Decidi tu.», each with «Gira la freccia»");
    const cf = () => F(() => JSON.parse(window.__EM_DRAG__.graphJson()).edges.filter((x) => x.edge_type === "changed_from")
      .map((x) => [window.__EM_DRAG__.nodeName(x.source), window.__EM_DRAG__.nodeName(x.target)]).sort());
    const before = await cf();
    ok(before.some(([s, t]) => s === "SF5000-C" && t === "USD5000-B"), "PT98 · as drawn: SF5000-C (II A.D.) changed from USD5000-B (Post antiquity)");
    const sf = await F(() => JSON.parse(window.__EM_DRAG__.graphJson()).nodes.find((n) => n.name === "SF5000-C")?.id);
    ok(await F((id) => window.__EM_DRAG__.runIssueFix(id, "Girare la freccia"), sf), "PT98 · the gesture pressed on SF5000-C's row");
    await f.page.waitForFunction(() => window.__EM_DRAG__.issues().filter((i) => i.rule === "chain").length === 2, null, { timeout: 60000 });
    const after = await cf();
    ok(after.some(([s, t]) => s === "USD5000-B" && t === "SF5000-C") && !after.some(([s, t]) => s === "SF5000-C" && t === "USD5000-B"),
       "PT98 · …the arrow turned: USD5000-B changed from SF5000-C; two proposals left");
    await F(() => window.__EM_DRAG__.undo());
    await f.page.waitForFunction(() => window.__EM_DRAG__.issues().filter((i) => i.rule === "chain").length === 3, null, { timeout: 60000 });
    eq(await cf(), before, "PT98 · «Annulla» puts the arrow back (one undo step)");
    eq(f.errors, [], "no page error (PT98)");
    await f.ctx.close();
    const ok98 = await open({ file: DOC98, embargo: false });
    await ok98.page.waitForTimeout(5000);
    eq(await ok98.page.evaluate(() => window.__EM_DRAG__.issues().filter((i) => i.rule === "chain").length), 0,
       "PT98 · Temple as it is: no proposal among the warnings");
    await ok98.ctx.close();
  }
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
