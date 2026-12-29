/**
 * THE MAPPING EDITOR — authoring the JSON that importers apply.
 *
 * StratiMiner's twin, and the pairing is the design: StratiMiner turns a folder
 * of sources into a graph THROUGH a reviewable table; this turns a source's
 * shape into a **mapping file** that importers then apply, dynamically or baked.
 * One makes a graph, the other makes an instrument. Both are one-shot tools that
 * exist to produce an artefact and get out of the way — which is why this is a
 * floating tool («Read with a mapping»: the EMtree's auxiliary files and StratiMiner
 * open it; File ▸ Import ▸ Table with a mapping… opens its small sister since PT83)
 * and not a window you arrange a project around.
 *
 * The gesture: drop in a source (a table or an XML) → see every field with three
 * of its values → say for each what it MEANS → say how the fields connect →
 * export the JSON.
 *
 * ## What this module does not know
 *
 * Not one node type, not one edge type, not one CIDOC class is written in this
 * file. They all arrive in `state` from `api.mapping_*` over the bridge:
 *
 *   · the field list and its samples          → `mapping_source_fields`
 *   · the classes on offer, CIDOC-first        → `mapping_target_catalog`
 *   · the edges legal between two of them      → `mapping_allowed_edges`
 *   · whether the result is coherent           → `mapping_validate`
 *
 * That is not tidiness. A picker with its own list of types is a second
 * datamodel, and the single thing this editor exists to produce is a file that
 * agrees with the first — so `scripts/check-mapping-editor.mjs` reads this source
 * and fails if a type name appears in it.
 *
 * The one string this file DOES have to carry is the schema's own vocabulary
 * (`is_id`, `property_name`, `relations`, …): those are the mapping FORMAT, which
 * is what this module is a writer for.
 *
 * Pure module: no DOM queries outside the host it is given, no fetch. The caller
 * does the round trips and hands the answers back in `state`.
 */

import { LAB } from "./features";
import { t } from "./i18n";
import { localDay } from "./local-day";

// ── what the library told us ────────────────────────────────────────────────

export interface MappingField {
  name: string;
  /** XML only: the path this field lives at, relative to the record */
  source_path?: string;
  samples: string[];
  /** how many of the sampled records actually had a value */
  filled: number;
  seen: number;
}

export interface CidocTarget {
  cidoc: string;
  /** the EM node type that implements it, or null → CIDOC-direct */
  em_type: string | null;
  em_candidates: string[];
  label: string;
  extension: string;
  cidoc_direct: boolean;
  /** MICRO-PT54 · the declared value the node gets to BE this class (E22
   *  Human-Made Object → a work whose scale is building); absent otherwise */
  via?: Record<string, string>;
}

export interface EdgeOption {
  edge_type: string;
  label: string;
  cidoc: string;
}

/** The catalogue GROUPED BY ONTOLOGY, as the library sends it.
 *
 *  Which class belongs to which ontology is the datamodel's answer, not this
 *  side's: CIDOC-CRM · CRMarchaeo · CRMdig · CRMgeo · CRMinf · HDT-O · PROV-O,
 *  each with the version the datamodel declares. A picker that grouped by its own
 *  rule would be a second opinion about the ontology somebody is committing to. */
export interface TargetGroup {
  ontology: string;
  version: string;
  count: number;
  targets: CidocTarget[];
}

export interface EdgeGroup {
  ontology: string;
  version: string;
  count: number;
  edges: EdgeOption[];
}

export interface Verdict {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

// ── what the author decided ─────────────────────────────────────────────────

/** The ROLE a field plays. Five, and they are the schema's own five — not a
 *  taxonomy invented here:
 *
 *   · `id`          → `is_id`: this field identifies the record
 *   · `description` → `is_description` + `target_id_column`
 *   · `property`    → `property_name`: a PropertyNode hung off the record
 *   · `relation`    → `is_relation`: the value NAMES another record (an edge)
 *   · `linked`      → `is_linked_entity` (MICRO-PT55): the value is an ENTITY
 *                     of its own — a node of the class picked, made or found
 *                     by name, linked to the record by the edge picked
 *                     (`link_edge_type`); a list in one value is one node per
 *                     item with the declared `separator`
 *
 *  …plus the empty role: not mapped. Which is the default, because a source has
 *  columns nobody wants and pretending otherwise is how mappings grow noise. */
export type FieldRole = "" | "id" | "description" | "property" | "relation" | "linked"
  /** MICRO-PT68 · a column OPENED from a file whose shape this editor does not
   *  author (a place with its level, a person with an act, a document, a
   *  filter, an identity passthrough…): written back exactly as the file says */
  | "declared"
  /** MICRO-PT68 · a column said NOT to travel: `excluded_columns`, with the
   *  note that says why (mapping schema 1.1) */
  | "excluded";

export interface FieldChoice {
  role: FieldRole;
  /** the CIDOC class the author picked (the picker is CIDOC-first) */
  cidoc?: string;
  /** a property's name in the graph — defaults to the field's own name */
  property_name?: string;
  /** MICRO-PT55 · a linked entity: the edge from the record to it ("" = the
   *  library's generic link), and the separator of a list in one value */
  link_edge_type?: string;
  separator?: string;
  /** MICRO-PT68 · the NOTES of this entry (mapping schema 1.1) */
  notes?: MappingNote[];
  /** MICRO-PT66 · source values mapped onto TERMS of an installed vocabulary
   *  (mapping schema 1.2, s3Dgraphy `mappings.value_terms`) */
  value_terms?: ValueTermsDraft;
  /** MICRO-PT68 · a column opened from a file: the role it had there, and
   *  whether its mapping (`dirty`) or its notes (`notesDirty`) were touched —
   *  an untouched column is written back exactly as it was read */
  loadedRole?: FieldRole;
  dirty?: boolean;
  notesDirty?: boolean;
}

// ── MICRO-PT66 · a value onto a term of a vocabulary (schema 1.2) ───────────

/** A term as the mapping writes it: the concept's URI, the label and language
 *  the author saw; vocabulary/version only when they differ from the column's. */
export interface TermDraft { concept: string; label: string; lang: string; vocabulary?: string; version?: string }
/** `value_terms` of a column: keyed by the SOURCE value, as the source writes it. */
export interface ValueTermsDraft {
  vocabulary?: string;
  version?: string;
  /** a linked entity: the quale whose PropertyNode carries the term */
  quale?: string;
  terms: Record<string, TermDraft>;
}
/** A candidate term (the bridge's /vocab/search, s3Dgraphy authorities). */
export interface TermCandidate { uri: string; label: string; lang: string; match: string; vocabulary: string; version?: string;
  /** MICRO-PT72 · where the term comes from: a vocabulary an installed package
   *  carries (`package`, its id) or one installed by itself (an authority) */
  origin?: "package" | "authority"; package?: string | null }

/** MICRO-PT72 · «pacchetto starc» / «autorità» — where a candidate term comes
 *  from, said beside it (pure, for the checks). */
export function termOrigin(c: TermCandidate): string {
  if (c.origin === "package" && c.package) return t("pt72.me.origin.package", { package: c.package });
  if (c.origin === "authority") return t("pt72.me.origin.authority");
  return "";
}

/** The choice with `value` mapped onto `candidate` — pure, for the checks. The
 *  column's vocabulary is the first one chosen; a term from another vocabulary
 *  says its own. A linked entity takes `quale` when it has none yet. */
export function withTerm(choice: FieldChoice, value: string, c: TermCandidate, quale?: string): FieldChoice {
  const vt: ValueTermsDraft = clone(choice.value_terms ?? { terms: {} });
  if (!vt.vocabulary) { vt.vocabulary = c.vocabulary; if (c.version) vt.version = c.version; }
  const term: TermDraft = { concept: c.uri, label: c.label, lang: c.lang };
  if (c.vocabulary !== vt.vocabulary) { term.vocabulary = c.vocabulary; if (c.version) term.version = c.version; }
  vt.terms = { ...vt.terms, [value]: term };
  if (choice.role === "linked" && !vt.quale && quale) vt.quale = quale;
  return { ...choice, value_terms: vt };
}

/** The choice with `value` no longer mapped (the column keeps the others). */
export function withoutTerm(choice: FieldChoice, value: string): FieldChoice {
  if (!choice.value_terms) return choice;
  const vt = clone(choice.value_terms);
  delete vt.terms[value];
  return { ...choice, value_terms: Object.keys(vt.terms).length || vt.quale ? vt : undefined };
}

/** The source values a column shows for mapping: its samples (split by the
 *  linked entity's separator) and the values already mapped. */
export function termValuesOf(field: MappingField, choice: FieldChoice): string[] {
  const out: string[] = [];
  const add = (v: string) => { const x = v.trim(); if (x && !out.includes(x)) out.push(x); };
  for (const s of field.samples) {
    if (!s) continue;
    if (choice.role === "linked" && choice.separator) s.split(choice.separator).forEach(add); else add(s);
  }
  for (const k of Object.keys(choice.value_terms?.terms ?? {})) add(k);
  return out;
}

// ── MICRO-PT68 · the notes of a mapping (schema 1.1) ────────────────────────
//
// The state of an entry and what a note may ask are the mapping FORMAT's words
// (s3Dgraphy `mappings.annotations`: NOTE_STATUSES, NOTE_REQUESTS), not the EM
// language's: this module writes them as it writes `is_id`.

export type NoteStatus = "certain" | "uncertain" | "to_validate" | "missing";
export const NOTE_STATUSES: readonly NoteStatus[] = ["certain", "uncertain", "to_validate", "missing"];
export type NoteRequest = "glyph" | "class" | "property";

export interface MappingNote {
  text: string;
  status: NoteStatus;
  author?: string;
  orcid?: string;
  /** ISO YYYY-MM-DD */
  date?: string;
  /** closes when the entry is decided */
  transient?: boolean;
  /** the ISO date it was closed: history, no longer an open item */
  closed?: string;
  /** the key of the entry the note speaks of (`property_name`, `cidoc`…) */
  about?: string;
  request?: NoteRequest;
}

/** What s3Dgraphy can do with a class or a property the mapping uses — the
 *  library's answer (`api.mapping_capabilities`), drawn as it comes. */
export interface Capability {
  term: string;
  via: string;
  kind: "class" | "property" | "edge" | "quale";
  in_registry: boolean;
  compact?: string | null;
  family?: string | null;
  em_types?: string[];
  glyph?: "own" | "family" | "none";
  quale?: string | null;
  edges?: string[];
}

/** One thing still open in a mapping (`api.mapping_open_items`). */
export interface OpenItem {
  kind: "note" | "excluded" | "unmapped";
  where?: string;
  column?: string | null;
  status?: string;
  text?: string;
  about?: string;
  request?: string;
}

/** A note still asks something: not closed and not certain. */
export const isOpenNote = (n: MappingNote): boolean => !n.closed && n.status !== "certain";

/** The state of an entry: the status of its latest open note, else certain —
 *  the same rule as the library's `annotations.status_of`. */
export function noteStatusOf(notes: MappingNote[] | undefined): NoteStatus {
  const open = (notes ?? []).filter(isOpenNote);
  return open.length ? (open[open.length - 1].status ?? "uncertain") : "certain";
}

/** MICRO-PT55 · ONE RECORD of a package: an element of the tree that is one
 *  kind of entity (Collection, Object, the models, the devices…), with its own
 *  fields, choices and relations. The record on screen is the `activeRecord`;
 *  the others wait here, as they were left. */
export interface PackageRecord {
  key: string;
  label?: string;
  recordPath: string;
  fields: MappingField[];
  choices: Record<string, FieldChoice>;
  relations: RelationDraft[];
}

/** MICRO-PT55 · a link between two kinds of record: by POSITION in the tree
 *  (the closest record of the other kind), or by KEY (a field of one holds the
 *  value of a field of the other; a path may climb with `../`). */
export interface RecordLinkDraft {
  source: string;
  target: string;
  by: "tree" | "key";
  source_field?: string;
  target_field?: string;
  edge_type: string;
}

export interface RelationDraft {
  source_column: string;
  target_column: string;
  edge_type: string;
}

export interface MappingEditorState {
  /** the source on screen */
  path: string;
  /** DEV29 B7 · the mappings s3Dgraphy's registry knows (`api.registered_mappings`) */
  registered?: Array<{ name: string; display_name?: string; description?: string; format?: string; sheet?: string; type?: string }>;
  /** DEV29 B7 · the registered mappings this source looks like, best first
   *  (`api.recognise_mapping`, via `sheet_header`'s `recognised`) */
  recognised?: Array<{ name: string; display_name?: string; header_row?: number; matched?: number; of?: number }>;
  format: string;
  /** tables/sheets (a table source) — which one, and which exist */
  table?: string;
  tables?: string[];
  /** CAMPAGNA · a spreadsheet: the row that holds the header (1-based), the
   *  row the bridge PROPOSES (the first with every column filled), and the
   *  first rows, for the choice */
  headerRow?: number;
  headerProposal?: number;
  headerPreview?: string[][];
  /** TRADUZIONI · the language the source is written in (a BCP 47 tag; "" = as
   *  the study), and the study's own — when they differ, the nodes are born
   *  with `data.lang` (s3Dgraphy `source_lang`) */
  sourceLang?: string;
  studyLang?: string | null;
  /** the languages offered, with their names, from the caller */
  languages?: Array<{ value: string; label: string }>;
  /** XML: which element is one RECORD, and the candidates the library found */
  recordPath?: string;
  recordPaths?: Array<{ path: string; count: number }>;
  fields: MappingField[];
  catalog: CidocTarget[];
  /** the same catalogue, grouped by ontology — what the picker draws */
  groups?: TargetGroup[];
  /** the legal edges for the relation being edited, grouped the same way */
  edgeGroups?: Record<string, EdgeGroup[]>;
  choices: Record<string, FieldChoice>;
  relations: RelationDraft[];
  /** MICRO-PT55 · the PACKAGE: the records gathered so far (empty or absent =
   *  a one-record mapping, written as before), which one is on screen, and the
   *  links between them */
  records?: PackageRecord[];
  activeRecord?: string;
  recordLinks?: RecordLinkDraft[];
  /** the edges legal for the relation being edited, keyed `src→tgt` */
  edgeOptions: Record<string, EdgeOption[]>;
  /** `{extension: format}` — which files are mappable, from the library. Drives
   *  the native dialog's filter AND the browser's greying, so "can this be a
   *  source?" has one answer. */
  extensions?: Record<string, string>;
  /** THE FILE PICKER, when it is open. On the desktop this stays null and the OS
   *  dialog does the job; in a browser the path cannot come from
   *  `<input type=file>` (it withholds it by design), so this is a real
   *  filesystem browse served by the bridge — the same `/fs/list` the Storage
   *  window shows, with the sidebar Blender's File View has. */
  picker?: {
    listing: FsListing | null;
    loading: boolean;
    error: string;
    /** Home, the user folders, the volumes — computed by the bridge from the
     *  machine (`/fs/places`), never configured. */
    places: FsPlace[];
    /** the folders the bridge serves — Blender's "Bookmarks" */
    bookmarks: FsPlace[];
    /** `whole-disk` or `roots`: WHAT is reachable, so the panel can say why a
     *  place is greyed instead of letting a click 403 */
    scope: string;
    /** the folders visited in this session, most recent first */
    recent: string[];
    /** where we came from, for the ← button */
    history: string[];
    /** the name filter, and how the list is ordered */
    filter: string;
    sort: "name" | "date" | "size";
    /** the path bar's text while it is being typed */
    typed: string;
  } | null;
  name: string;
  /** the node type a PROPERTY column produces — the LIBRARY's answer
   *  (`api.mapping_property_node_type`), carried so that asking for the legal
   *  edges of a property end does not need a literal on this side */
  propertyType?: string;
  verdict: Verdict | null;
  /** the last apply, as the library reported it */
  applied: Record<string, unknown> | null;
  busy: string;
  note: string;
  /** MICRO-UN-POSTO · who filled the editor. File ▸ Importa ▸ Tabella con
   *  mappatura opens it empty (`file`); a row of the EMtree brings its auxiliary
   *  file (`aux`); StratiMiner brings its proposals (`stratiminer`: AI data, to
   *  be verified). One editor, three ways of filling it. */
  from?: { kind: "file" | "aux" | "stratiminer"; label?: string; auxId?: string };
  /** how the source is read: a mapping written here (the columns below), a
   *  mapping file, a mapping the registry knows, or none (an EM table, read as
   *  it is — and a folder of resources) */
  mappingKind?: MappingKind;
  mappingPath?: string;
  mappingName?: string;
  /** where it lands: a new graph, or the graph open now */
  target?: "new" | "this";
  /** the graph open now, by name — absent when there is none */
  hostLabel?: string;
  /** how it enters: ONE vocabulary for the whole application (`LANDINGS`) */
  landing?: Landing;
  /** a provisional apply on the graph open now, still to be written or removed */
  trial?: { injector: string; nodes: number } | null;
  /** MICRO-PT16 · EMBARGO (lab) · «Punti quota» offered among the ways of reading */
  spotOn?: boolean;
  spot?: SpotState;
  /** MICRO-PT68 · THE DESK: a mapping FILE opened for editing — its path and
   *  the JSON as it was read. `buildMapping` writes back onto it: what this
   *  editor does not touch (epoch_mappings, footprint_layers, an act's kind, a
   *  comment…) goes back as it came. Absent: a mapping written from scratch. */
  loaded?: { path: string; mapping: Record<string, unknown>; name?: string } | null;
  /** the file's own notes, and whether they were touched */
  notes?: MappingNote[];
  notesDirty?: boolean;
  /** the relations as the file had them (a changed list is written; the same
   *  list leaves the file's own, comments included) */
  loadedRelations?: RelationDraft[];
  /** what s3Dgraphy can do with each column's classes and properties, and what
   *  is still open — the library's answers for the mapping on screen */
  capabilities?: Record<string, Capability[]>;
  openItems?: OpenItem[];
  /** the targets of the contract that fail (a quale em.json lacks…) */
  targets?: string[];
  /** «Che cosa manca»: only the fields still open */
  onlyMissing?: boolean;
  /** who writes a note here (the identity of the session) */
  noteAuthor?: { name?: string; orcid?: string };
  /** MICRO-PT94 · options of the import a table mapping takes (the site's
   *  code: site_code | site_codes), set by the import window */
  importOptions?: Record<string, unknown>;
}

/** MICRO-PT16 · a table of SPOT HEIGHTS (cores, map readings, testimonies): the
 *  mapping is s3Dgraphy's kind `spot_heights` (importer.spot_heights), written
 *  here as its JSON — the groups of columns, the categories, the sentinels, the
 *  vocabulary — proposed from the table by the library (`propose`), confirmed
 *  by the person; the table category → epoch is chosen at import among the
 *  graph's epochs, never invented. */
export interface SpotState {
  /** what the table holds (`api.spot_heights_source`) */
  source?: { format?: string; header?: string[]; letters?: string[]; rows?: number; geometry?: string | null;
             note?: string | null; positions?: number;
             /** the library's proposal: groups by name ({key} templates) or a list, the categories found */
             proposal?: { groups?: unknown; categories?: unknown[] } } | null;
  /** the mapping as JSON text (edited here) */
  text: string;
  /** the category → epoch chosen at import (an id of the graph, or null = none) */
  epochs: Record<string, string | null>;
  /** the epochs of the target graph */
  graphEpochs: Array<{ id: string; name: string; start?: number | null; end?: number | null }>;
  /** the CRS of the positions, when the mapping does not say it */
  crs: string;
  /** the first rows read → the nodes that will be born */
  preview?: SpotPreview | null;
  /** the import's report, in words */
  report?: string;
  error?: string;
}
export interface SpotPreview {
  records?: Array<{ row: number; key: string; readings?: unknown[]; position?: unknown }>;
  categories?: Array<{ key: string; label?: string; count?: number }>;
  epochs?: Array<{ key: string; said: unknown; epoch: string | null; source: string; unresolved: boolean }>;
  nodes?: { documents: number; extractors: number; units: number; regions: number; campaigns: number };
  absent?: number; inverted?: unknown[]; unknown_codes?: unknown[]; missing_columns?: string[];
  vocabulary?: { scheme?: string; version?: string } | null;
}

/** the spot mapping in the text, or why it is not one ("" = none written) */
export function spotMapping(sp: SpotState | undefined): { mapping: Record<string, unknown> | null; error: string } {
  if (!LAB) return { mapping: null, error: "" };   // MICRO-PT119 · the lab's
  const text = sp?.text?.trim() ?? "";
  if (!text) return { mapping: null, error: "" };
  try {
    const m = JSON.parse(text) as Record<string, unknown>;
    if (!m || typeof m !== "object" || m.kind !== "spot_heights") return { mapping: null, error: t("pt16.me.notSpot") };
    return { mapping: m, error: "" };
  } catch (e) {
    return { mapping: null, error: e instanceof Error ? e.message : String(e) };
  }
}
/** the draft of a spot mapping from what the library proposed for the table */
export function spotDraft(path: string, source: SpotState["source"]): Record<string, unknown> {
  const name = (path.split(/[\\/]/).pop() || "spot").replace(/\.[^.]+$/, "");
  return {
    kind: "spot_heights", name: `${name}_punti_quota`, format: source?.format ?? "",
    spot_heights: {
      prefix: name.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 16) || "pq",
      record: { key: "", document: "", campaign: "", source: "", note: "" },
      heights: "absolute", absent: [0, "0", "0.00", ""],
      groups: source?.proposal?.groups ?? [], categories: source?.proposal?.categories ?? [],
    },
    epochs: {},
  };
}

export type MappingKind = "authored" | "file" | "registry" | "none" | "spot";
export const MAPPING_KINDS: readonly MappingKind[] = ["authored", "file", "registry", "none"];
/** MICRO-PT16 · the kinds a lab build offers: «Punti quota» too */
export const mappingKindsOf = (state: MappingEditorState): readonly MappingKind[] =>
  state.spotOn ? [...MAPPING_KINDS, "spot"] : MAPPING_KINDS;

/**
 * THE THREE WAYS A TABLE ENTERS A GRAPH — one vocabulary, used by the editor,
 * the EMtree and every message (`land.<key>`, it/en/de):
 *
 *  · `volatile` — «Provvisoria»: in the graph, in blue, out of the saved file
 *    until it is written in;
 *  · `baked` — «Scritta nel grafo»: written in, saved with the document;
 *  · `attached` — «Allegata come file ausiliario»: kept on the graph as a source
 *    with a life (re-read when the file changes, written in when agreed); its
 *    nodes are provisional until then. Only on a graph that exists.
 */
export type Landing = "volatile" | "baked" | "attached";
export const LANDINGS: readonly Landing[] = ["volatile", "baked", "attached"];

/** Why a landing cannot be chosen for a target, or "" when it can. */
export function landingRefusal(target: "new" | "this", landing: Landing,
                               hasHost: boolean): string {
  if (target === "this" && !hasHost) return "impmap.noGraph";
  if (landing === "attached" && target === "new") return "land.attachedNeedsGraph";
  return "";
}

export const EMPTY_STATE: MappingEditorState = {
  path: "", format: "", fields: [], catalog: [], choices: {}, relations: [],
  edgeOptions: {}, name: "", verdict: null, applied: null, busy: "", note: "",
  from: { kind: "file" }, mappingKind: "authored", mappingPath: "", mappingName: "",
  target: "new", landing: "baked", trial: null,
};

/** One row of a listing, in the shape `storage.ts` already returns (`FsEntry`).
 *  Redeclared structurally rather than imported so this module stays a leaf. */
export interface FsRow {
  name: string;
  type: "dir" | "file";
  path: string;
  ext: string;
  size: number;
  outside?: boolean;
}

export interface FsListing {
  roots: boolean;
  path: string;
  parent: string | null;
  entries: FsRow[];
}

/** One row of the picker's sidebar. `served: false` means the bridge is in
 *  roots-mode and this place has not been granted — the row is shown with the
 *  grant offered, because "why can I not open my own Documents?" deserves an
 *  answer and a button, not a 403. */
export interface FsPlace {
  label: string;
  path: string;
  kind: "home" | "user" | "volume" | "bookmark" | string;
  served: boolean;
}

export interface MappingEditorHandlers {
  /** MICRO-PT66 · candidate TERMS for a source value, from the vocabularies
   *  installed on this machine (the bridge's /vocab/search) */
  searchTerms?(value: string, serves?: string): Promise<TermCandidate[]>;
  /** MICRO-PT66 · the quale a vocabulary serves first (its manifest's
   *  `serves`): what a linked entity's term travels on by default */
  termQuale?(vocabulary: string): string | undefined;
  /** OPEN THE PICKER: the OS dialog on the desktop, the bridge browse in a
   *  browser. Both end at a real path, which is the only thing the bridge can
   *  read a source from. */
  pickSource(): void;
  /** THE SYSTEM DIALOG, in a browser too. It reaches every corner of the
   *  machine — and hands back bytes, never a location — so the caller stages
   *  them and gets a path back. See `me.openWhy`. */
  openSystemFile(file: File): void;
  /** Browse into a directory (or, with no path, where the bridge starts). */
  browse(path?: string): void;
  /** Choose this file as the source. */
  chooseFile(path: string): void;
  closePicker(): void;
  /** Grant the bridge access to a folder (Blender's "add bookmark", and in
   *  roots-mode the only way to reach a place). */
  addRoot(path: string): void;
  /** the name filter / the sort order / the typed path — view state, so the
   *  caller keeps one copy of it */
  setPickerFilter(text: string): void;
  setPickerSort(sort: "name" | "date" | "size"): void;
  setPath(path: string): void;
  setTable(table: string): void;
  /** CAMPAGNA · the header is on this row (1-based) */
  setHeaderRow(row: number): void;
  /** TRADUZIONI · the source is written in this language ("" = as the study) */
  setSourceLang(lang: string): void;
  setRecordPath(path: string): void;
  setName(name: string): void;
  setChoice(field: string, choice: FieldChoice): void;
  addRelation(): void;
  setRelation(index: number, relation: RelationDraft): void;
  removeRelation(index: number): void;
  /** MICRO-PT55 · the package: the record on screen joins it, another record
   *  comes on screen, a record leaves; a link between two kinds of record */
  addRecord?(): void;
  openRecord?(key: string): void;
  removeRecord?(key: string): void;
  addLink?(): void;
  setLink?(index: number, link: RecordLinkDraft): void;
  removeLink?(index: number): void;
  validate(): void;
  /** the three questions of the door (MICRO-UN-POSTO) */
  setMappingKind(kind: MappingKind): void;
  setMappingRef(value: string): void;
  pickMappingFile(): void;
  setTarget(target: "new" | "this"): void;
  setLanding(landing: Landing): void;
  /** ONE apply: the source, read with the mapping, lands where and how the
   *  person said */
  apply(): void;
  /** the provisional apply on the graph open now: write it in, or take it out */
  writeTrial(): void;
  dropTrial(): void;
  exportJson(): void;
  saveToRegistry(): void;
  /** MICRO-PT68 · THE DESK: open a mapping file (picked, or the one chosen
   *  under «A mapping file» / «A registered mapping»), its notes, «what is
   *  missing», write it back onto the file it came from */
  openMappingFile?(): void;
  editMapping?(): void;
  setNotes?(field: string | null, notes: MappingNote[]): void;
  setOnlyMissing?(on: boolean): void;
  writeBack?(): void;
  /** MICRO-PT16 · the spot heights: read the table (and propose), edit the
   *  mapping, choose an epoch per category, the CRS, preview */
  spotRead?(): void;
  spotSetText?(text: string): void;
  spotSetEpoch?(key: string, epoch: string | null): void;
  spotSetCrs?(crs: string): void;
  spotPreview?(): void;
}

// ── the serialiser: choices → the mapping JSON ──────────────────────────────

/**
 * Build the mapping. THE function this module exists for, and the reason it is
 * separate from the rendering: it is pure, and `check-mapping-editor.mjs`
 * exercises it directly.
 *
 * What it deliberately does NOT do is resolve anything. A column carries the
 * CIDOC class the author picked and its role; turning `A2 Stratigraphic Volume
 * Unit` into `US`, or a property into its node type, is `mapping_normalize`'s
 * job on the library side. Resolving here would put a copy of the datamodel in
 * a UI, and the copy would be the one that goes stale.
 */
export function buildMapping(state: MappingEditorState): Record<string, unknown> {
  // MICRO-PT55 · a PACKAGE when records were gathered: every record, the one on
  // screen as it is now, and the links; otherwise the one-record mapping of before
  // MICRO-PT68 · a file opened for editing is written BACK onto itself
  if (state.loaded) return mergeLoaded(state);
  if (state.records?.length) return buildPackage(state);
  const mapping: Record<string, unknown> = {
    name: state.name.trim() || "untitled-mapping",
    version: "1.0",
    source_settings: sourceSettings(state),
    column_mappings: columnsOf(state.format, state.fields, state.choices),
  };
  const relations = relationsOf(state.relations);
  if (relations.length) mapping.relations = relations;
  // MICRO-PT68 · the columns said not to travel, and the file's own notes
  const excluded = excludedOf(state.fields, state.choices);
  if (Object.keys(excluded).length) mapping.excluded_columns = excluded;
  if (state.notes?.length) mapping.notes = clone(state.notes);
  return mapping;
}

/** The record on screen as a record of the package. */
export function snapshotRecord(state: MappingEditorState, key: string,
                               label?: string): PackageRecord {
  return { key, ...(label ? { label } : {}), recordPath: state.recordPath ?? "",
           fields: state.fields, choices: { ...state.choices },
           relations: state.relations.map((r) => ({ ...r })) };
}

/** The records of the package, the one on screen in its current state. */
export function packageRecords(state: MappingEditorState): PackageRecord[] {
  return (state.records ?? []).map((r) => r.key === state.activeRecord
    ? snapshotRecord(state, r.key, r.label) : r);
}

/** A key for a new record, from its path: `/STARC_collection/Object` → `object`,
 *  made unique among the keys already taken. */
export function recordKeyOf(path: string, taken: string[]): string {
  const base = (path.split("/").filter(Boolean).pop() ?? "record")
    .toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "record";
  let key = base;
  for (let i = 2; taken.includes(key); i++) key = `${base}_${i}`;
  return key;
}

function buildPackage(state: MappingEditorState): Record<string, unknown> {
  const records = packageRecords(state).map((r) => {
    const out: Record<string, unknown> = {
      key: r.key,
      ...(r.label ? { label: r.label } : {}),
      record_path: r.recordPath,
      column_mappings: columnsOf(state.format, r.fields, r.choices),
    };
    const relations = relationsOf(r.relations);
    if (relations.length) out.relations = relations;
    return out;
  });
  const links = (state.recordLinks ?? [])
    .filter((l) => l.source && l.target)
    .map((l) => {
      const out: Record<string, unknown> = { source: l.source, target: l.target, by: l.by };
      if (l.by === "key") {
        out.source_field = l.source_field ?? "";
        out.target_field = l.target_field ?? "";
      }
      if (l.edge_type) out.edge_type = l.edge_type;
      return out;
    });
  const mapping: Record<string, unknown> = {
    name: state.name.trim() || "untitled-mapping",
    version: "1.0",
    // the format only: each record says its own path
    source_settings: { format_type: state.format },
    records,
  };
  if (links.length) mapping.record_links = links;
  return mapping;
}

function relationsOf(relations: RelationDraft[]): RelationDraft[] {
  return relations
    .filter((r) => r.source_column && r.target_column && r.edge_type)
    .map((r) => ({ ...r }));
}

// ── MICRO-PT68 · open a mapping file, write it back without losses ──────────

/** The keys of a column THIS editor writes. Everything else on a column (its
 *  node type when the file says it, a place's level, a person's act, a display
 *  name, a comment) is the file's, and stays. */
const EDITOR_KEYS = ["source_path", "cidoc", "is_id", "is_description", "target_id_column",
                     "property_name", "is_relation", "is_linked_entity", "link_edge_type",
                     "separator", "value_terms"] as const;
/** The flags that make a column something other than a property. */
const ROLE_FLAGS = ["is_id", "is_description", "is_relation", "is_linked_entity",
                    "is_filter", "is_passthrough"] as const;

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const notesIn = (v: unknown): MappingNote[] =>
  isObj(v) && Array.isArray(v.notes) ? clone(v.notes as MappingNote[]) : [];

/** The role a column of a FILE plays for this editor. A property is a
 *  `property_name` with no node type, or with the one the library says a
 *  property is (`propertyType`); anything this editor does not author is
 *  `declared` and goes back as it came. */
export function roleOfColumn(column: Record<string, unknown>, propertyType?: string): FieldRole {
  if (column.is_id) return "id";
  if (column.is_description) return "description";
  if (column.is_relation) return "relation";
  if (column.is_linked_entity) return "linked";
  const nodeType = column.node_type as string | undefined;
  if (column.property_name && !ROLE_FLAGS.some((f) => column[f])
      && (!nodeType || (propertyType && nodeType === propertyType))) return "property";
  return "declared";
}

/** Whether a mapping is a package of records (MICRO-PT55). */
export const isPackage = (m: Record<string, unknown>): boolean =>
  Array.isArray(m.records) && (m.records as unknown[]).length > 0;

/**
 * OPEN A MAPPING FILE (MICRO-PT68). The fields are the file's columns — and its
 * excluded ones — with the samples of a source when one was read; every column
 * gets its role, its choices and its notes. The JSON itself is kept in
 * `loaded`: `buildMapping` writes back onto it, so a file opened and saved
 * untouched comes back the same. A PACKAGE opens read-only for now (its notes
 * at file level editable): its records are written back as they are.
 */
export function openMapping(base: MappingEditorState, mapping: Record<string, unknown>,
                            path: string, propertyType?: string): MappingEditorState {
  const settings = (isObj(mapping.source_settings) ? mapping.source_settings
                    : isObj(mapping.table_settings) ? mapping.table_settings : {}) as Record<string, unknown>;
  const pkg = isPackage(mapping);
  const columns = (!pkg && isObj(mapping.column_mappings) ? mapping.column_mappings : {}) as Record<string, unknown>;
  const excluded = (isObj(mapping.excluded_columns) ? mapping.excluded_columns : {}) as Record<string, unknown>;
  const sampled = new Map(base.fields.map((f) => [f.name, f]));
  // MICRO-PT67 · a PACKAGE opens record by record: each record's columns are
  // its entries (role, notes, state, capabilities), the file's excluded
  // columns one more entry list; roles are read, notes are written back
  if (pkg) return openPackage(base, mapping, path, propertyType, settings);
  const fields: MappingField[] = [];
  const choices: Record<string, FieldChoice> = {};
  const seen = new Set<string>();
  const addField = (name: string, sourcePath?: unknown) => {
    if (seen.has(name)) return;
    seen.add(name);
    const read = sampled.get(name);
    fields.push(read ?? { name, samples: [], filled: 0, seen: 0,
                          ...(typeof sourcePath === "string" ? { source_path: sourcePath } : {}) });
  };
  for (const [name, raw] of Object.entries(columns)) {
    if (name.startsWith("_") || !isObj(raw)) continue;
    addField(name, raw.source_path);
    const role = roleOfColumn(raw, propertyType);
    const choice: FieldChoice = { role, loadedRole: role, notes: notesIn(raw) };
    if (typeof raw.cidoc === "string") choice.cidoc = raw.cidoc;
    if (typeof raw.property_name === "string") choice.property_name = raw.property_name;
    if (typeof raw.link_edge_type === "string") choice.link_edge_type = raw.link_edge_type;
    if (typeof raw.separator === "string") choice.separator = raw.separator;
    if (isObj(raw.value_terms) && isObj(raw.value_terms.terms))
      choice.value_terms = clone(raw.value_terms) as unknown as ValueTermsDraft;   // MICRO-PT66
    choices[name] = choice;
  }
  for (const [name, raw] of Object.entries(excluded)) {
    if (name.startsWith("_") || !isObj(raw)) continue;
    addField(name);
    choices[name] = { role: "excluded", loadedRole: "excluded", notes: notesIn(raw) };
  }
  // the columns of a source read before the file: still there, not mapped
  for (const f of base.fields) if (!seen.has(f.name)) { seen.add(f.name); fields.push(f); }
  const relations: RelationDraft[] = [];
  let plain = true;
  for (const r of (Array.isArray(mapping.relations) ? mapping.relations : []) as unknown[]) {
    if (isObj(r) && Object.keys(r).every((k) => ["source_column", "target_column", "edge_type"].includes(k))) {
      relations.push({ source_column: String(r.source_column ?? ""), target_column: String(r.target_column ?? ""),
                       edge_type: String(r.edge_type ?? "") });
    } else plain = false;
  }
  return {
    ...base,
    loaded: { path, mapping: clone(mapping), name: path.split(/[\/]/).pop() ?? path },
    mappingKind: "authored",
    name: typeof mapping.name === "string" ? mapping.name : base.name,
    format: String(settings.format_type ?? base.format ?? ""),
    table: (settings.table_name ?? settings.sheet_name ?? base.table) as string | undefined,
    recordPath: (settings.record_path ?? base.recordPath) as string | undefined,
    fields: pkg ? [] : fields,
    choices: pkg ? {} : choices,
    relations: plain ? relations : [],
    loadedRelations: plain ? clone(relations) : undefined,
    notes: Array.isArray(mapping.notes) ? clone(mapping.notes as MappingNote[]) : [],
    notesDirty: false,
    records: undefined, activeRecord: undefined, recordLinks: undefined,
    verdict: null, applied: null, onlyMissing: base.onlyMissing ?? false,
  };
}

/** A column written again by this editor, onto the file's own: the file's keys
 *  in the file's order, the editor's keys replaced (or removed), new ones last.
 *  A column whose ROLE changed keeps only what names it (display name,
 *  description, comments) from the file. */
function mergeColumn(src: Record<string, unknown>, built: Record<string, unknown>,
                     roleChanged: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const keepOnRoleChange = (k: string) => k === "display_name" || k === "description" || k.startsWith("_");
  for (const [k, v] of Object.entries(src)) {
    if (k === "notes") { out.notes = v; continue; }
    if ((EDITOR_KEYS as readonly string[]).includes(k)) {
      if (k in built) out[k] = built[k];
    } else if (!roleChanged || keepOnRoleChange(k)) out[k] = v;
  }
  for (const [k, v] of Object.entries(built)) if (!(k in out)) out[k] = v;
  return out;
}

function withNotes(entry: Record<string, unknown>, choice: FieldChoice | undefined): Record<string, unknown> {
  if (!choice?.notesDirty) return entry;
  const out = { ...entry };
  if (choice.notes?.length) out.notes = clone(choice.notes); else delete out.notes;
  return out;
}

/** The key of a package's own excluded columns, shown as one more record. */
export const PACKAGE_EXCLUDED = "_excluded";

/** The entries (fields and choices) of a block of columns and of excluded ones. */
function entriesOf(columns: Record<string, unknown>, excluded: Record<string, unknown>,
                   propertyType?: string): { fields: MappingField[]; choices: Record<string, FieldChoice> } {
  const fields: MappingField[] = [];
  const choices: Record<string, FieldChoice> = {};
  for (const [name, raw] of Object.entries(columns)) {
    if (name.startsWith("_") || !isObj(raw)) continue;
    fields.push({ name, samples: [], filled: 0, seen: 0,
                  ...(typeof raw.source_path === "string" ? { source_path: raw.source_path } : {}) });
    const role = roleOfColumn(raw, propertyType);
    const choice: FieldChoice = { role, loadedRole: role, notes: notesIn(raw) };
    if (typeof raw.cidoc === "string") choice.cidoc = raw.cidoc;
    if (typeof raw.property_name === "string") choice.property_name = raw.property_name;
    if (typeof raw.link_edge_type === "string") choice.link_edge_type = raw.link_edge_type;
    if (typeof raw.separator === "string") choice.separator = raw.separator;
    if (isObj(raw.value_terms) && isObj(raw.value_terms.terms))
      choice.value_terms = clone(raw.value_terms) as unknown as ValueTermsDraft;
    choices[name] = choice;
  }
  for (const [name, raw] of Object.entries(excluded)) {
    if (name.startsWith("_") || !isObj(raw)) continue;
    fields.push({ name, samples: [], filled: 0, seen: 0 });
    choices[name] = { role: "excluded", loadedRole: "excluded", notes: notesIn(raw) };
  }
  return { fields, choices };
}

/** MICRO-PT67 · a package of records opened on the desk: every record is a
 *  PackageRecord (the first on screen), the file's excluded columns one more. */
function openPackage(base: MappingEditorState, mapping: Record<string, unknown>, path: string,
                     propertyType: string | undefined, settings: Record<string, unknown>): MappingEditorState {
  const records: PackageRecord[] = [];
  for (const r of (mapping.records as unknown[])) {
    if (!isObj(r) || typeof r.key !== "string") continue;
    const cols = (isObj(r.column_mappings) ? r.column_mappings : {}) as Record<string, unknown>;
    const excl = (isObj(r.excluded_columns) ? r.excluded_columns : {}) as Record<string, unknown>;
    const { fields, choices } = entriesOf(cols, excl, propertyType);
    records.push({ key: r.key, ...(typeof r.label === "string" ? { label: r.label } : {}),
                   recordPath: String(r.record_path ?? ""), fields, choices, relations: [] });
  }
  const fileExcluded = (isObj(mapping.excluded_columns) ? mapping.excluded_columns : {}) as Record<string, unknown>;
  if (Object.keys(fileExcluded).length) {
    const { fields, choices } = entriesOf({}, fileExcluded, propertyType);
    records.push({ key: PACKAGE_EXCLUDED, label: t("pt67.me.excludedRecord"), recordPath: "",
                   fields, choices, relations: [] });
  }
  const first = records[0];
  return {
    ...base,
    loaded: { path, mapping: clone(mapping), name: path.split(/[\/]/).pop() ?? path },
    mappingKind: "authored",
    name: typeof mapping.name === "string" ? mapping.name : base.name,
    format: String(settings.format_type ?? base.format ?? ""),
    table: base.table,
    recordPath: first?.recordPath,
    fields: first ? first.fields : [],
    choices: first ? { ...first.choices } : {},
    relations: [],
    loadedRelations: undefined,
    notes: Array.isArray(mapping.notes) ? clone(mapping.notes as MappingNote[]) : [],
    notesDirty: false,
    records, activeRecord: first?.key, recordLinks: undefined,
    verdict: null, applied: null, onlyMissing: base.onlyMissing ?? false,
  };
}

/** Whether the desk holds a package opened from a file (its roles are read). */
export const loadedPackage = (state: MappingEditorState): boolean =>
  !!state.loaded && isPackage(state.loaded.mapping);

/** Every entry of the desk: the record on screen as it is now, the others as kept. */
export function deskEntries(state: MappingEditorState): Array<{ record?: string; fields: MappingField[];
                                                                choices: Record<string, FieldChoice> }> {
  if (!state.records?.length) return [{ fields: state.fields, choices: state.choices }];
  return packageRecords(state).map((r) => ({ record: r.key, fields: r.fields, choices: r.choices }));
}

/** THE FILE WRITTEN BACK (MICRO-PT68): the opened JSON with the editor's
 *  changes on it — and nothing else changed. Key order is the file's. */
function mergeLoaded(state: MappingEditorState): Record<string, unknown> {
  const src = state.loaded!.mapping;
  if (isPackage(src)) {
    const out = clone(src);
    if (state.notesDirty) { if (state.notes?.length) out.notes = clone(state.notes); else delete out.notes; }
    // MICRO-PT67 · the notes of every entry, record by record (roles stay the file's)
    const byKey = new Map(packageRecords(state).map((r) => [r.key, r]));
    for (const rec of (out.records as unknown[])) {
      if (!isObj(rec)) continue;
      const kept = byKey.get(String(rec.key));
      if (!kept) continue;
      for (const block of ["column_mappings", "excluded_columns"]) {
        const cols = rec[block];
        if (!isObj(cols)) continue;
        for (const [name, raw] of Object.entries(cols)) {
          if (isObj(raw)) cols[name] = withNotes(raw, kept.choices[name]);
        }
      }
    }
    const excl = byKey.get(PACKAGE_EXCLUDED);
    if (excl && isObj(out.excluded_columns)) {
      const cols = out.excluded_columns;
      for (const [name, raw] of Object.entries(cols)) {
        if (isObj(raw)) cols[name] = withNotes(raw, excl.choices[name]);
      }
    }
    return out;
  }
  const srcCols = (isObj(src.column_mappings) ? src.column_mappings : {}) as Record<string, unknown>;
  const srcExcl = (isObj(src.excluded_columns) ? src.excluded_columns : {}) as Record<string, unknown>;
  const editable: Record<string, FieldChoice> = {};
  for (const [name, c] of Object.entries(state.choices)) {
    if (c.role && c.role !== "declared" && c.role !== "excluded") editable[name] = c;
  }
  const built = columnsOf(state.format, state.fields, editable);
  const columns: Record<string, unknown> = {};
  for (const [name, raw] of Object.entries(srcCols)) {
    if (name.startsWith("_") || !isObj(raw)) { columns[name] = raw; continue; }
    const choice = state.choices[name];
    if (!choice || !choice.role || choice.role === "excluded") continue;   // unmapped, or now excluded
    if (choice.role === "declared" || !choice.dirty) { columns[name] = withNotes(clone(raw), choice); continue; }
    columns[name] = withNotes(mergeColumn(raw, built[name] ?? {}, choice.role !== choice.loadedRole), choice);
  }
  for (const field of state.fields) {
    const choice = state.choices[field.name];
    if (field.name in columns || !choice || !built[field.name]) continue;
    const col = { ...built[field.name] };
    if (choice.notes?.length) col.notes = clone(choice.notes);
    columns[field.name] = col;
  }
  const excluded: Record<string, unknown> = {};
  for (const [name, raw] of Object.entries(srcExcl)) {
    if (name.startsWith("_") || !isObj(raw)) { excluded[name] = raw; continue; }
    const choice = state.choices[name];
    if (choice?.role !== "excluded") continue;                               // now mapped, or dropped
    excluded[name] = withNotes(clone(raw), choice);
  }
  for (const field of state.fields) {
    const choice = state.choices[field.name];
    if (choice?.role !== "excluded" || field.name in excluded) continue;
    const was = isObj(srcCols[field.name]) ? srcCols[field.name] as Record<string, unknown> : {};
    excluded[field.name] = {
      ...(was.display_name ? { display_name: was.display_name } : {}),
      notes: clone(choice.notes ?? []),
    };
  }
  const relations = relationsOf(state.relations);
  const relationsSame = state.loadedRelations !== undefined
    && JSON.stringify(relations) === JSON.stringify(relationsOf(state.loadedRelations));
  const out: Record<string, unknown> = {};
  const settingsKey = isObj(src.source_settings) ? "source_settings" : "table_settings";
  for (const [key, value] of Object.entries(src)) {
    if (key === "name") out.name = state.name.trim() || value;
    else if (key === settingsKey && isObj(value)) out[key] = mergeSettings(value, state);
    else if (key === "column_mappings") out.column_mappings = columns;
    else if (key === "excluded_columns") { if (Object.keys(excluded).length) out.excluded_columns = excluded; }
    else if (key === "relations") out.relations = relationsSame || state.loadedRelations === undefined ? value : relations;
    else if (key === "notes") { if (!state.notesDirty) out.notes = value; else if (state.notes?.length) out.notes = clone(state.notes); }
    else out[key] = value;
  }
  if (!("column_mappings" in out)) out.column_mappings = columns;
  if (!("excluded_columns" in out) && Object.keys(excluded).length) out.excluded_columns = excluded;
  if (!("relations" in src) && relations.length) out.relations = relations;
  if (!("notes" in src) && state.notesDirty && state.notes?.length) out.notes = clone(state.notes);
  return out;
}

function mergeSettings(src: Record<string, unknown>, state: MappingEditorState): Record<string, unknown> {
  const out = { ...src };
  const now = sourceSettings(state);
  for (const [k, v] of Object.entries(now)) {
    if (v === undefined || v === "") continue;
    if (k === "format_type" && !state.format) continue;
    out[k] = v;
  }
  return out;
}

/** The state of a field for «Che cosa manca»: the status of its notes, `unmapped`
 *  for a column of the source or of the file that nobody mapped, null when
 *  nothing is open (certain, or an exclusion that is certain). */
export function missingOf(state: MappingEditorState, field: string): NoteStatus | "unmapped" | null {
  const choice = state.choices[field];
  if (!choice || !choice.role) return "unmapped";
  const status = noteStatusOf(choice.notes);
  return status === "certain" ? null : status;
}

/** The fields drawn: all, or only the ones still open. */
export function visibleFields(state: MappingEditorState): MappingField[] {
  return state.onlyMissing ? state.fields.filter((f) => missingOf(state, f.name) !== null) : state.fields;
}

/** A new note, dated today, by the session's author. */
export function makeNote(state: MappingEditorState, text: string, status: NoteStatus,
                         extra: Partial<MappingNote> = {}, today = new Date()): MappingNote {
  const note: MappingNote = { text: text.trim(), status };
  if (state.noteAuthor?.name) note.author = state.noteAuthor.name;
  if (state.noteAuthor?.orcid) note.orcid = state.noteAuthor.orcid;
  note.date = localDay(today);
  note.transient = true;
  return { ...note, ...extra };
}

/** The notes of a field (or of the file, `field` null) with one added / one
 *  closed. Pure: the caller stores the result. */
export function notesWith(notes: MappingNote[] | undefined, add: MappingNote): MappingNote[] {
  return [...(notes ?? []), add];
}
export function notesClosed(notes: MappingNote[] | undefined, index: number, today = new Date()): MappingNote[] {
  return (notes ?? []).map((n, i) => i === index ? { ...n, closed: localDay(today) } : n);
}

function columnsOf(format: string, fields: MappingField[],
                   choices: Record<string, FieldChoice>): Record<string, Record<string, unknown>> {
  const state = { format, fields, choices };
  const columns: Record<string, Record<string, unknown>> = {};
  const idField = Object.entries(state.choices)
    .find(([, choice]) => choice.role === "id")?.[0];
  for (const field of state.fields) {
    const choice = state.choices[field.name];
    if (!choice || !choice.role) continue;         // not mapped: not in the file
    if (choice.role === "declared" || choice.role === "excluded") continue;   // MICRO-PT68: the file's
    const column: Record<string, unknown> = {};
    if (field.source_path && field.source_path !== field.name) {
      column.source_path = field.source_path;
    } else if (state.format === "xml") {
      // an XML field IS its path, even when the path is just the tag: the
      // importer reads `source_path`, and leaving it out for the simple case
      // would make the mapping depend on a fallback
      column.source_path = field.source_path ?? field.name;
    }
    if (choice.cidoc) column.cidoc = choice.cidoc;
    switch (choice.role) {
      case "id":
        column.is_id = true;
        break;
      case "description":
        column.is_description = true;
        if (idField) column.target_id_column = idField;
        break;
      case "property":
        // the NAME only: which node type a property is, is the datamodel's
        // answer (`mapping_property_node_type`), filled in by normalisation
        column.property_name = choice.property_name?.trim() || field.name;
        break;
      case "relation":
        column.is_relation = true;
        break;
      case "linked":
        // the class is `cidoc` (above); which node type it becomes, and whether
        // the edge is allowed, is the library's answer at import
        column.is_linked_entity = true;
        if (choice.link_edge_type) column.link_edge_type = choice.link_edge_type;
        if (choice.separator) column.separator = choice.separator;
        break;
    }
    // MICRO-PT66 · the values mapped onto terms of a vocabulary (schema 1.2)
    if ((choice.role === "property" || choice.role === "linked") && choice.value_terms
        && (Object.keys(choice.value_terms.terms ?? {}).length || choice.value_terms.quale)) {
      column.value_terms = clone(choice.value_terms);
    }
    if (choice.notes?.length) column.notes = clone(choice.notes);   // MICRO-PT68
    columns[field.name] = column;
  }
  return columns;
}

/** MICRO-PT68 · the excluded columns of a mapping written here, each with its
 *  notes (the contract asks a note that says why). */
function excludedOf(fields: MappingField[], choices: Record<string, FieldChoice>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    const choice = choices[field.name];
    if (choice?.role === "excluded") out[field.name] = { notes: clone(choice.notes ?? []) };
  }
  return out;
}

function sourceSettings(state: MappingEditorState): Record<string, unknown> {
  const settings: Record<string, unknown> = { format_type: state.format };
  if (state.format === "xml") {
    if (state.recordPath) settings.record_path = state.recordPath;
  } else if (state.table) {
    // a sheet is a sheet and a table is a table: the importers read different
    // keys, and writing both would be a guess about which one is meant
    if (state.format === "xlsx") settings.sheet_name = state.table;
    else settings.table_name = state.table;
  }
  return settings;
}

/** How many fields carry a role — the number the header shows, because "12 of
 *  47 mapped" is the state of the work and a count of columns is not. */
export function mappedCount(state: MappingEditorState): number {
  return Object.values(state.choices).filter((c) => c && c.role).length;
}

/** The fields that can be an edge's end: the ones with a role, since an unmapped
 *  field is not in the file the relation would refer to. */
export function relatableFields(state: MappingEditorState): string[] {
  return state.fields
    .filter((f) => state.choices[f.name]?.role)
    .map((f) => f.name);
}

/** The key under which the edges for one relation's pair are cached. */
export function edgeKey(sourceType: string, targetType: string): string {
  return `${sourceType || "?"}→${targetType || "?"}`;
}

/** The EM type a field will produce, as far as this side can tell: the CIDOC
 *  class's first candidate, from the catalog the library sent. Used to ASK for
 *  the legal edges — never to decide anything. */
export function typeOfField(state: MappingEditorState, field: string,
                            choices: Record<string, FieldChoice> = state.choices
                            ): string | null {
  const choice = choices[field];
  if (!choice) return null;
  if (choice.role === "property") return state.propertyType ?? null;
  const entry = state.catalog.find((c) => c.cidoc === choice.cidoc);
  return entry ? entry.em_type : null;
}

/** MICRO-PT55 · the type of a RECORD: the type its id field will produce. */
export function typeOfRecord(state: MappingEditorState, key: string): string | null {
  const record = packageRecords(state).find((r) => r.key === key);
  if (!record) return null;
  const id = Object.entries(record.choices).find(([, c]) => c.role === "id")?.[0];
  return id ? typeOfField(state, id, record.choices) : null;
}

/** MICRO-PT55 · the pair of types whose legal edges a linked field asks for:
 *  the record's (its id) and the entity's (its class). */
export function linkedPair(state: MappingEditorState, field: string): [string, string] | null {
  const id = Object.entries(state.choices).find(([, c]) => c.role === "id")?.[0];
  const source = id ? typeOfField(state, id) : null;
  const target = typeOfField(state, field);
  return source && target ? [source, target] : null;
}

// ── the panel ───────────────────────────────────────────────────────────────

export function renderMappingEditor(host: HTMLElement,
                                    state: MappingEditorState,
                                    handlers: MappingEditorHandlers): void {
  const busy = state.busy !== "";
  host.textContent = "";
  // CAMPAGNA (difetto 15) · the sections are numbered in the order they are
  // DRAWN: the numbers lived in the strings, and «How it is read» and «the
  // fields» were both «2» (measured on the San Pietro sourcelist)
  boxNumber = 0;
  const panel = document.createElement("div");
  panel.className = "me-panel";

  const intro = document.createElement("p");
  intro.className = "me-intro";
  intro.textContent = t("me.intro");
  panel.appendChild(intro);

  const from = fromBanner(state);
  if (from) panel.appendChild(from);
  panel.appendChild(sourceBox(state, handlers, busy));
  panel.appendChild(mappingBox(state, handlers, busy));
  // MICRO-PT68 · the desk: the file opened, its notes, what is still open
  if ((state.mappingKind ?? "authored") === "authored" && handlers.openMappingFile) {
    panel.appendChild(deskBox(state, handlers, busy));
  }
  if ((state.mappingKind ?? "authored") === "authored" && (state.fields.length || state.loaded)) {
    // MICRO-PT55 · an XML is a tree of several kinds of entity: the package of
    // records comes first, then the fields of the record on screen
    if (state.format === "xml" && handlers.addRecord) panel.appendChild(packageBox(state, handlers, busy));
    panel.appendChild(fieldsBox(state, handlers, busy));
    panel.appendChild(relationsBox(state, handlers, busy));
    if ((state.records?.length ?? 0) >= 2 && handlers.addLink) panel.appendChild(linksBox(state, handlers, busy));
    panel.appendChild(outputBox(state, handlers, busy));
  }
  if (state.mappingKind === "spot" && state.spotOn) panel.appendChild(spotBox(state, handlers, busy));
  panel.appendChild(landingBox(state, handlers, busy));
  if (state.note) {
    const note = document.createElement("p");
    note.className = "me-note";
    note.textContent = state.note;
    panel.appendChild(note);
  }
  host.appendChild(panel);
}

let boxNumber = 0;
function box(titleKey: string): HTMLElement {
  const section = document.createElement("section");
  section.className = "me-box";
  const head = document.createElement("h4");
  head.textContent = `${++boxNumber} · ${t(titleKey)}`;
  section.dataset.box = String(boxNumber);
  section.appendChild(head);
  return section;
}

function sourceBox(state: MappingEditorState, h: MappingEditorHandlers,
                   busy: boolean): HTMLElement {
  const section = box("me.source");
  const row = document.createElement("div");
  row.className = "me-row";
  const input = document.createElement("input");
  input.type = "text";
  input.value = state.path;
  input.dataset.field = "source-path";
  input.placeholder = t("me.pathPlaceholder");
  // DEV29 B7 · the FIRST click on «Read the fields» works: the field's change
  // used to redraw the editor on blur — i.e. on the button's mousedown — so the
  // button the click was meant for was gone by mouseup (measured by Cowork: the
  // second click worked). Typing enables the button in place; the change does
  // not redraw when the focus goes to one of this row's buttons, whose own
  // handler reads the field.
  input.addEventListener("input", () => { pick.disabled = busy || !input.value.trim(); });
  input.addEventListener("focusout", (e) => {
    if ((e.relatedTarget as HTMLElement | null)?.closest?.(".me-row") === row) return;
    if (input.value !== state.path) h.setPath(input.value);
  });
  // TWO WAYS IN, and they are complementary rather than alternatives:
  //
  //  · Open…  — the SYSTEM dialog. Reaches anything on the machine, and what it
  //    returns is bytes: the caller stages them and works on a copy. This is the
  //    one for "the file is somewhere over there";
  //  · Browse… — the bridge's own filesystem, Blender-style. No copy, no size
  //    limit, and it is the one for a folder you work in every day.
  const open = document.createElement("button");
  open.textContent = t("me.open");
  open.title = t("me.openWhy");
  open.disabled = busy;
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.className = "me-hidden-file";
  const accept = Object.keys(state.extensions ?? {})
    .map((ext) => `.${ext}`).join(",");
  if (accept) fileInput.accept = accept;
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";                          // re-picking the same file fires
    if (file) h.openSystemFile(file);
  });
  open.addEventListener("click", () => fileInput.click());
  const browse = document.createElement("button");
  browse.textContent = t("me.browse");
  browse.title = t("me.browseWhy");
  browse.disabled = busy;
  browse.addEventListener("click", () => h.pickSource());
  const pick = document.createElement("button");
  pick.textContent = t("me.read");
  pick.disabled = busy || !state.path.trim();
  pick.dataset.action = "read-fields";
  pick.addEventListener("click", () => h.chooseFile(input.value.trim()));
  row.append(input, open, browse, pick, fileInput);
  section.appendChild(row);
  if (state.picker) section.appendChild(pickerBox(state, h, busy));

  // CAMPAGNA (difetto 15) · a sign while the source is being read: a 9 MB
  // workbook took its time and the first «Read the fields» said nothing
  if (state.busy === "read" || state.busy === "stage") {
    const reading = document.createElement("p");
    reading.className = "me-reading";
    reading.dataset.reading = state.busy;
    reading.setAttribute("role", "status");
    reading.textContent = t(state.busy === "stage" ? "me.staging2" : "me.reading",
                            { name: state.path.split(/[\\/]/).pop() ?? "" });
    section.appendChild(reading);
  }
  if (state.format) {
    const what = document.createElement("p");
    what.className = "me-muted";
    what.textContent = t("me.readAs", { format: state.format,
                                        n: String(state.fields.length) });
    section.appendChild(what);
  }
  // …and WHICH ROW is the header: proposed (the first row with every column
  // filled), chosen by the person, each row named by its first cells
  if (state.headerPreview?.length) {
    const rows = state.headerPreview.map((cells, i) => ({
      value: String(i + 1),
      label: `${t("me.headerRowN", { n: String(i + 1) })} · ${cells.filter(Boolean).slice(0, 3).join(" · ").slice(0, 60) || "—"}`
        + (state.headerProposal === i + 1 ? ` ${t("me.headerProposed")}` : ""),
    }));
    section.appendChild(pickerRow(t("me.headerRow"), rows, String(state.headerRow ?? 1),
                                  (value) => h.setHeaderRow(Number(value)), busy));
  }
  // TRADUZIONI · …and in WHICH LANGUAGE the source is written: it starts from
  // the study's; a different one is written on every node the import creates
  if (state.format && state.languages?.length) {
    const study = state.studyLang ?? "";
    const opts = [{ value: "", label: study ? t("me.langAsStudy", { lang: study }) : t("me.langUndeclared") },
                  ...state.languages.filter((o) => o.value !== study)];
    const row = pickerRow(t("me.sourceLang"), opts, state.sourceLang ?? "", (value) => h.setSourceLang(value), busy);
    row.dataset.meSourceLang = "1";
    section.appendChild(row);
    const chosen = state.sourceLang ?? "";
    const note = document.createElement("p");
    note.className = "me-muted";
    note.dataset.meLangNote = chosen ? "diff" : "same";
    note.textContent = chosen
      ? t("me.langDiff", { lang: chosen, study: study || t("me.langNone") })
      : study ? t(state.target === "new" ? "me.langNewGraph" : "me.langSame", { lang: study }) : t("me.langNoneNote");
    section.appendChild(note);
  }
  // WHICH table, or WHICH element is a record — the one question a reader
  // cannot answer for the author (see `mapping_source_fields`)
  if (state.tables && state.tables.length > 1) {
    section.appendChild(pickerRow(
      t("me.table"), state.tables.map((name) => ({ value: name, label: name })),
      state.table ?? "", (value) => h.setTable(value), busy));
  }
  if (state.format === "xml" && state.recordPaths?.length) {
    section.appendChild(pickerRow(
      t("me.recordPath"),
      state.recordPaths.map((c) => ({ value: c.path,
                                      label: `${c.path} · ${c.count}` })),
      state.recordPath ?? "", (value) => h.setRecordPath(value), busy));
    const why = document.createElement("p");
    why.className = "me-muted";
    why.textContent = t("me.recordPathWhy");
    section.appendChild(why);
  }
  return section;
}

/**
 * THE FILE BROWSER — a real filesystem, served by the bridge.
 *
 * Why this exists at all: the bridge READS the source (sqlite3, openpyxl and the
 * XML parser all live there), so what it needs is a **path**. A browser's
 * `<input type="file">` withholds the path by design — it hands over bytes and a
 * bare name — so a picker built on it could not produce the one thing this tool
 * needs. The bridge's `/fs/list` can: it is the same filesystem browse the
 * Storage window shows, rooted in the folders the bridge was started with.
 *
 * On the desktop this never opens: the OS dialog is the better instrument and it
 * returns the same real path.
 */
function pickerBox(state: MappingEditorState, h: MappingEditorHandlers,
                   busy: boolean): HTMLElement {
  const picker = state.picker!;
  const section = document.createElement("div");
  section.className = "me-picker";

  // ── the bar: back · up · the PATH, typeable · close ──────────────────────
  const bar = document.createElement("div");
  bar.className = "me-picker-bar";
  const back = document.createElement("button");
  back.textContent = "←";
  back.title = t("me.pickerBack");
  back.disabled = busy || picker.history.length === 0;
  back.addEventListener("click", () => {
    const previous = picker.history[picker.history.length - 1];
    h.browse(previous || undefined);
  });
  const up = document.createElement("button");
  up.textContent = "↑";
  up.title = t("me.pickerUp");
  up.disabled = busy || !picker.listing || picker.listing.roots;
  up.addEventListener("click", () => h.browse(picker.listing?.parent ?? undefined));
  // The path bar is an INPUT, like Blender's: reading where you are is half of
  // it, typing where you want to go is the other half — and pasting a path from
  // a terminal is how anybody actually gets to a deep folder.
  const where = document.createElement("input");
  where.type = "text";
  where.className = "me-where";
  where.value = picker.typed
    || (picker.listing?.roots ? "" : (picker.listing?.path ?? ""));
  where.placeholder = t("me.pickerRoots");
  where.addEventListener("change", () => h.browse(where.value.trim() || undefined));
  where.addEventListener("keydown", (event) => {
    if ((event as KeyboardEvent).key === "Enter") {
      h.browse(where.value.trim() || undefined);
    }
  });
  const close = document.createElement("button");
  close.className = "me-x";
  close.textContent = "✕";
  close.addEventListener("click", () => h.closePicker());
  bar.append(back, up, where, close);
  section.appendChild(bar);

  const body = document.createElement("div");
  body.className = "me-picker-body";
  body.append(pickerSidebar(state, h, busy), pickerFiles(state, h, busy));
  section.appendChild(body);
  return section;
}

/** The sidebar: Places · Volumes · Bookmarks · Recent. The same four groups
 *  Blender's File View has, and for the same reason — a picker that starts at
 *  one folder makes you type your way out of it. */
function pickerSidebar(state: MappingEditorState, h: MappingEditorHandlers,
                       busy: boolean): HTMLElement {
  const picker = state.picker!;
  const side = document.createElement("div");
  side.className = "me-picker-side";

  const group = (labelKey: string, places: FsPlace[]): void => {
    if (!places.length) return;
    const head = document.createElement("div");
    head.className = "me-side-head";
    head.textContent = t(labelKey);
    side.appendChild(head);
    for (const place of places) {
      const row = document.createElement("button");
      row.className = "me-side-row";
      row.textContent = place.label;
      row.title = place.path;
      if (place.path === picker.listing?.path) row.classList.add("on");
      if (place.served) {
        row.disabled = busy;
        row.addEventListener("click", () => h.browse(place.path));
      } else {
        // roots-mode and this place has not been granted. Not hidden and not a
        // dead end: the row says what it needs and the button next to it does
        // it, because "why can I not open my own Documents?" deserves an answer.
        row.disabled = true;
        row.title = t("me.pickerNotServed");
        const grant = document.createElement("button");
        grant.className = "me-side-grant";
        grant.textContent = "+";
        grant.title = t("me.pickerGrant", { name: place.label });
        grant.disabled = busy;
        grant.addEventListener("click", () => h.addRoot(place.path));
        const pair = document.createElement("div");
        pair.className = "me-side-pair";
        pair.append(row, grant);
        side.appendChild(pair);
        continue;
      }
      side.appendChild(row);
    }
  };

  group("me.sidePlaces", picker.places.filter((p) => p.kind !== "volume"));
  group("me.sideVolumes", picker.places.filter((p) => p.kind === "volume"));
  // …and a bookmark that IS already a place is not listed twice. Granting
  // Documents makes it a served root, and before this the sidebar answered with
  // three identical rows called "Documents" (Places, Bookmarks, Recent) —
  // measured, and it reads as a bug in the sidebar rather than as three groups.
  const placed = new Set(picker.places.map((p) => p.path));
  group("me.sideBookmarks", picker.bookmarks.filter((b) => !placed.has(b.path)));
  group("me.sideRecent", picker.recent.map((path) => ({
    label: path.split("/").filter(Boolean).pop() ?? path,
    path, kind: "recent", served: true,
  })));

  // …and the way to ADD one: the current folder becomes a bookmark, which in
  // roots-mode is also the grant. Blender's ＋ over the bookmark list.
  const current = picker.listing?.roots ? "" : (picker.listing?.path ?? "");
  if (current) {
    const add = document.createElement("button");
    add.className = "me-side-add";
    add.textContent = t("me.pickerBookmark");
    add.title = t("me.pickerBookmarkWhy");
    add.disabled = busy;
    add.addEventListener("click", () => h.addRoot(current));
    side.appendChild(add);
  }
  const scope = document.createElement("p");
  scope.className = "me-side-scope";
  scope.textContent = picker.scope === "whole-disk"
    ? t("me.scopeAll") : t("me.scopeRoots");
  side.appendChild(scope);
  return side;
}

/** The file list: folders first, filtered by name, sorted by the clicked column
 *  — and only the mappable files enabled. */
function pickerFiles(state: MappingEditorState, h: MappingEditorHandlers,
                     busy: boolean): HTMLElement {
  const picker = state.picker!;
  const pane = document.createElement("div");
  pane.className = "me-picker-pane";

  const tools = document.createElement("div");
  tools.className = "me-picker-tools";
  const filter = document.createElement("input");
  filter.type = "text";
  filter.className = "me-filter";
  filter.value = picker.filter;
  filter.placeholder = t("me.pickerFilter");
  filter.addEventListener("input", () => h.setPickerFilter(filter.value));
  tools.appendChild(filter);
  for (const sort of ["name", "date", "size"] as const) {
    const button = document.createElement("button");
    button.textContent = t(`me.sort.${sort}`);
    button.className = picker.sort === sort ? "on" : "";
    button.disabled = busy;
    button.addEventListener("click", () => h.setPickerSort(sort));
    tools.appendChild(button);
  }
  pane.appendChild(tools);

  if (picker.error) {
    const error = document.createElement("p");
    error.className = "me-error";
    error.textContent = picker.error;
    pane.appendChild(error);
    return pane;
  }
  if (picker.loading || !picker.listing) {
    const wait = document.createElement("p");
    wait.className = "me-muted";
    wait.textContent = t("me.pickerLoading");
    pane.appendChild(wait);
    return pane;
  }

  const list = document.createElement("div");
  list.className = "me-picker-list";
  const known = state.extensions ?? {};
  const needle = picker.filter.trim().toLowerCase();
  const entries = picker.listing.entries
    .filter((e) => !needle || e.name.toLowerCase().includes(needle))
    .sort((a, b) => {
      // folders first, always: it is a hierarchy, and mixing them makes it a
      // list of names
      if ((a.type === "dir") !== (b.type === "dir")) {
        return a.type === "dir" ? -1 : 1;
      }
      if (picker.sort === "size") return (b.size ?? 0) - (a.size ?? 0);
      if (picker.sort === "date") {
        return ((b as { mtime?: number }).mtime ?? 0)
          - ((a as { mtime?: number }).mtime ?? 0);
      }
      return a.name.localeCompare(b.name);
    });
  for (const entry of entries) {
    const row = document.createElement("button");
    row.className = "me-picker-row";
    if (entry.type === "dir") {
      row.classList.add("dir");
      row.textContent = `▸ ${entry.name}`;
      row.disabled = busy || Boolean(entry.outside);
      if (entry.outside) row.title = t("me.pickerOutside");
      row.addEventListener("click", () => h.browse(entry.path));
    } else {
      // WHICH files are mappable is the library's answer (`extensions`), not a
      // list written here. Unmappable ones are shown and disabled rather than
      // hidden: "my file is not in the list" is a worse puzzle than "my file is
      // greyed out, and the tooltip says why".
      const format = known[(entry.ext || "").toLowerCase().replace(/^\./, "")];
      row.textContent = format ? `${entry.name} · ${format}` : entry.name;
      row.disabled = busy || !format;
      if (!format) row.title = t("me.pickerNotASource");
      row.addEventListener("click", () => h.chooseFile(entry.path));
    }
    list.appendChild(row);
  }
  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "me-muted";
    empty.textContent = needle ? t("me.pickerNoMatch") : t("me.pickerEmpty");
    list.appendChild(empty);
  }
  pane.appendChild(list);
  return pane;
}

function pickerRow(label: string, options: Array<{ value: string; label: string }>,
                   current: string, onPick: (value: string) => void,
                   busy: boolean): HTMLElement {
  const row = document.createElement("label");
  row.className = "me-row";
  const span = document.createElement("span");
  span.textContent = label;
  const select = document.createElement("select");
  select.disabled = busy;
  for (const option of options) {
    const opt = document.createElement("option");
    opt.value = option.value;
    opt.textContent = option.label;
    select.appendChild(opt);
  }
  select.value = current;
  select.addEventListener("change", () => onPick(select.value));
  row.append(span, select);
  return row;
}

/** The field panel — one row per field, with its samples and its two choices.
 *  A table, because that is what a source is, and because the Shelf window's
 *  table established the shape (SHELF-B). */
function fieldsBox(state: MappingEditorState, h: MappingEditorHandlers,
                   busy: boolean): HTMLElement {
  const section = box("me.fields");
  const count = document.createElement("p");
  count.className = "me-muted";
  count.textContent = t("me.mappedCount", { n: String(mappedCount(state)),
                                            total: String(state.fields.length) });
  section.appendChild(count);

  const table = document.createElement("table");
  table.className = "me-table";
  const head = document.createElement("thead");
  head.innerHTML = `<tr><th>${t("me.field")}</th><th>${t("me.samples")}</th>` +
    `<th>${t("me.mapTo")}</th><th>${t("me.role")}</th></tr>`;
  const body = document.createElement("tbody");
  for (const field of visibleFields(state)) {
    body.appendChild(fieldRow(state, h, field, busy));
  }
  table.append(head, body);
  section.appendChild(table);
  return section;
}

const ROLES: FieldRole[] = ["", "id", "description", "property", "relation", "linked", "excluded"];

function fieldRow(state: MappingEditorState, h: MappingEditorHandlers,
                  field: MappingField, busy: boolean): HTMLElement {
  const choice = state.choices[field.name] ?? { role: "" as FieldRole };
  const row = document.createElement("tr");
  row.className = choice.role ? "me-mapped" : "";

  const name = document.createElement("td");
  name.className = "me-field";
  name.textContent = field.name;
  if (field.source_path && field.source_path !== field.name) {
    const path = document.createElement("code");
    path.textContent = field.source_path;
    name.appendChild(path);
  }

  // THE SAMPLES. The reason this editor is usable at all: `d_interpretativa`
  // means nothing, and "Crollo del tetto" means everything.
  const samples = document.createElement("td");
  samples.className = "me-samples";
  samples.textContent = field.samples.filter((s) => s).join(" · ") || "—";
  samples.title = t("me.filled", { filled: String(field.filled),
                                   seen: String(field.seen) });
  if (!field.filled) samples.classList.add("me-empty");

  const target = document.createElement("td");
  const cidoc = document.createElement("select");
  cidoc.disabled = busy;
  const none = document.createElement("option");
  none.value = "";
  none.textContent = t("me.noClass");
  cidoc.appendChild(none);
  const targetOption = (entry: CidocTarget): HTMLOptionElement => {
    const option = document.createElement("option");
    option.value = entry.cidoc;
    // the CIDOC class is what the author picks; the EM type it resolves to is
    // shown beside it, because that is the thing that will be in the graph
    const via = Object.entries(entry.via ?? {}).map(([field, value]) => t("me.via", { field, value })).join(", ");
    option.textContent = entry.cidoc_direct
      ? `${entry.cidoc} · ${t("me.cidocDirect")}`
      : `${entry.cidoc} → ${entry.em_type}${via ? ` (${via})` : ""}`;
    return option;
  };
  // GROUPED BY ONTOLOGY when the library grouped them — CRMarchaeo's
  // stratigraphic classes are a different commitment from the CRM trunk's, and a
  // flat list of thirty-two says they are the same kind of choice. Flat is the
  // fallback for an older bridge, not a second layout to maintain.
  if (state.groups?.length) {
    for (const group of state.groups) {
      const optgroup = document.createElement("optgroup");
      optgroup.label = group.version
        ? `${group.ontology} ${group.version} · ${group.count}`
        : `${group.ontology} · ${group.count}`;
      for (const entry of group.targets) optgroup.appendChild(targetOption(entry));
      cidoc.appendChild(optgroup);
    }
  } else {
    for (const entry of state.catalog) cidoc.appendChild(targetOption(entry));
  }
  cidoc.value = choice.cidoc ?? "";
  cidoc.addEventListener("change", () => h.setChoice(field.name,
    { ...choice, cidoc: cidoc.value || undefined }));
  target.appendChild(cidoc);
  const picked = state.catalog.find((c) => c.cidoc === choice.cidoc);
  if (picked?.cidoc_direct) {
    const badge = document.createElement("span");
    badge.className = "me-badge me-direct";
    badge.textContent = t("me.cidocDirect");
    badge.title = t("me.cidocDirectWhy");
    target.appendChild(badge);
  }

  // MICRO-PT68 · what s3Dgraphy can do with this column's classes and properties
  const caps = state.capabilities?.[field.name]
    ?? (state.activeRecord ? state.capabilities?.[`${state.activeRecord}.${field.name}`] : undefined);
  if (caps?.length) target.appendChild(capabilityChips(state, h, field.name, caps, busy));

  const role = document.createElement("td");
  const roleSelect = document.createElement("select");
  // MICRO-PT67 · a package opened from a file: its roles are read, not written
  roleSelect.disabled = busy || loadedPackage(state);
  if (choice.role === "declared") {
    const option = document.createElement("option");
    option.value = "declared";
    option.textContent = t("me.role.declared");
    roleSelect.appendChild(option);
  }
  for (const value of ROLES) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = value ? t(`me.role.${value}`) : t("me.role.none");
    roleSelect.appendChild(option);
  }
  roleSelect.value = choice.role;
  roleSelect.addEventListener("change", () => h.setChoice(field.name,
    { ...choice, role: roleSelect.value as FieldRole }));
  role.appendChild(roleSelect);
  if (choice.role === "property") {
    const propertyName = document.createElement("input");
    propertyName.type = "text";
    propertyName.className = "me-prop";
    propertyName.value = choice.property_name ?? field.name;
    propertyName.placeholder = t("me.propertyName");
    propertyName.addEventListener("change", () => h.setChoice(field.name,
      { ...choice, property_name: propertyName.value }));
    role.appendChild(propertyName);
  }
  if (choice.role === "linked") role.appendChild(linkedControls(state, h, field, choice, busy));
  // MICRO-PT66 · its values onto terms of a vocabulary
  if ((choice.role === "property" || choice.role === "linked") && h.searchTerms)
    role.appendChild(termsBlock(h, field, choice, busy));
  if (choice.role === "declared") {
    const col = (state.loaded?.mapping.column_mappings as Record<string, Record<string, unknown>> | undefined)?.[field.name] ?? {};
    const keys = Object.entries(col).filter(([k]) => !k.startsWith("_") && k !== "notes" && k !== "display_name" && k !== "description")
      .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(" · ");
    const said = document.createElement("p");
    said.className = "me-muted me-declared";
    said.textContent = t("pt68.me.declared", { keys });
    said.title = t("pt68.me.declaredWhy");
    role.appendChild(said);
  }
  // MICRO-PT68 · the state of the entry and its notes
  if (h.setNotes && (state.loaded || choice.notes?.length || choice.role)) {
    const status = missingOf(state, field.name);
    if (status) {
      const badge = document.createElement("span");
      badge.className = `me-badge me-status me-status-${status}`;
      badge.dataset.status = status;
      badge.textContent = t(`pt68.me.status.${status}`);
      name.appendChild(badge);
    }
    role.appendChild(notesBlock(state, h, field.name, choice.notes ?? [], busy));
  }
  row.dataset.field = field.name;

  row.append(name, samples, target, role);
  return row;
}

// ── MICRO-PT68 · the desk ───────────────────────────────────────────────────

function deskBox(state: MappingEditorState, h: MappingEditorHandlers, busy: boolean): HTMLElement {
  const section = box("pt68.me.desk");
  section.dataset.box = "desk";
  const row = document.createElement("div");
  row.className = "me-row";
  const open = document.createElement("button");
  open.dataset.action = "open-mapping-file";
  open.textContent = t("pt68.me.openFile");
  open.title = t("pt68.me.openFileWhy");
  open.disabled = busy;
  open.addEventListener("click", () => h.openMappingFile?.());
  row.appendChild(open);
  if (state.loaded || state.fields.length) {
    const label = document.createElement("label");
    label.className = "me-check";
    label.title = t("pt68.me.onlyMissingWhy");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.dataset.action = "only-missing";
    input.checked = !!state.onlyMissing;
    input.addEventListener("change", () => h.setOnlyMissing?.(input.checked));
    label.append(input, document.createTextNode(" " + t("pt68.me.onlyMissing")));
    row.appendChild(label);
  }
  section.appendChild(row);
  if (state.loaded) {
    const p = document.createElement("p");
    p.className = "me-muted me-opened";
    p.dataset.opened = state.loaded.path;
    p.textContent = t("pt68.me.opened", { path: state.loaded.path });
    section.appendChild(p);
    if (isPackage(state.loaded.mapping)) {
      const pk = document.createElement("p");
      pk.className = "me-muted";
      pk.textContent = t("pt68.me.package");
      section.appendChild(pk);
    }
  }
  if (state.loaded || state.fields.length) {
    const counts = { uncertain: 0, to_validate: 0, missing: 0, unmapped: 0 };
    // MICRO-PT67 · every entry of the desk: all the records of a package
    for (const entry of deskEntries(state)) {
      for (const f of entry.fields) {
        const m = missingOf({ ...state, choices: entry.choices }, f.name);
        if (m && m !== "certain") counts[m as keyof typeof counts]++;
      }
    }
    const fileOpen = noteStatusOf(state.notes);
    if (fileOpen !== "certain") counts[fileOpen as keyof typeof counts]++;
    const n = counts.uncertain + counts.to_validate + counts.missing + counts.unmapped;
    const p = document.createElement("p");
    p.className = "me-open-count";
    p.dataset.open = String(n);
    p.textContent = t("pt68.me.open", { n: String(n), uncertain: String(counts.uncertain),
      validate: String(counts.to_validate), missing: String(counts.missing), unmapped: String(counts.unmapped) });
    section.appendChild(p);
    const head = document.createElement("p");
    head.className = "me-subhead";
    head.textContent = t("pt68.me.fileNotes");
    section.appendChild(head);
    section.appendChild(notesBlock(state, h, null, state.notes ?? [], busy, true));
  }
  return section;
}

/** The notes of an entry (a field, or the file with `field` null): each with its
 *  status, author and date, closable; a new one added below. */
function notesBlock(state: MappingEditorState, h: MappingEditorHandlers, field: string | null,
                    notes: MappingNote[], busy: boolean, open = false): HTMLElement {
  const wrap = document.createElement("details");
  wrap.className = "me-notes";
  wrap.dataset.notes = field ?? "(file)";
  if (open || notes.some(isOpenNote)) wrap.open = notes.length > 0 && open;
  const summary = document.createElement("summary");
  summary.textContent = t("pt68.me.notes", { n: String(notes.length) });
  wrap.appendChild(summary);
  notes.forEach((note, index) => {
    const item = document.createElement("div");
    item.className = "me-note-item" + (isOpenNote(note) ? " open" : " shut");
    item.dataset.status = note.status;
    const status = document.createElement("span");
    status.className = `me-badge me-status me-status-${note.status}`;
    status.textContent = t(`pt68.me.status.${note.status}`);
    const text = document.createElement("span");
    text.className = "me-note-text";
    text.textContent = note.text;
    const meta = document.createElement("span");
    meta.className = "me-muted me-note-meta";
    meta.textContent = [note.author, note.orcid, note.date,
                        note.about ? `· ${note.about}` : "",
                        note.request ? `· ${t(`pt68.me.request.${note.request}`)}` : "",
                        note.closed ? `· ${t("pt68.me.closed", { date: note.closed })}` : ""]
      .filter(Boolean).join(" ");
    item.append(status, text, meta);
    if (!note.closed) {
      const close = document.createElement("button");
      close.className = "ghost";
      close.dataset.action = "close-note";
      close.textContent = t("pt68.me.closeNote");
      close.title = t("pt68.me.closeNoteWhy");
      close.disabled = busy;
      close.addEventListener("click", () => h.setNotes?.(field, notesClosed(notes, index)));
      item.appendChild(close);
    }
    wrap.appendChild(item);
  });
  const add = document.createElement("div");
  add.className = "me-row me-note-add";
  const text = document.createElement("input");
  text.type = "text";
  text.dataset.field = "note-text";
  text.placeholder = t("pt68.me.noteText");
  const status = document.createElement("select");
  status.dataset.field = "note-status";
  for (const value of NOTE_STATUSES) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = t(`pt68.me.status.${value}`);
    status.appendChild(option);
  }
  status.value = "uncertain";
  const button = document.createElement("button");
  button.dataset.action = "add-note";
  button.textContent = t("pt68.me.addNote");
  button.disabled = busy;
  button.addEventListener("click", () => {
    if (!text.value.trim()) return;
    h.setNotes?.(field, notesWith(notes, makeNote(state, text.value, status.value as NoteStatus)));
  });
  add.append(text, status, button);
  wrap.appendChild(add);
  return wrap;
}

/** What s3Dgraphy can do with a column's classes and properties: in its
 *  registry or not, a glyph of its own or the family's; where something is
 *  missing, the note that asks for it is one click away. */
function capabilityChips(state: MappingEditorState, h: MappingEditorHandlers, field: string,
                         caps: Capability[], busy: boolean): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "me-caps";
  for (const cap of caps) {
    const chip = document.createElement("span");
    chip.className = "me-cap " + (cap.in_registry ? "ok" : "bad");
    chip.dataset.term = cap.compact || cap.term;
    const glyph = cap.kind === "class" && cap.glyph
      ? t(`pt68.me.glyph.${cap.glyph}`, { family: cap.family ?? "" }) : "";
    chip.textContent = [cap.compact || cap.term, glyph].filter(Boolean).join(" · ");
    chip.title = [cap.via, cap.in_registry ? t("pt68.me.inRegistry") : t("pt68.me.notInRegistry"),
                  (cap.em_types ?? []).join(", ")].filter(Boolean).join(" — ");
    wrap.appendChild(chip);
    const choice = state.choices[field];
    const asked = (req: NoteRequest) => (choice?.notes ?? []).some((n) => n.request === req && !n.closed);
    if (cap.kind === "class" && cap.glyph === "family" && !asked("glyph")) {
      const b = document.createElement("button");
      b.className = "ghost me-cap-act";
      b.dataset.action = "ask-glyph";
      b.textContent = t("pt68.me.askGlyph");
      b.title = t("pt68.me.askGlyphWhy");
      b.disabled = busy;
      b.addEventListener("click", () => h.setNotes?.(field, notesWith(choice?.notes,
        makeNote(state, t("pt68.me.askGlyphNote", { term: cap.compact || cap.term, family: cap.family ?? "" }),
                 "missing", { request: "glyph", about: cap.via }))));
      wrap.appendChild(b);
    }
    const req: NoteRequest = cap.kind === "class" ? "class" : "property";
    if (!cap.in_registry && !asked(req)) {
      const b = document.createElement("button");
      b.className = "ghost me-cap-act";
      b.dataset.action = "mark-missing";
      b.textContent = t("pt68.me.markMissing");
      b.title = t("pt68.me.markMissingWhy");
      b.disabled = busy;
      b.addEventListener("click", () => h.setNotes?.(field, notesWith(choice?.notes,
        makeNote(state, t("pt68.me.markMissingNote", { term: cap.term }), "missing",
                 { request: req, about: cap.via }))));
      wrap.appendChild(b);
    }
  }
  return wrap;
}

/** MICRO-PT55 · a linked entity's two questions: by which edge the record holds
 *  it (the ones the datamodel allows between the record and the class picked;
 *  none = the library's generic link, said by the verdict), and the separator
 *  of a list in one value. */
function linkedControls(state: MappingEditorState, h: MappingEditorHandlers,
                        field: MappingField, choice: FieldChoice, busy: boolean): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = "me-linked";
  const pair = linkedPair(state, field.name);
  const options = pair ? state.edgeOptions[edgeKey(pair[0], pair[1])] ?? [] : [];
  const edge = document.createElement("select");
  edge.disabled = busy;
  edge.title = t("me.linkEdgeWhy");
  const none = document.createElement("option");
  none.value = "";
  none.textContent = options.length ? t("me.linkEdgeNone") : t("me.linkEdgeGeneric");
  edge.appendChild(none);
  for (const option of options) {
    const item = document.createElement("option");
    item.value = option.edge_type;
    item.textContent = option.cidoc ? `${option.edge_type} · ${option.cidoc}` : option.edge_type;
    edge.appendChild(item);
  }
  edge.value = choice.link_edge_type ?? "";
  edge.addEventListener("change", () => h.setChoice(field.name,
    { ...choice, link_edge_type: edge.value || undefined }));
  const sep = document.createElement("input");
  sep.type = "text";
  sep.className = "me-sep";
  sep.size = 3;
  sep.value = choice.separator ?? "";
  sep.placeholder = t("me.separator");
  sep.title = t("me.separatorWhy");
  sep.disabled = busy;
  sep.addEventListener("change", () => h.setChoice(field.name,
    { ...choice, separator: sep.value || undefined }));
  wrap.append(edge, sep);
  return wrap;
}

/** MICRO-PT66 · which columns show their terms panel (survives a re-render). */
const TERMS_OPEN = new Set<string>();

/**
 * MICRO-PT66 · THE VALUES ONTO TERMS: the column's source values (its samples,
 * the ones already mapped, one typed), each with its term or «Cerca», the
 * candidates of the installed vocabularies to pick from; for a linked entity
 * the quale that carries the term. What is picked is written in the mapping
 * (`value_terms`), and the mapping package carries it.
 */
function termsBlock(h: MappingEditorHandlers, field: MappingField, choice: FieldChoice,
                    busy: boolean): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "me-terms-wrap";
  const terms = choice.value_terms?.terms ?? {};
  const n = Object.keys(terms).length;
  const toggle = document.createElement("button");
  toggle.dataset.action = "value-terms";
  toggle.className = "me-terms-toggle";
  toggle.textContent = n ? t("pt66.me.termsN", { n: String(n) }) : t("pt66.me.terms");
  toggle.title = t("pt66.me.termsWhy");
  toggle.disabled = busy;
  const open = TERMS_OPEN.has(field.name);
  toggle.setAttribute("aria-expanded", String(open));
  wrap.appendChild(toggle);
  const panel = document.createElement("div");
  panel.className = "me-terms";
  panel.dataset.terms = field.name;
  panel.hidden = !open;
  toggle.addEventListener("click", () => {
    if (TERMS_OPEN.has(field.name)) TERMS_OPEN.delete(field.name); else TERMS_OPEN.add(field.name);
    panel.hidden = !TERMS_OPEN.has(field.name);
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
  });
  wrap.appendChild(panel);
  const vt = choice.value_terms;
  if (vt?.vocabulary) {
    const v = document.createElement("p");
    v.className = "me-muted";
    v.dataset.termsVocabulary = vt.vocabulary;
    v.textContent = t("pt66.me.vocabulary", { v: vt.vocabulary, version: vt.version ?? "" });
    panel.appendChild(v);
  }
  if (choice.role === "linked") {
    const q = document.createElement("label");
    q.className = "me-terms-quale";
    q.title = t("pt66.me.qualeWhy");
    const input = document.createElement("input");
    input.type = "text";
    input.dataset.termsQuale = field.name;
    input.value = vt?.quale ?? "";
    input.placeholder = "material_type";
    input.disabled = busy;
    input.addEventListener("change", () => {
      const next: ValueTermsDraft = clone(vt ?? { terms: {} });
      next.quale = input.value.trim() || undefined;
      h.setChoice(field.name, { ...choice, value_terms: next });
    });
    q.append(document.createTextNode(t("pt66.me.quale") + " "), input);
    panel.appendChild(q);
  }
  const list = document.createElement("div");
  list.className = "me-terms-list";
  const values = termValuesOf(field, choice);
  const valueRow = (value: string) => {
    const row = document.createElement("div");
    row.className = "me-term-row";
    row.dataset.termValue = value;
    const v = document.createElement("span");
    v.className = "me-term-value";
    v.textContent = value;
    row.appendChild(v);
    const term = terms[value];
    if (term) {
      const tt = document.createElement("span");
      tt.className = "me-term";
      tt.dataset.termConcept = term.concept;
      tt.textContent = `→ ${term.label}${term.lang ? ` (${term.lang})` : ""}`;
      tt.title = `${term.concept}\n${term.vocabulary ?? vt?.vocabulary ?? ""} ${term.version ?? vt?.version ?? ""}`.trim();
      const clear = document.createElement("button");
      clear.dataset.termClear = value;
      clear.textContent = "✕";
      clear.title = t("pt66.me.clear");
      clear.disabled = busy;
      clear.addEventListener("click", () => h.setChoice(field.name, withoutTerm(choice, value)));
      row.append(tt, clear);
    }
    const search = document.createElement("button");
    search.dataset.termSearch = value;
    search.textContent = term ? t("pt66.me.change") : t("pt66.me.search");
    search.disabled = busy;
    const found = document.createElement("div");
    found.className = "me-term-candidates";
    search.addEventListener("click", () => {
      found.textContent = t("pt66.me.searching");
      void h.searchTerms!(value).then((cands) => {
        found.textContent = "";
        if (!cands.length) { found.textContent = t("pt66.me.none"); found.dataset.termNone = "1"; return; }
        for (const c of cands) {
          const b = document.createElement("button");
          b.className = "me-term-pick";
          b.dataset.termPick = c.uri;
          b.dataset.termMatch = c.match;
          if (c.origin) b.dataset.termOrigin = c.origin === "package" && c.package ? `package:${c.package}` : c.origin;
          const from = termOrigin(c);
          b.textContent = `${c.label} (${c.lang}) · ${c.vocabulary}${c.version ? ` ${c.version}` : ""}${from ? ` · ${from}` : ""} · ${t(`pt66.me.match.${c.match}`, undefined, c.match)}`;
          b.title = c.uri;
          b.addEventListener("click", () => h.setChoice(field.name,
            withTerm(choice, value, c, h.termQuale?.(c.vocabulary))));
          found.appendChild(b);
        }
      });
    });
    row.append(search, found);
    return row;
  };
  for (const value of values) list.appendChild(valueRow(value));
  panel.appendChild(list);
  const add = document.createElement("div");
  add.className = "me-term-add";
  const input = document.createElement("input");
  input.type = "text";
  input.dataset.termNew = field.name;
  input.placeholder = t("pt66.me.newValue");
  input.disabled = busy;
  const go = document.createElement("button");
  go.textContent = t("pt66.me.addValue");
  go.disabled = busy;
  go.addEventListener("click", () => {
    const v = input.value.trim();
    if (!v || values.includes(v)) return;
    values.push(v);
    list.appendChild(valueRow(v));
    input.value = "";
  });
  add.append(input, go);
  panel.appendChild(add);
  const hint = document.createElement("p");
  hint.className = "me-muted";
  hint.textContent = t("pt66.me.hint");
  panel.appendChild(hint);
  return wrap;
}

/** MICRO-PT55 · THE PACKAGE: the records gathered, the one on screen marked;
 *  add the one on screen, open another, take one out. */
function packageBox(state: MappingEditorState, h: MappingEditorHandlers,
                    busy: boolean): HTMLElement {
  const section = box("me.package");
  const records = state.records ?? [];
  const hint = document.createElement("p");
  hint.className = "me-muted";
  hint.textContent = records.length ? t("me.packageCount", { n: String(records.length) })
                                    : t("me.packageHint");
  section.appendChild(hint);
  for (const record of records) {
    const row = document.createElement("div");
    row.className = "me-row me-record" + (record.key === state.activeRecord ? " me-active" : "");
    row.dataset.record = record.key;
    const label = document.createElement("span");
    label.textContent = record.key === PACKAGE_EXCLUDED ? (record.label ?? record.key)
      : `${record.key} · ${record.recordPath}`;
    const mapped = record.key === state.activeRecord ? mappedCount(state)
      : Object.values(record.choices).filter((c) => c && c.role).length;
    const count = document.createElement("span");
    count.className = "me-muted";
    count.textContent = t("me.recordMapped", { n: String(mapped) });
    const open = document.createElement("button");
    open.textContent = record.key === state.activeRecord ? t("me.recordOnScreen") : t("me.recordOpen");
    open.disabled = busy || record.key === state.activeRecord;
    open.addEventListener("click", () => h.openRecord?.(record.key));
    const drop = document.createElement("button");
    drop.className = "me-x";
    drop.textContent = "✕";
    drop.title = t("me.recordRemove");
    drop.disabled = busy || loadedPackage(state);   // MICRO-PT67 · a file package keeps its records
    drop.addEventListener("click", () => h.removeRecord?.(record.key));
    row.append(label, count, open, drop);
    section.appendChild(row);
  }
  const inPackage = records.some((r) => r.key === state.activeRecord);
  const add = document.createElement("button");
  add.textContent = inPackage ? t("me.recordAddAnother") : t("me.recordAdd");
  add.title = t("me.recordAddWhy");
  add.disabled = busy || !state.recordPath || loadedPackage(state);
  add.addEventListener("click", () => h.addRecord?.());
  section.appendChild(add);
  return section;
}

/** MICRO-PT55 · the links between two kinds of record — by position in the
 *  tree or by key — and the edge, from what the datamodel allows between the
 *  two records' types. */
function linksBox(state: MappingEditorState, h: MappingEditorHandlers,
                  busy: boolean): HTMLElement {
  const section = box("me.links");
  const keys = (state.records ?? []).map((r) => r.key);
  (state.recordLinks ?? []).forEach((link, index) => {
    const row = document.createElement("div");
    row.className = "me-row me-link";
    const source = fieldSelect(keys, link.source, busy, (value) =>
      h.setLink?.(index, { ...link, source: value, edge_type: "" }));
    const target = fieldSelect(keys, link.target, busy, (value) =>
      h.setLink?.(index, { ...link, target: value, edge_type: "" }));
    const by = document.createElement("select");
    by.disabled = busy;
    for (const value of ["tree", "key"] as const) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = t(`me.linkBy.${value}`);
      by.appendChild(option);
    }
    by.value = link.by;
    by.addEventListener("change", () => h.setLink?.(index,
      { ...link, by: by.value as RecordLinkDraft["by"] }));
    row.append(source, arrow(), target, by);
    if (link.by === "key") {
      for (const side of ["source_field", "target_field"] as const) {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "me-keypath";
        input.value = link[side] ?? "";
        input.placeholder = t(`me.link.${side}`);
        input.disabled = busy;
        input.addEventListener("change", () => h.setLink?.(index, { ...link, [side]: input.value }));
        row.appendChild(input);
      }
    }
    const s = typeOfRecord(state, link.source);
    const tt = typeOfRecord(state, link.target);
    const options = s && tt ? state.edgeOptions[edgeKey(s, tt)] ?? [] : [];
    const edge = document.createElement("select");
    edge.disabled = busy;
    const none = document.createElement("option");
    none.value = "";
    none.textContent = options.length ? t("me.linkEdgeNone") : t("me.linkEdgeGeneric");
    edge.appendChild(none);
    for (const option of options) {
      const item = document.createElement("option");
      item.value = option.edge_type;
      item.textContent = option.cidoc ? `${option.edge_type} · ${option.cidoc}` : option.edge_type;
      edge.appendChild(item);
    }
    edge.value = link.edge_type;
    edge.addEventListener("change", () => h.setLink?.(index, { ...link, edge_type: edge.value }));
    const drop = document.createElement("button");
    drop.className = "me-x";
    drop.textContent = "✕";
    drop.disabled = busy;
    drop.addEventListener("click", () => h.removeLink?.(index));
    row.append(edge, drop);
    section.appendChild(row);
  });
  const add = document.createElement("button");
  add.textContent = t("me.addLink");
  add.disabled = busy;
  add.addEventListener("click", () => h.addLink?.());
  section.appendChild(add);
  return section;
}

/** The relations — the same gesture as the canvas: pick two ends, pick the edge
 *  from what the datamodel allows between them. */
function relationsBox(state: MappingEditorState, h: MappingEditorHandlers,
                      busy: boolean): HTMLElement {
  const section = box("me.relations");
  const fields = relatableFields(state);
  if (fields.length < 2) {
    const hint = document.createElement("p");
    hint.className = "me-muted";
    hint.textContent = t("me.relationsNeedTwo");
    section.appendChild(hint);
    return section;
  }
  state.relations.forEach((relation, index) => {
    const row = document.createElement("div");
    row.className = "me-row";
    const source = fieldSelect(fields, relation.source_column, busy, (value) =>
      h.setRelation(index, { ...relation, source_column: value, edge_type: "" }));
    const target = fieldSelect(fields, relation.target_column, busy, (value) =>
      h.setRelation(index, { ...relation, target_column: value, edge_type: "" }));
    const key = edgeKey(typeOfField(state, relation.source_column) ?? "",
                        typeOfField(state, relation.target_column) ?? "");
    const options = state.edgeOptions[key] ?? [];
    const edge = document.createElement("select");
    edge.disabled = busy || !options.length;
    const none = document.createElement("option");
    none.value = "";
    none.textContent = options.length ? t("me.pickEdge") : t("me.noEdge");
    edge.appendChild(none);
    const edgeOption = (option: EdgeOption): HTMLOptionElement => {
      const item = document.createElement("option");
      item.value = option.edge_type;
      // the CIDOC property beside the EM edge: the same two faces the whole
      // editor is built on
      item.textContent = option.cidoc
        ? `${option.edge_type} · ${option.cidoc}`
        : option.edge_type;
      return item;
    };
    const grouped = state.edgeGroups?.[key];
    if (grouped?.length) {
      for (const group of grouped) {
        const optgroup = document.createElement("optgroup");
        optgroup.label = group.ontology === "unmapped"
          ? t("me.edgeUnmapped")
          : (group.version ? `${group.ontology} ${group.version}` : group.ontology);
        for (const option of group.edges) optgroup.appendChild(edgeOption(option));
        edge.appendChild(optgroup);
      }
    } else {
      for (const option of options) edge.appendChild(edgeOption(option));
    }
    edge.value = relation.edge_type;
    edge.addEventListener("change", () => h.setRelation(index,
      { ...relation, edge_type: edge.value }));
    const drop = document.createElement("button");
    drop.className = "me-x";
    drop.textContent = "✕";
    drop.disabled = busy;
    drop.addEventListener("click", () => h.removeRelation(index));
    row.append(source, arrow(), target, edge, drop);
    section.appendChild(row);
  });
  const add = document.createElement("button");
  add.textContent = t("me.addRelation");
  add.disabled = busy;
  add.addEventListener("click", () => h.addRelation());
  section.appendChild(add);
  return section;
}

function arrow(): HTMLElement {
  const span = document.createElement("span");
  span.className = "me-arrow";
  span.textContent = "→";
  return span;
}

function fieldSelect(fields: string[], current: string, busy: boolean,
                     onPick: (value: string) => void): HTMLElement {
  const select = document.createElement("select");
  select.disabled = busy;
  const none = document.createElement("option");
  none.value = "";
  none.textContent = "—";
  select.appendChild(none);
  for (const field of fields) {
    const option = document.createElement("option");
    option.value = field;
    option.textContent = field;
    select.appendChild(option);
  }
  select.value = current;
  select.addEventListener("change", () => onPick(select.value));
  return select;
}

function outputBox(state: MappingEditorState, h: MappingEditorHandlers,
                   busy: boolean): HTMLElement {
  const section = box("me.output");
  const row = document.createElement("div");
  row.className = "me-row";
  const name = document.createElement("input");
  name.type = "text";
  name.value = state.name;
  name.placeholder = t("me.namePlaceholder");
  name.addEventListener("change", () => h.setName(name.value));
  const check = document.createElement("button");
  check.textContent = t("me.validate");
  check.disabled = busy;
  check.addEventListener("click", () => h.validate());
  row.append(name, check);
  section.appendChild(row);

  if (state.verdict) section.appendChild(verdictBox(state.verdict));

  const acts = document.createElement("div");
  acts.className = "me-row";
  const download = document.createElement("button");
  download.textContent = t("me.export");
  download.disabled = busy;
  download.addEventListener("click", () => h.exportJson());
  const save = document.createElement("button");
  save.textContent = t("me.saveRegistry");
  save.title = t("me.saveRegistryWhy");
  save.disabled = busy;
  save.addEventListener("click", () => h.saveToRegistry());
  acts.append(download, save);
  if (state.loaded && h.writeBack) {
    const write = document.createElement("button");
    write.dataset.action = "write-back";
    write.textContent = t("pt68.me.writeBack");
    write.title = t("pt68.me.writeBackWhy");
    write.disabled = busy;
    write.addEventListener("click", () => h.writeBack?.());
    acts.prepend(write);
  }
  section.appendChild(acts);

  const preview = document.createElement("details");
  preview.className = "me-preview";
  const summary = document.createElement("summary");
  summary.textContent = t("me.preview");
  const pre = document.createElement("pre");
  pre.textContent = JSON.stringify(buildMapping(state), null, 1);
  preview.append(summary, pre);
  section.appendChild(preview);
  return section;
}

function verdictBox(verdict: Verdict): HTMLElement {
  const box = document.createElement("div");
  box.className = "me-verdict " + (verdict.ok ? "ok" : "bad");
  const head = document.createElement("p");
  head.textContent = verdict.ok ? t("me.verdictOk") : t("me.verdictBad");
  box.appendChild(head);
  for (const [kind, lines] of [["error", verdict.errors],
                               ["warning", verdict.warnings]] as const) {
    for (const line of lines) {
      const item = document.createElement("p");
      item.className = `me-${kind}`;
      item.textContent = line;
      box.appendChild(item);
    }
  }
  return box;
}

// ── MICRO-UN-POSTO · the door: who filled it, how it is read, where it lands ──

function fromBanner(state: MappingEditorState): HTMLElement | null {
  const from = state.from;
  if (!from || from.kind === "file") return null;
  const p = document.createElement("p");
  p.className = `me-from me-from-${from.kind}`;
  p.dataset.from = from.kind;
  p.textContent = from.kind === "aux"
    ? t("me.fromAux", { name: from.label ?? "", graph: state.hostLabel ?? "" })
    : t("me.fromStratiMiner");
  return p;
}

function radio(name: string, value: string, checked: boolean, label: string,
               disabled: boolean, onPick: () => void, why?: string): HTMLElement {
  const wrap = document.createElement("label");
  wrap.className = "me-radio" + (disabled ? " off" : "");
  const input = document.createElement("input");
  input.type = "radio";
  input.name = name;
  input.value = value;
  input.checked = checked;
  input.disabled = disabled;
  input.addEventListener("change", () => { if (input.checked) onPick(); });
  const span = document.createElement("span");
  span.textContent = label;
  wrap.append(input, span);
  if (why) wrap.title = why;
  return wrap;
}

function mappingBox(state: MappingEditorState, h: MappingEditorHandlers,
                    busy: boolean): HTMLElement {
  const section = box("me.mappingHead");
  section.dataset.box = "mapping";
  const kind = state.mappingKind ?? "authored";
  const row = document.createElement("div");
  row.className = "me-radios";
  for (const k of mappingKindsOf(state)) {
    row.appendChild(radio("me-mapping", k, k === kind, t(LAB && k === "spot" ? "pt16.me.kind" : `me.mapping.${k}`), busy,
                          () => h.setMappingKind(k)));
  }
  section.appendChild(row);
  const hint = document.createElement("p");
  hint.className = "me-muted";
  hint.textContent = LAB && kind === "spot" ? t("pt16.me.kindWhy") : t(`me.mapping.${kind}Why`);
  if (kind === "file" || kind === "registry") {
    const ref = document.createElement("div");
    ref.className = "me-row";
    const input = document.createElement("input");
    input.type = "text";
    input.dataset.field = "mapping-ref";
    input.value = (kind === "file" ? state.mappingPath : state.mappingName) ?? "";
    input.placeholder = t(kind === "file" ? "impmap.mappingFileHint" : "impmap.mappingRegistryHint");
    // DEV29 B7 · the value is the state's AS IT IS TYPED (no redraw), so «Apply»
    // is enabled before the click that wants it; the redraw waits for a blur
    // that does not go to a button
    input.addEventListener("input", () => {
      if (kind === "file") state.mappingPath = input.value; else state.mappingName = input.value;
      const apply = document.querySelector<HTMLButtonElement>('.me-box [data-action="apply"]');
      if (apply) apply.disabled = apply.dataset.otherBlock === "1" || !input.value.trim();
    });
    input.addEventListener("focusout", (e) => {
      if ((e.relatedTarget as HTMLElement | null)?.closest?.("button")) return;
      h.setMappingRef(input.value);
    });
    ref.appendChild(input);
    // DEV29 B7 · «A registered mapping» SHOWS the registry: the names
    // s3Dgraphy knows (`api.registered_mappings`), one click each
    if (kind === "registry" && state.registered?.length) {
      const list = document.createElement("div");
      list.className = "me-registered";
      list.dataset.registered = String(state.registered.length);
      for (const m of state.registered) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ghost" + (m.name === state.mappingName ? " on" : "");
        b.dataset.mapping = m.name;
        b.textContent = m.display_name || m.name;
        b.title = [m.name, m.description, m.format, m.sheet ? `sheet: ${m.sheet}` : ""].filter(Boolean).join(" · ");
        b.disabled = busy;
        b.addEventListener("click", () => h.setMappingRef(m.name));
        list.appendChild(b);
      }
      section.appendChild(ref);
      section.appendChild(list);
    }
    if (kind === "registry" && state.recognised?.length) {
      const r = state.recognised[0];
      const p = document.createElement("p");
      p.className = "me-recognised";
      p.dataset.recognised = r.name;
      p.textContent = t("me.recognised", { name: r.display_name || r.name, matched: String(r.matched ?? ""), of: String(r.of ?? "") });
      section.appendChild(p);
    }
    if (kind === "file") {
      const choose = document.createElement("button");
      choose.textContent = t("impmap.choose");
      choose.disabled = busy;
      choose.addEventListener("click", () => h.pickMappingFile());
      ref.appendChild(choose);
    }
    if (!ref.isConnected) section.insertBefore(ref, section.querySelector(".me-registered, .me-recognised"));
    // MICRO-PT68 · the mapping chosen here, opened on the desk to be edited
    if (h.editMapping) {
      const edit = document.createElement("button");
      edit.dataset.action = "edit-mapping";
      edit.textContent = t("pt68.me.edit");
      edit.title = t("pt68.me.editWhy");
      edit.disabled = busy || !((kind === "file" ? state.mappingPath : state.mappingName) ?? "").trim();
      edit.addEventListener("click", () => h.editMapping?.());
      ref.appendChild(edit);
    }
  } else if (kind === "authored" && !state.fields.length) {
    hint.textContent = t("me.mapping.authoredEmpty");
  }
  section.appendChild(hint);
  return section;
}

function landingBox(state: MappingEditorState, h: MappingEditorHandlers,
                    busy: boolean): HTMLElement {
  const section = box("me.landingHead");
  section.dataset.box = "landing";
  const hasHost = !!state.hostLabel;
  const target = state.target ?? "new";
  const landing = state.landing ?? "baked";
  const targets = document.createElement("div");
  targets.className = "me-radios";
  targets.appendChild(radio("me-target", "new", target === "new", t("impmap.targetNew"),
                            busy, () => h.setTarget("new"), t("impmap.targetNewWhy")));
  targets.appendChild(radio("me-target", "this", target === "this",
                            hasHost ? `${t("impmap.targetThis")} — ${state.hostLabel}` : t("impmap.targetThis"),
                            busy || !hasHost, () => h.setTarget("this"),
                            hasHost ? t("impmap.targetThisWhy") : t("impmap.noGraph")));
  section.appendChild(targets);
  const lands = document.createElement("div");
  lands.className = "me-radios me-landings";
  for (const l of LANDINGS) {
    const refused = landingRefusal(target, l, hasHost);
    lands.appendChild(radio("me-landing", l, l === landing, t(`land.${l}`),
                            busy || !!refused, () => h.setLanding(l),
                            refused ? t(refused) : t(`land.${l}Why`)));
  }
  section.appendChild(lands);
  const why = document.createElement("p");
  why.className = "me-muted";
  const refused = landingRefusal(target, landing, hasHost);
  why.textContent = refused ? t(refused) : t(`land.${landing}Why`);
  section.appendChild(why);

  const acts = document.createElement("div");
  acts.className = "me-row";
  const apply = document.createElement("button");
  apply.className = "primary";
  apply.dataset.action = "apply";
  apply.textContent = t("me.applyOne");
  const kind = state.mappingKind ?? "authored";
  const otherBlock = busy || !!refused || !state.path.trim()
    || (kind === "authored" && (!state.fields.length || state.verdict?.ok === false))
    || (kind === "spot" && !spotMapping(state.spot).mapping);
  // DEV29 B7 · what blocks Apply OTHER than the mapping's name/path, so typing
  // the name can enable it in place (the first click then works)
  apply.dataset.otherBlock = otherBlock ? "1" : "";
  apply.disabled = otherBlock
    || (kind === "file" && !state.mappingPath?.trim())
    || (kind === "registry" && !state.mappingName?.trim());
  apply.addEventListener("click", () => h.apply());
  acts.appendChild(apply);
  section.appendChild(acts);

  if (state.trial) {
    const trial = document.createElement("div");
    trial.className = "me-row me-trial";
    const p = document.createElement("span");
    p.className = "me-muted";
    p.textContent = t("land.trialOpen", { n: String(state.trial.nodes) });
    const write = document.createElement("button");
    write.dataset.action = "write-trial";
    write.textContent = t("land.writeIn");
    write.disabled = busy;
    write.addEventListener("click", () => h.writeTrial());
    const drop = document.createElement("button");
    drop.dataset.action = "drop-trial";
    drop.textContent = t("land.takeOut");
    drop.disabled = busy;
    drop.addEventListener("click", () => h.dropTrial());
    trial.append(p, write, drop);
    section.appendChild(trial);
  }

  if (state.applied) {
    const report = document.createElement("p");
    report.className = "me-muted";
    report.dataset.applied = "1";
    const a = state.applied as { landing?: string; rows?: number;
                                 nodes_added?: number; edges_added?: number };
    report.textContent = t("me.applied", {
      mode: a.landing ? t(`land.${a.landing}`) : "", rows: String(a.rows ?? 0),
      nodes: String(a.nodes_added ?? 0), edges: String(a.edges_added ?? 0) });
    section.appendChild(report);
  }
  return section;
}

// ── MICRO-PT16 · the spot heights ───────────────────────────────────────────

function spotBox(state: MappingEditorState, h: MappingEditorHandlers, busy: boolean): HTMLElement {
  if (!LAB) return document.createElement("div");   // MICRO-PT119 · the spot heights are the lab's, with their texts
  const section = box("pt16.me.head");
  section.dataset.box = "spot";
  const sp = state.spot ?? { text: "", epochs: {}, graphEpochs: [], crs: "" };
  const acts = document.createElement("div");
  acts.className = "me-row";
  const read = document.createElement("button");
  read.dataset.action = "spot-read";
  read.textContent = t("pt16.me.read");
  read.disabled = busy || !state.path.trim();
  read.addEventListener("click", () => h.spotRead?.());
  acts.appendChild(read);
  section.appendChild(acts);
  if (sp.source) {
    const p = document.createElement("p");
    p.className = "me-muted";
    p.dataset.spotSource = "1";
    const g0 = sp.source.proposal?.groups as unknown;
    const groups = Array.isArray(g0) ? g0.length : g0 && typeof g0 === "object" ? Object.keys(g0).length : 0;
    p.textContent = t("pt16.me.source", { format: String(sp.source.format ?? ""), rows: String(sp.source.rows ?? 0),
      cols: String(sp.source.header?.length ?? 0), groups: String(groups), positions: String(sp.source.positions ?? 0) })
      + (sp.source.note ? ` · ${sp.source.note}` : "");
    section.appendChild(p);
  }
  // the mapping, as JSON
  const lab = document.createElement("p");
  lab.className = "me-muted";
  lab.textContent = t("pt16.me.mappingText");
  section.appendChild(lab);
  const ta = document.createElement("textarea");
  ta.className = "me-spot-json";
  ta.dataset.field = "spot-mapping";
  ta.rows = 12;
  ta.spellcheck = false;
  ta.value = sp.text;
  ta.disabled = busy;
  ta.addEventListener("change", () => h.spotSetText?.(ta.value));
  section.appendChild(ta);
  const parsed = spotMapping(sp);
  if (parsed.error) {
    const e = document.createElement("p"); e.className = "me-note"; e.dataset.spotError = "1"; e.textContent = parsed.error;
    section.appendChild(e);
  }
  // the CRS of the positions
  const crsRow = document.createElement("label");
  crsRow.className = "me-row";
  crsRow.appendChild(document.createTextNode(t("pt16.me.crs")));
  const crs = document.createElement("input");
  crs.type = "text"; crs.value = sp.crs; crs.placeholder = "EPSG:3004"; crs.dataset.field = "spot-crs";
  crs.disabled = busy;
  crs.addEventListener("change", () => h.spotSetCrs?.(crs.value));
  crsRow.appendChild(crs);
  section.appendChild(crsRow);
  const pv = document.createElement("button");
  pv.dataset.action = "spot-preview";
  pv.textContent = t("pt16.me.preview");
  pv.disabled = busy || !parsed.mapping || !state.path.trim();
  pv.addEventListener("click", () => h.spotPreview?.());
  section.appendChild(pv);
  const prev = sp.preview;
  if (prev) {
    // the table category → epoch: the mapping's, changed here; a category whose
    // epoch the graph does not have is SAID, never invented
    const tbl = document.createElement("table");
    tbl.className = "me-spot-epochs";
    tbl.dataset.spotEpochs = String(prev.epochs?.length ?? 0);
    const hd = document.createElement("tr");
    for (const k of ["pt16.me.category", "pt16.me.said", "pt16.me.epoch"]) { const th = document.createElement("th"); th.textContent = t(k); hd.appendChild(th); }
    tbl.appendChild(hd);
    for (const e of prev.epochs ?? []) {
      const tr = document.createElement("tr");
      tr.dataset.spotCat = e.key;
      if (e.unresolved || !e.epoch) tr.className = "me-spot-flag";
      const c1 = document.createElement("td");
      const cat = prev.categories?.find((c) => c.key === e.key);
      c1.textContent = cat?.label && cat.label !== e.key ? `${e.key} · ${cat.label}` : e.key;
      const c2 = document.createElement("td");
      c2.textContent = e.said == null || e.said === "" ? "—" : String(e.said);
      if (e.unresolved) c2.textContent += ` (${t("pt16.me.unresolved")})`;
      const c3 = document.createElement("td");
      const sel = document.createElement("select");
      sel.dataset.spotEpoch = e.key;
      const none = document.createElement("option"); none.value = ""; none.textContent = t("pt16.me.noEpoch"); sel.appendChild(none);
      for (const g of sp.graphEpochs) { const o = document.createElement("option"); o.value = g.id; o.textContent = g.name; sel.appendChild(o); }
      sel.value = e.epoch ?? "";
      sel.disabled = busy;
      sel.addEventListener("change", () => h.spotSetEpoch?.(e.key, sel.value || null));
      c3.appendChild(sel);
      tr.append(c1, c2, c3);
      tbl.appendChild(tr);
    }
    section.appendChild(tbl);
    if (!sp.graphEpochs.length) {
      const p = document.createElement("p"); p.className = "me-muted"; p.textContent = t("pt16.me.noGraphEpochs");
      section.appendChild(p);
    }
    const n = prev.nodes;
    const said = document.createElement("p");
    said.className = "me-muted";
    said.dataset.spotPreview = JSON.stringify(n ?? {});
    said.textContent = t("pt16.me.previewSaid", { rows: String(prev.records?.length ?? 0), docs: String(n?.documents ?? 0),
      ext: String(n?.extractors ?? 0), regions: String(n?.regions ?? 0), camps: String(n?.campaigns ?? 0),
      absent: String(prev.absent ?? 0), inverted: String(prev.inverted?.length ?? 0), unknown: String(prev.unknown_codes?.length ?? 0) })
      + (prev.missing_columns?.length ? ` · ${t("pt16.me.missing", { cols: prev.missing_columns.join(", ") })}` : "");
    section.appendChild(said);
  }
  if (sp.report) {
    const pre = document.createElement("pre");
    pre.className = "me-spot-report";
    pre.dataset.spotReport = "1";
    pre.textContent = sp.report;
    section.appendChild(pre);
  }
  if (sp.error) {
    const e = document.createElement("p"); e.className = "me-note"; e.textContent = sp.error; section.appendChild(e);
  }
  return section;
}
