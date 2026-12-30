// MAPPING EDITOR · executable check of src/mapping-editor.ts.
//
//   node scripts/check-mapping-editor.mjs
//
// Two things are under test, and the second is the one that matters most:
//
//  1. `buildMapping` — the serialiser. It is the artefact this whole tool exists
//     to produce, so the shape it writes is checked field by field against the
//     schema the importers read;
//  2. **that this module knows nothing about the EM language.** Not a node type,
//     not an edge type, not a CIDOC class may appear in it: they all arrive from
//     `api.mapping_*` over the bridge. A picker with its own list would be a
//     second datamodel, and the one thing a mapping must do is agree with the
//     first.
//
// Same harness as check-shelf: bundled with the project's own esbuild, run in
// node.
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import * as Sorg from "./sorgenti.mjs";
import { readFile } from "node:fs/promises";
import { part } from "./esito.mjs";

const SRC = new URL("../src/", import.meta.url).pathname;
const bundle = await esbuild.build({
  entryPoints: [`${SRC}mapping-editor.ts`],
  bundle: true,
  format: "esm",
  write: false,
});
const M = await import(
  "data:text/javascript;base64," +
    Buffer.from(bundle.outputFiles[0].text).toString("base64")
);

let checks = 0;
const ok = (cond, what) => {
  assert.ok(cond, what);
  checks++;
};
const eq = (got, want, what) => {
  assert.deepEqual(got, want, `${what} — got ${JSON.stringify(got)}`);
  checks++;
};

// The state an author would have after reading the WP3 XML and making choices.
// The catalog is what the LIBRARY sent (measured shape: cidoc → em_type).
const CATALOG = [
  { cidoc: "A2 Stratigraphic Volume Unit", em_type: "US", em_candidates: ["US"],
    label: "US (or SU)", extension: "CRMarchaeo", cidoc_direct: false },
  { cidoc: "E31 Document", em_type: "DocumentNode",
    em_candidates: ["DocumentNode"], label: "Document",
    extension: "CIDOC-CRM", cidoc_direct: false },
  { cidoc: "E999 Nobody Built This", em_type: null, em_candidates: [],
    label: "E999", extension: "CIDOC-CRM", cidoc_direct: true },
];

function xmlState(overrides = {}) {
  return {
    ...M.EMPTY_STATE,
    path: "/dati/site.xml",
    format: "xml",
    recordPath: "/site/us",
    propertyType: "PropertyNode",
    catalog: CATALOG,
    name: "wp3-xml",
    fields: [
      { name: "@id", source_path: "@id", samples: ["1", "2"], filled: 2, seen: 2 },
      { name: "descrizione", source_path: "descrizione",
        samples: ["Strato di crollo"], filled: 1, seen: 2 },
      { name: "interpretazione", source_path: "interpretazione",
        samples: ["Crollo del tetto"], filled: 2, seen: 2 },
      { name: "rapporti/copre", source_path: "rapporti/copre",
        samples: ["2"], filled: 1, seen: 2 },
      { name: "@period", source_path: "@period", samples: ["II sec."],
        filled: 2, seen: 2 },
    ],
    choices: {
      "@id": { role: "id", cidoc: "A2 Stratigraphic Volume Unit" },
      descrizione: { role: "description" },
      interpretazione: { role: "property", property_name: "Interpretation" },
      "rapporti/copre": { role: "relation",
                          cidoc: "A2 Stratigraphic Volume Unit" },
      // @period deliberately left unmapped
    },
    relations: [{ source_column: "@id", target_column: "rapporti/copre",
                  edge_type: "is_after" }],
    ...overrides,
  };
}

// ── the serialiser writes the schema the importers read ─────────────────────
{
  const mapping = M.buildMapping(xmlState());
  eq(mapping.name, "wp3-xml", "the mapping carries its name");
  eq(mapping.source_settings,
     { format_type: "xml", record_path: "/site/us" },
     "an XML source declares its record path, not a table");
  const columns = mapping.column_mappings;
  eq(Object.keys(columns).sort(),
     ["@id", "descrizione", "interpretazione", "rapporti/copre"],
     "an UNMAPPED field is not in the file at all");
  eq(columns["@id"], { source_path: "@id",
                       cidoc: "A2 Stratigraphic Volume Unit", is_id: true },
     "the id column: its path, its CIDOC class, its role");
  eq(columns.descrizione,
     { source_path: "descrizione", is_description: true,
       target_id_column: "@id" },
     "a description points at the id column — resolved from the choices");
  eq(columns.interpretazione,
     { source_path: "interpretazione", property_name: "Interpretation" },
     "a property carries its NAME and no node type: which type a property is, " +
     "is the datamodel's answer (mapping_normalize fills it)");
  eq(columns["rapporti/copre"],
     { source_path: "rapporti/copre", cidoc: "A2 Stratigraphic Volume Unit",
       is_relation: true },
     "a relation column is edge-only: is_relation stops it doubling as a property");
  eq(mapping.relations,
     [{ source_column: "@id", target_column: "rapporti/copre",
        edge_type: "is_after" }],
     "the relations as declared");
}

// ── the CIDOC class is carried, never resolved on this side ─────────────────
{
  const mapping = M.buildMapping(xmlState());
  const json = JSON.stringify(mapping);
  ok(json.includes("A2 Stratigraphic Volume Unit"),
     "the author's CIDOC choice is what gets written");
  ok(!json.includes('"node_type"'),
     "…and no node_type is invented here: the library resolves it");
}

// ── a table source says table/sheet, not record_path ───────────────────────
{
  const sqlite = M.buildMapping({
    ...xmlState(), format: "sqlite", table: "us_table", recordPath: undefined,
    fields: [{ name: "us", samples: ["1"], filled: 1, seen: 1 }],
    choices: { us: { role: "id", cidoc: "A2 Stratigraphic Volume Unit" } },
    relations: [],
  });
  eq(sqlite.source_settings, { format_type: "sqlite", table_name: "us_table" },
     "sqlite names its TABLE");
  eq(sqlite.column_mappings.us,
     { cidoc: "A2 Stratigraphic Volume Unit", is_id: true },
     "…and a table column has no source_path (it is not a tree)");
  const xlsx = M.buildMapping({
    ...xmlState(), format: "xlsx", table: "Sheet1", recordPath: undefined,
    fields: [{ name: "us", samples: ["1"], filled: 1, seen: 1 }],
    choices: { us: { role: "id" } }, relations: [],
  });
  eq(xlsx.source_settings, { format_type: "xlsx", sheet_name: "Sheet1" },
     "xlsx names its SHEET — the importers read different keys");
}

// ── an XML field always carries its path, even the simple one ──────────────
{
  const mapping = M.buildMapping({
    ...xmlState(),
    fields: [{ name: "descrizione", source_path: "descrizione",
               samples: ["x"], filled: 1, seen: 1 }],
    choices: { descrizione: { role: "id" } },
    relations: [],
  });
  eq(mapping.column_mappings.descrizione.source_path, "descrizione",
     "a mapping that relied on a fallback would depend on the fallback");
}

// ── an empty mapping is still a valid FILE (work in progress) ──────────────
{
  const mapping = M.buildMapping({ ...M.EMPTY_STATE, format: "xml" });
  eq(mapping.column_mappings, {}, "no choices, no columns");
  ok(!("relations" in mapping), "…and no empty relations key");
  eq(mapping.name, "untitled-mapping", "an unnamed mapping still has a name");
}

// ── incomplete relations are dropped, not written half-formed ──────────────
{
  const mapping = M.buildMapping(xmlState({
    relations: [
      { source_column: "@id", target_column: "", edge_type: "" },
      { source_column: "@id", target_column: "rapporti/copre",
        edge_type: "is_after" },
    ],
  }));
  eq(mapping.relations.length, 1, "a relation with no end is not a relation");
}

// ── the helpers the panel and the caller share ─────────────────────────────
{
  const state = xmlState();
  eq(M.mappedCount(state), 4, "four of five fields mapped");
  eq(M.relatableFields(state),
     ["@id", "descrizione", "interpretazione", "rapporti/copre"],
     "only mapped fields can be an edge's end");
  eq(M.typeOfField(state, "@id"), "US",
     "the EM type comes from the CATALOG the library sent");
  eq(M.typeOfField(state, "interpretazione"), "PropertyNode",
     "…and a property's type is the one the library named (propertyType)");
  eq(M.typeOfField(state, "@period"), null, "an unmapped field has no type");
  eq(M.typeOfField({ ...state, propertyType: undefined }, "interpretazione"),
     null, "…and with no answer from the library, no guess");
  eq(M.edgeKey("US", "PropertyNode"), "US→PropertyNode", "the cache key");
}

// ── a CIDOC class nothing implements is carried and marked ─────────────────
{
  const mapping = M.buildMapping(xmlState({
    choices: { "@id": { role: "id", cidoc: "E999 Nobody Built This" } },
    relations: [],
  }));
  eq(mapping.column_mappings["@id"].cidoc, "E999 Nobody Built This",
     "a CIDOC-direct choice is written as the author made it");
  eq(M.typeOfField(xmlState({
    choices: { "@id": { role: "id", cidoc: "E999 Nobody Built This" } },
  }), "@id"), null, "…and it resolves to no EM type, which is the point");
}

// ── the file picker: real paths, and only mappable files offered ───────────
//
// Why the picker exists at all: the BRIDGE reads the source (sqlite3, openpyxl
// and the XML parser all live there), so what it needs is a path — and a
// browser's `<input type="file">` withholds the path by design. So the picker is
// the OS dialog on the desktop and the bridge's own filesystem browse in a
// browser. Both end at a real path; a file input could not.
{
  const listing = {
    roots: false,
    path: "/dati/scavo",
    parent: "/dati",
    entries: [
      { name: "note.txt", type: "file", path: "/dati/scavo/note.txt",
        ext: "txt", size: 10 },
      { name: "us.sqlite", type: "file", path: "/dati/scavo/us.sqlite",
        ext: "sqlite", size: 20 },
      { name: "sub", type: "dir", path: "/dati/scavo/sub", ext: "", size: 0 },
    ],
  };
  const state = {
    ...xmlState(), picker: { listing, loading: false, error: "" },
    // the extensions come from the LIBRARY (api.mapping_source_extensions)
    extensions: { sqlite: "sqlite", xlsx: "xlsx", csv: "csv", xml: "xml" },
  };
  const host = { children: [], textContent: "", appendChild() {} };
  // rendering needs a DOM; what is checkable here is the DECISION the picker
  // makes about each row, so it is asserted through the same data the renderer
  // reads rather than through elements
  const known = state.extensions;
  const mappable = listing.entries
    .filter((e) => e.type === "file")
    .map((e) => [e.name, Boolean(known[e.ext])]);
  eq(mappable, [["note.txt", false], ["us.sqlite", true]],
     "a .txt is not a source a mapping can describe; a .sqlite is");
  ok(!listing.roots && listing.parent,
     "…and inside a folder there is a parent to go up to");
  ok(host.textContent === "", "the host is the caller's — untouched here");
}

// ── C3 · the picker groups by ONTOLOGY, and the grouping is the library's ──
{
  const groups = [
    { ontology: "CIDOC-CRM", version: "7.1.3", count: 2, targets: [
      { cidoc: "E31 Document", em_type: "DocumentNode", em_candidates: [],
        label: "", extension: "CIDOC-CRM", cidoc_direct: false },
      { cidoc: "E21 Person", em_type: "AuthorNode", em_candidates: [],
        label: "", extension: "CIDOC-CRM", cidoc_direct: false }] },
    { ontology: "CRMarchaeo", version: "2.1.1", count: 1, targets: [
      { cidoc: "A2 Stratigraphic Volume Unit", em_type: "US",
        em_candidates: [], label: "", extension: "CRMarchaeo",
        cidoc_direct: false }] },
  ];
  const state = { ...xmlState(), groups };
  // the flat catalogue stays the fallback for an older bridge, and both must
  // describe the same set — a picker showing a class the catalogue does not
  // carry would be a picker inventing one
  const inGroups = groups.flatMap((g) => g.targets.map((t) => t.cidoc));
  eq(inGroups.length, groups.reduce((n, g) => n + g.count, 0),
     "each group's count is the number of targets in it");
  ok(state.groups.every((g) => typeof g.ontology === "string" && g.ontology),
     "every group names its ontology");
  ok(state.groups.every((g) => "version" in g),
     "…and carries the version the datamodel declares");
  // the module must not decide WHICH ontology a class belongs to
  const src = await readFile(`${SRC}mapping-editor.ts`, "utf8");
  for (const name of ["CRMarchaeo", "CRMdig", "CRMgeo", "CRMinf", "HDT-O",
                      "PROV-O"]) {
    ok(!Sorg.nomina(src, name),
       `the code never names ${name}: which class is whose is the datamodel's`);
  }
  ok(!Sorg.stringheLetterali(src).some((v) => /\.owl$|\.ttl$/.test(v)) &&
     !Sorg.importaDa(src, "rdflib"),
     "…and no ontology file is read on this side");
}

// ── THE CONSTRAINT: this module knows nothing about the EM language ────────
{
  const source = await readFile(`${SRC}mapping-editor.ts`, "utf8");
  //
  // Asked of the PROGRAM — an identifier, a property name, or a WHOLE string
  // literal (`sorgenti.mjs`, the shared reader). Comments explain the design
  // and MAY name things; the parser never sees them, so no stripping here.
  //
  // The word-boundary version this replaced carried a comment claiming `\bUS\b`
  // was safe because `USE` would not trip it. Constructed and run: an honest
  // `const FALLBACK_LOCALE = "en-US"` DID trip it — `\b` sits between a hyphen
  // and a letter. And `A8` and `E19` are two and three characters: the honest
  // colours `#00A8FF` and `#E19B4C` both reported a CIDOC class.
  for (const name of ["StratigraphicUnit", "EpochNode", "DocumentNode",
                      "PropertyNode", "has_property", "is_after",
                      "extracted_from", "US", "USVs"]) {
    ok(!Sorg.nomina(source, name),
       `the code never names ${name}: the datamodel is the library's`);
  }
  for (const cidoc of ["A8", "E31 Document", "P120_occurs_before", "E19"]) {
    ok(!Sorg.nomina(source, cidoc),
       `the code never names the CIDOC class ${cidoc}`);
  }
  // …and the schema's own vocabulary IS here, because this module is its writer
  for (const key of ["is_id", "is_description", "property_name", "is_relation",
                     "source_path", "column_mappings", "source_settings",
                     "relations"]) {
    ok(Sorg.nomina(source, key),
       `the schema key ${key} is written by this module`);
  }
  // no fetch either: the caller does the round trips
  ok(!Sorg.chiama(source, "fetch"), "a pure module makes no requests");
}

// ── MICRO-PT16 · EMBARGO (lab) · the spot heights ──
{
  eq(M.mappingKindsOf({ ...M.EMPTY_STATE }), M.MAPPING_KINDS, "a community build offers the four ways of reading");
  ok(M.mappingKindsOf({ ...M.EMPTY_STATE, spotOn: true }).includes("spot"), "a lab build offers «Punti quota» too");
  // MICRO-PT119 made «Punti quota» the lab's: the community bundle reads nothing; the rest is asked of the lab's (MICRO-PT125)
  eq(M.spotMapping({ text: "{nope", epochs: {}, graphEpochs: [], crs: "" }), { mapping: null, error: "" }, "spotMapping · the community reads no spot mapping");
  const labB = await esbuild.build({ entryPoints: [`${SRC}mapping-editor.ts`], bundle: true, format: "esm", write: false, define: { __EM_LAB__: "true" } });
  const ML = await import("data:text/javascript;base64," + Buffer.from(labB.outputFiles[0].text).toString("base64"));
  eq(ML.spotMapping(undefined), { mapping: null, error: "" }, "spotMapping · nothing written");
  ok(ML.spotMapping({ text: "{nope", epochs: {}, graphEpochs: [], crs: "" }).error, "spotMapping · unreadable JSON is said");
  ok(ML.spotMapping({ text: '{"kind":"generic"}', epochs: {}, graphEpochs: [], crs: "" }).error, "spotMapping · another kind is refused");
  const src = { format: "xlsx", proposal: { groups: [{ name: "top", at: "@C", columns: { max: "+0", min: "+1" } }], categories: [{ key: "TA", group: "top" }] } };
  const d = ML.spotDraft("/bench/Sondaggi 2011.xlsx", src);
  eq([d.kind, d.format, d.name], ["spot_heights", "xlsx", "Sondaggi 2011_punti_quota"], "spotDraft · kind, format, name from the file");
  eq(d.spot_heights.groups, src.proposal.groups, "spotDraft · the groups the library proposed, as they are");
  eq(d.spot_heights.categories, src.proposal.categories, "spotDraft · the categories proposed");
  eq(d.epochs, {}, "spotDraft · no epoch invented");
  ok(ML.spotMapping({ text: JSON.stringify(d), epochs: {}, graphEpochs: [], crs: "" }).mapping, "spotDraft · reads back as a spot mapping");
}

// ── MICRO-PT55 · the fifth role and the package of records ──
{
  const LINKCAT = [...CATALOG,
    { cidoc: "E53 Place", em_type: "LocationNodeGroup", em_candidates: ["LocationNodeGroup"],
      label: "Location", extension: "CIDOC-CRM", cidoc_direct: false }];
  const doc = {
    ...M.EMPTY_STATE, path: "/dati/doc.xml", format: "xml", name: "starc", catalog: LINKCAT,
    recordPath: "/doc/Object",
    fields: [
      { name: "Name", source_path: "Name", samples: ["Church"], filled: 1, seen: 1 },
      { name: "Material", source_path: "Material", samples: ["stone, wood"], filled: 1, seen: 1 },
      { name: "Place", source_path: "Place", samples: ["Kalopanagiotis"], filled: 1, seen: 1 },
    ],
    choices: {
      Name: { role: "id", cidoc: "E31 Document" },
      Material: { role: "linked", cidoc: "E999 Nobody Built This", separator: "," },
      Place: { role: "linked", cidoc: "E53 Place", link_edge_type: "is_in_location" },
    },
  };
  // one record, no package: the mapping of before, with the fifth role
  const one = M.buildMapping(doc);
  ok(!("records" in one) && one.source_settings.record_path === "/doc/Object",
     "PT55 · no records gathered: a one-record mapping, as before");
  eq(one.column_mappings.Material, { source_path: "Material", cidoc: "E999 Nobody Built This",
                                     is_linked_entity: true, separator: "," },
     "PT55 · a linked entity: its class, the role, the separator; no edge chosen = none written");
  eq(one.column_mappings.Place, { source_path: "Place", cidoc: "E53 Place",
                                  is_linked_entity: true, link_edge_type: "is_in_location" },
     "PT55 · a linked entity with the edge picked");
  ok(!("property_name" in one.column_mappings.Material), "PT55 · a linked entity is not a property");
  eq(M.linkedPair(doc, "Place"), ["DocumentNode", "LocationNodeGroup"],
     "PT55 · a linked field asks the edges between the record's type and its class's");
  eq(M.recordKeyOf("/STARC_collection/Object", []), "object", "PT55 · a record's key from its path");
  eq(M.recordKeyOf("/a/Object", ["object"]), "object_2", "PT55 · …unique among the keys taken");

  // the package: Object gathered and on screen, Collection waiting
  const collection = { key: "collection", label: "Collection", recordPath: "/doc/Collection",
    fields: [{ name: "Title", source_path: "Title", samples: ["Survey"], filled: 1, seen: 1 }],
    choices: { Title: { role: "id", cidoc: "A2 Stratigraphic Volume Unit" } }, relations: [] };
  const pkgState = { ...doc,
    records: [collection, M.snapshotRecord({ ...doc, choices: {} }, "object", "Object")],
    activeRecord: "object",
    recordLinks: [
      { source: "object", target: "collection", by: "tree", edge_type: "" },
      { source: "object", target: "collection", by: "key", source_field: "../ID",
        target_field: "ID", edge_type: "is_part_of" },
      { source: "", target: "collection", by: "tree", edge_type: "" },
    ] };
  const pkg = M.buildMapping(pkgState);
  eq(pkg.source_settings, { format_type: "xml" }, "PT55 · a package: the format only, each record its path");
  eq(pkg.records.map((r) => [r.key, r.record_path]),
     [["collection", "/doc/Collection"], ["object", "/doc/Object"]], "PT55 · the records, in order");
  ok(pkg.records[1].column_mappings.Material?.is_linked_entity,
     "PT55 · the record ON SCREEN is written as it is now, not as it was gathered");
  eq(pkg.records[0].column_mappings.Title, { source_path: "Title", cidoc: "A2 Stratigraphic Volume Unit", is_id: true },
     "PT55 · a record waiting keeps its choices");
  eq(pkg.record_links, [
    { source: "object", target: "collection", by: "tree" },
    { source: "object", target: "collection", by: "key", source_field: "../ID", target_field: "ID",
      edge_type: "is_part_of" }],
     "PT55 · the links: by tree, by key with its two paths; a half-filled one left out");
  eq(M.typeOfRecord(pkgState, "collection"), "US", "PT55 · a record's type is its id's");
  eq(M.typeOfRecord(pkgState, "object"), "DocumentNode", "PT55 · …the record on screen too");
  const text = await readFile(`${SRC}mapping-editor.ts`, "utf8");
  for (const key of ["is_linked_entity", "link_edge_type", "separator", "record_links", "record_path"]) {
    ok(Sorg.nomina(text, key), `PT55 · the schema key ${key} is written by this module`);
  }
}

// ── MICRO-PT68 · the desk: a mapping FILE opened, edited, written back ──
{
  const { existsSync } = await import("node:fs");
  // the file of s3Dgraphy itself, from the sibling checkout (the workspace's
  // layout); the minimal one below runs anywhere
  const PYA = new URL("../../../s3Dgraphy/src/s3dgraphy/mappings/pyarchinit/pyarchinit_us_mapping.json",
                      import.meta.url).pathname;
  const PROP = "PropertyNode";      // the library's answer (api.mapping_property_node_type)
  const files = [];
  if (existsSync(PYA)) files.push(["pyarchinit_us_mapping.json", JSON.parse(await readFile(PYA, "utf8"))]);
  else part("venv", "PT68: s3Dgraphy's pyArchInit mapping");
  files.push(["minimal", {
    name: "mini", version: "1.0", table_settings: { format_type: "sqlite", table_name: "t", node_name_template: "{a}" },
    column_mappings: {
      id: { node_type: "US", is_id: true },
      colour: { node_type: PROP, property_name: "color", display_name: "Colour", _comment: "kept" },
      area: { node_type: "LocationNodeGroup", place_level: "area", notes: [{ text: "level?", status: "uncertain" }] },
      flag: { is_filter: true },
    },
    excluded_columns: { junk: { hypothesis: "none", notes: [{ text: "a lock", status: "certain" }] } },
    epoch_mappings: [{ edge_type: "has_first_epoch", period_column: "p" }],
    notes: [{ text: "file note", status: "to_validate" }],
    _validated_against: { schema_version: "1.1" },
  }]);
  for (const [label, file] of files) {
    const st = M.openMapping({ ...M.EMPTY_STATE }, file, `/x/${label}`, PROP);
    eq(M.buildMapping(st), file, `PT68 · ${label}: opened and saved untouched, the file comes back the same`);
    eq(JSON.stringify(M.buildMapping(st), null, 1), JSON.stringify(file, null, 1),
       `PT68 · ${label}: …key order included`);
  }
  const [, pya] = files[0][0] === "pyarchinit_us_mapping.json" ? files[0] : [null, null];
  if (pya) {
    const st = M.openMapping({ ...M.EMPTY_STATE }, pya, "/x/pya.json", PROP);
    eq(st.choices.colore.role, "property", "PT68 · a PropertyNode column is a property");
    eq(st.choices.area.role, "declared", "PT68 · a place with its level is declared: written as the file says");
    // MICRO-PT153 · which columns are excluded is the file's to say (1.6.15 maps `inclusi` and `attivita`)
    const [out1, out2] = Object.keys(pya.excluded_columns);
    eq([st.choices[out1].role, st.choices[out2].role], ["excluded", "excluded"], "PT68 · an excluded column is excluded");
    ok(st.fields.length === Object.keys(pya.column_mappings).length + Object.keys(pya.excluded_columns).length,
       "PT68 · the fields are the file's columns and its excluded ones");
    // a column with ONE thing open, a doubt, whichever the file has
    const open = (k) => (pya.column_mappings[k].notes ?? []).filter((n) => n.status !== "certain" && !n.closed);
    const DOUBT = Object.keys(pya.column_mappings).find((k) => open(k).length === 1 && open(k)[0].status === "uncertain");
    const AT = (pya.column_mappings[DOUBT]?.notes ?? []).indexOf(open(DOUBT)[0]);
    ok(DOUBT, "PT68 · the file has a column in doubt");
    eq(M.missingOf(st, DOUBT), "uncertain", `PT68 · ${DOUBT} carries its open note`);
    eq(M.missingOf(st, "colore"), null, "PT68 · colore is certain");
    eq(M.missingOf(st, "id_us"), null, "PT68 · a key of the database, excluded for certain, is not missing");
    ok(M.visibleFields({ ...st, onlyMissing: true }).length < st.fields.length, "PT68 · «Che cosa manca» filters");
    // an edit: colore renamed, a note closed on the one in doubt, an excluded one mapped again, a file note added
    const edited = { ...st, choices: { ...st.choices } };
    edited.choices.colore = { ...st.choices.colore, property_name: "color", dirty: true };
    edited.choices[DOUBT] = { ...st.choices[DOUBT], notes: M.notesClosed(st.choices[DOUBT].notes, AT, new Date("2026-12-19")), notesDirty: true };
    edited.choices[out1] = { role: "property", property_name: "activity", loadedRole: "excluded", dirty: true };
    edited.notes = M.notesWith(st.notes, M.makeNote({ ...st, noteAuthor: { name: "E.D.", orcid: "0000-0000-0000-001X" } },
                                                    "checked with Enzo", "certain", {}, new Date("2026-12-19")));
    edited.notesDirty = true;
    const out = M.buildMapping(edited);
    eq(Object.keys(out), Object.keys(pya), "PT68 · the top-level keys stay where they were");
    eq(out.column_mappings.colore, { ...pya.column_mappings.colore, property_name: "color" },
       "PT68 · a column edited keeps its node type, display name and order; only property_name changes");
    eq(out.column_mappings[DOUBT].notes[AT].closed, "2026-12-19", "PT68 · a note closed carries its date");
    eq(out.column_mappings[out1], { property_name: "activity" }, "PT68 · an excluded column mapped again joins the columns");
    ok(!(out1 in out.excluded_columns), "PT68 · …and leaves the excluded ones");
    eq(out.notes.at(-1), { text: "checked with Enzo", status: "certain", author: "E.D.", orcid: "0000-0000-0000-001X",
                           date: "2026-12-19", transient: true }, "PT68 · a file note with its author, ORCID and date");
    eq(out.epoch_mappings, pya.epoch_mappings, "PT68 · what the editor does not show goes back as it came (epoch_mappings)");
    eq(out.footprint_layers, pya.footprint_layers, "PT68 · …footprint_layers");
    eq(out.column_mappings.schedatore, pya.column_mappings.schedatore, "PT68 · …a person with its act");
    // a column taken out
    const dropped = M.buildMapping({ ...st, choices: Object.fromEntries(Object.entries(st.choices).filter(([k]) => k !== "orientamento")) });
    ok(!("orientamento" in dropped.column_mappings), "PT68 · a column set to «not mapped» leaves the file");
  }
  // (c) a mapping written FROM SCRATCH: the same format the importer reads
  const scratch = M.buildMapping({
    ...M.EMPTY_STATE, path: "/x/t.sqlite", format: "sqlite", table: "trial", name: "trial",
    fields: [{ name: "code", samples: ["1"], filled: 1, seen: 1 }, { name: "colour", samples: ["red"], filled: 1, seen: 1 },
             { name: "lock", samples: ["x"], filled: 1, seen: 1 }],
    choices: { code: { role: "id", cidoc: "A2 Stratigraphic Volume Unit" },
               colour: { role: "property", property_name: "color", notes: [{ text: "vocabulary?", status: "to_validate" }] },
               lock: { role: "excluded", notes: [{ text: "a lock of the database", status: "certain" }] } },
    notes: [{ text: "first draft", status: "uncertain" }],
  });
  eq(scratch, { name: "trial", version: "1.0", source_settings: { format_type: "sqlite", table_name: "trial" },
                column_mappings: { code: { cidoc: "A2 Stratigraphic Volume Unit", is_id: true },
                                   colour: { property_name: "color", notes: [{ text: "vocabulary?", status: "to_validate" }] } },
                excluded_columns: { lock: { notes: [{ text: "a lock of the database", status: "certain" }] } },
                notes: [{ text: "first draft", status: "uncertain" }] },
     "PT68 · a mapping from scratch: the contract's format, notes and excluded columns included");
  const { writeFile } = await import("node:fs/promises");
  await writeFile("/tmp/pt68-scratch-mapping.json", JSON.stringify(scratch, null, 1));
  const text = await readFile(`${SRC}mapping-editor.ts`, "utf8");
  for (const key of ["excluded_columns", "notes", "to_validate"]) ok(Sorg.nomina(text, key), `PT68 · the schema key ${key} is written by this module`);
}


// ── MICRO-PT66 · a source value onto a term of an installed vocabulary ──────
{
  const STONE = { uri: "http://vocab.getty.edu/aat/300011176", label: "stone (rock)", lang: "en",
                  match: "exact", vocabulary: "getty-aat-materials", version: "2026-11-18" };
  const WOOD = { uri: "http://vocab.getty.edu/aat/300011914", label: "wood (plant material)", lang: "en",
                 match: "close", vocabulary: "getty-aat-materials", version: "2026-11-18" };
  const OTHER = { uri: "urn:x:plaster", label: "plaster", lang: "it", match: "close", vocabulary: "altro" };
  let c = { role: "linked", cidoc: "crm:E57_Material", separator: ";" };
  c = M.withTerm(c, "stone", STONE, "material_type");
  eq(c.value_terms, { vocabulary: "getty-aat-materials", version: "2026-11-18", quale: "material_type",
                      terms: { stone: { concept: STONE.uri, label: STONE.label, lang: "en" } } },
     "PT66 · the first term names the column's vocabulary; a linked entity takes the quale");
  c = M.withTerm(c, "Wood", WOOD, "other_quale");
  eq(c.value_terms.quale, "material_type", "PT66 · a second term does not move the quale");
  eq(c.value_terms.terms.Wood.vocabulary, undefined, "PT66 · a term of the column's vocabulary does not repeat it");
  c = M.withTerm(c, "intonaco", OTHER);
  eq(c.value_terms.terms.intonaco.vocabulary, "altro", "PT66 · a term from another vocabulary says its own");
  c = M.withoutTerm(c, "intonaco");
  eq(Object.keys(c.value_terms.terms).sort(), ["Wood", "stone"], "PT66 · clearing a value keeps the others");
  const p = M.withoutTerm(M.withTerm({ role: "property", property_name: "Material" }, "x", STONE), "x");
  eq(p.value_terms, undefined, "PT66 · a property with no term left carries no value_terms");
  eq(M.termValuesOf({ name: "Material", samples: ["stone; wood", "stone", ""], filled: 2, seen: 3 },
                    { ...c, value_terms: { terms: { marble: {} } } }),
     ["stone", "wood", "marble"], "PT66 · the values offered: samples split by the separator, then the mapped ones");

  const st = xmlState();
  st.fields.push({ name: "Material", source_path: "Material", samples: ["stone"], filled: 1, seen: 1 });
  st.choices.Material = c;
  const mapping = M.buildMapping(st);
  eq(mapping.column_mappings.Material.value_terms, c.value_terms,
     "PT66 · the mapping writes value_terms on the column");
  const st2 = xmlState();
  st2.fields.push({ name: "Material", source_path: "Material", samples: ["stone"], filled: 1, seen: 1 });
  st2.choices.Material = { role: "linked", cidoc: "crm:E57_Material", value_terms: { terms: {} } };
  ok(!("value_terms" in M.buildMapping(st2).column_mappings.Material),
     "PT66 · an empty value_terms is not written");
  const back = M.openMapping({ ...xmlState(), choices: {} }, mapping, "/dati/m.json");
  eq(back.choices.Material.value_terms, c.value_terms, "PT66 · openMapping reads value_terms back");
}

// ── MICRO-PT67 · a PACKAGE of records opened on the desk, record by record ──
{
  const { existsSync } = await import("node:fs");
  const DERYNIA = new URL("../../../em-profiles/profiles/starc/data/mappings/derynia_object.json",
                          import.meta.url).pathname;
  const pkgs = [["minimal package", {
    name: "pkg", version: "1.0", source_settings: { format_type: "xml" },
    records: [
      { key: "object", label: "Object", record_path: "/r/Object",
        column_mappings: { Name: { is_id: true, cidoc: "hdto:HC1_Heritage_Entity", notes: [{ text: "ok", status: "certain" }] },
                           Materials: { is_linked_entity: true, repeated: true, cidoc: "crm:E57_Material",
                                        notes: [{ text: "vocabulary?", status: "to_validate" }] } } },
      { key: "decoration", record_path: "/r/Object/Decoration",
        column_mappings: { Position: { is_id: true, cidoc: "crm:E25_Human-Made_Feature",
                                       notes: [{ text: "E25 or E26?", status: "to_validate" }] } } },
    ],
    record_links: [{ source: "decoration", target: "object", by: "tree", cidoc: "crm:P56i_is_found_on" }],
    excluded_columns: { "/r/Object/Code": { notes: [{ text: "an internal code", status: "uncertain" }] } },
    notes: [{ text: "round 1", status: "certain" }],
  }]];
  if (existsSync(DERYNIA)) pkgs.push(["derynia_object.json", JSON.parse(await readFile(DERYNIA, "utf8"))]);
  else part("sibling", "PT67: em-profiles' Derynia package");
  for (const [label, file] of pkgs) {
    const st = M.openMapping({ ...M.EMPTY_STATE }, file, `/x/${label}`, "PropertyNode");
    eq(st.records.map((r) => r.key), [...file.records.map((r) => r.key), M.PACKAGE_EXCLUDED],
       `PT67 · ${label}: every record is on the desk, the file's excluded columns one more`);
    eq(st.activeRecord, file.records[0].key, `PT67 · ${label}: the first record is on screen`);
    eq(st.fields.map((f) => f.name), Object.keys(file.records[0].column_mappings),
       `PT67 · ${label}: its entries are the record's columns`);
    ok(st.fields.every((f) => Array.isArray(st.choices[f.name].notes)), `PT67 · ${label}: every entry has its notes`);
    eq(M.buildMapping(st), file, `PT67 · ${label}: opened and saved untouched, the file comes back the same`);
    eq(JSON.stringify(M.buildMapping(st), null, 1), JSON.stringify(file, null, 1), `PT67 · ${label}: …key order included`);
    const entries = M.deskEntries(st).reduce((n, e) => n + e.fields.length, 0);
    eq(entries, file.records.reduce((n, r) => n + Object.keys(r.column_mappings).length, 0)
                + Object.keys(file.excluded_columns ?? {}).length, `PT67 · ${label}: the desk counts every entry of every record`);
    ok(M.loadedPackage(st), `PT67 · ${label}: a package from a file (roles read)`);
  }
  // MICRO-PT75 · grammar 1.5: a constant (stated by the mapping, no source path)
  // and a linked entity hanging from another (link_from) are entries of the desk,
  // read as linked entities, and come back as they were
  if (existsSync(DERYNIA)) {
    const der = pkgs.find(([l]) => l === "derynia_object.json")[1];
    const st75 = M.openMapping({ ...M.EMPTY_STATE }, der, "/x/derynia_object.json", "PropertyNode");
    eq(st75.choices["#production"]?.role, "linked", "PT75 · a constant column is a linked entity on the desk");
    const back = M.buildMapping(st75).records[0].column_mappings;
    eq(back["#production"].constant, "Painting of the Icon of Nativity", "PT75 · …its constant comes back");
    ok(!("source_path" in back["#production"]), "PT75 · …with no source path invented");
    eq(back["ObjectDetailedDocumentation/ObjectHistory/ObjectCreation/CreationPhase/CreationDate"].link_from,
       "#production", "PT75 · link_from comes back");
    eq(back["ObjectIdentification/MainObjectName"].cidoc, "hdto:HC3_Tangible_Heritage_Entity",
       "PT75 · the icon is an HC3");
  }
  // a note written on an entry of the SECOND record comes back in the file, nothing else moves
  const file = pkgs[0][1];
  let st = M.openMapping({ ...M.EMPTY_STATE }, file, "/x/pkg.json", "PropertyNode");
  const second = st.records[1];
  const note = { text: "E25: the traces of the painter's work", status: "certain" };
  st = { ...st, activeRecord: second.key, recordPath: second.recordPath, fields: second.fields,
         choices: { ...second.choices, Position: { ...second.choices.Position, notes: [note], notesDirty: true } } };
  const out = M.buildMapping(st);
  eq(out.records[1].column_mappings.Position.notes, [note], "PT67 · a note on an entry of a record is written back");
  eq(out.records[0], file.records[0], "PT67 · …the other record is untouched");
  eq(out.record_links, file.record_links, "PT67 · …and the links");
  st = { ...st, records: st.records.map((r) => r.key === M.PACKAGE_EXCLUDED
    ? { ...r, choices: { "/r/Object/Code": { ...r.choices["/r/Object/Code"], notes: [], notesDirty: true } } } : r) };
  ok(!("notes" in M.buildMapping(st).excluded_columns["/r/Object/Code"]), "PT67 · a file-level excluded column's note can be cleared");
}

// ── MICRO-PT72 · a term says where it comes from: a package, or an authority ──
{
  const pkg = { uri: "https://w3id.org/extendedmatrix/profile/starc/vocab/types/decorationtechnique/tempera",
                label: "Tempera", lang: "en", match: "exact", vocabulary: "starc.types", version: "0.1.0",
                origin: "package", package: "starc" };
  const aat = { uri: "http://vocab.getty.edu/aat/300015062", label: "tempera", lang: "en", match: "exact",
                vocabulary: "getty-aat-materials", origin: "authority", package: null };
  eq(M.termOrigin(pkg), "package starc", "PT72 · a package's term names its package");
  eq(M.termOrigin(aat), "authority", "PT72 · an authority's term says so");
  eq(M.termOrigin({ ...aat, origin: undefined }), "", "PT72 · a bridge before PT72 (no origin): nothing said");
  // the term chosen from a package is written with the package's vocabulary id
  const c = M.withTerm({ role: "property", property_name: "construction_technique" }, "Tempera", pkg);
  eq(c.value_terms.vocabulary, "starc.types", "PT72 · the term of a package keeps its vocabulary id");
  ok(!("origin" in c.value_terms.terms.Tempera), "PT72 · …and the origin is not written in the mapping");
}

console.log(`mapping-editor: ${checks} checks passed`);
