// MICRO-PT83 · executable check of src/mapping-studio.ts and src/mapping-import.ts
// — the mapper in two windows (E.D., 19 Dec 2026).
//
//   node scripts/check-mapping-studio.mjs
//
// The pure part, run in node: the counters on the two real mappings (pyArchInit
// 1.6.9 = 9 · 44 · 15 · 31, 1.6.10 adds the voice «Uguale a»; Derynia = the
// library's), the JSON edited in place (an untouched file is not dirty and comes
// back identical), a connector drawn and taken away, a state set, a note added
// and closed, a transformation, the page for the table in English. And the fence
// of the mapping editor: the module never names a type, an edge or a class — the
// arrivals, their keys and their families are the library's.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import * as Sorg from "./sorgenti.mjs";
import { part } from "./esito.mjs";

const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (file) => {
  const b = await esbuild.build({ entryPoints: [`${SRC}${file}`], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const M = await load("mapping-studio.ts");
const I = await load("mapping-import.ts");
const K = await load("mapping-compose.ts");
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };

const S3D = new URL("../../../s3Dgraphy/src/s3dgraphy/mappings/pyarchinit/pyarchinit_us_mapping.json", import.meta.url);
const DER = new URL("../../../em-profiles/profiles/starc/data/mappings/derynia_object.json", import.meta.url);

// ── the counters ──
{
  // a small mapping, invented (it was a copy of pyArchInit's 1.6.9, left in /tmp)
  const note = (status, closed) => ({ text: "a note", status, date: "2026-12-01", ...(closed ? { closed } : {}) });
  const small = { column_mappings: {
    a: { notes: [note("uncertain"), note("to_validate")] },
    b: { notes: [note("uncertain", "2026-12-02")], voices: { "Covers": { notes: [note("missing")] } } },
    c: { notes: [note("certain")] } }, excluded_columns: { d: { notes: [note("missing"), note("uncertain")] } } };
  eq(M.countNotes(small), { certain: 1, uncertain: 2, to_validate: 1, missing: 2 }, "a small mapping: the notes not closed, by state");
}
if (existsSync(S3D)) {
  const pya = JSON.parse(await readFile(S3D, "utf8"));
  // MICRO-PT153 · the numbers are the file's, counted here another way (every `notes` list, wherever
  // it is): written by hand they went red at each edition of the mapping
  const want = { certain: 0, uncertain: 0, to_validate: 0, missing: 0 };
  (function walk(x) {
    if (!x || typeof x !== "object") return;
    if (!Array.isArray(x) && Array.isArray(x.notes)) for (const n of x.notes) if (n?.status in want && !n.closed) want[n.status]++;
    for (const v of Object.values(x)) walk(v);
  })(pya);
  ok(want.certain > 100, `pyArchInit ${pya.version}: the columns carry their notes`);
  eq(M.countNotes(pya), want, `pyArchInit ${pya.version}: the counters are the notes of the file`);
  // untouched: not dirty, and the JSON is the same
  const f = { path: "x.json", mapping: pya, saved: JSON.stringify(pya) };
  ok(!M.dirtyOf(f), "a file opened and not touched has nothing to save");
  // a state set: a note to validate on the voice, and certain closes it
  const path = ["column_mappings", "rapporti", "voices", "Copre"];
  const m1 = M.withStatus(pya, path, "uncertain", "", { name: "E.D." }, "2026-12-19");
  eq(M.statusOf(M.entryAt(m1, path)), "uncertain", "a state set adds a note with it (the voice made on first note)");
  ok(M.dirtyOf({ ...f, mapping: m1 }), "…and the file has something to save");
  eq(M.notesOf(M.entryAt(m1, path))[0].author, "E.D.", "…with its author");
  const m2 = M.withStatus(m1, path, "certain", "", undefined, "2026-12-20");
  eq(M.statusOf(M.entryAt(m2, path)), "certain", "certain closes the open notes");
  eq(M.notesOf(M.entryAt(m2, path))[0].closed, "2026-12-20", "…with the date");
  ok(JSON.stringify(pya) === f.saved, "the file read is never changed in place");
  // a note, a doubt, closed
  const m3 = M.withNote(pya, ["column_mappings", "colore"], { text: "Ask Enzo", status: "uncertain", transient: true, date: "2026-12-19" });
  const notes = M.notesOf(M.entryAt(m3, ["column_mappings", "colore"]));
  ok(M.isDoubt(notes[notes.length - 1]), "a transient note not closed is an open doubt");
  const m4 = M.withNoteClosed(m3, ["column_mappings", "colore"], notes.length - 1, "2026-12-21");
  ok(!M.isDoubt(M.notesOf(M.entryAt(m4, ["column_mappings", "colore"])).at(-1)), "…and a closed one is history");
  // a transformation
  const m5 = M.withTransform(pya, ["column_mappings", "lunghezza_max"], "unit", "m");
  eq(M.entryAt(m5, ["column_mappings", "lunghezza_max"]).unit, "m", "the unit of a property");
  const m6 = M.withTransform(m5, ["column_mappings", "lunghezza_max"], "unit", "");
  ok(!("unit" in M.entryAt(m6, ["column_mappings", "lunghezza_max"])), "…taken away with an empty value");
  eq(M.entryAt(M.withTransform(pya, ["column_mappings", "campioni"], "division", ";"), ["column_mappings", "campioni"]).separator, ";", "the division of a text");
  // connectors: with a column the FILE excludes and explains (1.6.15 maps `inclusi`: MICRO-PT153)
  const EXC = Object.keys(pya.excluded_columns).find((k) => pya.excluded_columns[k].notes?.length);
  const desk = { counts: M.countNotes(pya), families: ["qualia", "graph"], band: [], excluded: [{ column: EXC, status: "uncertain", path: ["excluded_columns", EXC] }],
    arrivals: [{ key: "quale:color", label: "color", family: "qualia", glyph: null, detail: "", used: 1, column: { node_type: "X", property_name: "color" } },
               { key: "graph:filter", label: "filter", family: "graph", glyph: null, detail: "", used: 1, column: null }],
    connectors: [{ id: "colore→quale:color", column: "colore", record: null, source_path: "colore", arrival: "quale:color", status: "certain", transforms: [], path: ["column_mappings", "colore"] }] };
  const st = { ...M.emptyStudio("a"), file: f, desk };
  const c1 = M.connect(st, `::${EXC}`, "quale:color");
  ok(c1.mapping && M.entryAt(c1.mapping, ["column_mappings", EXC])?.property_name === "color", "an excluded column dragged onto an arrival travels, with the library's keys");
  ok(!(EXC in c1.mapping.excluded_columns), "…and leaves excluded_columns");
  eq(M.notesOf(M.entryAt(c1.mapping, ["column_mappings", EXC])).length, M.notesOf(pya.excluded_columns[EXC]).length, "…its notes kept");
  // MICRO-PT85 · grammar 1.8: a table column already connected gets one more arrival in `also`
  const c2 = M.connect(st, "::colore", "quale:color");
  ok(!c2.error && Array.isArray(M.entryAt(c2.mapping, ["column_mappings", "colore"]).also), "a table column reaches a second arrival: its also (PT85)");
  eq(M.entryAt(c2.mapping, ["column_mappings", "colore"]).also.at(-1).property_name, "color", "…written with the library's keys");
  ok(c2.id.startsWith("colore+"), "…and its connector id is the library's (column+n)");
  const n0 = M.entryAt(c2.mapping, ["column_mappings", "colore"]).also.length;
  const c2b = M.disconnect({ ...st, file: { ...f, mapping: c2.mapping } }, { ...desk.connectors[0], path: ["column_mappings", "colore", "also", n0 - 1] });
  ok(c2b && (M.entryAt(c2b, ["column_mappings", "colore"]).also ?? []).length === n0 - 1 && M.entryAt(c2b, ["column_mappings", "colore"]).property_name, "an arrival of also taken away: the column stays");
  const prom = M.disconnect({ ...st, file: { ...f, mapping: c2.mapping } }, { ...desk.connectors[0], path: ["column_mappings", "colore"] });
  ok(prom && M.entryAt(prom, ["column_mappings", "colore"]), "the first arrival taken away: the next one of also takes its place");
  // MICRO-PT85 · «Salva nel pacchetto» never takes away what the package has
  const older = JSON.parse(JSON.stringify(pya)); delete older.column_mappings.colore; older.excluded_columns = {};
  const mg = M.mergeKeepingPackage(pya, older);
  ok(mg.mapping.column_mappings.colore && mg.kept.some((k) => k.includes("colore")), "an entry only the package has comes back, and is named");
  ok(Object.keys(mg.mapping.excluded_columns).length === Object.keys(pya.excluded_columns).length, "…the excluded columns too");
  eq(M.mergeKeepingPackage(pya, pya).kept.length, 0, "a copy equal to the package: nothing to join");
  // MICRO-PT85 · the band: the relation read and the arc of the Matrix on one line
  ok(M.matrixText({ matrix: { edge: "is_after", reading: "after" } }) !== M.matrixText({ matrix: { edge: "is_after", reading: "before" } }), "overlies and is_overlain_by read the arc the other way");
  const i18nSrc = await readFile(new URL("../src/i18n.ts", import.meta.url), "utf8");
  for (const k of ["ms.mx.after", "ms.mx.before", "ms.mx.same", "ms.mx.none", "ms.kMatrix", "ms.saveToPackageMerge"])
    eq((i18nSrc.match(new RegExp('"' + k.replace(/\./g, "\\.") + '"', "g")) ?? []).length, 2, `${k} in EN and IT`);
  ok(!i18nSrc.includes('"ms.oneArrival"'), "the old refusal is gone");
  ok(M.matrixText({ matrix: null }) !== M.matrixText({ matrix: { edge: "has_same_time", reading: "same" } }), "a relation that gives no arc says so");
  eq(M.connect(st, "::sito", "graph:filter").error, "ms.notByHand", "a role of the graph is not drawn by hand");
  const back = M.disconnect({ ...st, file: { ...f, mapping: c1.mapping } }, { ...desk.connectors[0], column: EXC, path: ["column_mappings", EXC] });
  ok(back && !back.column_mappings[EXC] && back.excluded_columns[EXC].notes.length, "a connector taken away goes back to excluded_columns with its notes");
  // the page for the table
  const page = M.forTablePage({ ...st, desk: { ...desk, band: [{ kind: "voice", source: "Uguale a", target: "equals", target_kind: "edge", status: "to_validate", notes: [], path: ["column_mappings", "rapporti", "voices", "Uguale a"] }] } }, new Date("2026-12-19"));
  ok(page.includes("open items for the table") && page.includes("Uguale a") && page.includes("to validate") && page.includes('lang="en"'),
     "the page for the table is in English, with the voice to validate");
  ok(!page.includes(">certain</span></td>"), "…and lists no certain entry");
} else part("venv", "s3Dgraphy's pyArchInit mapping");
if (existsSync(DER)) {
  const der = JSON.parse(await readFile(DER, "utf8"));
  eq(M.countNotes(der), { certain: 67, uncertain: 90, to_validate: 38, missing: 1 }, "Derynia (starc 0.4.3): the notes not closed, as the library counts them");
  // a package: an XML field already connected gets a second entry on its path
  const desk = { counts: {}, families: [], band: [], excluded: [], connectors: [],
    arrivals: [{ key: "class:crm:E55_Type", label: "crm:E55_Type", family: "cidoc", glyph: null, detail: "", used: 0, column: { cidoc: "crm:E55_Type", is_linked_entity: true } }] };
  const st = { ...M.emptyStudio("a"), file: { path: "d.json", mapping: der, saved: JSON.stringify(der) }, desk };
  const c = M.connect(st, "decoration::DecorationType", "class:crm:E55_Type");
  ok(c.mapping && c.mapping.records[1].column_mappings["DecorationType#2"]?.source_path === "DecorationType", "an XML field reaches a second arrival: a second entry on its path");
} else part("sibling", "em-profiles' Derynia package");

// ── MICRO-PT91 · «Collega a…», the arrival read backwards, the searches ──
{
  const C = await load("mapping-catalog.ts");
  const PT = "PropertyNode";   // the library's mapping_property_node_type (bridge /mapping-catalog)
  const items = C.arrivalCatalog(PT, "it");
  const kinds = new Set(items.map((i) => i.kind));
  ok(["class", "quale", "property"].every((k) => kinds.has(k)), "PT91 · the catalogue has classes, qualia and properties");
  for (const g of ["em", "qualia", "crm", "crmarchaeo", "crmsci", "crmdig", "crminf", "crmgeo", "hdto", "dln", "props"])
    ok(items.some((i) => i.group === g), `PT91 · …and the group ${g}`);
  const ap11 = C.searchPicks(items, "AP11");
  ok(ap11[0]?.key.startsWith("prop:crmarchaeo:AP11"), "PT91 · «AP11» finds the CRMarchaeo property first");
  ok(ap11[0].note.length > 20, "…with its scope note under the name");
  eq(C.searchPicks(items, "E22")[0]?.code, "E22", "PT91 · «E22» finds E22 first");
  eq(C.searchPicks(items, "P2")[0]?.code, "P2", "PT91 · «P2» finds P2 first");
  const strato = C.searchPicks(items, "strato");
  ok(strato.some((i) => i.key === "node:US"), "PT91 · «strato» (Italian) finds the stratigraphic unit");
  ok(C.searchPicks(C.arrivalCatalog(PT, "en"), "strato").some((i) => i.key === "node:US"), "…in an English session too (EN and IT searched)");
  ok(C.searchPicks(items, "physical object").some((i) => i.key === "class:crm:E19_Physical_Object"), "PT91 · a class by the words of its label");
  ok(C.searchPicks(items, "unita stratigrafica").length > 0, "PT91 · accents folded («unità»)");
  ok(C.searchPicks(items, "", ["class"]).every((i) => i.kind === "class"), "PT91 · a place narrows the kinds it accepts");
  const edges = C.edgeCatalog("it");
  ok(edges.some((i) => i.key === "edge:overlies" && i.band?.edge_type === "overlies") && edges.some((i) => i.kind === "property"),
     "PT91 · the band's catalogue: EM edges and CIDOC-family properties");
  ok(items.filter((i) => i.kind === "quale").every((i) => i.column?.property_name && i.column?.node_type === PT), "PT91 · a quale is written with the property type and its id");
  ok(!items.some((i) => i.key === `node:${PT}`), "PT91 · the property type itself is not offered bare (a quale names it)");
  // the catalogue module names no type and no edge either
  const src = await readFile(`${SRC}mapping-catalog.ts`, "utf8");
  for (const name of ["StratigraphicUnit", "EpochNode", "DocumentNode", "PropertyNode", "has_property", "is_after", "overlies", "equals", "US", "USVs", "AuthorNode", "E55_Type"])
    ok(!Sorg.nomina(src, name), `mapping-catalog.ts never names ${name}: it reads the vendored files`);

  if (existsSync(S3D)) {
    const text = await readFile(S3D, "utf8");
    const pya = JSON.parse(text);
    const f = { path: "x.json", mapping: pya, saved: JSON.stringify(pya) };
    const E19 = items.find((i) => i.key === "class:crm:E19_Physical_Object");
    const quale = items.find((i) => i.key === "quale:material") ?? items.find((i) => i.kind === "quale");
    const desk0 = { counts: M.countNotes(pya), families: [], band: [], excluded: [], arrivals: [], connectors: [] };
    const st = { ...M.emptyStudio("a"), file: f, desk: desk0 };
    // 1 · a missing field connected to E19: born to validate, noted
    const before = M.countNotes(pya).to_validate;
    // a field the file leaves out (1.6.12 maps `descrizione`, that was the one: MICRO-PT153)
    const FREE = Object.keys(f.mapping.excluded_columns ?? {})[0];
    const r1 = M.connectToValidate(st, `::${FREE}`, M.arrivalOfPick(E19), { name: "E.D.", orcid: "0000-0002-9999-0678" }, "2026-12-21");
    const e1 = M.entryAt(r1.mapping, r1.path);
    ok(e1 && e1.cidoc === "crm:E19_Physical_Object" && e1.is_linked_entity === true, "PT91 · a missing field connected to E19: a linked entity of the class");
    eq(M.statusOf(e1), "to_validate", "…born «to validate»");
    eq(M.notesOf(e1).at(-1).author, "E.D.", "…with who drew it");
    eq(M.notesOf(e1).at(-1).date, "2026-12-21", "…and when");
    ok(!(FREE in (r1.mapping.excluded_columns ?? {})), "…it left excluded_columns");
    eq(M.countNotes(r1.mapping).to_validate, before + 1 + 0, "…and the counter «da validare» says it");
    ok(M.dirtyOf({ ...f, mapping: r1.mapping }), "…the file is marked modified");
    // 2 · a field connected to a quale
    const r2 = M.connectToValidate(st, "::nuovo_campo", M.arrivalOfPick(quale), { name: "E.D." }, "2026-12-21");
    eq(M.entryAt(r2.mapping, ["column_mappings", "nuovo_campo"]).property_name, quale.code, "PT91 · a field connected to a quale: its property_name");
    // 3 · a connected column gets one more arrival (also, grammar 1.8)
    const r3 = M.connectToValidate(st, "::colore", M.arrivalOfPick(E19), { name: "E.D." }, "2026-12-21");
    ok(r3.path.includes("also") && M.entryAt(r3.mapping, r3.path).cidoc === E19.column.cidoc, "PT91 · a connected table column: the new arrival in its also");
    eq(M.statusOf(M.entryAt(r3.mapping, r3.path)), "to_validate", "…to validate, on the arrival of also");
    // 4 · the arrival of a connector changed, and the link property of a linked entity
    const deskC = { ...desk0, arrivals: [M.arrivalOfPick(E19)], connectors: [{ id: `${FREE}→class:crm:E19_Physical_Object`, column: FREE, record: null,
      source_path: FREE, arrival: E19.key, status: "to_validate", transforms: [], path: ["column_mappings", FREE] }] };
    const st1 = { ...st, file: { ...f, mapping: r1.mapping }, desk: deskC };
    const E57 = items.find((i) => i.key === "class:crm:E57_Material");
    const r4 = M.replaceArrival(st1, deskC.connectors[0], M.arrivalOfPick(E57), { name: "E.D." }, "2026-12-21");
    const e4 = M.entryAt(r4.mapping, ["column_mappings", FREE]);
    eq(e4.cidoc, "crm:E57_Material", "PT91 · the arrival changed: the new class written");
    ok(M.notesOf(e4).at(-1).text.includes("E19") && M.notesOf(e4).at(-1).text.includes("E57") && M.notesOf(e4).at(-1).author === "E.D.",
       "…with a note of who changed it, from what, to what");
    ok(r4.id.endsWith("→class:crm:E57_Material"), "…the connector keeps its field and takes the new arrival");
    const US = items.find((i) => i.key === "node:US");
    const r4b = M.replaceArrival(st1, deskC.connectors[0], M.arrivalOfPick(US), { name: "E.D." });
    const e4b = M.entryAt(r4b.mapping, ["column_mappings", FREE]);
    ok(e4b.node_type === "US" && !("cidoc" in e4b) && !("is_linked_entity" in e4b), "PT91 · a class changed for an EM type: the class's keys leave");
    eq(M.replaceArrival(st1, deskC.connectors[0], M.arrivalOfPick(E19)).error, "ms.sameArrival", "PT91 · the same arrival: nothing to change");
    const P45 = items.find((i) => i.key === "prop:crm:P45_consists_of");
    const r5 = M.withLinkProperty(st1, deskC.connectors[0], P45, { name: "E.D." });
    eq(M.entryAt(r5.mapping, ["column_mappings", FREE]).link_cidoc, "crm:P45_consists_of", "PT91 · a property on a linked entity: its link_cidoc");
    const deskQ = { ...desk0, arrivals: [M.arrivalOfPick(quale)], connectors: [{ ...deskC.connectors[0], arrival: quale.key }] };
    eq(M.withLinkProperty({ ...st1, desk: deskQ }, deskQ.connectors[0], P45).error, "ms.propNeedsClass", "PT91 · a property on a quale: refused, said why");
    // 5 · taken away from the panel, with a note
    const r6 = M.removeWithNote(st1, deskC.connectors[0], { name: "E.D." }, "2026-12-21");
    ok(r6 && !r6.column_mappings[FREE] && M.notesOf(r6.excluded_columns[FREE]).some((n) => n.text.startsWith("Arrival removed")),
       "PT91 · an arrival taken away: the note says who and when, the field goes back with its notes");
    // 6 · the band: a voice of the subsystem gets a PROPOSAL, the edge stays
    const voicePath = ["column_mappings", "rapporti", "voices", "Copre"];
    const deskB = { ...desk0, band: [{ kind: "voice", source: "Copre", target: "overlies", target_kind: "edge", status: "certain", notes: [], path: voicePath, matrix: { edge: "is_after", reading: "after" } }] };
    const AP11 = edges.find((i) => i.key === "prop:crmarchaeo:AP11_has_physical_relation_to");
    const r7 = M.bandChange({ ...st, desk: deskB }, 0, AP11, { name: "E.D." }, "2026-12-21");
    ok(r7.proposal && !("edge_type" in M.entryAt(r7.mapping, voicePath)), "PT91 · a voice of pyArchInit: the edge is not changed (the subsystem decides)");
    eq(M.statusOf(M.entryAt(r7.mapping, voicePath)), "to_validate", "…the proposal is a note to validate on the voice");
    ok(M.notesOf(M.entryAt(r7.mapping, voicePath)).at(-1).text.includes("AP11"), "…naming what was chosen");
    ok(JSON.stringify(pya) === f.saved, "PT91 · the file read is never changed in place");
    // 7 · the arrival read backwards: rendered, its connectors and fields light up
    const { parseHTML } = await import("linkedom");
    const { document: doc, window: win } = parseHTML("<!doctype html><html><body></body></html>");
    win.requestAnimationFrame = () => 0;
    const deskR = { ...desk0, arrivals: [M.arrivalOfPick(E19), M.arrivalOfPick(quale)], connectors: [
      { id: "a→" + E19.key, column: "a", record: null, source_path: "a", arrival: E19.key, status: "to_validate", transforms: [], path: ["column_mappings", "a"] },
      { id: "b→" + E19.key, column: "b", record: null, source_path: "b", arrival: E19.key, status: "certain", transforms: [], path: ["column_mappings", "b"] },
      { id: "c→" + quale.key, column: "c", record: null, source_path: "c", arrival: quale.key, status: "certain", transforms: [], path: ["column_mappings", "c"] }] };
    const sel = { ...st, desk: deskR, selection: { kind: "arrival", key: E19.key } };
    const calls = [];
    const h = new Proxy({}, { get: (_t, k) => k === "glyph" ? () => "" : k === "describe" ? (key) => items.find((i) => i.key === key) ?? null : (...a) => calls.push([k, ...a]) });
    const root = M.renderStudio(doc, sel, h);
    doc.body.appendChild(root);
    eq([...root.querySelectorAll(".ms-field.selected")].map((x) => x.dataset.msField).sort(), ["::a", "::b"], "PT91 · an arrival selected: the fields that reach it light up");
    ok(root.querySelector(`[data-ms-arrival="${E19.key}"]`).classList.contains("selected"), "…the arrival too");
    eq(root.querySelectorAll("[data-ms-from]").length, 2, "…and the panel lists the entries that arrive there");
    ok(root.querySelector("[data-ms=selected]").textContent.includes(E19.note.slice(0, 30)), "…with the scope note of the class");
    root.querySelector(`[data-ms-arrival="${quale.key}"]`).dispatchEvent(new win.Event("click"));
    eq(calls.at(-1), ["select", { kind: "arrival", key: quale.key }], "PT91 · a click on an arrival selects it");
    root.querySelector('[data-ms-link="::c"]').dispatchEvent(new win.Event("click"));
    eq(calls.at(-1), ["openPicker", { mode: "connect", field: "::c" }], "PT91 · «Collega a…» on a field opens the selector");
    ok(root.querySelector("[data-ms=arrival-search]") && root.querySelector("[data-ms=band-search]"), "PT91 · a search at the head of the arrivals and of the band");
    const r8 = M.renderStudio(doc, { ...sel, arrivalSearch: "E19", selection: null }, h);
    ok(r8.querySelector(`[data-ms-arrival="${E19.key}"]`) && !r8.querySelector(`[data-ms-arrival="${quale.key}"]`), "PT91 · the search of the right column filters the arrivals");
    const r8b = M.renderStudio(doc, { ...sel, arrivalSearch: "oggetto fisico", selection: null }, h);
    ok(!r8b.querySelector(`[data-ms-arrival="${quale.key}"]`), "…by the words of the definition too");
    const pk = { ...sel, picker: { for: { mode: "connect", field: "::a" }, query: "AP11", hits: C.searchPicks(items, "AP11"), title: "x" } };
    const r9 = M.renderStudio(doc, pk, h);
    ok(r9.querySelector("[data-ms=picker] [data-ms-pick]")?.dataset.msPick.startsWith("prop:crmarchaeo:AP11"), "PT91 · the selector draws its hits, grouped, the best first");
    ok(r9.querySelector("[data-ms-pick-group]"), "…under their family");
  } else part("venv", "s3Dgraphy's pyArchInit mapping");
  if (existsSync(DER)) {
    // a link between records of an XML package: its property really changes
    const der = JSON.parse(await readFile(DER, "utf8"));
    const i = (der.record_links ?? []).findIndex((x) => x && typeof x === "object");
    if (i >= 0) {
      const desk = { counts: {}, families: [], excluded: [], connectors: [], arrivals: [],
        band: [{ kind: "record_link", source: "x", target: String(der.record_links[i].cidoc ?? der.record_links[i].edge_type), target_kind: "cidoc", status: "certain", notes: [], path: ["record_links", i] }] };
      const st = { ...M.emptyStudio("a"), file: { path: "d.json", mapping: der, saved: JSON.stringify(der) }, desk };
      const P46 = C.edgeCatalog("en").find((x) => x.key === "prop:crm:P46_is_composed_of");
      const r = M.bandChange(st, 0, P46, { name: "E.D." }, "2026-12-21");
      const e = M.entryAt(r.mapping, ["record_links", i]);
      ok(!r.proposal && e.cidoc === "crm:P46_is_composed_of" && !("edge_type" in e), "PT91 · a relation's arrival changed (a link between records): its property written");
      eq(M.statusOf(e), "to_validate", "…to validate, with a note");
    }
  } else part("sibling", "em-profiles' Derynia package");
  const i18nSrc = await readFile(new URL("../src/i18n.ts", import.meta.url), "utf8");
  for (const k of ["ms.linkTo", "ms.changeArrival", "ms.arrivingHere", "ms.pickSearch", "ms.bandVoiceTip", "ms.propNeedsClass", "ms.pg.crmarchaeo", "ms.pg.props", "ms.arrivalSearch", "ms.bandSearch"])
    eq((i18nSrc.match(new RegExp('"' + k.replace(/\./g, "\\.") + '"', "g")) ?? []).length, 2, `PT91 · ${k} in EN and IT`);
}

// ── window 2 ──
eq(I.whereText({ ...I.EMPTY_IMPORT, plan: { per_site: true, graphs: [{}, {}, {}], coverage: {} } }).length > 0, true, "where it goes, in words");

// ── MICRO-PT94 · the label composed (mapping grammar 1.9) ──
{
  const { spawnSync } = await import("node:child_process");
  const LABEL = { parts: [{ param: "site_code" }, { column: "area" }, { column: "settore" },
                          { parts: [{ column: "unita_tipo" }, { column: "us" }], separator: "" }], separator: "." };
  const MORE = { parts: [{ first_of: ["quota_abs", "quota_relativa"] }, { column: "us", pad: 4 },
                         { column: "area", replace: { "Area 1": "a1" }, case: "upper" }, { text: "x", case: "upper" }], separator: "|" };
  const ROWS = [{ area: "1", settore: "1", unita_tipo: "USM", us: "102", quota_abs: "", quota_relativa: "-0.20" },
                { area: "Area 1", settore: " ", unita_tipo: "US", us: "7", quota_abs: "488.27" },
                { area: "", settore: "", unita_tipo: "", us: "12a" }];
  const P = { site_code: "GT16" };
  const ts = { label: ROWS.map((r) => K.composeValue(LABEL, r, P)), more: ROWS.map((r) => K.composeValue(MORE, r, P)),
               bare: ROWS.map((r) => K.composeValue(LABEL, r, {})) };
  eq(ts.label, ["GT16.1.1.USM102", "GT16.Area 1.US7", "GT16.12a"], "PT94 · the label: empty parts fall with their dot");
  eq(ts.bare, ["1.1.USM102", "Area 1.US7", "12a"], "…no site code: the part falls, as before");
  eq(ts.more, ["-0.20|0102|1|X", "488.27|0007|A1|X", "012a|X"], "…first non-empty, zeros, substitution, case");
  // the mirror holds to the library: the same rows through s3Dgraphy
  const PY = new URL("../../../s3Dgraphy/.venv/bin/python", import.meta.url).pathname;
  const SRCPY = new URL("../../../s3Dgraphy/src", import.meta.url).pathname;
  if (existsSync(PY)) {
    const code = "import json,sys; from s3dgraphy import api; a=json.load(sys.stdin); " +
      "print(json.dumps({k: api.mapping_compose_preview(a[k], a['rows'], (a['p'] if k != 'bare' else {})) for k in ('label','more','bare')}))";
    const r = spawnSync(PY, ["-c", code], { input: JSON.stringify({ label: LABEL, more: MORE, bare: LABEL, rows: ROWS, p: P }),
                                            env: { ...process.env, PYTHONPATH: SRCPY }, encoding: "utf8" });
    if (r.status === 0) eq(JSON.parse(r.stdout.trim().split("\n").at(-1)), ts, "PT94 · the mirror gives the library's values (s3dgraphy.mappings.compose)");
    else ok(false, "PT94 · s3Dgraphy's Python answers: " + (r.stderr || "").slice(-300));
  } else part("venv", "the mirror of compose against the library");
  ok(K.checkCompose({ parts: [{ column: "us", eval: "1" }] }).some((e) => e.includes("unknown operation 'eval'")), "PT94 · an unknown operation is refused");
  ok(K.checkCompose({ parts: [{ param: "anno" }] }).length > 0, "…and an unknown parameter");
  eq(K.fromTemplate("{area}.{settore}.{unita_tipo}{us}"), { parts: [{ column: "area" }, { column: "settore" },
     { parts: [{ column: "unita_tipo" }, { column: "us" }], separator: "" }], separator: "." }, "PT94 · node_name_template is a composition");
  const chips = K.chipsOf(LABEL);
  eq(chips.map((c) => [K.chipText(c.part), c.joined]), [["⟨site_code⟩", false], ["area", false], ["settore", false], ["unita_tipo", false], ["us", true]], "PT94 · the label as chips, the type glued to the number");
  eq(K.specOf(chips, "."), LABEL, "…and back to the same composition");
  const lowered = K.specOf(K.withChipKey(chips, 3, "case", "lower"), ".");
  eq(K.composeValue(lowered, ROWS[0], P), "GT16.1.1.usm102", "PT94 · a case set on one part");
  eq(K.specOf(K.withChipKey(chips, 4, "joined", false), "."), { ...LABEL, parts: [...LABEL.parts.slice(0, 3), { column: "unita_tipo" }, { column: "us" }] }, "…a part un-glued gets its separator");
  if (existsSync(S3D)) {
    const pya = JSON.parse(await readFile(S3D, "utf8"));
    const lab = K.labelOf(pya);
    ok(lab && !lab.fromTemplate && JSON.stringify(lab.compose) === JSON.stringify(LABEL), "PT94 · pyArchInit 1.7.0: its label is name_compose with the site's code");
    const old = JSON.parse(JSON.stringify(pya)); delete old.table_settings.name_compose;
    ok(K.labelOf(old).fromTemplate, "…an older mapping: its template read as one");
    const w = K.withLabel(pya, lowered);
    ok(w.table_settings.node_name_template === pya.table_settings.node_name_template && w.table_settings.name_compose.parts[3].parts[0].case === "lower", "PT94 · a label written: name_compose, the template kept");
    ok(JSON.stringify(pya.table_settings.name_compose) === JSON.stringify(LABEL), "…the file read never changed in place");
    // rendered: the box of the label on the file's panel, three rows of the example
    const { parseHTML } = await import("linkedom");
    const { document: doc, window: win } = parseHTML("<!doctype html><html><body></body></html>");
    win.requestAnimationFrame = () => 0;
    const calls = [];
    const h = new Proxy({}, { get: (_t, k) => k === "glyph" ? () => "" : k === "describe" ? () => null : (...a) => calls.push([k, ...a]) });
    const fields = Object.keys(ROWS[0]).map((name) => ({ name, samples: ROWS.map((r) => r[name] ?? "") }));
    const st = { ...M.emptyStudio("a"), file: { path: "x.json", mapping: pya, saved: JSON.stringify(pya) },
                 desk: { counts: M.countNotes(pya), arrivals: [], connectors: [], excluded: [], families: [], band: [] },
                 examples: [{ path: "demo.sqlite", format: "sqlite", table: "us_table", fields }], selection: { kind: "file" }, labelCode: "GT16" };
    const root = M.renderStudio(doc, st, h);
    doc.body.appendChild(root);
    const box = root.querySelector("[data-ms=label]");
    ok(box, "PT94 · the file's panel shows the label of the units");
    eq([...box.querySelectorAll("[data-ms-label-row]")].map((x) => x.dataset.msLabelRow), ts.label, "…on three true rows of the example, with the site's code");
    eq(box.querySelectorAll("[data-ms-label-part]").length, 5, "…one chip per part");
    const add = box.querySelector("[data-ms=label-add]");
    ok([...add.querySelectorAll("option")].some((o) => o.value === "column:quad_par"), "…the parts chosen from the columns");
    const pick = (sel, v) => { for (const o of sel.querySelectorAll("option")) { if (o.getAttribute("value") === v) o.setAttribute("selected", ""); else o.removeAttribute("selected"); } };
    pick(add, "column:quad_par");
    add.dispatchEvent(new win.Event("change"));
    eq(calls.at(-1)[0], "setLabel", "PT94 · a part added writes the label");
    eq(calls.at(-1)[1].parts.at(-1), { column: "quad_par" }, "…as the last part");
    pick(box.querySelector("[data-ms-label-case='3']"), "lower");
    box.querySelector("[data-ms-label-case='3']").dispatchEvent(new win.Event("change"));
    eq(K.composeValue(calls.at(-1)[1], ROWS[0], P), "GT16.1.1.usm102", "PT94 · a case chosen on a chip");
    const none = M.renderStudio(doc, { ...st, selection: null }, h);
    ok(none.querySelector("[data-ms=label]"), "…and with nothing selected too");
  } else part("venv", "s3Dgraphy's pyArchInit mapping");
  // window 2: the site's code asked once at import
  const plan = { format: "sqlite", per_site: true, graphs: [{ name: "Scavo A", id: "scavo_a" }, { name: "Scavo B", id: "scavo_b" }],
                 coverage: { covered: [], excluded: [], out: [], total: 0, ratio: 1 }, asks: ["site_code"], label_sample: ["1.1.US1"] };
  const { parseHTML } = await import("linkedom");
  const { document: d2 } = parseHTML("<!doctype html><html><body><div id=h></div></body></html>");
  const host = d2.getElementById("h");
  const got = [];
  I.renderImport(host, { ...I.EMPTY_IMPORT, path: "db.sqlite", mapping: { path: "m.json", ratio: 1, covered: 1, total: 1 }, plan,
                         siteCodes: { "Scavo A": "SA" } }, new Proxy({}, { get: (_t, k) => (...a) => got.push([k, ...a]) }));
  eq([...host.querySelectorAll("[data-mi-site-code]")].map((x) => [x.dataset.miSiteCode, x.value]), [["Scavo A", "SA"], ["Scavo B", ""]], "PT94 · the import asks the site's code, once per site");
  ok(host.querySelector("[data-mi=site-codes]").textContent.includes("1.1.US1"), "…with the labels of the first rows");
  eq(I.siteCodeOptions({ siteCodes: { "Scavo A": "SA", "Scavo B": " " } }), { site_codes: { "Scavo A": "SA" } }, "PT94 · the options sent: the codes given, by site");
  eq(I.siteCodeOptions({ siteCodes: { "": "GT16" } }), { site_code: "GT16" }, "…one graph: site_code");
  eq(I.siteCodeOptions({}), {}, "…none given: nothing sent, the labels as before");
  const i18nSrc = await readFile(new URL("../src/i18n.ts", import.meta.url), "utf8");
  for (const k of ["ms.label", "ms.labelTip", "ms.labelPreview", "ms.labelAdd", "ms.labelSiteCode", "mi.siteCode", "mi.siteCodeTip", "mi.duplicates"])
    eq((i18nSrc.match(new RegExp('"' + k.replace(/\./g, "\\.") + '"', "g")) ?? []).length, 2, `PT94 · ${k} in EN and IT`);
}

// ── the fence: no type, no edge, no class written in the two modules ──
for (const file of ["mapping-studio.ts", "mapping-import.ts", "mapping-compose.ts"]) {
  const source = await readFile(`${SRC}${file}`, "utf8");
  for (const name of ["StratigraphicUnit", "EpochNode", "DocumentNode", "PropertyNode", "has_property", "is_after",
                      "overlies", "equals", "US", "USVs", "AuthorNode", "E55_Type", "CRMarchaeo", "HDT-O"]) {
    ok(!Sorg.nomina(source, name), `${file} never names ${name}: the arrivals are the library's`);
  }
}
console.log(`check-mapping-studio: ${checks} checks ok`);
