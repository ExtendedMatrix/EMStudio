// MICRO-PT47 · THE STUDY DESK: the identity card, the dashboard, the two
// bibliographies (of the study, of a work), the HDT filter's three voices.
//
//   node scripts/check-study-desk.mjs
//
// What is pinned (E.D., 12 Dec 2026, design table of the Study setup desk):
//
//  1. THE DASHBOARD IS A READING: the numbers are counted from the em.json
//     (units, epochs, documents, the arc of the dated epochs, the stamps of who
//     wrote), the 3D coverage and the warnings are handed in — never computed
//     twice, never written.
//  2. THE BIBLIOGRAPHY OF THE STUDY keeps two lists apart: what it CITES
//     (`is_referred_to_by`, either spelling, the annotation on the EDGE) and
//     what it PRODUCED (HP25 to a DOCUMENT; a proposition set is not an entry).
//  3. THE HDT FILTER has three voices: all (the researcher's proposal counts),
//     institutional, of a community — read on the kinds in force.
//  4. THE LITERATURE OF A WORK is the bridge's (s3Dgraphy `bibliography`): its
//     path is said («from X, through Y»), its cascade copies as text.
//  5. THE EMBARGO: the works' words are in the LAB_TEXTS blocks, the route in
//     em_py_lab.py, the module reached only behind FM_ON / HDT_ON.
//  6. MICRO-PT50: the card WRITES the study's language (GraphNode.language,
//     node datamodel 1.6.73); a bare ORCID gets its name from the bridge's
//     /orcid-name, later, never awaited; what a study produced may be a DATASET.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as esbuild from "esbuild";
import { parseHTML } from "linkedom";
import { part } from "./esito.mjs";

const { window, document } = parseHTML("<html><body></body></html>");
globalThis.window = window;
globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement;
globalThis.Node = window.Node;
// linkedom has no `Option` constructor: the browser's, built the long way
globalThis.Option = function Option(text = "", value = "") { const o = document.createElement("option"); o.textContent = text; o.setAttribute("value", value); return o; };
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

const SRC = new URL("../src/", import.meta.url).pathname;
const STUB_ICONS = {
  name: "stub-icons",
  setup(build) {
    build.onResolve({ filter: /\.\/icons$/ }, () => ({ path: "icons-stub", namespace: "stub" }));
    build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
      contents: `export const ICON_NODE_TYPES = new Set();
export const imageFor = () => null;
export const imageForUrl = () => null;
export const dtcGlyphUrl = () => null;
export const iconUrl = () => null;`, loader: "ts" }));
  },
};
const load = async (entry) => {
  const b = await esbuild.build({ entryPoints: [`${SRC}${entry}`], bundle: true, format: "esm", write: false,
    plugins: [STUB_ICONS], define: { __EM_LAB__: "true" }, loader: { ".glb": "empty", ".png": "empty", ".svg": "text" } });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};

let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };

const D = await load("study-desk.ts");
const t = (k, v) => (v ? `${k}${JSON.stringify(v)}` : k);

// ── 1 · the dashboard ────────────────────────────────────────────────────────
const doc = { graph: { graph_id: "g", nodes: [
  { id: "u1", node_type: "US", name: "US1", data: { created_by: "0000-0001", field_clocks: { name: { ts: "2026-01-01", by: "0000-0002" } } } },
  { id: "u2", node_type: "US", name: "US2", data: { modified_by: "0000-0001" } },
  { id: "u3", node_type: "US", name: "US3", data: { removed: { ts: "x" } } },
  { id: "e1", node_type: "EpochNode", name: "Romana", data: { start_time: 100, end_time: 300 } },
  { id: "e2", node_type: "EpochNode", name: "Moderna", data: { start_time: 1800, end_time: 2026 } },
  { id: "e3", node_type: "EpochNode", name: "Senza data", data: {} },
  { id: "e4", node_type: "EpochNode", name: "Fase", data: { start_time: -500, end_time: -400 } },
  { id: "d1", node_type: "document", name: "D.01", data: {} },
  { id: "a1", node_type: "author", name: "Mario Rossi", data: { orcid: "0000-0001" } },
], edges: [{ id: "x", source: "e1", target: "e4", edge_type: "has_sub_epoch" }] } };
const dash = D.computeDashboard({
  doc, isUnit: (ty) => ty === "US",
  coverage: { units: ["u1", "u2"], withProxy: ["u1"], epochs: ["e1", "e2"], epochsWithModel: ["e2"] },
  issues: [{ rule: "chronology", sev: "warn", node: "u1" }, { rule: "chronology", sev: "info", node: "u2" }, { rule: "naming", sev: "info", node: "" },
           { rule: "naming", sev: "info", node: "d1" }],
  linked: [{ id: "s2", name: "Altro", kind: "graph" }], lab: null,
});
eq(dash.units, ["u1", "u2"], "the units: a removed one is not counted");
eq(dash.epochs, ["e1", "e2", "e3"], "the epochs: the top ones (a sub-epoch is a phase of its epoch)");
eq(dash.documents, ["d1"], "the documents");
eq(dash.works, null, "no works in the community");
eq([dash.arc.first.id, dash.arc.last.id, dash.arc.undated], ["e1", "e2", ["e3"]], "the arc: oldest → newest, the undated said");
eq([dash.coverage.without, dash.coverage.epochsWithout], [["u2"], ["e1"]], "the coverage: what lacks a proxy, a model");
eq(dash.health.map((h) => [h.rule, h.warn, h.info, h.nodes.length]), [["chronology", 1, 1, 2], ["naming", 0, 2, 1]], "the health: grouped by rule, warn first");
eq(dash.writers.map((w) => [w.who, w.nodes.length]), [["0000-0001", 2], ["0000-0002", 1]], "who wrote: the stamps and the field clocks");
const lab = D.computeDashboard({ doc, isUnit: () => false, coverage: null, issues: [], linked: [],
  lab: { works: ["w1"], hdt: [{ work: "w1", name: "W", kinds: ["community"], valuations: 2, inForce: 1 }] } });
eq([lab.works, lab.hdt.length, lab.coverage], [["w1"], 1, null], "the lab's dashboard: works and HDT handed in");
const before = JSON.stringify(doc);
const host = document.createElement("div");
let selected = null, opened = 0;
D.renderDashboard(host, dash, { t, select: (ids) => { selected = ids; }, openIssues: () => { opened++; }, whoName: (w) => w, ruleLabel: (r) => r, openGraph: () => {} });
host.querySelector("[data-desk-count=proxy]").click();
eq(selected, ["u2"], "a click on the coverage selects the units without a proxy");
host.querySelector("[data-desk-health-open]").click();
eq(opened, 1, "a click on a warning opens the table");
host.querySelector("[data-desk-arc=last]").click();
eq(selected, ["e2"], "a click on the arc selects its epoch");
ok(!host.querySelector("[data-desk-row=hdt]"), "no HDT row in the community");
eq(JSON.stringify(doc), before, "the dashboard writes nothing");
const card = document.createElement("div");
let went = null;
D.renderStudyCard(card, D.CARD_KEYS.map((k) => ({ key: k, value: k === "title" ? "Studio" : null })), t, (k) => { went = k; });
eq(card.querySelectorAll("[data-desk-card]").length, 10, "the card: ten fields");
eq(card.querySelector("[data-desk-card=title]").textContent, "Studio", "the card says the title");
card.querySelector("[data-desk-card-go=place]").click();
eq(went, "place", "a line of the card leads to its field");

// ── 2 · the bibliography of the study ───────────────────────────────────────
const bdoc = { graph: { nodes: [
  { id: "S", node_type: "study", name: "Studio" },
  { id: "p1", node_type: "document", name: "Diaconescu 2004", data: { document_type: "bibliographic_documentation", document_subtype: "publication", url: "https://doi.org/10.1/x" } },
  { id: "p2", node_type: "document", name: "Opreanu 2006", data: { document_subtype: "publication" } },
  { id: "d3", node_type: "document", name: "D.03", data: {} },
  { id: "G", node_type: "graph", name: "PS" },
], edges: [
  { id: "c1", source: "S", target: "p1", edge_type: "is_referred_to_by", attributes: { annotation: "il foro" } },
  { id: "c2", source: "p2", target: "S", edge_type: "refers_to" },
  { id: "c3", source: "S", target: "d3", edge_type: "study_produced_proposition_set" },
  { id: "c4", source: "S", target: "G", edge_type: "study_produced_proposition_set" },
] } };
const sb = D.studyBibliography(bdoc, "S");
eq(sb.cited.map((e) => [e.document, e.annotation, e.publication, e.url]), [["p1", "il foro", true, "https://doi.org/10.1/x"], ["p2", null, true, null]],
   "cited: both spellings, the annotation from the edge");
eq(sb.produced.map((e) => e.document), ["d3"], "produced: the document, not the proposition set");
eq(D.studyBibliography(bdoc, null), { study: null, cited: [], produced: [] }, "no study: nothing");
const bb = document.createElement("div");
const calls = [];
D.renderStudyBibliography(bb, sb, { t, documents: () => [{ id: "d3", name: "D.03", publication: false }], select: () => {},
  add: (l, s, a) => calls.push(["add", l, s, a]), annotate: (e, x) => calls.push(["ann", e.id, x]), remove: (l, e) => calls.push(["rm", l, e.document]) });
eq([bb.querySelector("[data-bib-list=cited]").dataset.n, bb.querySelector("[data-bib-list=produced]").dataset.n], ["2", "1"], "two lists drawn");
ok(!bb.querySelector("[data-bib-list=produced] [data-bib-ann]"), "no annotation on what the study produced (HP25 carries none)");
const ann = bb.querySelector("[data-bib-list=cited] [data-bib-ann=p1]");
ann.value = "il foro, rivisto";
ann.dispatchEvent(new window.Event("change"));
const f = bb.querySelector("[data-bib-add=cited]");
f.querySelector("[data-bib-f=citation]").value = "Nuova 2026";
f.querySelector("[data-bib-f=url]").value = "10.5281/zenodo.1";
f.querySelector("[data-bib-f=annotation]").value = "perché";
f.querySelector("[data-bib-add-go=cited]").click();
bb.querySelector("[data-bib-list=produced] [data-bib-remove=d3]").click();
eq(calls, [["ann", "c1", "il foro, rivisto"], ["add", "cited", { citation: "Nuova 2026", url: "10.5281/zenodo.1" }, "perché"], ["rm", "produced", "d3"]],
   "the gestures: annotate the bond, add a new entry with its note, remove");
eq([D.PUBLICATION_TYPE, D.PUBLICATION_SUBTYPE, D.REFERRED, D.PRODUCED], ["bibliographic_documentation", "publication", "is_referred_to_by", "study_produced_proposition_set"],
   "the words of s3Dgraphy `bibliography`");
const ndm = JSON.parse(fs.readFileSync(`${SRC}assets/s3Dgraphy_node_datamodel.json`, "utf8"));
ok(!!ndm.paradata_nodes.ParadataNode.subtypes.DocumentNode.properties.document_subtype.values.publication, "«publication» is a value of the datamodel");
const cdm = JSON.parse(fs.readFileSync(`${SRC}assets/s3Dgraphy_connections_datamodel.json`, "utf8"));
const et = cdm.edge_types ?? cdm;
eq(et.is_referred_to_by.allowed_connections, { source: ["FunctionalUnitNodeGroup", "StudyNode"], target: ["DocumentNode"] }, "the bond is the datamodel's");
ok(et.study_produced_proposition_set.allowed_connections.target.includes("DocumentNode"), "HP25 admits a document");

// ── 3 · the HDT filter's three voices ───────────────────────────────────────
const FM = await load("functional-matrix.ts");
const ans = { units: [
  { id: "A", children: ["B"], parents: [], lane: "l1", lanes: ["l1"] },
  { id: "B", children: ["C"], parents: ["A"], lane: "l1", lanes: ["l1"] },
  { id: "C", children: [], parents: ["B"], lane: "l2", lanes: ["l2"] },
], lanes: [{ id: "l1" }, { id: "l2" }], chain: [], roots: ["A"],
  crowned: [{ work: "A", kinds: ["institution"] }, { work: "B", kinds: ["researcher"] }, { work: "C", kinds: ["community", "researcher"] }] };
eq(FM.fmHdtOnly(ans).units.map((u) => u.id), ["A", "B", "C"], "all: the researcher's proposal counts");
eq(FM.fmHdtOnly(ans, "institution").units.map((u) => u.id), ["A"], "institutional");
const com = FM.fmHdtOnly(ans, "community");
eq([com.units.map((u) => u.id), com.units[0].parents], [["C"], []], "of a community (its parents jumped to the nearest kept)");
eq([...FM.HDT_FILTER_KINDS], ["all", "institution", "community"], "three voices");

// ── 4 · the literature of a work: the path, the cascade as text ─────────────
const WB = await load("work-bibliography.ts");
const note = WB.inheritedNote({ from: "D", from_name: "Provincia Dacia", depth: 2, path: ["T", "C", "D"] }, (id) => ({ C: "Sarmizegetusa" })[id] ?? id, t);
eq(note, 'wb.fromVia{"name":"Provincia Dacia","via":"Sarmizegetusa"}', "the path of an inherited entry: from the province, through the town");
const tree = { id: "D", name: "Provincia Dacia", scale: "region", total: 3, entries: [{ name: "Opreanu 2006", url: null, annotation: "la provincia" }], children: [
  { id: "C", name: "Sarmizegetusa", scale: "territory", total: 2, entries: [{ name: "Diaconescu 2004", url: "u", annotation: "la città" }], children: [
    { id: "T", name: "Tempio", scale: "building", total: 1, entries: [{ name: "Diaconescu 2004", url: "u", annotation: "il tempio" }], children: [] }] },
  { id: "E", name: "Vuoto", scale: "building", total: 0, entries: [], children: [] }] };
eq(WB.cascadeText(tree, (s) => s), "# Provincia Dacia (region)\n- Opreanu 2006\n  la provincia\n\n## Sarmizegetusa (territory)\n- Diaconescu 2004 — u\n  la città\n\n### Tempio (building)\n- Diaconescu 2004 — u\n  il tempio\n",
   "the annotated bibliography as text: the same publication, two notes; an empty work left out");

// ── 5 · the embargo ──────────────────────────────────────────────────────────
const i18n = fs.readFileSync(`${SRC}i18n.ts`, "utf8");
const labBlocks = [];
for (const start of ["const EN: Dict = {", "const IT: Dict = {"]) {
  const s0 = i18n.indexOf(start);
  const a = i18n.indexOf("...(LAB_TEXTS ? {", s0), b = i18n.indexOf("\n  } : {}),", a);
  labBlocks.push([a, b]);
}
const inLab = (key) => {
  const hits = [...i18n.matchAll(new RegExp(`"${key.replace(/\./g, "\\.")}":`, "g"))].map((m) => m.index);
  return hits.length >= 2 && hits.every((i) => labBlocks.some(([a, b]) => i > a && i < b));
};
for (const k of ["wb.title", "wb.from", "fwp.area.head", "fwp.src.area", "desk.works", "desk.row.hdt", "desk.mainWork", "hdt.kindFilter.all", "hdt.specificLine"])
  ok(inLab(k), `«${k}» lives in the LAB_TEXTS blocks (EN and IT)`);
for (const k of ["desk.card", "desk.dash", "bib.study", "bib.cited", "bib.produced"])
  ok(!inLab(k) && i18n.includes(`"${k}":`), `«${k}» is the community's (it names neither works nor HDT)`);
const deskSrc = fs.readFileSync(`${SRC}study-desk.ts`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
ok(!/functional|hdt-panel|crown/i.test(deskSrc.replace(/openHdt|lab\b|hdt\b|HdT/g, "")), "study-desk.ts imports nothing of the works");
const main = fs.readFileSync(`${SRC}main.ts`, "utf8");
ok(/if \(FM_ON\) workBibInto\(host, selectedId\);/.test(main), "the literature of a work: behind FM_ON in the Inspector");
ok(/if \(FM_ON\) \{\n  setWbHost\(/.test(main), "its host: behind FM_ON");
ok(/function workBibInto\([^)]*\): void \{\n  if \(!FM_ON\) return;/.test(main), "workBibInto guards itself");
ok(/function specificObjectLine\([^)]*\): void \{\n  if \(!HDT_ON\) return;/.test(main), "«specific object» guards itself (HDT_ON)");
ok(/function areaNest\([^)]*\): boolean \{\n  const st = store;\n  if \(!FM_ON/.test(main), "the nesting by area guards itself (FM_ON)");
const lab_py = fs.readFileSync(new URL("../../tools/em_py_lab.py", import.meta.url), "utf8");
const bridge = fs.readFileSync(new URL("../../tools/em_bridge.py", import.meta.url), "utf8");
ok(lab_py.includes('"/work-bibliography": _work_bibliography_route') && !bridge.includes("work-bibliography"), "the route is the lab's (em_py_lab.py), not the community bridge's");
ok(lab_py.includes("**area_proposals(graph, lang)") && !bridge.includes("propose_members_by_area"), "the proposals by area: the lab's route");

// ── 6 · MICRO-PT50: the card writes the language, the ORCID's name, the dataset ──
{
  // linkedom's <select> has no value setter: choose an option the long way
  const pick = (sel, v) => { for (const o of sel.querySelectorAll("option")) { if (o.getAttribute("value") === v) o.setAttribute("selected", ""); else o.removeAttribute("selected"); } };
  // the card writes the study's language (the graph-self node's data.language,
  // declared by node datamodel 1.6.73): a choice on the card, one gesture
  const set = [];
  const c1 = document.createElement("div");
  D.renderStudyCard(c1, D.CARD_KEYS.map((k) => ({ key: k, value: null })), t, () => {},
    { current: null, options: [{ value: "it", label: "it · italiano" }, { value: "ro", label: "ro · romeno" }], set: (x) => set.push(x) });
  const sel = c1.querySelector("[data-desk-card=language] select[data-desk-lang]");
  ok(!!sel, "the card's language line is a choice");
  eq([...sel.querySelectorAll("option")].map((o) => o.getAttribute("value")), ["", "it", "ro"], "none declared: «— not declared» first, then the tags");
  pick(sel, "ro");
  sel.dispatchEvent(new window.Event("change"));
  eq(set, ["ro"], "choosing a tag declares it (one call)");
  const c2 = document.createElement("div");
  D.renderStudyCard(c2, D.CARD_KEYS.map((k) => ({ key: k, value: k === "language" ? "la · latino" : null })), t, () => {},
    { current: "la", options: [{ value: "it", label: "it" }], set: () => {} });
  const sel2 = c2.querySelector("select[data-desk-lang]");
  eq([sel2.value, [...sel2.querySelectorAll("option")].map((o) => o.getAttribute("value"))], ["la", ["la", "it"]],
     "a declared tag not in the list is shown and chosen; no «not declared» once it is");
  const c3 = document.createElement("div");
  D.renderStudyCard(c3, D.CARD_KEYS.map((k) => ({ key: k, value: null })), t, () => {});
  ok(!c3.querySelector("select[data-desk-lang]"), "without the gesture the card only reads (as in PT47)");
  const ndm2 = JSON.parse(fs.readFileSync(`${SRC}assets/s3Dgraphy_node_datamodel.json`, "utf8"));
  const lp = ndm2.container_nodes.GraphNode.properties.language;
  eq([lp.em_json, lp.rdf], ["data.language", "dcterms:language"], "the language is the datamodel's (GraphNode.language, 1.6.73)");
  const trxSrc = fs.readFileSync(`${SRC}translation.ts`, "utf8");
  ok(/export const STUDY_LANG_KEY = "language";/.test(trxSrc), "translation.ts writes the same field");

  // the ORCID's name: drawn with the iD, renamed when the resolver answers, never awaited
  const asked = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  const h2 = document.createElement("div");
  const d2 = { ...dash, writers: [{ who: "0000-0000-0000-001X", nodes: ["u1"] }, { who: "0000-0001", nodes: ["u2"] }, { who: "local-user", nodes: ["u1"] }] };
  D.renderDashboard(h2, d2, { t, select: () => {}, openIssues: () => {}, ruleLabel: (r) => r, openGraph: () => {},
    whoName: (w) => (w === "0000-0001" ? "Mario Rossi" : w),
    whoResolve: (w) => { asked.push(w); return gate.then(() => (w === "0000-0000-0000-001X" ? "Josiah Carberry" : null)); } });
  const chip = h2.querySelector('[data-desk-writer="0000-0000-0000-001X"]');
  ok(chip.textContent.startsWith("0000-0000-0000-001X"), "first the iD: the page does not wait");
  eq(asked, ["0000-0000-0000-001X"], "only a bare ORCID is asked (not a name the graph has, not a local user)");
  release();
  await gate; await new Promise((r) => setTimeout(r, 0));
  ok(chip.textContent.startsWith("Josiah Carberry") && chip.dataset.deskWriterName === "Josiah Carberry", "then its name");
  eq(D.ORCID_RE.test("0000-0002-1825-009X"), true, "an iD with its X checksum is an ORCID");

  // the dataset: what a study produced may be one (em_document_types 2.4)
  const ddoc = { graph: { nodes: [
    { id: "S", node_type: "study", name: "Studio" },
    { id: "ds", node_type: "document", name: "Demetrescu 2027 [dataset]", data: { document_type: "bibliographic_documentation", document_subtype: "dataset" } },
  ], edges: [{ id: "h", source: "S", target: "ds", edge_type: "study_produced_proposition_set" }] } };
  const sbd = D.studyBibliography(ddoc, "S");
  eq(sbd.produced.map((e) => [e.document, e.dataset, e.publication]), [["ds", true, false]], "a dataset produced");
  ok(D.isEntry(ddoc.graph.nodes[1]) && D.isDataset(ddoc.graph.nodes[1]) && !D.isPublication(ddoc.graph.nodes[1]), "a dataset is an entry");
  const bd = document.createElement("div");
  const got = [];
  D.renderStudyBibliography(bd, sbd, { t, documents: () => [], select: () => {}, add: (l, s2) => got.push([l, s2]), annotate: () => {}, remove: () => {} });
  ok(bd.querySelector("[data-bib-list=produced] .bib-dataset"), "its row says «dataset»");
  ok(!bd.querySelector("[data-bib-add=cited] [data-bib-f=subtype]"), "what is cited has no kind to choose");
  const pf = bd.querySelector("[data-bib-add=produced]");
  pf.querySelector("[data-bib-f=citation]").value = "Punti quota 2027";
  pick(pf.querySelector("[data-bib-f=subtype]"), "dataset");
  pf.querySelector("[data-bib-add-go=produced]").click();
  eq(got, [["produced", { citation: "Punti quota 2027", url: "", subtype: "dataset" }]], "a new product typed dataset");
  eq(D.DATASET_SUBTYPE, "dataset", "the word of em_document_types 2.4");
  const sub = ndm2.paradata_nodes.ParadataNode.subtypes.DocumentNode.properties.document_subtype;
  eq(sub.rdf.concepts.dataset, "http://purl.org/dc/dcmitype/Dataset", "the datamodel types it with DCMI Dataset");
  const N = await load("naming.ts");
  ok(N.isPublicationEntry({ node_type: "document", data: { document_subtype: "dataset" } }), "a dataset is named by its citation (outside D.nn)");

  // the wiring: the bridge's route, the levels, the words (community, EN and IT)
  const mainSrc = fs.readFileSync(`${SRC}main.ts`, "utf8");
  ok(/whoResolve: \(who\) => deskWhoResolve\(who\)/.test(mainSrc) && /\/orcid-name\?orcid=/.test(mainSrc), "the dashboard asks the bridge's /orcid-name");
  ok(/const orcidNames = new Map/.test(mainSrc), "once per session (a promise per iD)");
  ok(/deskCardGo, deskCardLanguage\(st\)\)/.test(mainSrc) && /trx\.declareStudyLanguage\(st, tag\)/.test(mainSrc), "the card writes through translation.ts");
  const br = fs.readFileSync(new URL("../../tools/em_bridge.py", import.meta.url), "utf8");
  ok(/elif route == "\/orcid-name":[\s\S]{0,600}_orcid_name_for\(/.test(br) && /def _orcid_name_for[\s\S]{0,600}api\.orcid_name\(orcid, online=online\)/.test(br),
     "the bridge resolves with s3Dgraphy's authorities");
  // MICRO-PT51 · the registry only with «Consenti l'accesso in rete»: the same
  // reading as the https repositories of the extensions
  ok(/def _online_access[\s\S]{0,700}from s3dgraphy import extensions as _ext[\s\S]{0,80}_ext\.online_access\(\)/.test(br),
     "the switch read as the extensions' repositories read it (s3dgraphy.extensions.online_access)");
  ok(/orcidNames\.delete\(id\)/.test(mainSrc), "a name not found is not kept for the session (the switch may be turned on)");
  {
    // the bridge's own function, run: the switch off = no call to the network,
    // the cache read, else the bare iD without an error; on = the registry asked
    const path = await import("node:path");
    const os = await import("node:os");
    const { spawnSync } = await import("node:child_process");
    const S3D = process.env.S3D ?? path.resolve(new URL("../../..", import.meta.url).pathname, "s3Dgraphy");
    const PY = path.join(S3D, ".venv/bin/python");
    if (fs.existsSync(PY)) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pt51-orcid-"));
      fs.mkdirSync(path.join(dir, "auth"));
      fs.writeFileSync(path.join(dir, "auth", "orcid_names.json"), JSON.stringify({ "0000-0000-0000-001X": { name: "Josiah Carberry", source: "pub.orcid.org" } }));
      const code = String.raw`
import json, socket, sys, urllib.request
sys.argv = ["x"]
sys.path.insert(0, ${JSON.stringify(new URL("../../tools", import.meta.url).pathname)})
calls = []
def _no_net(*a, **k):
    calls.append(str(a[0])[:80] if a else "?")
    raise OSError("network sealed by the check")
urllib.request.urlopen = _no_net
socket.create_connection = _no_net
import em_bridge as b
from s3dgraphy.authorities import people
out = {"switch": b._online_access()}
out["cached"] = b._orcid_name_for("0000-0000-0000-001X")
out["bare"] = b._orcid_name_for("0000-0001-5109-3700")
out["calls_off"] = list(calls)
from s3dgraphy import extensions as E
E.set_online_access(True)
out["switch_on"] = b._online_access()
out["asked"] = b._orcid_name_for("0000-0002-9079-593X")
out["calls_on"] = len(calls)
print(json.dumps(out))`;
      const env = { ...process.env, PYTHONPATH: path.join(S3D, "src"), S3DGRAPHY_AUTHORITIES_DIR: path.join(dir, "auth"),
                    S3DGRAPHY_EXTENSIONS_DIR: path.join(dir, "ext") };
      delete env.S3DGRAPHY_ONLINE_ACCESS;
      const r = spawnSync(PY, ["-c", code], { env, encoding: "utf8" });
      let o = null;
      try { o = JSON.parse(r.stdout.trim().split("\n").pop()); } catch { o = null; }
      ok(o, `the bridge's function runs (${(r.stderr || "").slice(-300)})`);
      if (o) {
        eq(o.switch, false, "«Consenti l'accesso in rete» off by default");
        eq([o.cached.name, o.cached.source, o.cached.online], ["Josiah Carberry", "cache", false], "off: the local cache is read");
        eq([o.bare.ok, o.bare.orcid, o.bare.name, "error" in o.bare], [false, "0000-0001-5109-3700", null, false], "off, not cached: the bare iD, no error");
        eq(o.calls_off, [], "off: NO call to the network");
        eq([o.switch_on, o.asked.online], [true, true], "on: the switch read again");
        ok(o.calls_on >= 1, "on: the public registry is asked (sealed here: no name, the iD stays)");
      }
      fs.rmSync(dir, { recursive: true, force: true });
    } else part("venv", "the bridge's ORCID run");
  }
  eq(Number(/^BRIDGE_LEVEL = (\d+)/m.exec(br)?.[1]), 125, "bridge level 125 (MICRO-PT68; pin moved by MICRO-PT153, MICRO-PYA8, MICRO-PYA4, MICRO-PT150, MICRO-LF3, MICRO-RIP3, MICRO-PT119, MICRO-PT117, MICRO-PT78, MICRO-PT83, MICRO-PT92, MICRO-PT94, MICRO-PT95, MICRO-PT96, MICRO-PT98, MICRO-PT105, MICRO-PT145, MICRO-PT146 — it had stayed at 109 since PT99)");
  for (const k of ["desk.langPickTitle", "desk.langNone", "desk.writerOrcid", "bib.dataset", "bib.kindDataset", "bib.entryHintKind"])
    ok(!inLab(k) && [...i18n.matchAll(new RegExp(`"${k.replace(/\./g, "\\.")}":`, "g"))].length === 2, `«${k}» EN and IT, the community's`);
}

console.log(`study desk: ${checks} checks passed`);
