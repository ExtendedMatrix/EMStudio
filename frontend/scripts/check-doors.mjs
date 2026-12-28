// MICRO-PT86 (E.D., 20 Dec 2026) · THE DOORS, «WHAT DO YOU HAVE ALREADY?»,
// THE ROW OF THE FACETS, INSPECT, THE STUDY AS THE FRAME.
//
//   node scripts/check-doors.mjs
//
//  1. the shared vocabulary (src/em-path.ts): the seven doors and the
//     materials with the site's ids, in the site's order; the first gesture
//     from door + materials; the path file (the fixture
//     testdata/reconstruct.empath.json opens «I reconstruct» with 3d-survey and
//     drawings); the study's inventory in header.em_path and its evidence;
//  2. the facets (src/facet-row.ts): the fullness of Matrix, Graph, HDT on a
//     Derynia-like graph (HDT full, Matrix empty, the line «part of the HC3»);
//     the community has NO lab facet, the lab with its switch has Work and
//     Landscape;
//  3. the screens' DOM (doors-screen.ts, inspect.ts, study-frame.ts) and the
//     HP23 confirmation read back by the HDT-O chain (hdto.ts aboutByEdge);
//  4. the wiring: the menus, the hooks, the words EN + IT, the lab's words only
//     in the LAB_TEXTS blocks, the header key declared by the em.json schema;
//  5. MICRO-PT88: the Work facet (the Graph filtered on the works, the
//     crown from the bridge), the study's research question, the path file's
//     schema (s3Dgraphy's), «Other communities» without partners, Inspect's guide;
//  6. MICRO-PT106 (E.D., 23 Dec 2026): the works under embargo again — Work only
//     in the lab with `functional-matrix`, nothing of the works offered in the
//     community (facets, «crown a work», the frames, /crowns and /work-lives,
//     the membership edge), a work of a file read under a neutral name, the
//     type of end «transformed» behind `end-transformed`.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as esbuild from "esbuild";
import { parseHTML } from "linkedom";
import { part } from "./esito.mjs";

const { window, document } = parseHTML("<html><body></body></html>");
globalThis.window = window;
globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement;
globalThis.Option = class { constructor(text = "", value = text) { const o = document.createElement("option"); o.textContent = text; o.value = value; return o; } };
const LS = new Map();
globalThis.localStorage = { getItem: (k) => (LS.has(k) ? LS.get(k) : null), setItem: (k, v) => LS.set(k, String(v)), removeItem: (k) => LS.delete(k) };

const ROOT = path.resolve(new URL("../..", import.meta.url).pathname);
const FE = path.join(ROOT, "frontend");
const SRC = path.join(FE, "src/");
// `nonce`: the same bundle imported again as a NEW module (the switch read anew)
const load = async (entry, lab = false, nonce = "") => {
  const b = await esbuild.build({ entryPoints: [`${SRC}${entry}`], bundle: true, format: "esm", write: false,
    define: { __EM_LAB__: lab ? "true" : "false" }, loader: { ".svg": "text", ".png": "dataurl", ".woff2": "dataurl" } });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text + (nonce ? `\n// ${nonce}\n` : "")).toString("base64"));
};
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; console.log(`  ✓ ${what}`); };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; console.log(`  ✓ ${what}`); };
const t = (k, v) => (v && Object.keys(v).length ? `${k}${JSON.stringify(v)}` : k);

const P = await load("em-path.ts");

// ── 1 · the vocabulary ───────────────────────────────────────────────────────
console.log("\n1 · the doors, the materials, the path file, the inventory");
eq(P.DOORS.map((d) => d.id), ["document-excavation", "reconstruct", "work-with-sources", "start-from-hdt", "bring-in-data", "publish-and-tell", "inspect"],
   "the seven doors, with the site's ids, in the screen's order");
eq(P.MATERIALS.map((m) => m.id), ["written-sources", "drawings", "photos", "3d-survey", "tabular", "remote-sensing", "gis", "existing-em-graph", "cad", "hdt"],
   "the materials: «Find your path»'s ids in its order, + hdt");
eq(P.PROFILE_MATERIALS.map((m) => [m.id, m.profile]), [["geophysics-data", "geofisica"], ["surface-degradation", "conservazione"], ["imaging-data", "conservazione"]],   // ALLOW-IT: profile ids
   "the three materials of a community, each with the profile it needs");
{
  const g = P.firstGesture("reconstruct", ["drawings", "3d-survey"]);
  eq([g.now, g.material, g.next?.material, g.thenKey], ["bring-in", "3d-survey", "drawings", "doors.then.reconstruct"],
     "«I reconstruct» with 3D survey + drawings: first the survey, then the drawings as references, then the Matrix with the first USV");
  eq(P.firstGesture("reconstruct", []).now, "open-space", "…with nothing: the door's own gesture (open the 3D space)");
  eq(P.firstGesture("document-excavation", ["geophysics-data"]).now, "first-unit", "a profile material without its profile does not count");
  eq(P.firstGesture("document-excavation", ["geophysics-data"], new Set(["geofisica"])).material, "geophysics-data", "…with the profile installed it does");   // ALLOW-IT: profile id
  eq(P.firstGesture("bring-in-data", ["tabular"]).now, "mapper", "«I bring in data» with a table: the mapper");
  eq(P.firstGesture("start-from-hdt", ["hdt"]).nowKey, "have.gesture.hdt", "«I start from an HDT»: take the HDT as the handle");
}
{
  const fx = JSON.parse(fs.readFileSync(path.join(FE, "testdata/reconstruct.empath.json"), "utf8"));
  const r = P.parseEmPath(fx);
  ok(r.ok && r.path.door === "reconstruct", "the fixture testdata/reconstruct.empath.json opens «I reconstruct»");
  eq(r.path.have, ["drawings", "3d-survey"], "…with 3d-survey and drawings ticked");
  eq(r.path.from, "extendedmatrix.org/find-your-path", "…and says where it comes from");
  eq(P.parseEmPath({ ...fx, have: ["3d-survey", "lidar-x"] }).dropped, ["lidar-x"], "an unknown material is dropped and said");
  eq([P.parseEmPath({ kind: "x" }).why, P.parseEmPath({ ...fx, version: 2 }).why, P.parseEmPath({ ...fx, door: "dig" }).why],
     ["kind", "newer", "door"], "a file that is not a path is refused with why (kind, a newer version, an unknown door)");
  eq(JSON.parse(P.emPathJson("reconstruct", ["3d-survey", "drawings"])), fx, "the file written is the site's (materials in the vocabulary's order)");
  ok(P.isEmPathName("Mio.EMPATH.json") && !P.isEmPathName("x.em.json"), "a path file is known by its extension .empath.json");
}
{
  const p = P.newStudyPath("reconstruct", ["drawings", "3d-survey"], undefined, "2026-12-20");
  const header = { format: "em.json", [P.HEADER_KEY]: P.studyPathValue(p) };
  eq(P.HEADER_KEY, "em_path", "the header key");
  eq(P.readStudyPath(JSON.parse(JSON.stringify(header))), { door: "reconstruct", have: [{ id: "drawings", state: "pending" }, { id: "3d-survey", state: "pending" }],
     facets: ["matrix", "graph", "landscape"], at: "2026-12-20" }, "the study's path round-trips through the header (every material «to bring»)");
  const q = P.withMaterial(P.withMaterial(p, "photos"), "drawings", "in");
  eq(q.have.map((h) => `${h.id}:${h.state}`), ["drawings:in", "photos:pending", "3d-survey:pending"], "«+ add a material» and a state by hand, in the vocabulary's order");
  const doc = { graph: { nodes: [{ id: "m", node_type: "representation_model" }, { id: "d", node_type: "document", data: { url: "foto/a.JPG" } }] } };
  const ev = P.materialEvidence(doc);
  ok(ev.has("3d-survey") && ev.has("photos") && ev.has("written-sources") && !ev.has("drawings"), "the evidence: a model → 3D survey, a picture → photos, a document → sources; drawings only by hand");
  eq(P.inventoryOf(p, ev).map((h) => `${h.id}:${h.state}`), ["drawings:pending", "3d-survey:in"], "the inventory as shown: «brought in» when the graph shows it");
  eq(P.readStudyPath({}), null, "no em_path: a study born before the doors");
}

// ── 2 · the facets ───────────────────────────────────────────────────────────
console.log("\n2 · the facets: fullness, the empty line, the embargo");
const F = await load("facet-row.ts");
const derynia = { graph: { nodes: [
  { id: "hc3", node_type: "hdto:HC3_Tangible_Heritage_Entity", name: "Icon" },
  { id: "hc2", node_type: "hdt", name: "Twin" },
  { id: "e", node_type: "EpochNode", name: "XVI" },
], edges: [{ source: "hc3", target: "hc2", edge_type: "has_digital_twin" }] } };
{
  const f = Object.fromEntries(F.facetFills(derynia).map((x) => [x.id, x]));
  eq(Object.keys(f), ["matrix", "graph", "hdt", "dtc"], "the community's row: Matrix, Graph, HDT, DTC (MICRO-PT143; Work under embargo again since MICRO-PT106; no lab facet)");
  eq([f.hdt.fill, f.hdt.word], [1, "facet.word.complete"], "Derynia: the HDT full (HC3 + its twin, linked)");
  eq([f.matrix.fill, f.matrix.empty, f.matrix.missing, f.matrix.missingVars?.hc, f.matrix.gesture], [0, true, "facet.miss.matrixOnHdt", "HC3", "first-unit"],
     "…the Matrix empty, and its line: a first unit as part of the HC3, and an epoch");
  eq([f.graph.word, f.graph.vars.n], ["facet.word.nodes", 3], "the Graph: the number of nodes");
  const strat = { graph: { nodes: [{ id: "a", node_type: "US" }, { id: "b", node_type: "US" }, { id: "e", node_type: "EpochNode" }],
    edges: [{ source: "a", target: "b", edge_type: "is_after" }, { source: "a", target: "e", edge_type: "has_first_epoch" }] } };
  const m = F.facetFills(strat)[0];
  eq([m.fill, m.word, m.vars.n, m.missing], [0.75, "facet.word.units", 2, "facet.miss.matrixEpochs"], "a Matrix half dated, wholly chained: 0.75, «2 units», one unit in no epoch");
  eq(F.facetFills(strat)[2].missing, "facet.miss.hdt", "no HC1, no HC2: the HDT says the chain is missing");
  const row = document.createElement("div");
  let picked = null;
  F.renderFacetRow(row, F.facetFills(derynia), "hdt", { t, pick: (id) => { picked = id; }, gesture: () => {} });
  eq([...row.querySelectorAll("[data-facet]")].map((b) => `${b.dataset.facet}:${b.dataset.fill}:${b.getAttribute("aria-pressed")}`),
     ["matrix:0.00:false", "graph:1.00:false", "hdt:1.00:true", "dtc:0.00:false"], "the row: a chip per facet, its bar, the one in front pressed");
  row.querySelector('[data-facet="matrix"]').dispatchEvent(new window.Event("click"));
  eq(picked, "matrix", "a click picks the facet");
  const box = document.createElement("div");
  let gest = null;
  F.renderFacetEmpty(box, f.matrix, { t, pick: () => {}, gesture: (g) => { gest = g; } });
  ok(box.dataset.facetEmpty === "matrix" && box.textContent.includes("facet.miss.matrixOnHdt"), "the empty Matrix opens with its one line");
  box.querySelector("[data-facet-gesture]").dispatchEvent(new window.Event("click"));
  eq(gest, "first-unit", "…and its gesture: the first unit");
}
{
  globalThis.__EM_EMBARGO__ = true;
  const FL = await load("facet-row.ts", true);
  eq(FL.facetsHere().map((f) => f.id), ["matrix", "graph", "hdt", "dtc", "work", "landscape"], "the lab with the embargo on: Work and Landscape too (after the DTC, MICRO-PT143)");
  const wl = Object.fromEntries(FL.facetFills(derynia).map((x) => [x.id, x]));
  eq([wl.work.fill, wl.work.empty, wl.work.missing, wl.work.gesture], [0, true, "facet.miss.work", "first-unit"], "…Derynia has no work: Work empty, with its line (lab)");
  delete globalThis.__EM_EMBARGO__;
  const FL0 = await load("facet-row.ts", true, "switch-off");
  eq(FL0.facetsHere().map((f) => f.id), ["matrix", "graph", "hdt", "dtc"], "MICRO-PT106 · the lab without its switch: no Work (functional-matrix off), no Landscape");
  const src = fs.readFileSync(`${SRC}facet-row.ts`, "utf8");
  ok(/const LAB_FACETS: readonly FacetDef\[\] = LAB \? \[/.test(src) && /\] : \[\];/.test(src), "the lab's facets are written inside `LAB ? [ … ] : []` (folded out of the community)");
  // the fold itself is rollup's, on the real build: check-embargo on dist/ (facet.work, facet.landscape absent)

}

// ── 3 · the screens ──────────────────────────────────────────────────────────
console.log("\n3 · the screens: the doors, «what do you have?», Inspect, the frame, the HP23");
{
  const D = await load("doors-screen.ts");
  const root = document.createElement("div");
  const seen = [];
  D.renderDoors(root, { t, recents: [{ name: "TempluMare v15", door: "reconstruct", when: "ieri", reopenable: true, open: () => seen.push("recent") }],
    profiles: [{ id: "geofisica", name: "Geofisica" }], openLast: false,   // ALLOW-IT: a profile's id and name, data
    door: (id) => seen.push(id), profile: (p) => seen.push(`p:${p.id}`), moreProfiles: () => seen.push("more"), openPath: () => seen.push("path"),
    training: (d, p) => seen.push(`tr:${d}:${p}`), setOpenLast: (on) => seen.push(`last:${on}`), close: () => seen.push("close") });
  eq([...root.querySelectorAll("[data-door]")].map((b) => b.dataset.door).length, 7, "seven doors on the screen");
  root.querySelector('[data-door="reconstruct"]').dispatchEvent(new window.Event("click"));
  root.querySelector("[data-doors-recent]").dispatchEvent(new window.Event("click"));
  root.querySelector("[data-doors-profile]").dispatchEvent(new window.Event("click"));
  root.querySelector("[data-doors-more]").dispatchEvent(new window.Event("click"));
  root.querySelector("[data-doors-training]").dispatchEvent(new window.Event("click"));
  eq(seen, ["reconstruct", "recent", "p:geofisica", "more", "tr:document-excavation:vr2dch-2027"],   // ALLOW-IT: a profile's id
     "a door, a recent (skips the doors), a community, «+ profile…», the training path of a door that has one");
  ok(root.textContent.includes("doors.title") && root.querySelector("[data-doors-open-last]") && root.querySelector("[data-doors-open-path]"),
     "the title, «always open the last study», «Open a path…»");

  const h = document.createElement("div");
  let started = null;
  D.renderHave(h, { t, door: "reconstruct", have: ["drawings", "3d-survey"], profiles: new Set(), profileName: (id) => id.toUpperCase(),
    from: "extendedmatrix.org/find-your-path", skip: () => {}, start: (x) => { started = x; }, back: () => {} });
  const box = h.querySelector("[data-have]");
  eq([box.dataset.haveFirst, box.dataset.haveMaterial], ["bring-in", "3d-survey"], "«What do you have?» from the path: the first gesture computed live");
  ok(h.querySelector("[data-have-from]") && h.querySelector('[data-material="3d-survey"]').classList.contains("on"), "…the line of where the ticks come from, and the ticks set");
  ok(h.querySelector('[data-material="geophysics-data"]').disabled && h.textContent.includes("have.needsProfile"), "a community's material greyed: «needs the profile X»");
  h.querySelector('[data-material="3d-survey"]').dispatchEvent(new window.Event("click"));
  eq(box.dataset.haveMaterial, "drawings", "untick the survey: the first gesture follows (the drawings)");
  h.querySelector("[data-have-start]").dispatchEvent(new window.Event("click"));
  eq(started, ["drawings"], "«Start» hands the ticks");
}
{
  const I = await load("inspect.ts");
  const g = { id: "s1", name: "Derynia", origin: "mapper", where: null, doc: derynia, active: true };
  eq(I.familyCounts(derynia).map((f) => `${f.family}:${f.n}`).sort(), ["epochs:1", "hdto:2"].sort(), "counts per family (the HDT-O family, the epochs)");
  const c = I.heritageCandidates(g, new Set());
  eq(c.map((x) => [x.id, x.whyVars.hc]), [["hc3", "HC3"]], "the candidate to main object: the HC3");
  const root = document.createElement("div");
  let confirmed = null;
  I.renderInspect(root, [g], c, { t, glyph: () => document.createElement("span"), fills: (d) => (globalThis.__F ?? []), open: () => {}, confirm: (x) => { confirmed = x.id; }, show: () => {}, close: () => {} });
  ok(root.querySelector('[data-inspect-graph="s1"] [data-inspect-origin="mapper"]'), "a card per graph, with its origin");
  root.querySelector('[data-inspect-confirm="hc3"]').dispatchEvent(new window.Event("click"));
  eq(confirmed, "hc3", "«Confirm» on a candidate");
}
{
  const S = await load("study-frame.ts");
  const root = document.createElement("div");
  const calls = [];
  const path0 = P.newStudyPath("reconstruct", ["3d-survey", "drawings"]);
  S.renderStudyFrame(root, { title: "Il Tempio", question: null, object: null, candidates: [{ id: "hc3", name: "Icon", why: "w", graph: "g", chosen: false }],
    authors: "E.D.", path: path0, evidence: new Set(["3d-survey"]) }, {
    t, confirm: (c) => calls.push(`confirm:${c.id}`), select: () => {}, setFacets: (f) => calls.push(`facets:${f.join(",")}`), reopenDoor: () => calls.push("reopen"),
    chooseDoor: () => calls.push("choose"), setMaterial: (id, s) => calls.push(`mat:${id}:${s}`), go: (f) => calls.push(`go:${f}`) });
  eq([...root.querySelectorAll("[data-frame]")].map((x) => x.dataset.frame), ["studyTitle", "question", "object", "authors", "facets", "bornFrom"],
     "the frame: title, question, object, author, facets, born from");
  eq([...root.querySelectorAll("[data-frame-material]")].map((x) => `${x.dataset.frameMaterial}:${x.dataset.state}`), ["drawings:pending", "3d-survey:in"],
     "the starting inventory: the survey «brought in» (the graph shows it), the drawings «to bring»");
  root.querySelector('[data-frame-confirm="hc3"]').dispatchEvent(new window.Event("click"));
  root.querySelector('[data-frame-reopen="reconstruct"]').dispatchEvent(new window.Event("click"));
  root.querySelector('[data-frame-facet="hdt"]').dispatchEvent(new window.Event("click"));
  root.querySelector('[data-frame-mat-state="drawings"]').dispatchEvent(new window.Event("click"));
  // MICRO-PT106 · the door's Landscape, not shown in the community, is KEPT when a chip adds HDT
  eq(calls, ["confirm:hc3", "reopen", "facets:matrix,graph,hdt,landscape", "mat:drawings:in"], "confirm a candidate, reopen as born, a facet added (the hidden Landscape kept), a material marked");
}
{
  const H = await load("hdto.ts");
  const doc = { graph: { nodes: [{ id: "s", node_type: "study", name: "Study" }, ...derynia.graph.nodes], edges: [...derynia.graph.edges, { source: "s", target: "hc3", edge_type: "study_about_heritage" }] } };
  eq(H.hdtoChain(doc).about?.id, "hc3", "the HP23 written by «Confirm» is the chain's object (aboutByEdge), no marker in data");
  eq(H.hdtoChain(derynia).about, null, "…and without it, no object");
}

// ── 4 · the wiring ───────────────────────────────────────────────────────────
console.log("\n4 · the wiring: menus, hooks, words, the header key in the schema");
{
  const main = fs.readFileSync(`${SRC}main.ts`, "utf8");
  const i18n = fs.readFileSync(`${SRC}i18n.ts`, "utf8");
  const en = i18n.slice(i18n.indexOf("const EN: Dict"), i18n.indexOf("const IT: Dict"));
  const it = i18n.slice(i18n.indexOf("const IT: Dict"), i18n.indexOf("const EL: Dict"));
  const open = (s) => s.slice(0, s.indexOf("...(LAB_TEXTS ? {"));
  const labOf = (s) => s.slice(s.indexOf("...(LAB_TEXTS ? {"));
  ok(/getElementById\("btn-doors"\)/.test(main) && /getElementById\("btn-inspect"\)/.test(main), "File ▸ «What do you want to do?…» and Window ▸ Inspect have their handlers");
  ok(/pt86DoorsAtStart\(\)/.test(main) && /isEmPathName\(file\.name\)/.test(main) && /isEmPathName\(res\.path\)/.test(main), "the doors at the start; a .empath.json from Open (web and desktop) and from a drop");
  ok(/__EM_PT86__/.test(main), "the probes' hooks");
  const keys = [];
  for (const d of P.DOORS) keys.push(`doors.${d.id}`, `doors.hint.${d.id}`, `doors.gesture.${d.id}`);
  for (const m of [...P.MATERIALS, ...P.PROFILE_MATERIALS]) keys.push(`have.${m.id}`, `have.hint.${m.id}`, `have.action.${m.id}`, `have.gesture.${m.id}`, `have.next.${m.id}`);
  for (const g of ["first-unit", "open-space", "add-source", "pick-hdt", "mapper", "story", "inspect", "bring-in", "open-graph", "first-usv"]) keys.push(`fgo.${g}`);
  const missing = keys.filter((k) => !open(en).includes(`"${k}":`) || !open(it).includes(`"${k}":`));
  eq(missing, [], `every word of the doors, the materials and the gestures in EN and IT (${keys.length} keys)`);
  ok(["facet.landscape", "facet.miss.landscape", "inspect.why.work", "facet.work", "facet.miss.work", "fgo.crown-work", "pt92.missHdtWorks"].every((k) => labOf(en).includes(`"${k}":`) && labOf(it).includes(`"${k}":`) && !open(en).includes(`"${k}":`) && !open(it).includes(`"${k}":`)),
     "the lab facets' words (Landscape, and Work with «crown a work» again since MICRO-PT106) only in the LAB_TEXTS blocks (EN + IT)");
  const pt88Keys = ["frame.questionNone", "frame.questionWrite", "frame.questionEdit", "frame.questionSave",
    "frame.questionPlaceholder", "frame.questionFound", "frame.questionUse", "frame.noStudyYetQuestion", "frame.log.question",
    "frame.log.questionCleared", "inspect.guide", "inspect.guideTitle"];
  eq(pt88Keys.filter((k) => !open(en).includes(`"${k}":`) || !open(it).includes(`"${k}":`) || labOf(en).includes(`"${k}":`)), [],
     `MICRO-PT88 · the words of the question and the guide: public, EN + IT (${pt88Keys.length} keys)`);
  const schema = JSON.parse(fs.readFileSync(path.join(ROOT, "schemas/em.v1.1.schema.json"), "utf8"));
  ok(!!schema.$defs.header.properties.em_path, "header.em_path is declared by the em.json schema 1.1 (synced from s3Dgraphy)");
}

// ── 5 · MICRO-PT88 · the closures of PT86 and PT87 ──────────────────────────
console.log("\n5 · MICRO-PT88: the public Work, the question of the study, the path's schema, the communities, Inspect's guide");
{
  // the public Work facet: the Graph filtered on the works, the crown asked to the bridge
  const W = await load("work-facet.ts");
  const colosseo = JSON.parse(fs.readFileSync(path.join(FE, "testdata/pt88-colosseo-works.em.json"), "utf8"));
  const doc = colosseo.graphs ? { graph: colosseo.graphs[0] } : colosseo;
  eq(W.worksOf(doc).map((n) => n.id).sort(), ["W0", "W1", "W2", "W3"], "the works of the Colosseo: the types the rules draw as a pattern (no type named)");
  const keep = W.workFacetIds(doc);
  eq([...keep].sort(), ["US1", "US2", "US3", "US4", "W0", "W1", "W2", "W3"], "Work keeps the works, the nested ones and their units — no epoch, no paradata, no valuation");
  const base = { nodes: [...keep, "E1", "P1"].map((id) => ({ id })), byId: new Map(), edges: [{ source: "US1", target: "W1" }, { source: "US1", target: "E1" }],
                 lanes: [], groups: [], memberOf: new Map([["US1", "W1"], ["P1", "E1"]]), outlineOf: new Map() };
  const sc = W.sceneKeeping(base, keep);
  eq([sc.nodes.length, sc.edges.length, [...sc.memberOf.keys()], base.nodes.length], [8, 1, ["US1"], 10], "the Work scene is a copy: the base Graph is not touched");
  eq([sc.workCrowns, base.workCrowns], [true, undefined], "the Work scene carries workCrowns (the liquid Graph crowns only there)");
  ok(/workCrowns && crowned\(n\.id\)\) drawCrown\(/.test(fs.readFileSync(`${SRC}liquid-render.ts`, "utf8")), "the liquid Graph draws the crown on a crowned work of the Work facet");
  const crowns = W.crownsOf({ ok: true, crowned: [{ work: "W0", kinds: ["institution"] }, { work: "W1", kinds: ["researcher"] }] });
  eq([...crowns.entries()], [["W0", ["institution"]], ["W1", ["researcher"]]], "the crowns read from the bridge's answer (/crowns: s3Dgraphy heritage.crowned_works)");
  eq(W.crownsOf({ ok: false }), null, "…none when the bridge has none");
  const main = fs.readFileSync(`${SRC}main.ts`, "utf8");
  // MICRO-PT92 F4 (E.D., 21 Dec 2026: «nella faccetta Work un work è una banda
  // sulle epoche») · the chip Work opens the works in time in BOTH builds (the
  // Palimpsest is one of its tools in the lab, no longer where the chip goes)
  // (MICRO-PT143: the guard at the top of pt86PickFacet, before the facet left is remembered)
  ok(/if \(id === "work" && !WORKS_ON\) return;/.test(main) && /pt88WorkWins\.add\(win\.id\)/.test(main),
     "the chip Work opens the works in time — MICRO-PT106: only where the works are (WORKS_ON)");
  ok(/pt88CrownScope = p\.mode === "graph" && pt88WorkWins\.has\(p\.winId\)/.test(main), "the crown is drawn only in the Graph window looking through Work");
  const ws = fs.readFileSync(`${SRC}work-facet.ts`, "utf8");
  ok(!/palimpsest|functional-matrix"|FM_ON|em-embargo/i.test(ws.replace(/^ \*.*$/gm, "")), "work-facet.ts takes nothing of the Palimpsest or of the embargo");
  const bridge = fs.readFileSync(path.join(ROOT, "tools/em_bridge.py"), "utf8");
  ok(/POST_ROUTES\["\/crowns"\] = _crowns_route/.test(bridge) && /HE\.crowned_works\(graph\)/.test(bridge), "the bridge's public route /crowns asks s3Dgraphy (no crown computed in TS)");
}
{
  // the research question of the study (s3Dgraphy node datamodel 1.6.83)
  const SF = await load("study-frame.ts");
  eq(SF.questionInDescription("Trench in the nave. Why was the floor raised? Two campaigns."), "Why was the floor raised?",
     "a question kept in the description is found (the rule of s3dgraphy.hdto.research_question_proposal)");
  eq(SF.questionInDescription("No question here."), null, "…and none when there is none");
  const acts = (log) => ({ t, confirm() {}, select() {}, setFacets() {}, reopenDoor() {}, chooseDoor() {}, setMaterial() {}, go() {},
                           setQuestion: (q) => log.push(q) });
  const input = { title: "Nave", question: null, questionProposal: "Why was the floor raised?", object: null, candidates: [], authors: null, path: null, evidence: new Set() };
  let log = [];
  let root = document.createElement("div");
  SF.renderStudyFrame(root, input, acts(log));
  ok(root.querySelector('[data-frame-question-text="0"]') && root.querySelector("[data-frame-question-proposal]"), "the frame: no question yet, and the proposal from the description");
  root.querySelector("[data-frame-question-use]").dispatchEvent(new window.Event("click"));
  eq(log, ["Why was the floor raised?"], "«Use it as the question» moves it (only a click writes)");
  log = [];
  root = document.createElement("div");
  SF.renderStudyFrame(root, { ...input, question: "When was the nave rebuilt?", questionProposal: null }, acts(log));
  ok(root.querySelector('[data-frame="question"]').textContent.includes("When was the nave rebuilt?") && !root.querySelector("[data-frame-question-proposal]"),
     "a study with its question shows it, and no proposal");
  root.querySelector("[data-frame-question-edit]").dispatchEvent(new window.Event("click"));
  const ta = root.querySelector("[data-frame-question-input]");
  ta.value = "  When, and with which materials?  ";
  root.querySelector("[data-frame-question-save]").dispatchEvent(new window.Event("click"));
  eq(log, ["When, and with which materials?"], "the frame writes it (trimmed)");
  const main = fs.readFileSync(`${SRC}main.ts`, "utf8");
  ok(/st\.setField\(sid, "data\.research_question", text\)/.test(main) && /st\.clearField\(sid, "data\.research_question"\)/.test(main),
     "main.ts writes data.research_question on the StudyNode (a declared field), one Undo, and empties it with a tombstone");
  const dm = JSON.parse(fs.readFileSync(`${SRC}assets/s3Dgraphy_node_datamodel.json`, "utf8"));
  ok(!!dm.hdto_nodes.StudyNode.fields.research_question, "the synced datamodel declares StudyNode.fields.research_question");
}
{
  // the path file's schema: s3Dgraphy's, version 1
  const schema = JSON.parse(fs.readFileSync(path.join(ROOT, "schemas/em-path.v1.schema.json"), "utf8"));
  eq([schema.$id, P.EM_PATH_SCHEMA_ID], [P.EM_PATH_SCHEMA_ID, "https://w3id.org/extendedmatrix/schemas/em-path.v1.schema.json"], "em-path.ts names the schema s3Dgraphy publishes");
  const src3 = path.resolve(ROOT, "../s3Dgraphy/spec/em-json/em-path.v1.schema.json");
  if (fs.existsSync(src3)) eq(JSON.parse(fs.readFileSync(src3, "utf8")), schema, "schemas/em-path.v1.schema.json is the copy of s3Dgraphy's spec/em-json (sync-datamodels.sh)");
  else part("venv", "em-path.v1.schema.json is s3Dgraphy's");
  eq(schema.properties.door.enum, [...P.DOOR_IDS], "the schema's doors are em-path.ts's");
  eq(schema.properties.have.items.enum, [...P.MATERIAL_IDS], "the schema's materials are em-path.ts's, in the same order");
  const errs = (v) => {
    const out = [];
    if (typeof v !== "object" || !v || Array.isArray(v)) return ["not an object"];
    for (const r of schema.required) if (!(r in v)) out.push(`missing ${r}`);
    for (const k of Object.keys(v)) if (!schema.properties[k]) out.push(`extra ${k}`);
    if ("kind" in v && v.kind !== schema.properties.kind.const) out.push("kind");
    if ("version" in v && v.version !== schema.properties.version.const) out.push("version");
    if ("door" in v && !schema.properties.door.enum.includes(v.door)) out.push("door");
    if ("have" in v) {
      if (!Array.isArray(v.have)) out.push("have");
      else { if (new Set(v.have).size !== v.have.length) out.push("have unique");
             for (const m of v.have) if (!schema.properties.have.items.enum.includes(m)) out.push(`have ${m}`); }
    }
    if ("from" in v && typeof v.from !== "string") out.push("from");
    return out;
  };
  const fx = JSON.parse(fs.readFileSync(path.join(FE, "testdata/reconstruct.empath.json"), "utf8"));
  eq(errs(fx), [], "the fixture validates against the schema");
  for (const d of P.DOOR_IDS) eq(errs(JSON.parse(P.emPathJson(d, [...P.MATERIAL_IDS]))), [], `what emPathJson writes for «${d}» validates`);
  eq([errs({ ...fx, door: "dig" }), errs({ ...fx, version: 2 }), errs({ ...fx, extra: 1 })], [["door"], ["version"], ["extra extra"]], "…and the schema refuses what the parser refuses");
}
{
  // «Other communities»: only the communities' profiles
  const main = fs.readFileSync(`${SRC}main.ts`, "utf8");
  ok(/\.filter\(\(r\) => r\.data\?\.scope !== "project"\)/.test(main), "the row «Other communities» leaves out a project's or a partner's package");
  const ext = fs.readFileSync(path.join(ROOT, "tools/em_extensions.py"), "utf8");
  ok(/from s3dgraphy\.profiles import profile_scope/.test(ext) && /data\["scope"\] = profile_scope/.test(ext)
     && /data\["scope_declared"\] = scope_declared/.test(ext),
     "the bridge reads each profile's declared scope through s3Dgraphy (MICRO-PT89), and says whether it was declared");
  ok(/COMMUNITY_KEYS = \("qualia", "qualia_vocabularies", "extractor_types", "document_types"\)/.test(ext),
     "…the rule of PT88 stays only as the fallback for a profile without scope on an older s3Dgraphy");
  // Inspect's guide
  const I = await load("inspect.ts");
  eq([I.inspectDocUrl("en"), I.inspectDocUrl("it-IT")], ["https://docs.extendedmatrix.org/projects/emstudio-doc/en/1.6/reference/inspect.html",
     "https://docs.extendedmatrix.org/projects/emstudio-doc/it/1.6/reference/inspect.html"], "Inspect's «Guide ↗» opens the page of the EMStudio 1.6 guide");
  const docPage = path.resolve(ROOT, "../EMStudio-doc/docs/reference/inspect.rst");
  if (fs.existsSync(docPage)) ok(true, "…which exists in EMStudio-doc (docs/reference/inspect.rst)");
  else part("sibling", "EMStudio-doc's page of the guide");
}

// ── 6 · MICRO-PT106 · the works under embargo again ─────────────────────────
console.log("\n6 · MICRO-PT106: the works under embargo, in the community too; «transformed» behind end-transformed");
{
  const colosseo = JSON.parse(fs.readFileSync(path.join(FE, "testdata/pt88-colosseo-works.em.json"), "utf8"));
  const doc = colosseo.graphs ? { graph: colosseo.graphs[0] } : colosseo;
  const noHdt = { graph: { nodes: doc.graph.nodes.filter((n) => !/HC\d|hdt|HeritageValuation|valuation/i.test(String(n.node_type))),
    edges: doc.graph.edges.filter((e) => e.edge_type !== "values") } };
  const E = await load("works-embargo.ts");
  eq([E.WORKS_ON, [...E.WORK_TYPES], [...E.WORK_EDGES]], [false, ["FunctionalUnitNodeGroup"], ["is_in_functional_unit"]],
     "the community: no works; which types and edges are the works is read from the visual rules (pattern.canvas_box)");
  eq(E.offeredEdges(["is_in_functional_unit", "is_part_of", "has_property"]), ["is_part_of", "has_property"], "…the membership of a work is not offered");
  eq([E.endReasonsOffered(["destroyed", "transformed", "removed", "unknown"]), E.endReasonsOffered(["destroyed", "transformed", "unknown"], "transformed")],
     [["destroyed", "removed", "unknown"], ["destroyed", "transformed", "unknown"]], "«transformed» not offered — but kept and shown on a unit that has it");
  const Fc = await load("facet-row.ts");
  const hc = Object.fromEntries(Fc.facetFills(noHdt).map((x) => [x.id, x]));
  eq([Object.keys(hc), hc.hdt.gesture, hc.hdt.missing], [["matrix", "graph", "hdt", "dtc"], "pick-hdt", "facet.miss.hdt"],
     "the Colosseo's works in the community: no Work chip, the HDT facet opens an HDT (no «crown a work», no count of the works)");
  globalThis.__EM_EMBARGO__ = true;
  const EL = await load("works-embargo.ts", true, "pt106-on");
  const FLw = await load("facet-row.ts", true, "pt106-on");
  delete globalThis.__EM_EMBARGO__;
  eq([EL.WORKS_ON, EL.offeredEdges(["is_in_functional_unit"]), EL.endReasonsOffered(["destroyed", "transformed"])], [true, ["is_in_functional_unit"], ["destroyed", "transformed"]],
     "the lab with its switch: everything as before");
  eq(FLw.facetFills(noHdt).find((x) => x.id === "hdt").gesture, "crown-work", "…and «crown a work» in its HDT facet");
  const src = (f) => fs.readFileSync(`${SRC}${f}`, "utf8");
  const main = src("main.ts");
  ok(/function pt92AskLives\(\): void \{\n  const st = store;\n  \/\/ MICRO-PT106[^\n]*\n  if \(!st \|\| !WORKS_ON\) return;/.test(main)
     && /function pt88AskCrowns\(\): void \{\n  const st = store;\n  \/\/ MICRO-PT106[^\n]*\n  if \(!st \|\| !WORKS_ON\) return;/.test(main),
     "the interface of the community asks the bridge nothing of the works (/work-lives, /crowns)");
  ok(/function pt93FramesEligible[^\n]*\n[^\n]*\n  if \(!WORKS_ON\) return false;/.test(main), "the works' frames of the Matrix: lab only");
  ok(/crown: WORKS_ON \? pt92CrownInput\(st\) : undefined/.test(main) && /input\.crown \? "pt92\.thing" : "pt106\.thing"/.test(src("study-setup.ts")),
     "the Study setup: the crowned works only in the lab, a head that does not name them in the community");
  ok(/offeredEdges\(allowedEdgeTypes\(from, to\)\)/.test(src("add-menu.ts")) && /(validity === "valid" \? |validity === "generic" \? \[GENERIC_EDGE\] : )offeredEdges\(allowedEdgeTypes\(src, tgt\)\)/.test(main),   // PT124 · the connector's menu reads the guardian first (MICRO-PT125)
     "the menus of the edges (Add, a connector drawn) offer no membership of a work in the community");
  ok((main.match(/endReasonsOffered\(END_REASONS, /g) ?? []).length === 2, "both menus of the type of end («End in…», the BR's panel) read endReasonsOffered");
  ok(/!FM_ON && LAB\) return book;/.test(main) && /FM_ON \? "pt40" : "pt106"/.test(main), "the community's phrase of the membership is neutral (pt106.phrase.*)");
  const R = await load("rules.ts");
  ok(!/functional/i.test(R.typeLabel("FunctionalUnitNodeGroup")) && !/functional/i.test(R.edgeLabel("is_in_functional_unit")) && !/functional/i.test(R.typeDescription("FunctionalUnitNodeGroup")),
     `a work of a file in the community reads under a neutral name: «${R.typeLabel("FunctionalUnitNodeGroup")}», «${R.edgeLabel("is_in_functional_unit")}»`);
  const i18n = src("i18n.ts");
  const en = i18n.slice(0, i18n.indexOf("const IT: Dict")), it = i18n.slice(i18n.indexOf("const IT: Dict"));
  const openOf = (d) => d.replace(/^  \.\.\.\(LAB_TEXTS \? \{[\s\S]*?\n  \} : \{\}\),/gm, "");
  const pt106 = ["pt106.typeLabel.FunctionalUnitNodeGroup", "pt106.typeDescription.FunctionalUnitNodeGroup", "pt106.edgeLabel.is_in_functional_unit",
    "pt106.phrase.is_in_functional_unit.as_source", "pt106.phrase.is_in_functional_unit.as_target", "pt106.thing", "pt106.thingHint"];
  eq(pt106.filter((k) => !openOf(en).includes(`"${k}":`) || !openOf(it).includes(`"${k}":`)), [], `the neutral words, open, EN + IT (${pt106.length} keys)`);
  ok(!/functional unit|unità funzionale/i.test([...openOf(en).matchAll(/"oblit\.[^"]+": "([^"]*)"/g), ...openOf(it).matchAll(/"oblit\.[^"]+": "([^"]*)"/g)].map((m) => m[1]).join(" ")),
     "the obliteration's open words do not name the functional unit (the lab keeps wk.oblitHelp / wk.oblitKindFU)");
}
console.log(`\ncheck-doors: ${checks} checks passed`);
