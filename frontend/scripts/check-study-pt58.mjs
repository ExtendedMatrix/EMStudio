// MICRO-PT58 · THE STUDY PANEL CORRECTED ON PAPER (E.D., 14 Dec 2026, six
// annotated pages of the Study window, lab dev193, TempluMare_v14):
//
//   node scripts/check-study-pt58.mjs
//
//  1. THE SECTIONS FOLD (the triangle), their state REMEMBERED by key; the
//     window's SEARCH hides the sections and the fields that do not match, and
//     finds the words behind a «?».
//  2. THE LONG TEXTS stand behind a «?» (the rule of the texts): the code, the
//     author / licence / embargo defaults, the site position, the study's
//     section, «a recognised heritage asset», the project, the georeference's
//     shift and PROJ block, the HDT of the study — not lines of the panel.
//  3. ONE CODE, read by ONE function (`graphCode`): a graph whose code is only
//     the file's former EM-ID shows it in the graph's row, in the study's field
//     and on the card, marked, and «Confirm» writes it in the study (one step).
//  4. THE HEALTH as icons (the rule in the tooltip); the dev stack's TEST iDs
//     («Dev User») out of «Who wrote» and of the contribution chart, counted
//     apart; out of a room a test iD left as this computer's identity signs
//     nothing; the CONTRIBUTION per author (born, changed, by month).
//  5. THE COMPLETENESS chart (MICRO-PT76: in the community too, no longer
//     experimental; the bar of the works and its words stay in the lab).
//  6. THE ECCCH catalogue and the DTC door LEFT the Study setup for the Shelf.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as esbuild from "esbuild";
import { parseHTML } from "linkedom";

const { window, document } = parseHTML("<html><body></body></html>");
globalThis.window = window;
globalThis.document = document;
globalThis.HTMLElement = window.HTMLElement;
globalThis.Node = window.Node;
globalThis.Option = function Option(text = "", value = "") { const o = document.createElement("option"); o.textContent = text; o.setAttribute("value", value); return o; };
// linkedom's <select> has no value setter: the one check-hdt.mjs gives it
Object.defineProperty(window.HTMLSelectElement.prototype, "value", {
  configurable: true,
  get() { const c = [...this.querySelectorAll("option")].find((o) => o.hasAttribute("selected")); return c ? c.getAttribute("value") ?? c.textContent : ""; },
  set(v) { for (const o of this.querySelectorAll("option")) { if ((o.getAttribute("value") ?? o.textContent) === String(v)) o.setAttribute("selected", ""); else o.removeAttribute("selected"); } },
});
const LS = new Map();
globalThis.localStorage = { getItem: (k) => (LS.has(k) ? LS.get(k) : null), setItem: (k, v) => LS.set(k, String(v)), removeItem: (k) => LS.delete(k) };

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
const load = async (entry, lab = true) => {
  const b = await esbuild.build({ entryPoints: [`${SRC}${entry}`], bundle: true, format: "esm", write: false,
    plugins: [STUB_ICONS], define: { __EM_LAB__: lab ? "true" : "false" }, loader: { ".glb": "empty", ".png": "empty", ".svg": "text" } });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};

let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; console.log(`  ✓ ${what}`); };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; console.log(`  ✓ ${what}`); };

const SEC = await load("study-sections.ts");
const D = await load("study-desk.ts");
const H = await load("hdto.ts");
const M = await load("model.ts");
const S = await load("study-panel.ts");
const SU = await load("study-setup.ts");
const TI = await load("test-identities.ts");
// MICRO-PT117 · the dev stack's iDs are built here from test-identities.ts, the
// one place that keeps them (to recognise them): no file of the repository
// carries them as text (check-dev-signatures)
const idOf = (name) => [...TI.TEST_ORCIDS].find(([, n]) => n === name)[0];
const DEV_ID = idOf("Dev User"), UNO_ID = idOf("Editor Uno"), DUE_ID = idOf("Editor Due");
const t = (k, v) => (v ? `${k}${JSON.stringify(v)}` : k);

// ── 1 · sections and search ──────────────────────────────────────────────────
console.log("\n1 · the sections fold, the state is remembered, the search filters");
{
  const root = document.createElement("div");
  root.innerHTML = `<div class="insp-canvas">
    <div class="insp-section-title" data-study-sect="graph">Graph · dataset info</div>
    <label class="insp-field-label">Name</label><input class="insp-name-input" value="Temple">
    <label class="insp-field-label">Code <button class="help-glyph" title="names the proxies' folder">?</button></label><div>GT16</div>
    <h3 class="insp-sect" data-study-sect="meta">Graph metadata</h3>
    <label class="insp-field-label">Embargo (default)</label><input value="2025-12-31">
    <div class="georef-sec"><h3 class="insp-sect" data-study-sect="georef">Georeferencing</h3><div class="georef-grid"><label>Shift X</label></div></div>
    <h3 class="insp-sect" data-study-sect="hdto">The study</h3>
    <div class="insp-group-title" data-study-sect="study">This study</div><label class="insp-field-label">Title</label><input placeholder="e.g. Aiano">
    <div class="insp-group-title" data-study-sect="project">The project</div><label class="insp-field-label">Name</label><input>
  </div>`;
  const closed = SEC.loadClosed();
  closed.add("meta");
  const saved = [];
  SEC.sectionize(root, closed, (k, shut) => { if (shut) closed.add(k); else closed.delete(k); SEC.saveClosed(closed); saved.push([k, shut]); });
  eq([...root.querySelectorAll(".study-sect")].map((s) => s.dataset.studySect), ["graph", "meta", "georef", "hdto", "study", "project"],
     "every heading is a section, the group titles are sub-sections, a box with its own heading folds inside itself");
  ok(!root.querySelector('[data-study-sect="site"]') && root.querySelector('.georef-sec > [data-study-sect="georef"]'),
     "…the georeference's box keeps its place (data-section stays for its probes) and is not swallowed by the section before it");
  ok(root.querySelector('[data-study-sect="meta"]').classList.contains("study-sect-closed"), "a key closed before is drawn closed");
  eq(root.querySelector('[data-study-sect="meta"] .study-tri').textContent, "▸", "…with the closed triangle");
  root.querySelector('[data-study-sect-head="graph"]').click();
  ok(root.querySelector('[data-study-sect="graph"]').classList.contains("study-sect-closed"), "a click on the heading closes it");
  eq(JSON.parse(LS.get("emstudio.study.closed")).sort(), ["graph", "meta"], "…and the state is remembered (emstudio.study.closed)");
  root.querySelector('[data-study-sect="graph"] .help-glyph').click();
  ok(root.querySelector('[data-study-sect="graph"]').classList.contains("study-sect-closed"), "a «?» inside a heading does not toggle it");
  // the search
  let r = SEC.filterStudy(root, "embargo");
  eq(r.shown, 1, "«embargo»: one section left");
  ok(!root.querySelector('[data-study-sect="meta"]').classList.contains("study-hit-hidden")
     && root.querySelector('[data-study-sect="meta"]').classList.contains("study-sect-search-open"), "…the closed section that matches is opened while the query lasts");
  ok(root.querySelector('[data-study-sect="graph"]').classList.contains("study-hit-hidden"), "…the others are hidden");
  r = SEC.filterStudy(root, "proxies");
  ok(!root.querySelector('[data-study-sect="graph"]').classList.contains("study-hit-hidden"), "the words behind a «?» are found (the explanation moved to the tooltip)");
  const labels = [...root.querySelectorAll('[data-study-sect="graph"] .insp-field-label')].map((l) => [l.textContent.trim().split(" ")[0], l.classList.contains("study-hit-hidden")]);
  eq(labels, [["Name", true], ["Code", false]], "…field by field: the label that matches stays, the other goes");
  SEC.filterStudy(root, "aiano");
  ok(!root.querySelector('[data-study-sect="study"]').classList.contains("study-hit-hidden") && root.querySelector('[data-study-sect="project"]').classList.contains("study-hit-hidden"),
     "a placeholder is read too; inside the study the sub-section that matches stays");
  SEC.filterStudy(root, "");
  eq(root.querySelectorAll(".study-hit-hidden").length, 0, "an empty query gives everything back");
  ok(root.querySelector('[data-study-sect="meta"]').classList.contains("study-sect-closed"), "…as the user left it (closed stays closed)");
}

// ── 2 · one code, read by one function ───────────────────────────────────────
console.log("\n2 · the code: one function, three places, «Confirm» writes it");
{
  const legacy = { graph: { graph_id: "g", nodes: [{ id: "g_graphroot", node_type: "graph", name: "Graph", data: { em_id: "GT16" } }], edges: [] } };
  eq(H.graphCode(legacy), { code: "GT16", own: false, proposed: false, from: "em_id" }, "TempluMare's case: the code is the former EM-ID, not the study's");
  eq(H.shownCode(legacy), "GT16", "…the window's title reads the same code");
  const s = new M.DocumentStore(JSON.parse(JSON.stringify(legacy)));
  const root = document.createElement("div");
  S.renderStudyPanel(root, s, { onChangeCode: () => {}, otherStudyCodes: () => [] });
  eq(root.querySelector('[data-hdto="code-shown"]').textContent, "GT16", "the graph's row shows GT16 (it said «— (none)»)");
  eq(root.querySelector('[data-hdto="code-shown"]').dataset.codeFrom, "em_id", "…and where it was read");
  eq(root.querySelector('[data-hdto="code"]').value, "GT16", "the study's field shows it too (it was empty)");
  ok(root.querySelector('[data-hdto="code"]').readOnly, "…read-only: written by «Confirm» or changed by «Change…»");
  ok(!H.roleNode(s.doc, "study"), "nothing written by showing it");
  // a commit of another field does not write the code nor make a study
  root.querySelector('[data-hdto-field="projectName"]').value = "";
  root.querySelector('[data-hdto-field="projectName"]').dispatchEvent(new window.Event("change"));
  ok(!H.roleNode(s.doc, "study"), "a commit of another empty field makes no study for a code shown");

  root.querySelector('[data-hdto="code-confirm-legacy"]').click();
  const st = H.roleNode(s.doc, "study");
  eq([st?.data?.code, st?.data?.code_proposed ?? null], ["GT16", null], "«Confirm GT16»: the study carries the code, not as a proposal");
  eq(H.graphCode(s.doc), { code: "GT16", own: true, proposed: false, from: "study" }, "…and now the code is the study's");
  s.undo();
  ok(!H.roleNode(s.doc, "study"), "…one step: undo takes it back");

  // the card reads the same function (main.ts)
  const main = fs.readFileSync(`${SRC}main.ts`, "utf8");
  ok(/case "code": \{ const gc = graphCode\(st\.doc\);/.test(main), "the identity card reads graphCode");
  ok(/return withCode\(name \|\| t\("strip\.untitled"\), shownCode\(st\.doc\)\);/.test(main), "the title reads shownCode = studyCode, the same reading");
}

// ── 2b · MICRO-PT76: the study born by «Confirm GT16» has a TITLE ─────────────
console.log("\n2b · «Confirm GT16»: the study is born with the graph's readable name (PT76)");
{
  // TempluMare's shape: the graph's id a UUID, its name «Temple», GT16 the former EM-ID
  const templu = () => ({ graph: { graph_id: "6af9866e-96a9-5c99-a6b1-78524ae2e2c2", name: "Temple",
    nodes: [{ id: "g_graphroot", node_type: "graph", name: "Graph", data: { em_id: "GT16" } }], edges: [] } });
  eq(H.proposedStudyTitle(templu()), "Temple", "the proposal is the graph's name, not its id");
  eq(H.proposedStudyTitle({ graph: { graph_id: "g", name: "6af9866e-96a9-5c99-a6b1-78524ae2e2c2", nodes: [], edges: [] }, header: { title: "Templu Mare, Gela" } }),
     "Templu Mare, Gela", "a UUID as name is refused: the header's title follows");
  eq(H.proposedStudyTitle({ graph: { graph_id: "g", name: "TempluMare_v14.em.json", nodes: [], edges: [] } }), "", "a file name is refused, nothing else: empty");
  eq(H.proposedStudyTitle({ graph: { graph_id: "g", name: "g", nodes: [], edges: [] } }), "", "the graph's id as name is refused");
  eq(H.proposedStudyTitle({ graph: { graph_id: "g", name: { en: "Temple", it: "Tempio" }, nodes: [], edges: [] } }), "Temple", "a name in several languages: its first");
  eq(H.proposedStudyTitle(templu(), "Temple"), "", "…and the file name, when given, is refused too");

  const s = new M.DocumentStore(templu());
  const root = document.createElement("div");
  S.renderStudyPanel(root, s, { onChangeCode: () => {}, otherStudyCodes: () => [] });
  const ti = root.querySelector('[data-hdto-field="studyTitle"]');
  eq([ti.value, ti.dataset.titleProposed, ti.classList.contains("insp-proposed")], ["Temple", "1", true], "before «Confirm», the title field shows the proposal, marked");
  root.querySelector('[data-hdto-field="projectName"]').dispatchEvent(new window.Event("change"));
  ok(!H.roleNode(s.doc, "study"), "an untouched proposal is no write: a commit of another empty field makes no study");
  root.querySelector('[data-hdto="code-confirm-legacy"]').click();
  let st = H.roleNode(s.doc, "study");
  eq([st?.name, st?.data?.code], ["Temple", "GT16"], "«Confirm GT16» (graph's row): the study is born «Temple», code GT16 — never the UUID");
  s.undo();

  // the title changed BEFORE the confirmation wins
  const s2 = new M.DocumentStore(templu());
  const r2 = document.createElement("div");
  S.renderStudyPanel(r2, s2, { onChangeCode: () => {}, otherStudyCodes: () => [] });
  const t2 = r2.querySelector('[data-hdto-field="studyTitle"]');
  t2.value = "Templu Mare, the temple";
  t2.dispatchEvent(new window.Event("input"));
  ok(!t2.dataset.titleProposed, "typing in the field takes the proposal mark away");
  r2.querySelector('[data-hdto="code-confirm-legacy"]').click();
  st = H.roleNode(s2.doc, "study");
  eq(st?.name, "Templu Mare, the temple", "the title typed before «Confirm» is the study's");
  // …and AFTER: the field writes it as for any study
  const r3 = document.createElement("div");
  S.renderStudyPanel(r3, s2, { onChangeCode: () => {}, otherStudyCodes: () => [] });
  const t3 = r3.querySelector('[data-hdto-field="studyTitle"]');
  eq([t3.value, t3.dataset.titleProposed ?? null], ["Templu Mare, the temple", null], "after, the field shows the study's own title, no proposal");
  t3.value = "Templu Mare";
  t3.dispatchEvent(new window.Event("change"));
  eq(H.roleNode(s2.doc, "study")?.name, "Templu Mare", "…and stays editable after the confirmation");

  // the lower «Confirm» (HDT-O section) does the same
  const s4 = new M.DocumentStore(templu());
  const r4 = document.createElement("div");
  S.renderStudyPanel(r4, s4, { onChangeCode: () => {}, otherStudyCodes: () => [] });
  const both = r4.querySelectorAll('[data-hdto="code-confirm-legacy"]');
  both[both.length - 1].click();
  eq([H.roleNode(s4.doc, "study")?.name, H.roleNode(s4.doc, "study")?.data?.code], ["Temple", "GT16"], "the HDT-O section's «Confirm» too");

  // nothing to propose: empty title, the field asks
  const s5 = new M.DocumentStore({ graph: { graph_id: "6af9866e-96a9-5c99-a6b1-78524ae2e2c2", nodes: [{ id: "g_graphroot", node_type: "graph", name: "Graph", data: { em_id: "GT16" } }], edges: [] } });
  const r5 = document.createElement("div");
  S.renderStudyPanel(r5, s5, { onChangeCode: () => {}, otherStudyCodes: () => [] });
  const t5 = r5.querySelector('[data-hdto-field="studyTitle"]');
  eq([t5.value, t5.dataset.titleAsks, t5.placeholder], ["", "1", "Give the study a title"], "no name, no header title: the field is empty and asks");
  r5.querySelector('[data-hdto="code-confirm-legacy"]').click();
  eq(H.roleNode(s5.doc, "study")?.name, "", "…and the study is born untitled, as before");
  const i18n = fs.readFileSync(`${SRC}i18n.ts`, "utf8");
  for (const k of ["insp.hdtStudyTitleProposed", "insp.hdtStudyTitleAsk", "gm.setupSpecific", "gm.setupSpecificTip"])
    eq([...i18n.matchAll(new RegExp(`"${k.replace(/\./g, "\\.")}":`, "g"))].length, 2, `«${k}» in EN and IT`);
}

// ── 3 · the long texts behind a «?» ──────────────────────────────────────────
console.log("\n3 · the explanations stand behind a «?»");
{
  const doc = { graph: { graph_id: "g", nodes: [{ id: "g_graphroot", node_type: "graph", name: "Graph", data: { em_id: "GT16" } }], edges: [] } };
  const s = new M.DocumentStore(doc);
  const root = document.createElement("div");
  S.renderStudyPanel(root, s, { onChangeCode: () => {}, onSetSitePosition: undefined });
  const hints = [...root.querySelectorAll(".insp-hint")].map((e) => e.textContent);
  const helps = Object.fromEntries([...root.querySelectorAll(".help-glyph")].map((e) => [e.dataset.help, e.getAttribute("title")]));
  for (const [probe, key] of [["code", "code.hint"], ["graph-author", "study.authorHint"], ["graph-license", "study.licenseHint"], ["graph-embargo", "study.embargoHint"],
                              ["site-not-shift", "site.notTheShift"], ["hdto", "insp.hdtHint"], ["hdto-declared", "insp.hdtDeclaredHint"], ["hdto-projectName", "insp.hdtProjectHint"]]) {
    ok(helps[probe] && helps[probe].length > 20, `«${probe}»: behind a «?»`);
    ok(!hints.some((h) => h === helps[probe]), `…and not a line of the panel`);
  }
  ok(/former EM-ID/.test(helps["hdto-code"] ?? "") || /EM-ID/.test(helps["hdto-code"] ?? ""), "the study code's «?» says where the code came from (the EM-ID note)");
  const setup = document.createElement("div");
  SU.renderStudySetup(setup, { chain: { study: null, about: null, twin: null, project: null, place: null, ids: new Set(), layerIds: new Set() }, objects: null });
  ok(setup.querySelector('[data-help="setup-hdt"]'), "the HDT of the study: its explanation behind the heading's «?»");
  ok(!setup.querySelector("[data-setup-eccch], [data-shelf-eccch], [data-setup-door]"), "the ECCCH catalogue and the doors are gone from the Study setup");
  const shelf = document.createElement("div");
  let dtc = 0;
  SU.renderShelfRepositories(shelf, () => { dtc++; });
  ok(shelf.querySelector("[data-shelf-eccch]").disabled, "…in the Shelf: the ECCCH catalogue, a placeholder said as such (disabled, its reason in the tooltip)");
  shelf.querySelector("[data-shelf-door=dtc]").click();
  eq(dtc, 1, "…and the DTC door opens the chain");
  const main = fs.readFileSync(`${SRC}main.ts`, "utf8");
  ok(/renderShelfRepositories\(head, shelfOpenDtc\);/.test(main), "the Shelf's head draws them");
  const gp = fs.readFileSync(`${SRC}georef-panel.ts`, "utf8");
  ok(/helpGlyph\(t\("georef\.shiftNotPin"\)/.test(gp) && !/el\("div", "insp-hint", t\("georef\.shiftNotPin"\)\)/.test(gp), "the georeference: «the shift is not the pin» behind the heading's «?»");
  ok(/const a = helpGlyph\(\[op, dec\]/.test(gp), "…PROJ's operation and the declared one behind the «?» of the CRS line");
}

// ── 4 · health icons, test iDs, contribution ─────────────────────────────────
console.log("\n4 · the health as icons; the test identities; the contribution");
{
  ok(TI.isTestOrcid(`${DEV_ID}`) && TI.isTestOrcid(`https://orcid.org/${UNO_ID}`) && !TI.isTestOrcid("0000-0002-5065-7970"),
     "«Dev User», «Editor Uno» are the dev stack's test iDs; E.D.'s is not");
  const ED = "0000-0002-5065-7970", DEV = `${DEV_ID}`;
  const doc = { graph: { graph_id: "g", nodes: [
    { id: "u1", node_type: "US", name: "US1", data: { created_by: ED, created_at: "2026-10-03T10:00:00Z" } },
    { id: "u2", node_type: "US", name: "US2", data: { created_by: DEV, created_at: "2026-10-24T06:23:02Z", modified_by: ED, modified_at: "2026-12-02T06:18:21Z" } },
    { id: "u3", node_type: "US", name: "US3", data: { field_clocks: { name: { by: ED, ts: "2026-11-05T00:00:00Z" } } } },
    { id: "p1", node_type: "property", name: "p", data: {} },
    { id: "x1", node_type: "extractor", name: "x", data: {} },
    { id: "d1", node_type: "document", name: "D.01", data: {} },
    { id: "e1", node_type: "EpochNode", name: "Romana", data: { start_time: 100 } },
    { id: "e2", node_type: "EpochNode", name: "Senza", data: {} },
  ], edges: [
    { id: "a", source: "u1", target: "p1", edge_type: "has_property" },
    { id: "b", source: "p1", target: "x1", edge_type: "has_data_provenance" },
    { id: "c", source: "x1", target: "d1", edge_type: "extracted_from" },
    { id: "d", source: "u1", target: "e1", edge_type: "has_first_epoch" },
    { id: "e", source: "u2", target: "e2", edge_type: "survive_in_epoch", attributes: { created_by: ED } },
  ] } };
  const input = { doc, isUnit: (ty) => ty === "US", coverage: null, issues: [{ rule: "chronology", sev: "warn", node: "u3" }], linked: [], lab: null };
  const d = D.computeDashboard(input);
  eq(d.writers.map((w) => w.who), [ED], "«Who wrote»: E.D. only — the test iD is out of the list");
  eq(d.testWriters.map((w) => [w.name, w.nodes]), [["Dev User", ["u2"]]], "…counted apart, by name, with its nodes");
  eq(d.contrib.map((c) => [c.who, c.created, c.changed, c.edges]), [[ED, ["u1"], ["u2", "u3"], 1]], "the contribution: born by E.D.'s hand, changed by it (a test iD's birth is not E.D.'s), edges signed");
  eq(Object.keys(d.contrib[0].months).sort(), ["2026-10", "2026-11", "2026-12"], "…by month, from the stamps' dates");
  eq(d.edgesSigned, 1, "the edges that carry a signature are counted");
  // MICRO-PT76 · the chart in both builds: computed unless refused
  eq(D.computeDashboard({ ...input, experimental: false }).completeness, null, "no completeness chart when refused");
  const x = d;
  eq(x.completeness.map((b) => [b.key, b.done, b.missing]),
     [["epoch", ["u1", "u2"], ["u3"]], ["document", ["u1"], ["u2", "u3"]], ["checked", ["u1", "u2"], ["u3"]], ["dated", ["e1"], ["e2"]]],
     "the completeness (community): epoch, document (the paradata chain), checked (no warning), dated — no proxy bar without a Space, no works bar outside the lab");
  const xl = D.computeDashboard({ ...input, coverage: { units: ["u1", "u2", "u3"], withProxy: ["u1"], epochs: [], epochsWithModel: [] },
                                  lab: { works: [], hdt: [], members: ["u2"] } });
  eq(xl.completeness.map((b) => [b.key, b.done.length]), [["epoch", 2], ["proxy", 1], ["document", 1], ["work", 1], ["checked", 2], ["dated", 1]], "…with the Space and the lab: the proxies and the works bars too");
  const host = document.createElement("div");
  let sel = null;
  D.renderDashboard(host, xl, { t, select: (ids) => { sel = ids; }, openIssues: () => {}, whoName: (w) => (w === ED ? "Emanuel Demetrescu" : w), ruleLabel: (r) => `«${r}»`, openGraph: () => {} });
  const icon = host.querySelector('[data-desk-rule-icon="chronology"]');
  ok(icon && icon.querySelector("svg") && icon.getAttribute("aria-label") === "«chronology»", "the health: the rule is an ICON, its name its label");
  ok(!/«chronology»/.test(host.querySelector('[data-desk-health="chronology"]').textContent), "…no word of the rule on the chip (in the tooltip)");
  ok(/«chronology»/.test(host.querySelector('[data-desk-health="chronology"]').getAttribute("title")), "…the tooltip names it");
  ok(!host.querySelector('[data-desk-writer=`${DEV_ID}`]') && host.querySelector("[data-desk-test-writers]"), "Dev User is not a chip; one muted line says the test iDs");
  host.querySelector('[data-desk-contrib-bar="0000-0002-5065-7970"]').dispatchEvent(new window.Event("click"));
  eq(sel, ["u1", "u2", "u3"], "a bar of the contribution selects that author's nodes");
  ok(host.querySelector("[data-desk-contrib-months]"), "…and the months are drawn when the stamps carry dates");
  host.querySelector('[data-desk-cbar-missing="document"]').click();
  eq(sel, ["u2", "u3"], "a bar of completeness selects what is missing");
  ok(!/desk\.experimental/.test(host.querySelector('[data-desk-row="complete"]').textContent), "…no longer marked experimental (PT76)");
  ok(/desk\.completeHelpWork/.test(host.querySelector('[data-desk-row="complete"] [data-help], [data-desk-row="complete"] .help-glyph, [data-desk-row="complete"]')?.outerHTML ?? ""), "…with the lab's members, the «?» names the works bar too");
  {
    const hc = document.createElement("div");
    D.renderDashboard(hc, x, { t, select: () => {}, openIssues: () => {}, whoName: (w) => w, ruleLabel: (r) => r, openGraph: () => {} });
    ok(hc.querySelector('[data-desk-row="complete"]') && !/desk\.completeHelpWork|desk\.complete\.work/.test(hc.innerHTML), "community: the chart is there, nothing of the works in it");
  }
  // the chart is everybody's; only the bar of the works keeps its words in the LAB_TEXTS blocks
  const main = fs.readFileSync(`${SRC}main.ts`, "utf8");
  ok(!/experimental: LAB,/.test(main), "the chart of completeness is no longer asked by the lab build only");
  const i18n = fs.readFileSync(`${SRC}i18n.ts`, "utf8");
  const labBlocks = ["const EN: Dict = {", "const IT: Dict = {"].map((start) => {
    const s0 = i18n.indexOf(start), a = i18n.indexOf("...(LAB_TEXTS ? {", s0);
    return [a, i18n.indexOf("\n  } : {}),", a)];
  });
  eq([...i18n.matchAll(/^  \.\.\.\(LAB_TEXTS \? \{/gm)].length, 2, "exactly two LAB_TEXTS blocks (EN, IT)");
  const inLabBlocks = (k) => [...i18n.matchAll(new RegExp(`"${k.replace(/\./g, "\\.")}":`, "g"))].map((m) => m.index);
  for (const k of ["desk.complete.work", "desk.completeHelpWork"]) {
    const hits = inLabBlocks(k);
    ok(hits.length === 2 && hits.every((i) => labBlocks.some(([a, b]) => i > a && i < b)), `«${k}» lives in the LAB_TEXTS blocks (EN and IT)`);
  }
  for (const k of ["desk.row.complete", "desk.completeHelp", "desk.complete.epoch", "desk.complete.proxy", "desk.complete.document", "desk.complete.checked", "desk.complete.dated", "desk.completeBarTitle", "desk.completeMissing"]) {
    const hits = inLabBlocks(k);
    ok(hits.length === 2 && hits.every((i) => !labBlocks.some(([a, b]) => i > a && i < b)), `«${k}» is the community's (EN and IT)`);
  }
  ok(!/"desk\.experimental":/.test(i18n), "the «experimental» mark is gone");
  for (const k of ["study.searchPh", "code.confirmLegacy", "desk.testWriters", "desk.row.contrib", "study.authorHint"]) {
    const n = [...i18n.matchAll(new RegExp(`"${k.replace(/\./g, "\\.")}":`, "g"))].length;
    ok(n >= 2, `«${k}» in EN and IT`);
  }
  // a test iD left as this computer's identity does not sign out of a room
  const model = fs.readFileSync(`${SRC}model.ts`, "utf8");
  ok(/if \(me && isTestOrcid\(me\.orcid\)\) return \{ orcid: null, auth: null \};/.test(model), "out of a room a test iD signs nothing (editorHand)");
  ok(/isTestOrcid\(author\) && !testHandSaid\.has\(author\)/.test(main), "entering a room as a test iD is said once");
}

console.log(`\nstudy pt58: ${checks} checks passed`);
