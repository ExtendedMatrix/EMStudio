/**
 * MICRO-PT83 (E.D., 19 Dec 2026) · THE EDITOR OF A MAPPING FILE — window 1 of
 * the mapper in two windows.
 *
 * The «Mapping editor» of before did two jobs in one window that would not grow:
 * importing a table, and discussing a mapping file with a partner. E.D. split it
 * (sketch approved item by item, `_cc-runs/bozzetti/2026-12-19-bozzetto-mapper-
 * due-finestre`): this is the desk where a mapping FILE is read, discussed and
 * written — pyArchInit's with Enzo Cocca, Derynia's with Valentina Vassallo. The
 * import is window 2 (`mapping-import.ts`).
 *
 *   · A1 a window of its own (`ColoursWindow` with a spec: dragged, resized,
 *     «⛶» to fill the page, ⇱ out into a system window; two open side by side);
 *   · A2 which file is saved: its whole path and version on top, and when it is
 *     a COPY OUTSIDE ITS PACKAGE the warning with «Salva nel pacchetto»;
 *   · A3 new from an example (a table or an XML): the obvious connectors by equal
 *     name, «da validare» (the library proposes them, `api.mapping_propose`);
 *   · A4 the left column: the fields (an XML as a tree that folds), a value of the
 *     example beside each, and the switch between the examples loaded;
 *   · A5 the connectors, drawn by dragging a field onto an arrival; their state on
 *     the line: solid green certain, dashed blue uncertain, dotted orange to
 *     validate, a red dot on a field that goes nowhere;
 *   · A6 the right column: the arrivals grouped by family with their EM glyph;
 *     «+ classe» searches the library's catalogue;
 *   · A7 the transformations (vocabulary, unit, date, division of a text) in the
 *     panel «Voce selezionata», a small icon on the line;
 *   · A8 the band «Relazioni»: one row per kind of bond in the source → the edge;
 *   · A9 notes with author and date, «dubbio aperto» (a transient note not closed);
 *   · A10 the preview (a small graph of the first rows) and the coverage;
 *   · A11 the counters, «Solo le aperte», «Esporta per il tavolo».
 *
 * WHAT THIS MODULE DOES NOT KNOW: no node type, edge, class, quale or family is
 * written here. The arrivals, the connectors, their status, the band — all come
 * from s3Dgraphy (`api.mapping_desk` over the bridge, `/mapping-desk`), and are
 * asked again after every change. The one vocabulary this file carries is the
 * mapping FORMAT's (`column_mappings`, `notes`, `status`, `voices`…), because it
 * edits that format: it works on the JSON as it was read, key by key, so a file
 * opened and saved untouched comes back identical.
 *
 * Pure: no fetch, no DOM outside the host it is given. `scripts/check-mapping-
 * studio.mjs` drives the pure part in node.
 */
import { t } from "./i18n";
import { checkCompose, chipsOf, chipText, composeValue, labelOf, rowsOfFields, specOf, withChipKey,
         type Chip, type Composition } from "./mapping-compose";

// ── what the library answers ────────────────────────────────────────────────

export type NoteStatus = "certain" | "uncertain" | "to_validate" | "missing";
export const STATUSES: readonly NoteStatus[] = ["certain", "uncertain", "to_validate", "missing"];

export interface StudioNote {
  text: string;
  status: NoteStatus;
  author?: string;
  orcid?: string;
  date?: string;
  transient?: boolean;
  closed?: string;
  about?: string;
  request?: string;
}
export interface Arrival {
  key: string; label: string; family: string; glyph: string | null; detail: string; used: number; pending?: boolean;
  /** the keys a column dragged onto it is written with — the library's answer;
   *  null: a role of the graph, not drawn by hand */
  column?: Record<string, unknown> | null;
}
export interface Transform { kind: "vocabulary" | "unit" | "date" | "division"; key: string; value: string; version?: string; terms?: number }
export type JsonPath = Array<string | number>;
export interface Connector {
  id: string; column: string; record: string | null; source_path: string;
  arrival: string; status: NoteStatus; transforms: Transform[]; path: JsonPath; edge?: string;
  /** MICRO-PT85 · the index of this arrival in the column's `also` (grammar 1.8) */
  also?: number;
}
/** MICRO-PT85 · the arc of the Matrix an edge gives (the library's `matrix_arc`) */
export interface MatrixArc { edge: string; reading: "after" | "before" | "same" }
export interface BandRow {
  kind: "voice" | "relation" | "value_relation" | "record_link";
  source: string; target: string; target_kind: string; status: NoteStatus;
  notes: StudioNote[]; path: JsonPath; column?: string; record?: string | null; by?: string;
  /** MICRO-PT85 · the arc of the Matrix born of the relation; null: none */
  matrix?: MatrixArc | null;
}
export interface Desk {
  counts: Record<NoteStatus, number>;
  arrivals: Arrival[];
  connectors: Connector[];
  excluded: Array<{ column: string; status: NoteStatus; path: JsonPath }>;
  families: string[];
  band: BandRow[];
  targets?: string[];
  verdict?: { ok: boolean; errors: string[]; warnings: string[] };
  /** MICRO-PT94 · the label's composition, as the library reads it */
  label?: { compose: Composition; from_template: boolean; template?: string | null;
            columns: string[]; params: string[]; errors: string[] } | null;
}
export interface ExampleField { name: string; source_path?: string; samples: string[] }
export interface Example { path: string; format: string; table?: string; recordPath?: string;
  /** an XML's candidate records (MICRO-PT53 order), offered while the mapping is a new draft */
  recordPaths?: Array<{ path: string; count: number }>; fields: ExampleField[] }
export interface PreviewGraph {
  nodes: Array<{ id: string; name: string; type: string }>;
  edges: Array<{ source: string; target: string; type: string }>;
  records: string[]; ttl?: string; site?: string | null; error?: string;
}
/** the mapping file on the desk: its path ("" = new, never saved), the JSON as
 *  it is now, and the same JSON as it was read (or last saved) — the two equal
 *  means nothing to save */
export interface StudioFile {
  path: string;
  mapping: Record<string, unknown>;
  saved: string;
  /** A2 · is it the file IN its package, or a copy outside — and the package's */
  home?: { inside: boolean; package: string | null; home: string | null } | null;
}
export type Selection =
  | { kind: "connector"; id: string }
  /** MICRO-PT91 · an arrival of the right column: the read backwards */
  | { kind: "arrival"; key: string }
  | { kind: "band"; index: number }
  | { kind: "field"; key: string }
  | { kind: "file" }
  | null;
export interface ClassHit { cidoc: string; label: string; em_type: string | null; extension: string }

/** MICRO-PT91 · one entry of the catalogue of «Collega a…» (`mapping-catalog.ts`
 *  builds them from the vendored datamodels and registry): what it is, how it
 *  is found, and the mapping format's keys it WRITES — as an arrival of a field
 *  (`column`), as the link of a linked entity (`link`), as a row of the band
 *  (`band`). This module never looks inside those keys' values. */
export interface PickItem {
  key: string;
  kind: "class" | "quale" | "property" | "edge";
  group: string;
  code: string;
  label: string;
  note: string;
  glyph: string | null;
  family: string;
  /** a quiet line beside the code (the CIDOC class an EM type reads as, the
   *  ontology and domain → range of a property) */
  tag?: string;
  /** folded search text: code, labels and notes in EN and IT */
  hay: string;
  column?: Record<string, unknown>;
  link?: Record<string, unknown>;
  band?: Record<string, unknown>;
}
/** MICRO-PT91 · the selector open: for a field (connect), for a connector
 *  (change its arrival), for a row of the band (change its edge / property) */
export type PickerFor =
  | { mode: "connect"; field: string }
  | { mode: "replace"; connector: string }
  | { mode: "band"; index: number };
export interface PickerState { for: PickerFor; query: string; hits: PickItem[]; title: string }

export interface StudioState {
  /** which of the two windows ("a" | "b") */
  win: string;
  file: StudioFile | null;
  desk: Desk | null;
  examples: Example[];
  activeExample: number;
  selection: Selection;
  onlyOpen: boolean;
  search: string;
  /** folded branches of the tree, by key */
  folded: Record<string, boolean>;
  /** «+ classe»: the search, its hits, the arrivals added and not used yet */
  classOpen: boolean;
  classQuery: string;
  classHits: ClassHit[];
  extraArrivals: Arrival[];
  preview: PreviewGraph | null;
  showTriples: boolean;
  busy: string;
  note: string;
  /** the note being written in «Voce selezionata» */
  draft: { text: string; status: NoteStatus; doubt: boolean };
  /** who writes a note here (the session's identity) */
  author?: { name?: string; orcid?: string };
  /** MICRO-PT91 · «Collega a…» open, and the searches of the right column and
   *  of the band */
  picker?: PickerState | null;
  arrivalSearch?: string;
  bandSearch?: string;
  /** MICRO-PT94 · the site's code the label's preview is shown with */
  labelCode?: string;
}

export function emptyStudio(win: string): StudioState {
  return {
    win, file: null, desk: null, examples: [], activeExample: 0, selection: null,
    onlyOpen: false, search: "", folded: {}, classOpen: false, classQuery: "", classHits: [],
    extraArrivals: [], preview: null, showTriples: false, busy: "", note: "",
    draft: { text: "", status: "uncertain", doubt: false },
    picker: null, arrivalSearch: "", bandSearch: "",
  };
}

export interface StudioHandlers {
  open(): void;
  newFromExample(): void;
  save(): void;
  saveToPackage(): void;
  sideBySide(): void;
  setOnlyOpen(on: boolean): void;
  setSearch(text: string): void;
  exportForTable(): void;
  addExample(): void;
  setExample(i: number): void;
  /** a new draft from an XML read again from another record element */
  chooseRecordPath(path: string): void;
  select(sel: Selection): void;
  toggleFold(key: string): void;
  connect(fieldKey: string, arrival: string): void;
  disconnect(connectorId: string): void;
  setStatus(path: JsonPath, status: NoteStatus): void;
  addNote(path: JsonPath): void;
  closeNote(path: JsonPath, index: number): void;
  setDraft(d: Partial<StudioState["draft"]>): void;
  setTransform(path: JsonPath, kind: Transform["kind"], value: string): void;
  exclude(fieldKey: string): void;
  toggleClass(): void;
  searchClass(q: string): void;
  addClass(hit: ClassHit): void;
  preview(): void;
  toggleTriples(): void;
  /** the inline SVG of the EM glyph of a node type or class (the page's glyphs) */
  glyph(type: string | null, px?: number): string;
  /** MICRO-PT91 · «Collega a…»: open the selector, search it, choose, close */
  openPicker(f: PickerFor): void;
  pickQuery(q: string): void;
  pick(item: PickItem): void;
  closePicker(): void;
  /** the catalogue's entry of an arrival (its scope note in the panel) */
  describe(key: string): PickItem | null;
  /** an arrival taken away with a note that says who and when */
  removeArrival(connectorId: string): void;
  setArrivalSearch(q: string): void;
  setBandSearch(q: string): void;
  /** MICRO-PT94 · the label's composition written (name_compose), and the
   *  site's code its preview is shown with */
  setLabel(spec: Composition | null): void;
  setLabelCode(code: string): void;
}

// ── the JSON, edited in place ────────────────────────────────────────────────

const today = (): string => new Date().toISOString().slice(0, 10);
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

/** The entry at a JSON path (or undefined). */
export function entryAt(root: unknown, path: JsonPath): Record<string, unknown> | undefined {
  let cur: unknown = root;
  for (const k of path) {
    if (Array.isArray(cur) && typeof k === "number") cur = cur[k];
    else if (isObj(cur)) cur = cur[String(k)];
    else return undefined;
  }
  return isObj(cur) ? cur : undefined;
}
/** The entry at a path, made when missing (a voice's first note). */
function ensureEntry(root: Record<string, unknown>, path: JsonPath): Record<string, unknown> {
  let cur: Record<string, unknown> | unknown[] = root;
  for (const k of path) {
    const next: unknown = Array.isArray(cur) ? cur[k as number] : (cur as Record<string, unknown>)[String(k)];
    if (isObj(next) || Array.isArray(next)) { cur = next as Record<string, unknown>; continue; }
    const made: Record<string, unknown> = {};
    if (Array.isArray(cur)) cur[k as number] = made; else (cur as Record<string, unknown>)[String(k)] = made;
    cur = made;
  }
  return cur as Record<string, unknown>;
}

export const notesOf = (e: Record<string, unknown> | undefined): StudioNote[] =>
  Array.isArray(e?.notes) ? (e!.notes as StudioNote[]).filter(isObj) as StudioNote[] : [];
/** a note still asks something (the library's `is_open`) */
export const isOpen = (n: StudioNote): boolean => !n.closed && n.status !== "certain";
/** «dubbio aperto»: a note that closes when the entry is decided, not closed yet */
export const isDoubt = (n: StudioNote): boolean => !!n.transient && !n.closed;
/** the state of an entry: its latest open note's, else certain (`status_of`) */
export function statusOf(e: Record<string, unknown> | undefined): NoteStatus {
  const open = notesOf(e).filter(isOpen);
  return open.length ? (open[open.length - 1].status ?? "uncertain") : "certain";
}

/** The counters at the head: the notes NOT CLOSED, by status — computed here to
 *  answer at once, and the same as the library's `note_counts`. */
export function countNotes(mapping: Record<string, unknown>): Record<NoteStatus, number> {
  const out: Record<NoteStatus, number> = { certain: 0, uncertain: 0, to_validate: 0, missing: 0 };
  const walk = (x: unknown, key: string): void => {
    if (Array.isArray(x)) { for (const v of x) walk(v, ""); return; }
    if (!isObj(x)) return;
    for (const [k, v] of Object.entries(x)) {
      if (k === "notes" && Array.isArray(v) && key !== "_skip") {
        for (const n of v) if (isObj(n) && !n.closed && typeof n.status === "string" && n.status in out) out[n.status as NoteStatus]++;
      } else if (!k.startsWith("_")) walk(v, k);
    }
  };
  walk(mapping, "");
  return out;
}

export const dirtyOf = (f: StudioFile | null): boolean => !!f && JSON.stringify(f.mapping) !== f.saved;

/** A note added to the entry at `path` (made when missing). */
export function withNote(mapping: Record<string, unknown>, path: JsonPath, note: StudioNote): Record<string, unknown> {
  const m = clone(mapping);
  const e = ensureEntry(m, path);
  e.notes = [...notesOf(e), note];
  return m;
}
/** The note at `index` closed today: history, no longer an item. */
export function withNoteClosed(mapping: Record<string, unknown>, path: JsonPath, index: number, on = today()): Record<string, unknown> {
  const m = clone(mapping);
  const e = entryAt(m, path);
  const n = notesOf(e)[index];
  if (n) n.closed = on;
  return m;
}
/** The state of an entry set: «certa» closes its open notes; another state adds
 *  a note with it (the text written, or a line that says the state was set). */
export function withStatus(mapping: Record<string, unknown>, path: JsonPath, status: NoteStatus,
                           text: string, author?: { name?: string; orcid?: string }, on = today()): Record<string, unknown> {
  if (status === "certain") {
    const m = clone(mapping);
    const e = entryAt(m, path);
    if (!e) return m;
    for (const n of notesOf(e)) if (isOpen(n)) n.closed = on;
    if (text.trim()) e.notes = [...notesOf(e), { text: text.trim(), status, ...who(author), date: on }];
    return m;
  }
  return withNote(mapping, path, { text: text.trim() || `Status set in the mapper: ${status.replace("_", " ")}.`,
                                   status, ...who(author), date: on, transient: true });
}
function who(a?: { name?: string; orcid?: string }): Partial<StudioNote> {
  return { ...(a?.name ? { author: a.name } : {}), ...(a?.orcid ? { orcid: a.orcid } : {}) };
}

// ── the fields of the left column ───────────────────────────────────────────

export interface FieldRow {
  key: string;               // `${record}::${source_path}`
  record: string | null;
  name: string;              // the field as the source names it (relative path)
  sample: string;
  /** the connectors that start here */
  connectors: Connector[];
  /** excluded by the file, with the state of that entry */
  excluded?: { status: NoteStatus; path: JsonPath };
  inExample: boolean;
}

const fieldKey = (record: string | null, path: string): string => `${record ?? ""}::${path}`;

/** the records of a package: key and record path */
interface RecordRef { key: string; path: string; index: number; label?: string }
function recordsOf(m: Record<string, unknown>): RecordRef[] {
  const out: RecordRef[] = [];
  if (Array.isArray(m.records)) (m.records as unknown[]).forEach((r, index) => {
    if (isObj(r)) out.push({ key: String(r.key ?? index), path: String(r.record_path ?? ""), index,
                             ...(r.label ? { label: String(r.label) } : {}) });
  });
  return out;
}
export const isPackage = (m: Record<string, unknown> | undefined): boolean => !!m && Array.isArray(m.records);

/** Every field of the left column, in order: the example's (its order), then the
 *  file's columns the example lacks, then the excluded ones. A package: per
 *  record, an example field placed in the record whose path holds it. */
export function fieldRows(s: StudioState): FieldRow[] {
  const m = s.file?.mapping ?? {};
  const desk = s.desk;
  const ex = s.examples[s.activeExample];
  const rows = new Map<string, FieldRow>();
  const recs = recordsOf(m);
  const put = (record: string | null, name: string, inExample: boolean, sample = ""): FieldRow => {
    const key = fieldKey(record, name);
    let r = rows.get(key);
    if (!r) { r = { key, record, name, sample, connectors: [], inExample }; rows.set(key, r); }
    if (inExample) { r.inExample = true; if (sample && !r.sample) r.sample = sample; }
    return r;
  };
  const sampleOf = (f: ExampleField): string => (f.samples ?? []).find((v) => String(v ?? "").trim() !== "") ?? "";
  if (ex) {
    for (const f of ex.fields) {
      const rel = f.source_path ?? f.name;
      if (recs.length) {
        const abs = `${ex.recordPath ?? ""}/${rel}`;
        const rec = [...recs].sort((a, b) => b.path.length - a.path.length).find((r) => r.path && (abs === r.path || abs.startsWith(r.path + "/")));
        if (rec) put(rec.key, abs.slice(rec.path.length + 1) || rel, true, sampleOf(f));
        else put(null, abs, true, sampleOf(f));
      } else put(null, f.name, true, sampleOf(f));
    }
  }
  for (const c of desk?.connectors ?? []) put(c.record, c.source_path || c.column, false).connectors.push(c);
  for (const x of desk?.excluded ?? []) {
    const r = put(null, x.column, false);
    r.excluded = { status: x.status, path: x.path };
  }
  return [...rows.values()];
}

/** The state a field shows: the worst of its connectors', its exclusion's, or
 *  «missing» when it goes nowhere (a field of the example the file ignores). */
export function fieldStatus(r: FieldRow): NoteStatus | "excluded" | "none" {
  if (r.connectors.length) {
    const order: NoteStatus[] = ["missing", "to_validate", "uncertain", "certain"];
    return order.find((st) => r.connectors.some((c) => c.status === st)) ?? "certain";
  }
  if (r.excluded) return r.excluded.status === "certain" ? "excluded" : r.excluded.status;
  return r.inExample ? "missing" : "none";
}

/** A10 · the coverage of the example: fields with a connector / all its fields,
 *  and how the connected ones split by state. */
export function coverageOf(s: StudioState): { withConnector: number; total: number; by: Record<string, number> } {
  const rows = fieldRows(s).filter((r) => r.inExample);
  const by: Record<string, number> = { certain: 0, uncertain: 0, to_validate: 0, missing: 0, out: 0 };
  let n = 0;
  for (const r of rows) {
    const st = fieldStatus(r);
    if (r.connectors.length) { n++; by[st as NoteStatus]++; } else by.out++;
  }
  return { withConnector: n, total: rows.length, by };
}

// ── A5 · a connector drawn, a connector taken away ──────────────────────────

/** What a column becomes when it is dragged onto an arrival: the keys the
 *  LIBRARY says for that arrival (`api.mapping_desk`, `arrivals[].column`). */
function columnFor(arrival: Arrival): Record<string, unknown> | null {
  return arrival.column && isObj(arrival.column) ? clone(arrival.column) : null;
}

/** A connector drawn from a field onto an arrival. A field with no entry gets
 *  one (out of `excluded_columns` if it was there, its notes kept); a field of
 *  an XML already connected gets a SECOND entry on the same path (an XML column
 *  is keyed freely, its `source_path` says where); a table column already
 *  connected gets one more arrival in its `also` (grammar 1.8, MICRO-PT85: the
 *  importer applies every arrival). */
export function connect(s: StudioState, key: string, arrivalKey: string, given?: Arrival): { mapping?: Record<string, unknown>; error?: string; id?: string; path?: JsonPath } {
  const f = s.file;
  if (!f) return { error: "ms.noFile" };
  const arrival = given ?? [...(s.desk?.arrivals ?? []), ...s.extraArrivals].find((a) => a.key === arrivalKey);
  if (!arrival) return { error: "ms.noArrival" };
  const col = columnFor(arrival);
  if (!col) return { error: "ms.notByHand" };
  const sep = key.indexOf("::");
  const record = key.slice(0, sep) || null;
  const name = key.slice(sep + 2);
  const m = clone(f.mapping);
  const pkg = isPackage(m);
  let block: Record<string, unknown>;
  let base: JsonPath;
  if (pkg) {
    const rec = recordsOf(m).find((r) => r.key === record);
    if (!rec) return { error: "ms.outsideRecords" };
    const r = (m.records as Record<string, unknown>[])[rec.index];
    block = (isObj(r.column_mappings) ? r.column_mappings : (r.column_mappings = {})) as Record<string, unknown>;
    base = ["records", rec.index, "column_mappings"];
  } else {
    block = (isObj(m.column_mappings) ? m.column_mappings : (m.column_mappings = {})) as Record<string, unknown>;
    base = ["column_mappings"];
  }
  const xml = pkg || String((entryAt(m, ["source_settings"]) ?? {}).format_type ?? "") === "xml";
  const same = Object.entries(block).filter(([k, v]) => isObj(v) && !k.startsWith("_") && ((v.source_path ?? k) === name));
  const connected = same.filter(([, v]) => ["node_type", "cidoc", "property_name", "is_id", "is_description",
    "is_relation", "is_filter", "is_passthrough", "is_key", "constant"].some((k) => k in (v as object)));
  let target: string;
  if (!connected.length && same.length) {
    target = same[0][0];
    Object.assign(block[target] as object, col);
  } else if (!connected.length) {
    target = name;
    const excl = isObj(m.excluded_columns) ? m.excluded_columns as Record<string, unknown> : null;
    const kept = excl && isObj(excl[name]) ? excl[name] as Record<string, unknown> : null;
    if (excl && kept) delete excl[name];
    block[target] = { ...(xml && name.includes("/") ? { source_path: name } : {}), ...col,
                      ...(kept && Array.isArray(kept.notes) ? { notes: kept.notes } : {}) };
  } else if (xml) {
    let n = 2;
    while (`${name}#${n}` in block) n++;
    target = `${name}#${n}`;
    block[target] = { source_path: name, ...col };
  } else {
    // MICRO-PT85 · grammar 1.8: one more arrival of the same column
    const entry = block[connected[0][0]] as Record<string, unknown>;
    const also = Array.isArray(entry.also) ? entry.also as unknown[] : (entry.also = []) as unknown[];
    also.push(col);
    return { mapping: m, id: `${record ? record + "." : ""}${connected[0][0]}+${also.length}→${arrival.key}`,
             path: [...base, connected[0][0], "also", also.length - 1] };
  }
  return { mapping: m, id: `${record ? record + "." : ""}${target}→${arrival.key}`, path: [...base, target] };
}

// ── MICRO-PT91 · «Collega a…», an arrival changed, the band ──────────────────

/** A catalogue entry as an arrival of the right column (pending until the
 *  library reads it back on the desk). */
export function arrivalOfPick(i: PickItem): Arrival {
  return { key: i.key, label: i.code || i.label, family: i.family, glyph: i.glyph, detail: i.label,
           used: 0, pending: true, column: i.column ? clone(i.column) : null };
}

/** the automatic note of a change made in the mapper: who, when, «to validate» */
function changeNote(text: string, author?: { name?: string; orcid?: string }, on = today(), about?: string): StudioNote {
  return { text, status: "to_validate", ...who(author), date: on, transient: true, ...(about ? { about } : {}) };
}

/** A field connected from the selector (or by dragging): the connector is born
 *  «to validate», with a note of who drew it and when. */
export function connectToValidate(s: StudioState, key: string, arrival: Arrival,
                                  author?: { name?: string; orcid?: string }, on = today()): { mapping?: Record<string, unknown>; error?: string; id?: string; path?: JsonPath } {
  const r = connect(s, key, arrival.key, arrival);
  if (!r.mapping || !r.path) return r;
  const name = key.slice(key.indexOf("::") + 2);
  return { ...r, mapping: withNote(r.mapping, r.path,
    changeNote(`Connected in the mapper: ${name} → ${arrival.label}${arrival.detail && arrival.detail !== arrival.label ? ` (${arrival.detail})` : ""}.`, author, on)) };
}

/** The keys that tie a linked entity to its record: they stay when a class is
 *  changed for a class, they go when the arrival is no longer an entity. */
const LINK_KEYS = ["link_cidoc", "link_edge_type", "link_reverse"];

/** The arrival of a connector changed (MICRO-PT91, item 3): the keys the old
 *  arrival wrote leave the entry, the new arrival's come in, and a note says
 *  who changed it, from what, and when («to validate»). */
export function replaceArrival(s: StudioState, c: Connector, to: Arrival,
                               author?: { name?: string; orcid?: string }, on = today()): { mapping?: Record<string, unknown>; error?: string; id?: string } {
  if (!s.file) return { error: "ms.noFile" };
  const old = [...(s.desk?.arrivals ?? []), ...s.extraArrivals].find((a) => a.key === c.arrival);
  const oldCol = old ? columnFor(old) : null;
  const newCol = columnFor(to);
  if (!oldCol || !newCol || c.path[0] === "epoch_mappings") return { error: "ms.notByHand" };
  if (c.arrival === to.key) return { error: "ms.sameArrival" };
  const m = clone(s.file.mapping);
  const e = entryAt(m, c.path);
  if (!e) return { error: "ms.noArrival" };
  // the class is the old arrival's whatever its spelling («E19 …» or the compact)
  for (const [k, v] of Object.entries(oldCol)) if (k === "cidoc" || JSON.stringify(e[k]) === JSON.stringify(v)) delete e[k];
  if (!("is_linked_entity" in newCol)) for (const k of LINK_KEYS) delete e[k];
  Object.assign(e, newCol);
  e.notes = [...notesOf(e), changeNote(`Arrival changed in the mapper: ${old?.label ?? c.arrival} → ${to.label}${to.detail && to.detail !== to.label ? ` (${to.detail})` : ""}.`, author, on)];
  return { mapping: m, id: c.id.replace(/→[^→]*$/, `→${to.key}`) };
}

/** An arrival taken away from the panel (MICRO-PT91, item 3): a note says who
 *  and when, then the connector goes as `disconnect` takes it (the note
 *  travels with the column's notes — to `excluded_columns` when it was the
 *  column's only arrival). */
export function removeWithNote(s: StudioState, c: Connector, author?: { name?: string; orcid?: string }, on = today()): Record<string, unknown> | null {
  if (!s.file || c.path[0] === "epoch_mappings") return null;
  const a = [...(s.desk?.arrivals ?? []), ...s.extraArrivals].find((x) => x.key === c.arrival);
  const noted = withNote(s.file.mapping, c.path, changeNote(`Arrival removed in the mapper: ${c.source_path} → ${a?.label ?? c.arrival}.`, author, on));
  return disconnect({ ...s, file: { ...s.file, mapping: noted } }, c);
}

/** A property of the catalogue chosen for a field: the LINK of its linked
 *  entity (the grammar's `link_cidoc`), on the connector of a class. */
export function withLinkProperty(s: StudioState, c: Connector, item: PickItem,
                                 author?: { name?: string; orcid?: string }, on = today()): { mapping?: Record<string, unknown>; error?: string } {
  if (!s.file || !item.link) return { error: "ms.noFile" };
  const old = [...(s.desk?.arrivals ?? []), ...s.extraArrivals].find((a) => a.key === c.arrival);
  if (!old?.column || !("is_linked_entity" in old.column)) return { error: "ms.propNeedsClass" };
  const m = clone(s.file.mapping);
  const e = entryAt(m, c.path);
  if (!e) return { error: "ms.noArrival" };
  for (const k of LINK_KEYS) if (k !== "link_reverse") delete e[k];
  Object.assign(e, clone(item.link));
  const about = Object.keys(item.link)[0];
  e.notes = [...notesOf(e), changeNote(`Link set in the mapper: ${old.label} linked by ${item.code} ${item.label}.`, author, on, about)];
  return { mapping: m };
}

/** A row of the band «Relazioni» given another arrival (MICRO-PT91, item 4).
 *  A relation, a relation of values, a link between records: its edge or its
 *  property is replaced (`edge_type` | `cidoc`), with a note. A VOICE of a
 *  subsystem (pyArchInit's «Copre»): the subsystem decides its edge and the
 *  contract refuses another (grammar 1.7, `check_voices`), so the choice is
 *  written as a PROPOSAL — a note «to validate» on the voice — and the edge
 *  stays. How the band reads `is_after` is not touched (E.D. is deciding it). */
export function bandChange(s: StudioState, index: number, item: PickItem,
                           author?: { name?: string; orcid?: string }, on = today()): { mapping?: Record<string, unknown>; error?: string; proposal?: boolean } {
  const b = s.desk?.band[index];
  if (!s.file || !b || !item.band) return { error: "ms.noArrival" };
  const what = `${item.code}${item.label && item.label !== item.code ? ` (${item.label})` : ""}`;
  if (b.kind === "voice") {
    return { proposal: true, mapping: withNote(s.file.mapping, b.path, changeNote(
      `Proposed in the mapper: «${b.source}» → ${what} instead of ${b.target}. The relation subsystem decides the edge; this is a proposal to validate.`,
      author, on, Object.keys(item.band)[0])) };
  }
  const m = clone(s.file.mapping);
  const e = entryAt(m, b.path);
  if (!e) return { error: "ms.noArrival" };
  for (const k of ["edge_type", "cidoc"]) delete e[k];
  Object.assign(e, clone(item.band));
  e.notes = [...notesOf(e), changeNote(`Arrival changed in the mapper: ${b.target} → ${what}.`, author, on)];
  return { mapping: m };
}

/** A connector taken away: its column leaves `column_mappings` and, when it had
 *  notes, goes to `excluded_columns` with them (the discussion stays). */
export function disconnect(s: StudioState, c: Connector): Record<string, unknown> | null {
  if (!s.file || c.path.length < 2) return null;
  const m = clone(s.file.mapping);
  if (c.path[0] === "epoch_mappings") return null;   // an epoch's period: edited in the file
  if (c.path[c.path.length - 2] === "also") {
    // MICRO-PT85 · one arrival of `also` taken away: its notes stay on the column
    const column = entryAt(m, c.path.slice(0, -2));
    const list = column && Array.isArray(column.also) ? column.also as unknown[] : null;
    const i = Number(c.path[c.path.length - 1]);
    if (!column || !list || !isObj(list[i])) return null;
    const entry = list[i] as Record<string, unknown>;
    list.splice(i, 1);
    {
      if (!list.length) delete column.also;
      const kept = notesOf(entry);
      if (kept.length) column.notes = [...notesOf(column), ...kept];
    }
    return m;
  }
  const parent = entryAt(m, c.path.slice(0, -1));
  const key = String(c.path[c.path.length - 1]);
  if (!parent || !(key in parent)) return null;
  const entry = parent[key] as Record<string, unknown>;
  const also = Array.isArray(entry.also) ? (entry.also as Record<string, unknown>[]).filter(isObj) : [];
  if (also.length) {
    // the column's first arrival taken away: the next one of `also` takes its
    // place (the column stays mapped), the notes of both kept
    const [next, ...rest] = also;
    const keep: Record<string, unknown> = {};
    for (const k of ["source_path", "is_id", "is_key", "is_filter", "filter_required", "is_passthrough"]) if (k in entry) keep[k] = entry[k];
    const notes = [...notesOf(entry), ...notesOf(next)];
    const { notes: _n, ...nextRest } = next;
    parent[key] = { ...keep, ...nextRest, ...(rest.length ? { also: rest } : {}), ...(notes.length ? { notes } : {}) };
    return m;
  }
  delete parent[key];
  const notes = notesOf(entry);
  if (notes.length && !isPackage(m)) {
    const excl = (isObj(m.excluded_columns) ? m.excluded_columns : (m.excluded_columns = {})) as Record<string, unknown>;
    excl[c.column] = { notes };
  }
  return m;
}

/** MICRO-PT85 (E.D., decision 8) · «Salva nel pacchetto» from a copy never
 *  takes away what the package has. The copy wins on every entry both have;
 *  what only the package has comes back: an entry of `column_mappings` (of the
 *  file or of a record matched by its key), a record, an excluded column, a
 *  note (by its text, author and date), an item of a list (relations, links…)
 *  the copy does not carry. `kept` names what came back — empty: the copy
 *  already had all of it, write it as it is. Pure. */
export function mergeKeepingPackage(pkg: Record<string, unknown>, copy: Record<string, unknown>): { mapping: Record<string, unknown>; kept: string[] } {
  const m = clone(copy);
  const kept: string[] = [];
  const noteKey = (n: unknown) => JSON.stringify(isObj(n) ? { t: n.text, a: n.author, d: n.date } : n);
  const strip = (v: unknown) => JSON.stringify(isObj(v) ? { ...v, notes: undefined } : v);
  const mergeNotes = (from: Record<string, unknown>, to: Record<string, unknown>, where: string) => {
    const have = new Set(notesOf(to).map(noteKey));
    const extra = notesOf(from).filter((n) => !have.has(noteKey(n)));
    if (extra.length) { to.notes = [...notesOf(to), ...extra]; kept.push(`${where} · ${extra.length} note`); }
    for (const sub of ["also"] as const) {
      const a = Array.isArray(from[sub]) ? from[sub] as unknown[] : [];
      const b = Array.isArray(to[sub]) ? to[sub] as unknown[] : [];
      const bk = new Set(b.map(strip));
      const miss = a.filter((x) => !bk.has(strip(x)));
      if (miss.length) { to[sub] = [...b, ...miss.map((x) => clone(x))]; kept.push(`${where}.${sub} · ${miss.length}`); }
    }
    if (isObj(from.voices)) {
      const tv = (isObj(to.voices) ? to.voices : (to.voices = {})) as Record<string, unknown>;
      for (const [v, e] of Object.entries(from.voices as Record<string, unknown>)) {
        if (!isObj(e)) continue;
        if (!isObj(tv[v])) { tv[v] = clone(e); kept.push(`${where}.voices.${v}`); }
        else mergeNotes(e as Record<string, unknown>, tv[v] as Record<string, unknown>, `${where}.voices.${v}`);
      }
    }
  };
  const mergeBlock = (from: unknown, to: Record<string, unknown>, key: string, where: string) => {
    if (!isObj(from)) return;
    const tb = (isObj(to[key]) ? to[key] : (to[key] = {})) as Record<string, unknown>;
    for (const [name, e] of Object.entries(from as Record<string, unknown>)) {
      if (!isObj(e)) { if (!(name in tb)) tb[name] = clone(e); continue; }
      if (!isObj(tb[name])) { tb[name] = clone(e); kept.push(`${where}${key}.${name}`); }
      else mergeNotes(e as Record<string, unknown>, tb[name] as Record<string, unknown>, `${where}${key}.${name}`);
    }
  };
  const mergeLists = (from: Record<string, unknown>, to: Record<string, unknown>, where: string) => {
    for (const key of ["relations", "value_relations", "record_links", "epoch_mappings"]) {
      const a = Array.isArray(from[key]) ? from[key] as unknown[] : [];
      if (!a.length) continue;
      const b = Array.isArray(to[key]) ? to[key] as unknown[] : (to[key] = []) as unknown[];
      for (const item of a) {
        const twin = b.find((x) => strip(x) === strip(item));
        if (!twin) { b.push(clone(item)); kept.push(`${where}${key}[+]`); }
        else if (isObj(twin) && isObj(item)) mergeNotes(item, twin, `${where}${key}[${b.indexOf(twin)}]`);
      }
    }
  };
  mergeNotes(pkg, m, "file");
  mergeBlock(pkg.column_mappings, m, "column_mappings", "");
  mergeBlock(pkg.excluded_columns, m, "excluded_columns", "");
  mergeLists(pkg, m, "");
  if (Array.isArray(pkg.records)) {
    const recs = (Array.isArray(m.records) ? m.records : (m.records = [])) as Record<string, unknown>[];
    for (const r of pkg.records as unknown[]) {
      if (!isObj(r)) continue;
      const twin = recs.find((x) => isObj(x) && x.key === r.key);
      if (!twin) { recs.push(clone(r)); kept.push(`records['${String(r.key)}']`); continue; }
      const where = `records['${String(r.key)}'].`;
      mergeNotes(r, twin, where.slice(0, -1));
      mergeBlock(r.column_mappings, twin, "column_mappings", where);
      mergeLists(r, twin, where);
    }
  }
  if (!Object.keys((m.excluded_columns as object) ?? {}).length && !("excluded_columns" in copy)) delete m.excluded_columns;
  for (const key of ["relations", "value_relations", "record_links", "epoch_mappings"])
    if (Array.isArray(m[key]) && !(m[key] as unknown[]).length && !(key in copy)) delete m[key];
  return { mapping: m, kept };
}

/** A field said not to travel: an entry in `excluded_columns`. */
export function exclude(s: StudioState, key: string): Record<string, unknown> | null {
  if (!s.file) return null;
  const name = key.slice(key.indexOf("::") + 2);
  const m = clone(s.file.mapping);
  const excl = (isObj(m.excluded_columns) ? m.excluded_columns : (m.excluded_columns = {})) as Record<string, unknown>;
  if (!isObj(excl[name])) excl[name] = { notes: [] };
  return m;
}

/** A7 · a transformation set ("" takes it away): the vocabulary of `value_terms`,
 *  `unit`, the act's `act_date_column`, the `separator` of a list in one value. */
export function withTransform(mapping: Record<string, unknown>, path: JsonPath, kind: Transform["kind"], value: string): Record<string, unknown> {
  const m = clone(mapping);
  const e = entryAt(m, path);
  if (!e) return m;
  const v = value.trim();
  if (kind === "vocabulary") {
    const vt = isObj(e.value_terms) ? e.value_terms as Record<string, unknown> : null;
    if (!v) { if (vt && !Object.keys((vt.terms as object) ?? {}).length) delete e.value_terms; else if (vt) delete vt.vocabulary; }
    else e.value_terms = { ...(vt ?? { terms: {} }), vocabulary: v };
  } else {
    const key = kind === "unit" ? "unit" : kind === "date" ? "act_date_column" : "separator";
    if (v) e[key] = v; else delete e[key];
  }
  return m;
}

// ── A11 · the page for the table (English, printable) ───────────────────────

const esc = (x: unknown): string => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const STATUS_EN: Record<NoteStatus, string> = { certain: "certain", uncertain: "uncertain", to_validate: "to validate", missing: "missing" };

/** The page E.D. gives to the partners: the entries uncertain, to validate and
 *  missing, with their notes — in English, printable, one file. */
export function forTablePage(s: StudioState, now = new Date()): string {
  const m = s.file?.mapping ?? {};
  const counts = countNotes(m);
  const rows: string[] = [];
  const line = (where: string, what: string, entry: Record<string, unknown> | undefined) => {
    const st = statusOf(entry);
    if (st === "certain") return;
    const notes = notesOf(entry).filter((n) => !n.closed).map((n) =>
      `<li><span class="st ${n.status}">${esc(STATUS_EN[n.status] ?? n.status)}</span>${isDoubt(n) ? ' <span class="doubt">open question</span>' : ""} ${esc(n.text)}` +
      `<div class="by">${esc([n.author, n.date].filter(Boolean).join(" · "))}</div></li>`).join("");
    rows.push(`<tr class="${st}"><td><code>${esc(where)}</code></td><td>${esc(what)}</td>` +
      `<td><span class="st ${st}">${esc(STATUS_EN[st])}</span></td><td><ul>${notes}</ul></td></tr>`);
  };
  for (const c of s.desk?.connectors ?? []) {
    const a = s.desk?.arrivals.find((x) => x.key === c.arrival);
    line(c.record ? `${c.record} · ${c.source_path}` : c.source_path, `→ ${a?.label ?? c.arrival}${a?.detail ? ` (${a.detail})` : ""}`, entryAt(m, c.path));
  }
  for (const x of s.desk?.excluded ?? []) line(x.column, "does not travel (excluded)", entryAt(m, x.path));
  for (const b of s.desk?.band ?? []) line(b.source, `→ ${b.target}`, entryAt(m, b.path));
  line("(the file)", "the mapping as a whole", m);
  const seen = new Set<string>();
  const uniq = rows.filter((r) => (seen.has(r) ? false : (seen.add(r), true)));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(m.name)} — open items</title><style>
body{font:13px/1.45 system-ui,sans-serif;margin:24px;color:#222}h1{font-size:18px;margin:0 0 4px}
.meta{color:#555;margin-bottom:12px}table{border-collapse:collapse;width:100%}td,th{border-top:1px solid #ccc;padding:6px;vertical-align:top;text-align:left}
th{font-size:11px;text-transform:uppercase;color:#666}ul{margin:0;padding-left:16px}.by{color:#777;font-size:11px}
.st{display:inline-block;border:1px solid;border-radius:9px;padding:0 6px;font-size:11px}.uncertain{color:#04486b}.to_validate{color:#8a5a00}.missing{color:#a32a25}.certain{color:#2e6b32}
.doubt{font-size:11px;border:1px dashed #8a5a00;border-radius:9px;padding:0 5px;color:#8a5a00}tr{page-break-inside:avoid}
@media print{body{margin:10mm}}</style></head><body>
<h1>${esc(m.name)} — open items for the table</h1>
<div class="meta">File <code>${esc(s.file?.path || "(not saved)")}</code> · version ${esc(m.version)} · ${esc(now.toISOString().slice(0, 10))}<br>
Notes not closed: ${counts.certain} certain · ${counts.uncertain} uncertain · ${counts.to_validate} to validate · ${counts.missing} missing.
Below, every entry whose state is not certain, with its notes.</div>
<table><thead><tr><th>Source</th><th>Destination</th><th>State</th><th>Notes</th></tr></thead><tbody>${uniq.join("")}</tbody></table>
</body></html>`;
}

// ── the rendering ────────────────────────────────────────────────────────────

type Doc = Document;
function el<K extends keyof HTMLElementTagNameMap>(d: Doc, tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = d.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function btn(d: Doc, label: string, act: string, fn: () => void, title?: string, primary = false): HTMLButtonElement {
  const b = el(d, "button", primary ? "ms-btn primary" : "ms-btn", label);
  b.type = "button";
  b.dataset.ms = act;
  if (title) b.title = title;
  b.addEventListener("click", (e) => { e.stopPropagation(); fn(); });
  return b;
}
const statusLabel = (st: string): string => t(`ms.st.${st}`);

/** Where the lines of a rendered studio are kept (drawn after layout). */
const LINES = new WeakMap<HTMLElement, { s: StudioState; h: StudioHandlers }>();
/** the scroll of each studio's body, kept across rebuilds */
const SCROLL = new Map<string, number>();

/** The whole window's content for `s`, built in `d`. */
export function renderStudio(d: Doc, s: StudioState, h: StudioHandlers): HTMLElement {
  const root = el(d, "div", "ms-root");
  root.dataset.msWin = s.win;
  root.append(headBar(d, s, h), countersBar(d, s, h));
  if (s.note) { const n = el(d, "div", "ms-note", s.note); n.dataset.ms = "note"; root.appendChild(n); }
  if (!s.file) {
    const empty = el(d, "div", "ms-empty");
    empty.append(el(d, "p", "", t("ms.empty")),
      btn(d, t("ms.open"), "open-empty", () => h.open()),
      btn(d, t("ms.newFromExample"), "new-empty", () => h.newFromExample()));
    root.appendChild(empty);
    return root;
  }
  const main = el(d, "div", "ms-main");
  const board = el(d, "div", "ms-board");
  board.dataset.msScroll = "board";
  const cols = el(d, "div", "ms-cols");
  cols.append(leftColumn(d, s, h), midColumn(d), rightColumn(d, s, h));
  board.append(cols, bandBox(d, s, h));
  main.append(board, selectedPanel(d, s, h));
  root.append(main, previewBox(d, s, h));
  if (s.picker) root.appendChild(pickerBox(d, s, h));
  LINES.set(root, { s, h });
  board.addEventListener("scroll", () => SCROLL.set(s.win, board.scrollTop), { passive: true });
  const view = d.defaultView;
  const paint = () => { if (root.isConnected) { board.scrollTop = SCROLL.get(s.win) ?? 0; drawLines(root); } };
  view?.requestAnimationFrame(paint);
  const RO = (view as (Window & typeof globalThis) | null)?.ResizeObserver;
  if (RO) { const ro = new RO(() => { if (!root.isConnected) ro.disconnect(); else drawLines(root); }); ro.observe(cols); }
  return root;
}

function headBar(d: Doc, s: StudioState, h: StudioHandlers): HTMLElement {
  const bar = el(d, "div", "ms-head");
  const dirty = dirtyOf(s.file);
  const save = btn(d, t("ms.save"), "save", () => h.save(), t("ms.saveTip"), true);
  save.disabled = !dirty || !!s.busy;
  bar.append(btn(d, t("ms.open"), "open", () => h.open(), t("ms.openTip")),
             btn(d, t("ms.newFromExample"), "new", () => h.newFromExample(), t("ms.newTip")), save);
  if (s.file) {
    const m = s.file.mapping;
    // the span is rtl so a long path loses its head, not its name; the marks
    // keep the slashes where they are
    const where = el(d, "span", "ms-path", s.file.path ? `\u200E${s.file.path}\u200E` : t("ms.unsaved"));
    where.dataset.ms = "path";
    where.title = s.file.path;
    const ver = el(d, "span", "ms-ver", `v${String(m.version ?? "?")}`);
    ver.dataset.ms = "version";
    bar.append(where, ver);
    if (dirty) { const dot = el(d, "span", "ms-dirty", "●"); dot.title = t("ms.dirty"); bar.appendChild(dot); }
    const home = s.file.home;
    if (home && !home.inside && home.home && s.file.path) {   // a file of no package is the person's own, not a copy
      const w = el(d, "span", "ms-outside", t("ms.outside"));
      w.dataset.ms = "outside";
      w.title = home.home ? t("ms.outsideTip", { home: home.home }) : t("ms.outsideNoHome");
      bar.appendChild(w);
      if (home.home) {
        const b = btn(d, t("ms.saveToPackage"), "save-to-package", () => h.saveToPackage(), t("ms.saveToPackageTip", { home: home.home }));
        b.disabled = !!s.busy;
        bar.appendChild(b);
      }
    }
  }
  const sp = el(d, "span", "ms-spacer");
  bar.append(sp, btn(d, t("ms.sideBySide"), "side-by-side", () => h.sideBySide(), t("ms.sideBySideTip")));
  return bar;
}

function countersBar(d: Doc, s: StudioState, h: StudioHandlers): HTMLElement {
  const bar = el(d, "div", "ms-counters");
  const counts = s.file ? countNotes(s.file.mapping) : null;
  if (counts) {
    for (const st of STATUSES) {
      const c = el(d, "span", `ms-count st-${st}`, `${counts[st]} ${statusLabel(st)}`);
      c.dataset.msCount = st;
      bar.appendChild(c);
    }
  }
  const only = btn(d, t("ms.onlyOpen"), "only-open", () => h.setOnlyOpen(!s.onlyOpen), t("ms.onlyOpenTip"));
  only.setAttribute("aria-pressed", String(s.onlyOpen));
  const search = el(d, "input", "ms-search");
  search.type = "search";
  search.placeholder = t("ms.search");
  search.value = s.search;
  search.dataset.ms = "search";
  search.addEventListener("change", () => h.setSearch(search.value));
  search.addEventListener("keydown", (e) => { if (e.key === "Enter") h.setSearch(search.value); });
  const exp = btn(d, t("ms.exportTable"), "export-table", () => h.exportForTable(), t("ms.exportTableTip"));
  exp.disabled = !s.file;
  bar.append(el(d, "span", "ms-spacer"), only, search, exp);
  const v = s.desk?.verdict;
  const errs = [...(v?.errors ?? []), ...(s.desk?.targets ?? [])];
  if (errs.length) {
    const e = el(d, "span", "ms-errors", t("ms.errors", { n: String(errs.length) }));
    e.title = errs.join("\n");
    e.dataset.ms = "errors";
    bar.appendChild(e);
  }
  return bar;
}

const matches = (s: StudioState, ...texts: string[]): boolean => {
  const q = s.search.trim().toLowerCase();
  return !q || texts.some((x) => x.toLowerCase().includes(q));
};
const openStatus = (st: string): boolean => st !== "certain" && st !== "excluded" && st !== "none";

function leftColumn(d: Doc, s: StudioState, h: StudioHandlers): HTMLElement {
  const col = el(d, "div", "ms-left");
  const head = el(d, "div", "ms-col-h");
  head.appendChild(el(d, "b", "", t("ms.source")));
  const tabs = el(d, "div", "ms-examples");
  s.examples.forEach((ex, i) => {
    const b = btn(d, ex.path.split(/[\\/]/).pop() + (ex.table ? ` · ${ex.table}` : ""), "example", () => h.setExample(i), ex.path);
    b.dataset.msExample = String(i);
    b.setAttribute("aria-pressed", String(i === s.activeExample));
    tabs.appendChild(b);
  });
  tabs.appendChild(btn(d, t("ms.addExample"), "add-example", () => h.addExample(), t("ms.addExampleTip")));
  head.appendChild(tabs);
  // a NEW draft from an XML: which element is one record is a person's choice
  const exNow = s.examples[s.activeExample];
  if (s.file && !s.file.path && exNow?.format === "xml" && (exNow.recordPaths?.length ?? 0) > 1) {
    const lab = el(d, "label", "ms-recpath", t("ms.recordPath"));
    const sel = el(d, "select") as HTMLSelectElement;
    sel.dataset.ms = "record-path";
    for (const rp of exNow.recordPaths!) {
      const o = el(d, "option", "", `${rp.path} (${rp.count})`) as HTMLOptionElement;
      o.value = rp.path;
      o.selected = rp.path === exNow.recordPath;
      sel.appendChild(o);
    }
    sel.addEventListener("change", () => h.chooseRecordPath(sel.value));
    lab.appendChild(sel);
    head.appendChild(lab);
  }
  col.appendChild(head);
  const rows = fieldRows(s).filter((r) => (!s.onlyOpen || openStatus(fieldStatus(r))) && matches(s, r.name, r.sample));
  const pkg = isPackage(s.file?.mapping) || (s.examples[s.activeExample]?.format === "xml");
  if (!pkg) { for (const r of rows) col.appendChild(fieldEl(d, s, h, r, r.name, 0)); }
  else {
    // A4 · the tree: record ▸ branches ▸ fields, a branch folds
    const byRecord = new Map<string, FieldRow[]>();
    for (const r of rows) {
      const k = r.record ?? "";
      if (!byRecord.has(k)) byRecord.set(k, []);
      byRecord.get(k)!.push(r);
    }
    const recs = recordsOf(s.file?.mapping ?? {});
    const order = [...recs.map((r) => r.key), ...[...byRecord.keys()].filter((k) => !recs.some((r) => r.key === k))];
    for (const rk of order) {
      const list = byRecord.get(rk);
      if (!list?.length) continue;
      const rec = recs.find((r) => r.key === rk);
      const fk = `rec:${rk}`;
      const folded = !!s.folded[fk];
      const rh = el(d, "div", "ms-branch ms-record");
      rh.dataset.msBranch = fk;
      rh.append(btn(d, folded ? "▸" : "▾", "fold", () => h.toggleFold(fk)),
                el(d, "b", "", rk ? (rec?.label ? `${rk} · ${rec.label}` : rk) : t("ms.outsideRecords")));
      if (rec?.path) rh.title = rec.path;
      col.appendChild(rh);
      if (!folded) appendTree(d, s, h, col, list, rk, 1);
    }
  }
  return col;
}

/** the fields of one record as a tree of their path segments */
function appendTree(d: Doc, s: StudioState, h: StudioHandlers, col: HTMLElement, list: FieldRow[], rk: string, depth: number): void {
  interface Node { name: string; rows: FieldRow[]; kids: Map<string, Node> }
  const top: Node = { name: "", rows: [], kids: new Map() };
  for (const r of list) {
    const parts = r.name.replace(/^#/, "").split("/");
    let n = top;
    for (const p of parts.slice(0, -1)) {
      if (!n.kids.has(p)) n.kids.set(p, { name: p, rows: [], kids: new Map() });
      n = n.kids.get(p)!;
    }
    n.rows.push(r);
  }
  const hasLine = (n: Node): boolean => n.rows.some((r) => r.connectors.length || r.excluded) || [...n.kids.values()].some(hasLine);
  const walk = (n: Node, prefix: string, dep: number): void => {
    for (const [name, kid] of n.kids) {
      const key = `br:${rk}:${prefix}${name}`;
      // a branch with nothing of the file in it starts folded
      const folded = s.folded[key] ?? !hasLine(kid);
      const b = el(d, "div", "ms-branch");
      b.style.paddingLeft = `${dep * 12}px`;
      b.dataset.msBranch = key;
      b.append(btn(d, folded ? "▸" : "▾", "fold", () => h.toggleFold(key)), el(d, "span", "", name));
      col.appendChild(b);
      if (!folded) walk(kid, `${prefix}${name}/`, dep + 1);
    }
    for (const r of n.rows) col.appendChild(fieldEl(d, s, h, r, r.name.split("/").pop() ?? r.name, dep));   // paths:url — a field's path in the record
  };
  walk(top, "", depth);
}

function fieldEl(d: Doc, s: StudioState, h: StudioHandlers, r: FieldRow, label: string, depth: number): HTMLElement {
  const st = fieldStatus(r);
  const row = el(d, "div", `ms-field st-${st}`);
  row.dataset.msField = r.key;
  if (depth) row.style.paddingLeft = `${depth * 12}px`;
  if (s.selection?.kind === "field" && s.selection.key === r.key) row.classList.add("selected");
  if (r.connectors.some((c) => s.selection?.kind === "connector" && s.selection.id === c.id)) row.classList.add("selected");
  // MICRO-PT91 · an arrival selected: the fields that reach it (read backwards)
  if (s.selection?.kind === "arrival" && r.connectors.some((c) => c.arrival === (s.selection as { key: string }).key)) row.classList.add("selected", "from-arrival");
  const name = el(d, "span", "ms-fname", label);
  name.title = r.name;
  const sample = el(d, "span", "ms-sample", r.sample);
  row.append(name, sample);
  if (st === "missing" || (r.excluded && st !== "excluded")) {
    const dot = el(d, "span", `ms-dot st-${st}`, "●");
    dot.title = `${r.excluded ? t("ms.excludedAs", { st: statusLabel(r.excluded.status) }) : t("ms.goesNowhere")} — ${t("ms.dragTip")}`;
    // MICRO-PT91 · the red dot is a handle too: dragged onto an arrival
    dot.dataset.msDot = r.key;
    dot.addEventListener("pointerdown", (e) => startDrag(e, row, r.key, h));
    row.appendChild(dot);
  } else if (st === "excluded") row.appendChild(el(d, "span", "ms-excl", t("ms.excluded")));
  // MICRO-PT91 · «Collega a…»: the selector with its search, on every field (a
  // connected one gets one more arrival)
  const link = btn(d, r.connectors.length ? "+" : t("ms.linkTo"), "link-to", () => h.openPicker({ mode: "connect", field: r.key }),
                   r.connectors.length ? t("ms.linkMoreTip") : t("ms.linkToTip"));
  link.classList.add("ms-linkto");
  link.dataset.msLink = r.key;
  row.appendChild(link);
  // A5 · the handle a connector is drawn from
  const grip = el(d, "span", "ms-grip", "●");
  grip.title = t("ms.dragTip");
  grip.dataset.msGrip = r.key;
  grip.addEventListener("pointerdown", (e) => startDrag(e, row, r.key, h));
  row.appendChild(grip);
  row.addEventListener("click", () => {
    const c = r.connectors[0];
    h.select(c ? { kind: "connector", id: c.id } : { kind: "field", key: r.key });
  });
  return row;
}

function midColumn(d: Doc): HTMLElement {
  const mid = el(d, "div", "ms-mid");
  const svg = d.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "ms-lines");
  mid.appendChild(svg);
  return mid;
}

function rightColumn(d: Doc, s: StudioState, h: StudioHandlers): HTMLElement {
  const col = el(d, "div", "ms-right");
  const head = el(d, "div", "ms-col-h");
  head.appendChild(el(d, "b", "", t("ms.arrivals")));
  head.appendChild(btn(d, t("ms.addClass"), "add-class", () => h.toggleClass(), t("ms.addClassTip")));
  head.appendChild(searchInput(d, "arrival-search", s.arrivalSearch ?? "", t("ms.arrivalSearch"), (v) => h.setArrivalSearch(v)));
  col.appendChild(head);
  if (s.classOpen) {
    const box = el(d, "div", "ms-classbox");
    const q = el(d, "input", "ms-classq");
    q.type = "search";
    q.placeholder = t("ms.classSearch");
    q.value = s.classQuery;
    q.dataset.ms = "class-query";
    q.addEventListener("input", () => h.searchClass(q.value));
    box.appendChild(q);
    for (const hit of s.classHits.slice(0, 12)) {
      const b = btn(d, `${hit.label}`, "class-hit", () => h.addClass(hit), `${hit.cidoc} · ${hit.extension}${hit.em_type ? ` · ${hit.em_type}` : ""}`);
      b.dataset.msHit = hit.cidoc;
      b.insertAdjacentHTML("afterbegin", `<span class="ms-glyph">${h.glyph(hit.em_type ?? hit.cidoc, 14)}</span>`);
      box.appendChild(b);
    }
    col.appendChild(box);
  }
  const arrivals = [...(s.desk?.arrivals ?? []), ...s.extraArrivals.filter((x) => !(s.desk?.arrivals ?? []).some((a) => a.key === x.key))];
  const families = s.desk?.families ?? [];
  const famOrder = (f: string) => { const i = families.indexOf(f); return i < 0 ? 99 : i; };
  const byFam = new Map<string, Arrival[]>();
  for (const a of arrivals) {
    if (!byFam.has(a.family)) byFam.set(a.family, []);
    byFam.get(a.family)!.push(a);
  }
  const conns = s.desk?.connectors ?? [];
  for (const fam of [...byFam.keys()].sort((a, b) => famOrder(a) - famOrder(b))) {
    const list = byFam.get(fam)!.filter((a) => matches(s, a.label, a.detail) &&
      own(s.arrivalSearch, a.key, a.label, a.detail, h.describe(a.key)?.hay ?? "") &&
      (!s.onlyOpen || a.pending || conns.some((c) => c.arrival === a.key && c.status !== "certain")));
    if (!list.length) continue;
    const fh = el(d, "div", "ms-family", t(`ms.fam.${fam}`));
    fh.dataset.msFamily = fam;
    col.appendChild(fh);
    for (const a of list) {
      const row = el(d, "div", "ms-arrival" + (a.pending ? " pending" : ""));
      row.dataset.msArrival = a.key;
      const g = el(d, "span", "ms-glyph");
      g.innerHTML = h.glyph(a.glyph ?? (a.key.startsWith("class:") ? a.label : null), 16);
      row.append(g, el(d, "b", "", a.label), el(d, "span", "ms-detail", a.detail));
      if (s.selection?.kind === "connector" && conns.some((c) => c.id === (s.selection as { id: string }).id && c.arrival === a.key)) row.classList.add("selected");
      // MICRO-PT91 · a click selects the arrival: its connectors and their fields light up
      if (s.selection?.kind === "arrival" && s.selection.key === a.key) row.classList.add("selected");
      const note = h.describe(a.key)?.note;
      if (note) row.title = note;
      row.addEventListener("click", () => h.select({ kind: "arrival", key: a.key }));
      col.appendChild(row);
    }
  }
  return col;
}

// ── A5 · the lines ───────────────────────────────────────────────────────────

const SVGNS = "http://www.w3.org/2000/svg";
const ICON: Record<Transform["kind"], string> = { vocabulary: "V", unit: "u", date: "d", division: "÷" };

/** Draw the connectors of a rendered studio (after layout, and when it resizes). */
export function drawLines(root: HTMLElement): void {
  const st = LINES.get(root);
  const cols = root.querySelector<HTMLElement>(".ms-cols");
  const svg = root.querySelector<SVGSVGElement>(".ms-lines");
  if (!st || !cols || !svg) return;
  const { s, h } = st;
  const box = cols.getBoundingClientRect();
  const mid = root.querySelector<HTMLElement>(".ms-mid")!.getBoundingClientRect();
  svg.setAttribute("width", String(Math.max(1, mid.width)));
  svg.setAttribute("height", String(Math.max(1, box.height)));
  svg.replaceChildren();
  const rowOf = (sel: string): DOMRect | null => {
    const e = root.querySelector<HTMLElement>(sel);
    return e && e.offsetParent ? e.getBoundingClientRect() : null;
  };
  for (const c of s.desk?.connectors ?? []) {
    const fk = `${c.record ?? ""}::${c.source_path || c.column}`;
    const a = rowOf(`[data-ms-field="${cssEsc(fk)}"]`);
    const b = rowOf(`[data-ms-arrival="${cssEsc(c.arrival)}"]`);
    if (!a || !b) continue;
    const y1 = a.top + a.height / 2 - box.top, y2 = b.top + b.height / 2 - box.top;
    const w = mid.width;
    const dpath = `M0 ${y1} C ${w * 0.5} ${y1}, ${w * 0.5} ${y2}, ${w} ${y2}`;
    const sel = (s.selection?.kind === "connector" && s.selection.id === c.id) ||
                (s.selection?.kind === "arrival" && s.selection.key === c.arrival);
    const hit = root.ownerDocument.createElementNS(SVGNS, "path");
    hit.setAttribute("d", dpath);
    hit.setAttribute("class", "ms-hit");
    hit.addEventListener("click", () => h.select({ kind: "connector", id: c.id }));
    const p = root.ownerDocument.createElementNS(SVGNS, "path");
    p.setAttribute("d", dpath);
    p.setAttribute("class", `ms-line st-${c.status}${sel ? " sel" : ""}`);
    p.dataset.msLine = c.id;
    svg.append(hit, p);
    if (c.transforms.length) {
      const g = root.ownerDocument.createElementNS(SVGNS, "g");
      g.setAttribute("class", "ms-icon");
      const cx = w / 2, cy = (y1 + y2) / 2;
      const circle = root.ownerDocument.createElementNS(SVGNS, "circle");
      circle.setAttribute("cx", String(cx)); circle.setAttribute("cy", String(cy)); circle.setAttribute("r", "6");
      const tx = root.ownerDocument.createElementNS(SVGNS, "text");
      tx.setAttribute("x", String(cx)); tx.setAttribute("y", String(cy + 3)); tx.setAttribute("text-anchor", "middle");
      tx.textContent = c.transforms.map((x) => ICON[x.kind]).join("").slice(0, 2);
      const title = root.ownerDocument.createElementNS(SVGNS, "title");
      title.textContent = c.transforms.map((x) => `${t(`ms.tr.${x.kind}`)}: ${x.value}`).join("\n");
      g.append(circle, tx, title);
      g.dataset.msIcon = c.id;
      svg.appendChild(g);
    }
  }
}
const cssEsc = (x: string): string => x.replace(/["\\]/g, "\\$&");

/** A5 · drag from a field's grip onto an arrival */
function startDrag(e: PointerEvent, row: HTMLElement, key: string, h: StudioHandlers): void {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const root = row.closest<HTMLElement>(".ms-root");
  const svg = root?.querySelector<SVGSVGElement>(".ms-lines");
  const cols = root?.querySelector<HTMLElement>(".ms-cols");
  const midEl = root?.querySelector<HTMLElement>(".ms-mid");
  if (!root || !svg || !cols || !midEl) return;
  const d = root.ownerDocument;
  const line = d.createElementNS(SVGNS, "path");
  line.setAttribute("class", "ms-line drag");
  svg.appendChild(line);
  const box = cols.getBoundingClientRect();
  const mid = midEl.getBoundingClientRect();
  const a = row.getBoundingClientRect();
  const y1 = a.top + a.height / 2 - box.top;
  const move = (ev: PointerEvent) => {
    const x = ev.clientX - mid.left, y = ev.clientY - box.top;
    line.setAttribute("d", `M0 ${y1} C ${x * 0.5} ${y1}, ${x * 0.5} ${y}, ${x} ${y}`);
    for (const r of root.querySelectorAll(".ms-arrival.drop")) r.classList.remove("drop");
    (d.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest(".ms-arrival")?.classList.add("drop");
  };
  const up = (ev: PointerEvent) => {
    d.removeEventListener("pointermove", move, true);
    d.removeEventListener("pointerup", up, true);
    line.remove();
    for (const r of root.querySelectorAll(".ms-arrival.drop")) r.classList.remove("drop");
    const target = (d.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>("[data-ms-arrival]");
    if (target?.dataset.msArrival) h.connect(key, target.dataset.msArrival);
  };
  d.addEventListener("pointermove", move, true);
  d.addEventListener("pointerup", up, true);
}

// ── A8 · the band «Relazioni» ────────────────────────────────────────────────

function bandBox(d: Doc, s: StudioState, h: StudioHandlers): HTMLElement {
  const box = el(d, "div", "ms-band");
  const bh = el(d, "div", "ms-band-h");
  bh.append(el(d, "span", "", t("ms.band")), el(d, "span", "ms-spacer"),
            searchInput(d, "band-search", s.bandSearch ?? "", t("ms.bandSearch"), (v) => h.setBandSearch(v)));
  box.appendChild(bh);
  const rows = (s.desk?.band ?? []).map((b, i) => ({ b, i }))
    .filter(({ b }) => (!s.onlyOpen || b.status !== "certain") && matches(s, b.source, b.target) &&
      own(s.bandSearch, b.source, b.target, b.matrix?.edge ?? "", t(`ms.bk.${b.kind}`)));
  if (!rows.length) box.appendChild(el(d, "p", "ms-hint", t(s.desk?.band.length ? "ms.bandFiltered" : "ms.bandNone")));
  for (const { b, i } of rows) {
    const r = el(d, "div", "ms-bandrow");
    r.dataset.msBand = String(i);
    if (s.selection?.kind === "band" && s.selection.index === i) r.classList.add("selected");
    const src = el(d, "span", "ms-band-src");
    src.append(el(d, "span", "ms-band-kind", t(`ms.bk.${b.kind}`)), d.createTextNode(` ${b.source}`));
    const change = btn(d, "⇄", "band-change", () => h.openPicker({ mode: "band", index: i }), t("ms.bandChangeTip"));
    change.dataset.msBandChange = String(i);
    r.append(src, el(d, "span", "ms-arrow", "→"), matrixCell(d, b),
             el(d, "span", `ms-chip st-${b.status}`, statusLabel(b.status)), change);
    r.addEventListener("click", () => h.select({ kind: "band", index: i }));
    box.appendChild(r);
  }
  return box;
}

/** MICRO-PT85 (E.D., decision 5) · the right side of a row of the band: the arc
 *  of the Matrix born of the relation, with its reading («è dopo»), or that
 *  none is born; the edge of the graph beside it, quiet. */
export function matrixText(b: BandRow): string {
  const m = b.matrix;
  if (!m) return t("ms.mx.none");
  return t(m.reading === "after" ? "ms.mx.after" : m.reading === "before" ? "ms.mx.before" : "ms.mx.same");
}
function matrixCell(d: Doc, b: BandRow): HTMLElement {
  const cell = el(d, "span", "ms-band-mx");
  cell.dataset.msMatrix = b.matrix ? `${b.matrix.edge}:${b.matrix.reading}` : "none";
  if (b.matrix) cell.append(el(d, "b", "", b.matrix.edge), d.createTextNode(" "));
  cell.append(el(d, "span", b.matrix ? "ms-band-read" : "ms-band-none", matrixText(b)));
  cell.appendChild(el(d, "span", "ms-band-edge", ` · ${b.target}`));
  cell.title = `${b.source} → ${b.target}${b.matrix ? ` → ${b.matrix.edge}` : ""}`;
  return cell;
}

// ── MICRO-PT91 · the searches and the selector «Collega a…» ──────────────────

/** a search of its own (the right column, the band): every word somewhere */
function own(q: string | undefined, ...texts: string[]): boolean {
  const words = (q ?? "").trim().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = texts.join(" ").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  return words.every((w) => hay.includes(w));
}
function searchInput(d: Doc, act: string, value: string, placeholder: string, on: (v: string) => void): HTMLInputElement {
  const i = el(d, "input", "ms-search ms-search-own");
  i.type = "search";
  i.placeholder = placeholder;
  i.value = value;
  i.dataset.ms = act;
  i.addEventListener("input", () => on(i.value));
  i.addEventListener("click", (e) => e.stopPropagation());
  return i;
}

/** the kinds of the catalogue a place accepts */
export function pickerKinds(f: PickerFor): PickItem["kind"][] {
  return f.mode === "band" ? ["edge", "property"] : ["class", "quale", "property"];
}

function pickerBox(d: Doc, s: StudioState, h: StudioHandlers): HTMLElement {
  const pk = s.picker!;
  const box = el(d, "div", "ms-picker");
  box.dataset.ms = "picker";
  box.dataset.msPickerMode = pk.for.mode;
  box.addEventListener("click", (e) => e.stopPropagation());
  const head = el(d, "div", "ms-picker-h");
  head.append(el(d, "b", "", pk.title), el(d, "span", "ms-spacer"), btn(d, "✕", "picker-close", () => h.closePicker(), t("ms.close")));
  box.appendChild(head);
  const q = el(d, "input", "ms-picker-q");
  q.type = "search";
  q.placeholder = t(pk.for.mode === "band" ? "ms.pickBandSearch" : "ms.pickSearch");
  q.value = pk.query;
  q.dataset.ms = "pick-query";
  q.addEventListener("input", () => h.pickQuery(q.value));
  q.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); h.closePicker(); }
    else if (e.key === "Enter" && pk.hits[0]) { e.preventDefault(); h.pick(pk.hits[0]); }
  });
  box.appendChild(q);
  if (pk.for.mode === "band" && s.desk?.band[pk.for.index]?.kind === "voice")
    box.appendChild(el(d, "p", "ms-hint", t("ms.bandVoiceTip")));
  const list = el(d, "div", "ms-picker-list");
  list.dataset.msScroll = "picker";
  if (!pk.hits.length) list.appendChild(el(d, "p", "ms-hint", t("ms.pickNone")));
  let group = "";
  for (const i of pk.hits) {
    if (i.group !== group) {
      group = i.group;
      const gh = el(d, "div", "ms-picker-g", t(`ms.pg.${group}`));
      gh.dataset.msPickGroup = group;
      list.appendChild(gh);
    }
    const b = el(d, "button", "ms-pick");
    b.type = "button";
    b.dataset.msPick = i.key;
    const g = el(d, "span", "ms-glyph");
    g.innerHTML = h.glyph(i.glyph, 16);
    const name = el(d, "span", "ms-pick-name");
    name.append(el(d, "b", "", i.code), d.createTextNode(` ${i.label !== i.code ? i.label : ""}`));
    if (i.tag) name.appendChild(el(d, "span", "ms-pick-tag", ` ${i.tag}`));
    const top = el(d, "span", "ms-pick-top");
    top.append(g, name);
    b.append(top, el(d, "span", "ms-pick-note", i.note));
    b.title = i.note;
    b.addEventListener("click", (e) => { e.stopPropagation(); h.pick(i); });
    list.appendChild(b);
  }
  box.appendChild(list);
  return box;
}

// ── A7 · A9 · the entry selected ─────────────────────────────────────────────

function selectedPanel(d: Doc, s: StudioState, h: StudioHandlers): HTMLElement {
  const p = el(d, "div", "ms-side");
  p.dataset.ms = "selected";
  p.appendChild(el(d, "div", "ms-col-h", t("ms.selected")));
  const m = s.file?.mapping ?? {};
  const sel = s.selection;
  let path: JsonPath | null = null;
  const kv = (k: string, v: string) => {
    const r = el(d, "div", "ms-kv");
    r.append(el(d, "span", "ms-k", k), el(d, "span", "ms-v", v));
    p.appendChild(r);
  };
  if (sel?.kind === "connector") {
    const c = s.desk?.connectors.find((x) => x.id === sel.id);
    if (c) {
      const a = [...(s.desk?.arrivals ?? []), ...s.extraArrivals].find((x) => x.key === c.arrival);
      path = c.path;
      kv(t("ms.kSource"), c.record ? `${c.record} · ${c.source_path}` : c.source_path);
      kv(t("ms.kArrival"), `${a?.label ?? c.arrival}${a?.detail ? ` · ${a.detail}` : ""}`);
      const row = fieldRows(s).find((r) => r.key === `${c.record ?? ""}::${c.source_path || c.column}`);
      if (row?.sample) kv(t("ms.kExample"), `«${row.sample}»`);
      const note = h.describe(c.arrival)?.note;
      if (note) p.appendChild(el(d, "p", "ms-scope", note));
      p.appendChild(transformsBox(d, s, h, c));
      if (c.path[0] !== "epoch_mappings") {
        // MICRO-PT91 · change or take away the arrival, a note says who and when
        const acts = el(d, "div", "ms-row");
        acts.append(btn(d, t("ms.changeArrival"), "change-arrival", () => h.openPicker({ mode: "replace", connector: c.id }), t("ms.changeArrivalTip")),
                    btn(d, t("ms.linkMore"), "link-more", () => h.openPicker({ mode: "connect", field: `${c.record ?? ""}::${c.source_path || c.column}` }), t("ms.linkMoreTip")),
                    btn(d, t("ms.disconnect"), "disconnect", () => h.removeArrival(c.id), t("ms.disconnectTip")));
        p.appendChild(acts);
      }
    }
  } else if (sel?.kind === "band") {
    const b = s.desk?.band[sel.index];
    if (b) {
      path = b.path;
      kv(t("ms.kSource"), `${t(`ms.bk.${b.kind}`)} ${b.source}`);
      kv(t("ms.kArrival"), b.target);
      kv(t("ms.kMatrix"), `${b.matrix ? b.matrix.edge + " · " : ""}${matrixText(b)}`);
      const note = h.describe(`edge:${b.target}`)?.note;
      if (note) p.appendChild(el(d, "p", "ms-scope", note));
      p.appendChild(btn(d, t("ms.changeArrival"), "band-change", () => h.openPicker({ mode: "band", index: sel.index }),
                        b.kind === "voice" ? t("ms.bandVoiceTip") : t("ms.bandChangeTip")));
    }
  } else if (sel?.kind === "field") {
    const r = fieldRows(s).find((x) => x.key === sel.key);
    if (r) {
      kv(t("ms.kSource"), r.name);
      if (r.sample) kv(t("ms.kExample"), `«${r.sample}»`);
      if (r.excluded) {
        path = r.excluded.path; kv(t("ms.kArrival"), t("ms.excluded"));
        p.appendChild(btn(d, t("ms.linkTo"), "link-to", () => h.openPicker({ mode: "connect", field: r.key }), t("ms.linkToTip")));
      }
      else {
        p.appendChild(el(d, "p", "ms-hint", t("ms.fieldNowhere")));
        p.appendChild(btn(d, t("ms.linkTo"), "link-to", () => h.openPicker({ mode: "connect", field: r.key }), t("ms.linkToTip"), true));
        p.appendChild(btn(d, t("ms.exclude"), "exclude", () => h.exclude(r.key)));
      }
    }
  } else if (sel?.kind === "arrival") {
    // MICRO-PT91 · the arrival read backwards: the fields that reach it
    const a = [...(s.desk?.arrivals ?? []), ...s.extraArrivals].find((x) => x.key === sel.key);
    const info = h.describe(sel.key);
    kv(t("ms.kArrival"), `${a?.label ?? info?.code ?? sel.key}${a?.detail ? ` · ${a.detail}` : info?.label ? ` · ${info.label}` : ""}`);
    if (info?.tag) kv("", info.tag);
    if (info?.note) p.appendChild(el(d, "p", "ms-scope", info.note));
    const from = (s.desk?.connectors ?? []).filter((c) => c.arrival === sel.key);
    p.appendChild(el(d, "div", "ms-sub", t("ms.arrivingHere", { n: String(from.length) })));
    if (!from.length) p.appendChild(el(d, "p", "ms-hint", t("ms.noneArrives")));
    for (const c of from) {
      const b = btn(d, "", "arrival-from", () => h.select({ kind: "connector", id: c.id }), c.id);
      b.classList.add("ms-from");
      b.dataset.msFrom = c.id;
      b.append(el(d, "span", "", c.record ? `${c.record} · ${c.source_path}` : c.source_path),
               el(d, "span", `ms-chip st-${c.status}`, statusLabel(c.status)));
      p.appendChild(b);
    }
    return p;
  } else if (sel?.kind === "file") {
    path = [];
    kv(t("ms.kSource"), t("ms.wholeFile"));
    p.appendChild(labelBox(d, s, h));
  } else {
    p.appendChild(el(d, "p", "ms-hint", t("ms.selectHint")));
    p.appendChild(btn(d, t("ms.fileNotes"), "file-notes", () => h.select({ kind: "file" })));
    p.appendChild(labelBox(d, s, h));
    return p;
  }
  if (!path) return p;
  const entry = entryAt(m, path);
  const st = statusOf(entry);
  p.appendChild(el(d, "div", "ms-sub", t("ms.state")));
  const sts = el(d, "div", "ms-states");
  for (const x of STATUSES) {
    const b = btn(d, statusLabel(x), `status-${x}`, () => h.setStatus(path!, x), t("ms.stateTip"));
    b.classList.add(`st-${x}`);
    b.setAttribute("aria-pressed", String(st === x));
    sts.appendChild(b);
  }
  p.appendChild(sts);
  p.appendChild(el(d, "div", "ms-sub", t("ms.notes")));
  const notes = notesOf(entry);
  if (!notes.length) p.appendChild(el(d, "p", "ms-hint", t("ms.noNotes")));
  notes.forEach((n, i) => {
    const box = el(d, "div", "ms-notebox" + (n.closed ? " closed" : ""));
    box.dataset.msNote = String(i);
    box.appendChild(el(d, "div", "ms-notetext", n.text));
    const meta = el(d, "div", "ms-notemeta");
    meta.append(el(d, "span", `ms-chip st-${n.status}`, statusLabel(n.status)),
                el(d, "span", "", [n.author, n.date].filter(Boolean).join(" · ")));
    if (isDoubt(n)) meta.appendChild(el(d, "span", "ms-doubt", t("ms.doubt")));
    if (n.closed) meta.appendChild(el(d, "span", "", t("ms.closedOn", { d: n.closed })));
    else meta.appendChild(btn(d, t("ms.closeNote"), "close-note", () => h.closeNote(path!, i)));
    box.appendChild(meta);
    p.appendChild(box);
  });
  const form = el(d, "div", "ms-noteform");
  const ta = el(d, "textarea", "ms-notein");
  ta.rows = 2;
  ta.placeholder = t("ms.notePlaceholder");
  ta.value = s.draft.text;
  ta.dataset.ms = "note-text";
  ta.addEventListener("input", () => h.setDraft({ text: ta.value }));
  const sel2 = el(d, "select", "ms-notest");
  sel2.dataset.ms = "note-status";
  for (const x of STATUSES) { const o = el(d, "option", "", statusLabel(x)); o.value = x; o.selected = s.draft.status === x; sel2.appendChild(o); }
  sel2.addEventListener("change", () => h.setDraft({ status: sel2.value as NoteStatus }));
  const doubt = el(d, "label", "ms-doubtin");
  const cb = el(d, "input");
  cb.type = "checkbox";
  cb.checked = s.draft.doubt;
  cb.dataset.ms = "note-doubt";
  cb.addEventListener("change", () => h.setDraft({ doubt: cb.checked }));
  doubt.append(cb, d.createTextNode(` ${t("ms.doubt")}`));
  const add = btn(d, t("ms.addNote"), "add-note", () => h.addNote(path!));
  form.append(ta, el(d, "div", "ms-row"));
  form.lastElementChild!.append(sel2, doubt, add);
  p.appendChild(form);
  if (s.author?.name) p.appendChild(el(d, "p", "ms-hint", t("ms.writesAs", { who: s.author.name })));
  return p;
}

// ── MICRO-PT94 · the label of the units, composed ─────────────────────────────

/** The composition of the label on the desk now: the file's (edited here), else
 *  the library's reading of it. */
export function labelSpecOf(s: StudioState): { compose: Composition; fromTemplate: boolean } | null {
  const own = labelOf(s.file?.mapping);
  if (own) return own;
  const lib = s.desk?.label;
  return lib ? { compose: lib.compose, fromTemplate: lib.from_template } : null;
}

/** The label on the first three rows of the active example (the preview). */
export function labelPreview(s: StudioState, spec: Composition): string[] {
  const ex = s.examples[s.activeExample];
  const params: Record<string, string> = s.labelCode ? { site_code: s.labelCode } : {};
  return ex ? rowsOfFields(ex.fields).map((r) => composeValue(spec, r, params)) : [];
}

function labelBox(d: Doc, s: StudioState, h: StudioHandlers): HTMLElement {
  const box = el(d, "div", "ms-label");
  box.dataset.ms = "label";
  const head = el(d, "div", "ms-sub", t("ms.label"));
  head.title = t("ms.labelTip");
  box.appendChild(head);
  const got = labelSpecOf(s);
  if (!got) { box.appendChild(el(d, "p", "ms-hint", t("ms.labelNone"))); return box; }
  const spec = got.compose;
  const sep = typeof spec.separator === "string" ? spec.separator : ".";
  if (got.fromTemplate) {
    const tpl = String(((s.file?.mapping?.table_settings ?? s.file?.mapping?.source_settings) as Record<string, unknown> | undefined)?.node_name_template ?? s.desk?.label?.template ?? "");
    box.appendChild(el(d, "p", "ms-hint", t("ms.labelFromTemplate", { t: tpl })));
  }
  const errors = checkCompose(spec);
  if (errors.length) box.appendChild(el(d, "p", "ms-note", t("ms.labelErrors", { e: errors.join("; ") })));
  const chips = chipsOf(spec);
  const write = (next: Chip[], separator = sep): void => h.setLabel(specOf(next, separator));
  const row = el(d, "div", "ms-label-parts");
  chips.forEach((c, i) => {
    const chip = el(d, "span", "ms-label-chip" + (c.joined ? " joined" : ""));
    chip.dataset.msLabelPart = String(i);
    if (i > 0) {
      const glue = el(d, "input");
      glue.type = "checkbox";
      glue.checked = c.joined;
      glue.title = t("ms.labelJoin");
      glue.dataset.msLabelJoin = String(i);
      glue.addEventListener("change", () => write(withChipKey(chips, i, "joined", glue.checked)));
      chip.appendChild(glue);
    }
    chip.appendChild(el(d, "b", "", chipText(c.part)));
    const cs = el(d, "select", "ms-label-case");
    cs.title = t("ms.labelCase");
    cs.dataset.msLabelCase = String(i);
    for (const [v, lab] of [["", "Aa"], ["upper", "AA"], ["lower", "aa"]] as const) {
      const o = el(d, "option", "", lab); o.value = v; o.selected = String(c.part.case ?? "") === v; cs.appendChild(o);
    }
    cs.addEventListener("change", () => write(withChipKey(chips, i, "case", cs.value)));
    const pad = el(d, "input", "ms-label-pad");
    pad.type = "number"; pad.min = "0"; pad.max = "32";
    pad.value = String(c.part.pad ?? "");
    pad.title = t("ms.labelPad");
    pad.placeholder = "0";
    pad.dataset.msLabelPad = String(i);
    pad.addEventListener("change", () => write(withChipKey(chips, i, "pad", Number(pad.value) || 0)));
    const rm = btn(d, "✕", "label-remove", () => write(chips.filter((_, j) => j !== i)), t("ms.labelRemove"));
    chip.append(cs, pad, rm);
    row.appendChild(chip);
  });
  box.appendChild(row);
  const tools = el(d, "div", "ms-row");
  const sepIn = el(d, "input", "ms-label-sep");
  sepIn.value = sep;
  sepIn.size = 2;
  sepIn.title = t("ms.labelSep");
  sepIn.dataset.ms = "label-sep";
  sepIn.addEventListener("change", () => write(chips, sepIn.value));
  const add = el(d, "select", "ms-label-add");
  add.dataset.ms = "label-add";
  const first = el(d, "option", "", t("ms.labelAdd")); first.value = ""; add.appendChild(first);
  const param = el(d, "option", "", t("ms.labelSiteCode")); param.value = "param:site_code"; add.appendChild(param);
  const fixed = el(d, "option", "", t("ms.labelText")); fixed.value = "text:"; add.appendChild(fixed);
  const ex = s.examples[s.activeExample];
  const names = [...new Set([...(ex?.fields ?? []).map((f) => f.name),
                             ...Object.keys((s.file?.mapping?.column_mappings ?? {}) as Record<string, unknown>)])]
    .filter((n) => !n.startsWith("_") && !n.includes("#"));
  for (const n of names) { const o = el(d, "option", "", n); o.value = `column:${n}`; add.appendChild(o); }
  add.addEventListener("change", () => {
    const v = add.value;
    if (!v) return;
    let part: Record<string, unknown> | null = null;
    if (v.startsWith("column:")) part = { column: v.slice(7) };
    else if (v.startsWith("param:")) part = { param: v.slice(6) };
    else {
      const text = d.defaultView?.prompt?.(t("ms.labelTextAsk")) ?? "";
      if (text) part = { text };
    }
    if (part) write([...chips, { part, joined: false }]);
  });
  tools.append(el(d, "span", "ms-k", t("ms.labelSep")), sepIn, add);
  box.appendChild(tools);
  const pv = el(d, "div", "ms-label-preview");
  pv.dataset.ms = "label-preview";
  const code = el(d, "input", "ms-label-code");
  code.placeholder = "GT16";
  code.value = s.labelCode ?? "";
  code.title = t("ms.labelPreviewCode");
  code.dataset.ms = "label-code";
  code.addEventListener("change", () => h.setLabelCode(code.value.trim()));
  pv.append(el(d, "span", "ms-k", t("ms.labelPreview")), code);
  const rows = errors.length ? [] : labelPreview(s, spec);
  if (!s.examples.length) pv.appendChild(el(d, "p", "ms-hint", t("ms.labelNoExample")));
  for (const r of rows) {
    const line = el(d, "code", "ms-label-row", r || "—");
    line.dataset.msLabelRow = r;
    pv.appendChild(line);
  }
  box.appendChild(pv);
  return box;
}

function transformsBox(d: Doc, s: StudioState, h: StudioHandlers, c: Connector): HTMLElement {
  const box = el(d, "div", "ms-transforms");
  box.appendChild(el(d, "div", "ms-sub", t("ms.transforms")));
  const entry = entryAt(s.file?.mapping ?? {}, c.path) ?? {};
  const vt = isObj(entry.value_terms) ? entry.value_terms : null;
  const cur: Record<Transform["kind"], string> = {
    vocabulary: String(vt?.vocabulary ?? ""),
    unit: String(entry.unit ?? ""),
    date: String(entry.act_date_column ?? ""),
    division: String(entry.separator ?? ""),
  };
  for (const kind of ["vocabulary", "unit", "date", "division"] as const) {
    const r = el(d, "label", "ms-tr");
    const inp = el(d, "input", "ms-trin");
    inp.value = cur[kind];
    inp.dataset.msTr = kind;
    inp.placeholder = t(`ms.trHint.${kind}`);
    inp.addEventListener("change", () => h.setTransform(c.path, kind, inp.value));
    r.append(el(d, "span", "ms-k", `${ICON[kind]} · ${t(`ms.tr.${kind}`)}`), inp);
    if (kind === "vocabulary" && vt) r.title = t("ms.terms", { n: String(Object.keys((vt.terms as object) ?? {}).length) });
    box.appendChild(r);
  }
  return box;
}

// ── A10 · the preview and the coverage ───────────────────────────────────────

function previewBox(d: Doc, s: StudioState, h: StudioHandlers): HTMLElement {
  const box = el(d, "div", "ms-bottom");
  const pv = el(d, "div", "ms-preview");
  const ph = el(d, "div", "ms-col-h");
  ph.append(el(d, "b", "", t("ms.preview")), btn(d, s.preview ? t("ms.previewAgain") : t("ms.previewDo"), "preview", () => h.preview(), t("ms.previewTip")));
  pv.appendChild(ph);
  if (s.busy === "preview") pv.appendChild(el(d, "p", "ms-hint", t("ms.previewBusy")));
  else if (s.preview?.error) pv.appendChild(el(d, "p", "ms-hint", s.preview.error));
  else if (s.preview) pv.appendChild(previewGraph(d, s, h));
  else pv.appendChild(el(d, "p", "ms-hint", s.examples.length ? t("ms.previewHint") : t("ms.previewNeedsExample")));
  const cov = el(d, "div", "ms-coverage");
  cov.appendChild(el(d, "div", "ms-col-h", t("ms.coverage")));
  const c = coverageOf(s);
  if (c.total) {
    const bar = el(d, "div", "ms-covbar");
    bar.dataset.ms = "coverage";
    for (const k of ["certain", "uncertain", "to_validate", "missing", "out"]) {
      if (!c.by[k]) continue;
      const seg = el(d, "i", `st-${k === "out" ? "none" : k}`);
      seg.style.flex = String(c.by[k]);
      seg.title = `${k === "out" ? t("ms.goesNowhere") : statusLabel(k)}: ${c.by[k]}`;
      bar.appendChild(seg);
    }
    cov.append(bar, el(d, "p", "ms-covtext", t("ms.coverageText", { n: String(c.withConnector), of: String(c.total), out: String(c.total - c.withConnector) })));
  } else cov.appendChild(el(d, "p", "ms-hint", t("ms.previewNeedsExample")));
  if (s.preview && !s.preview.error) {
    const byType = new Map<string, number>();
    for (const n of s.preview.nodes) byType.set(n.type, (byType.get(n.type) ?? 0) + 1);
    cov.appendChild(el(d, "p", "ms-hint", t("ms.previewCounts", {
      nodes: [...byType].map(([k, v]) => `${v} ${k}`).join(" · "), edges: String(s.preview.edges.length) })));
    const tb = btn(d, s.showTriples ? t("ms.hideTriples") : t("ms.showTriples"), "triples", () => h.toggleTriples());
    cov.appendChild(tb);
    if (s.showTriples && s.preview.ttl) { const pre = el(d, "pre", "ms-ttl", s.preview.ttl); pre.dataset.ms = "ttl"; cov.appendChild(pre); }
  }
  box.append(pv, cov);
  return box;
}

/** the first records and what hangs from them, in columns: the records, then
 *  the nodes they reach; the fields that go nowhere as dashed red boxes */
function previewGraph(d: Doc, s: StudioState, h: StudioHandlers): HTMLElement {
  const g = s.preview!;
  const wrap = el(d, "div", "ms-pgraph");
  wrap.dataset.ms = "preview-graph";
  const recs = g.records.map((id) => g.nodes.find((n) => n.id === id)).filter(Boolean) as PreviewGraph["nodes"];
  const others = g.nodes.filter((n) => !g.records.includes(n.id));
  const card = (n: { name: string; type: string }, cls = ""): HTMLElement => {
    const c = el(d, "div", `ms-pnode ${cls}`);
    const gl = el(d, "span", "ms-glyph");
    gl.innerHTML = h.glyph(n.type, 14);
    c.append(gl, el(d, "span", "", n.name));
    c.title = n.type;
    return c;
  };
  const left = el(d, "div", "ms-pcol");
  for (const r of recs) {
    const c = card(r, "rec");
    const out = g.edges.filter((e) => e.source === r.id && g.records.includes(e.target));
    for (const e of out) c.appendChild(el(d, "div", "ms-pedge", `${e.type} → ${g.nodes.find((n) => n.id === e.target)?.name ?? ""}`));
    left.appendChild(c);
  }
  const right = el(d, "div", "ms-pcol");
  for (const n of others.slice(0, 14)) right.appendChild(card(n));
  if (others.length > 14) right.appendChild(el(d, "span", "ms-hint", t("ms.more", { n: String(others.length - 14) })));
  const miss = (s.desk?.excluded ?? []).filter((x) => x.status === "missing");
  const lost = el(d, "div", "ms-pcol");
  for (const x of miss.slice(0, 4)) { const c = el(d, "div", "ms-pnode missing", `${x.column}?`); c.title = t("ms.missingNode"); lost.appendChild(c); }
  if (miss.length > 4) lost.appendChild(el(d, "span", "ms-hint", t("ms.more", { n: String(miss.length - 4) })));
  wrap.append(left, right, lost);
  if (g.site) wrap.appendChild(el(d, "p", "ms-hint ms-site", t("ms.previewSite", { site: g.site })));
  return wrap;
}
