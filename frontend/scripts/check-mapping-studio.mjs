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

const SRC = new URL("../src/", import.meta.url).pathname;
const load = async (file) => {
  const b = await esbuild.build({ entryPoints: [`${SRC}${file}`], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const M = await load("mapping-studio.ts");
const I = await load("mapping-import.ts");
let checks = 0;
const ok = (c, what) => { assert.ok(c, what); checks++; };
const eq = (got, want, what) => { assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`); checks++; };

const S3D = new URL("../../../s3Dgraphy/src/s3dgraphy/mappings/pyarchinit/pyarchinit_us_mapping.json", import.meta.url);
const DER = new URL("../../../em-profiles/profiles/starc/data/mappings/derynia_object.json", import.meta.url);
const OLD = process.env.PT83_PYA_169 ?? "/tmp/pt83/pyarchinit_us_mapping_1.6.9.json";

// ── the counters ──
if (existsSync(OLD)) {
  const old = JSON.parse(await readFile(OLD, "utf8"));
  eq(M.countNotes(old), { certain: 9, uncertain: 44, to_validate: 15, missing: 31 }, "pyArchInit 1.6.9: 9 · 44 · 15 · 31");
} else console.log("  (the 1.6.9 copy is absent: PT83_PYA_169)");
if (existsSync(S3D)) {
  const pya = JSON.parse(await readFile(S3D, "utf8"));
  eq(M.countNotes(pya), { certain: 9, uncertain: 44, to_validate: 16, missing: 31 }, "pyArchInit 1.6.10: «Uguale a» to validate");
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
  // connectors
  const desk = { counts: M.countNotes(pya), families: ["qualia", "graph"], band: [], excluded: [{ column: "inclusi", status: "uncertain", path: ["excluded_columns", "inclusi"] }],
    arrivals: [{ key: "quale:color", label: "color", family: "qualia", glyph: null, detail: "", used: 1, column: { node_type: "X", property_name: "color" } },
               { key: "graph:filter", label: "filter", family: "graph", glyph: null, detail: "", used: 1, column: null }],
    connectors: [{ id: "colore→quale:color", column: "colore", record: null, source_path: "colore", arrival: "quale:color", status: "certain", transforms: [], path: ["column_mappings", "colore"] }] };
  const st = { ...M.emptyStudio("a"), file: f, desk };
  const c1 = M.connect(st, "::inclusi", "quale:color");
  ok(c1.mapping && M.entryAt(c1.mapping, ["column_mappings", "inclusi"])?.property_name === "color", "an excluded column dragged onto an arrival travels, with the library's keys");
  ok(!("inclusi" in c1.mapping.excluded_columns), "…and leaves excluded_columns");
  eq(M.notesOf(M.entryAt(c1.mapping, ["column_mappings", "inclusi"])).length, M.notesOf(pya.excluded_columns.inclusi).length, "…its notes kept");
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
  const back = M.disconnect({ ...st, file: { ...f, mapping: c1.mapping } }, { ...desk.connectors[0], column: "inclusi", path: ["column_mappings", "inclusi"] });
  ok(back && !back.column_mappings.inclusi && back.excluded_columns.inclusi.notes.length, "a connector taken away goes back to excluded_columns with its notes");
  // the page for the table
  const page = M.forTablePage({ ...st, desk: { ...desk, band: [{ kind: "voice", source: "Uguale a", target: "equals", target_kind: "edge", status: "to_validate", notes: [], path: ["column_mappings", "rapporti", "voices", "Uguale a"] }] } }, new Date("2026-12-19"));
  ok(page.includes("open items for the table") && page.includes("Uguale a") && page.includes("to validate") && page.includes('lang="en"'),
     "the page for the table is in English, with the voice to validate");
  ok(!page.includes(">certain</span></td>"), "…and lists no certain entry");
} else console.log("  (the sibling s3Dgraphy checkout is absent)");
if (existsSync(DER)) {
  const der = JSON.parse(await readFile(DER, "utf8"));
  eq(M.countNotes(der), { certain: 67, uncertain: 90, to_validate: 38, missing: 1 }, "Derynia (starc 0.4.3): the notes not closed, as the library counts them");
  // a package: an XML field already connected gets a second entry on its path
  const desk = { counts: {}, families: [], band: [], excluded: [], connectors: [],
    arrivals: [{ key: "class:crm:E55_Type", label: "crm:E55_Type", family: "cidoc", glyph: null, detail: "", used: 0, column: { cidoc: "crm:E55_Type", is_linked_entity: true } }] };
  const st = { ...M.emptyStudio("a"), file: { path: "d.json", mapping: der, saved: JSON.stringify(der) }, desk };
  const c = M.connect(st, "decoration::DecorationType", "class:crm:E55_Type");
  ok(c.mapping && c.mapping.records[1].column_mappings["DecorationType#2"]?.source_path === "DecorationType", "an XML field reaches a second arrival: a second entry on its path");
}

// ── window 2 ──
eq(I.whereText({ ...I.EMPTY_IMPORT, plan: { per_site: true, graphs: [{}, {}, {}], coverage: {} } }).length > 0, true, "where it goes, in words");

// ── the fence: no type, no edge, no class written in the two modules ──
for (const file of ["mapping-studio.ts", "mapping-import.ts"]) {
  const source = await readFile(`${SRC}${file}`, "utf8");
  for (const name of ["StratigraphicUnit", "EpochNode", "DocumentNode", "PropertyNode", "has_property", "is_after",
                      "overlies", "equals", "US", "USVs", "AuthorNode", "E55_Type", "CRMarchaeo", "HDT-O"]) {
    ok(!Sorg.nomina(source, name), `${file} never names ${name}: the arrivals are the library's`);
  }
}
console.log(`check-mapping-studio: ${checks} checks ok`);
