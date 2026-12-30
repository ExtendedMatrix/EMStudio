// EM-Data table renderer (DP-81). Draws the tabular VIEW built by em-data.ts and
// wires cell edits back through the DocumentStore (same mutation path as the
// Inspector). It owns NO data — every render rebuilds from the store, so it
// stays in sync with the canvas both ways.
//
// WIN6-RESIDUAL · the DOCK IS GONE. The window is the home now.
//
// STRUTTURA (30 set 2026) · the TABLE WINDOW of the desk:
//  · the sheet, the rows/cards choice, the text and the facets are PER WINDOW
//    (`win.state["current.table.*"]`): two tables are two questions;
//  · two groups of sheets — «Fogli EMdb» (editable, `em-data.ts`) and «Viste
//    calcolate» (Chronology, Warnings: read-only, `table-views.ts`);
//  · a filter bar that scales: a text box that also takes `key:value` tokens,
//    one button per facet the sheet declares, removable tokens (`facets.ts`);
//  · cards for Units (the provenance chain), Documents (master and instances)
//    and Chronology.

import { sevIcon } from "./issues";
import { nodeTitle, notesOf, type NoteRow } from "./notes";
import { toDrawFor, toDrawTableHtml } from "./proxy-status-ui";
import { floating } from "./floating";
import { modelsRows, modelsTableHtml, type ModelsCtx } from "./models-sheet";
import { listMayMove, listStep, ROW_KEYS } from "./list-keys";
import { LEDGER_SHEETS, ledgerIds, ledgerTableHtml, type LedgerCtx, type LedgerSheet } from "./ledger-sheets";
import { setColumnFilter } from "./table-tools";
import { restIndexOf, sliceRows, SLICE_CHUNK, type RowSlices } from "./row-slices";
import type { Space } from "./space";
import type { DocumentStore } from "./model";
import type { Win } from "./workspace";
import { winCurrent, setWinCurrent } from "./workspace";
import { heldBy } from "./shell/hold";
import {
  addQualiaClaim,
  addRow,
  applyEdit,
  buildTable,
  deleteRow,
  type Column,
  type CellMeta,
  type SheetKey,
  type VolatileProvider,
} from "./em-data";
import {
  CARD_VIEWS,
  chronRows,
  docCards,
  facetsFor,
  factsFor,
  indexOf,
  unitCards,
  type Chain,
  type TableView,
  type ViewCtx,
} from "./table-views";
import {
  facetCounts,
  passRow,
  selectionTokens,
  toggleValue,
  type FacetDef,
  type FacetRow,
  type FacetSelection,
} from "./facets";
import { t, tn } from "./i18n";
import { commitField, confirmOnMultiEnter, multiHint, type MultiScope } from "./multi-edit";
import { describeFile, filesOfDocument } from "./file-states";
import { docFilesHtml } from "./file-states-ui";
import { chronologyFor, onChronologyUpdate, type ChronEntry, type ChronRule,
         type ChronState } from "./chron-bridge";

let getStore: () => DocumentStore | null = () => null;
let getCtx: () => ViewCtx | null = () => null;
/** the sheet of a table with no window (and the default of a new window) */
let defaultSheet: TableView = "Units";
let volatileProvider: VolatileProvider = () => false;

const LS_SHEET = "emdata.sheet";


/** AUX2 sets the single source of truth for "is this node volatile?"; the same
 *  predicate the canvas renderer uses, so table and graph never disagree. */
export function setVolatileProvider(fn: VolatileProvider): void {
  volatileProvider = fn;
}

/** MICRO-PL25 (X5) · a computed column of a plugin (`tabular.column@1`): read
 *  only, after the sheet's own columns; its header says whose it is. The page
 *  computes the values (`/py/compute`) and hands them here as text. */
export interface PluginColumn {
  key: string;
  label: string;
  title: string;
  cell: (rowId: string) => string;
}
let pluginColumns: (sheet: SheetKey) => PluginColumn[] = () => [];
export function setPluginColumnsProvider(fn: (sheet: SheetKey) => PluginColumn[]): void {
  pluginColumns = fn;
}
/** MICRO-PL25 · the ids of the rows of an editable sheet (what a column is computed OF). */
export function sheetRowIds(store: DocumentStore, sheet: SheetKey): string[] {
  return buildTable(store, sheet, volatileProvider).rows.map((r) => r.id);
}

// CURRENT-ELEMENT · the row this window is working on. The table VIEW does not
// own it — the window does (workspace.ts).
let currentRowOf: () => string | null = () => null;
let setCurrentRow: (id: string | null) => void = () => {};
//: ROWSELECT · what picking a row means BEYOND marking it current.
let onRowPicked: (id: string) => void = () => {};
/** MICRO-TESTATE-COERENTI p.12 · the right click on a row: the menu of the selection */
let onRowMenu: ((id: string, x: number, y: number) => void) | null = null;
/** MICRO-CRONO-MULTIPLA p.2 · the selection (⌘/Alt: a cell's edit goes to every
 *  selected row of the sheet) and the Log line of such an edit */
let getSelection: () => string[] = () => [];
let onMultiLog: ((msg: string, ids: string[], store: DocumentStore) => void) | null = null;
/** the columns an edit never propagates: the name (an identity: N nodes with one
 *  name), the type and the kind (what the node IS: its fields and its admitted
 *  edges follow), the claim's property type (its name) */
const NOT_MULTI_COLUMNS: ReadonlySet<string> = new Set(["ID", "TYPE", "KIND", "PROPERTY_TYPE"]);
/** a warning's one-click fix, run from the Warnings view */
let runIssueAction: (issueId: string) => void = () => {};
/** CAMPAGNA · a warning's CORRECTION (its `fix`), with the value chosen */
let runIssueFix: (issueId: string, value: string) => void = () => {};
let runIssueBulk: (key: string, nodes: string[]) => void = () => {};
/** MICRO-RITOCCHI-CHIARI p.2b · the rows of the Warnings table picked by hand
 *  (their nodes, for the session), and the verbs over them */
const pickedIssueNodes = new Set<string>();
let runIssuesPicked: (verb: string, nodes: string[]) => void = () => {};
/** the picked nodes (a test reads them) */
export function pickedIssues(): string[] { return [...pickedIssueNodes]; }

/**
 * MICRO-PT11 · TABS ABOVE the warnings' own («To do · Verified»), given by the
 * page: the first is the warnings themselves, another one the page draws in
 * the pane under the tabs (`draw`). This module knows no tab but the first:
 * what the others are (the Review's «Proposals», lab only) stays with the page.
 */
export interface IssuesOuter {
  tabs: Array<{ key: string; label: string; title?: string; count?: number | null }>;
  current: string;
  draw?: (pane: HTMLElement) => void;
  pick?: (key: string) => void;
}
let issuesOuter: ((win: Win | undefined) => IssuesOuter | null) | null = null;
export function setIssuesOuter(f: ((win: Win | undefined) => IssuesOuter | null) | null): void { issuesOuter = f; }
function outerTabsHtml(o: IssuesOuter): string {
  return `<div class="tv-tabs seg rv-tabs" role="tablist" data-review-tabs="1">` +
    o.tabs.map((tb) => `<button type="button" role="tab" data-review-tab="${escapeAttr(tb.key)}" aria-pressed="${tb.key === o.current}"` +
      `${tb.title ? ` title="${escapeAttr(tb.title)}"` : ""}>${escapeHtml(tb.label)}${tb.count != null ? ` <b class="rv-count">${tb.count}</b>` : ""}</button>`).join("") +
    `</div>`;
}
function wireOuterTabs(root: HTMLElement, o: IssuesOuter): void {
  root.querySelectorAll<HTMLButtonElement>("[data-review-tab]").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      if (b.dataset.reviewTab !== o.current) o.pick?.(b.dataset.reviewTab!);
    }));
}

/**
 * WIN5 · where a table is drawn. One renderer, many mounts.
 */
export interface EmDataHost {
  body: HTMLElement;
  count?: HTMLElement | null;
  /** MICRO-PANNELLI-OVERLAY-TABULAR p.2 · where the filter row is drawn: the
   *  window bar's slot (one head row); absent, at the top of the body */
  bar?: HTMLElement | null;
  actions?: HTMLElement | null;
  /** STRUTTURA · the window whose sheet and filters this mount shows */
  win?: Win;
  /** false while the host is hidden (a collapsed dock, a window not shown) */
  enabled: () => boolean;
  /** Where this mount's reading position is kept, when it outlives the element. */
  place?: { recall: () => number; remember: (at: number) => void };
}

const hosts: EmDataHost[] = [];

export function addEmDataHost(host: EmDataHost): void {
  hosts.push(host);
  // MICRO-PANNELLI-OVERLAY-TABULAR p.2 · a column filter typed in a table of
  // this window: the head row's «Clear filters» and its count follow it
  host.body.addEventListener("tt:change", () => syncColumnFilters(host));
  // MICRO-PT111 · a sort or a column filter works on every row: the ones still
  // waiting come in first (table-tools asks, synchronously, before it applies)
  host.body.addEventListener("tt:need-all", () => addAllSlices(host.body));
  // MICRO-PANNELLI-OVERLAY-TABULAR p.4 · ↑ ↓ pick the row before / after, as a
  // click: the body takes the keyboard when a row is clicked (tabIndex −1), and
  // only the Tabular that has it moves
  host.body.tabIndex = -1;
  host.body.addEventListener("keydown", (e) => rowKeys(host, e));
  renderEmData();
}

/** the id a row of any view stands for (a sheet's `data-row`, a computed
 *  view's `data-id`, else the node its link goes to) */
function rowIdOf(tr: HTMLElement): string | null {
  return tr.dataset.row ?? tr.dataset.id
    ?? tr.querySelector<HTMLElement>("[data-pick]")?.dataset.pick
    ?? tr.querySelector<HTMLElement>("[data-go]")?.dataset.go ?? null;
}
/** the rows on screen that pick a node, top to bottom (the hidden by a column filter left out) */
function pickableRows(body: HTMLElement): HTMLElement[] {
  return [...body.querySelectorAll<HTMLElement>("table > tbody > tr")]
    .filter((tr) => !tr.classList.contains("tt-hidden") && tr.getBoundingClientRect().height > 0 && !!rowIdOf(tr));
}
function rowKeys(host: EmDataHost, e: KeyboardEvent): void {
  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || !ROW_KEYS.includes(e.key)) return;
  const el = e.target as HTMLElement;
  // a cell being written keeps its arrows; the column filters keep theirs
  if (el !== host.body && (!listMayMove(el as HTMLInputElement) || el.closest(".tt-filters, .tt-filter, .emdata-claimform-slot"))) return;
  let rows = pickableRows(host.body);
  const sel = rows.findIndex((tr) => tr.classList.contains("tv-sel-act"));
  const at = sel >= 0 ? sel : rows.findIndex((tr) => tr.classList.contains("emdata-current"));
  // MICRO-PT111 · ↓ on the last rows written: the next slice first
  if (e.key === "ArrowDown" && at >= rows.length - 2 && hasSlices(host.body)) {
    addSlice(slicesOf.get(host.body)!, SLICE_CHUNK);
    rows = pickableRows(host.body);
  }
  const to = listStep(e.key, at, rows.length, ROW_KEYS);
  if (to === null) return;
  e.preventDefault();
  e.stopPropagation();
  if (to === at) return;
  const id = rowIdOf(rows[to])!;
  if (el !== host.body) host.body.focus({ preventScroll: true });
  setCurrentRow(id);
  onRowPicked(id);
  // the row in view, below the head that stays (the tables may be redrawn by the pick)
  requestAnimationFrame(() => {
    const body = host.body;
    const tr = pickableRows(body).find((r) => rowIdOf(r) === id);
    if (!tr) return;
    body.querySelectorAll("tr.emdata-current").forEach((r) => r.classList.remove("emdata-current"));
    if (tr.dataset.row) tr.classList.add("emdata-current");
    const head = tr.closest("table")?.tHead?.getBoundingClientRect().bottom ?? body.getBoundingClientRect().top;
    const r = tr.getBoundingClientRect(), b = body.getBoundingClientRect();
    if (r.top < head) body.scrollTop -= head - r.top;
    else if (r.bottom > b.bottom) body.scrollTop += r.bottom - b.bottom;
    if (document.activeElement === document.body) body.focus({ preventScroll: true });
  });
}

/** the column filters set in this window's tables (table-tools) */
function columnFiltersOn(body: HTMLElement): HTMLElement[] {
  return [...body.querySelectorAll<HTMLInputElement | HTMLSelectElement>("thead .tt-filter")].filter((c) => c.value.trim());
}
/** the head row says what the column filters do: «Clear filters» shown while
 *  any filter is set (the text, a facet or a column), and the rows counted are
 *  the rows left on screen */
function syncColumnFilters(host: EmDataHost): void {
  const root = host.bar ?? host.body;
  const fbar = root.querySelector<HTMLElement>(".fbar");
  if (!fbar) return;
  const cols = columnFiltersOn(host.body).length > 0;
  const clear = fbar.querySelector<HTMLElement>("[data-fclear]");
  if (clear) clear.hidden = !(cols || fbar.dataset.any === "1");
  const count = fbar.querySelector<HTMLElement>(".fcount");
  const base = Number(fbar.dataset.count ?? 0);
  let hidden = 0;
  for (const tb of host.body.querySelectorAll<HTMLTableElement>("table[data-tt='1']"))
    hidden += Number(tb.dataset.ttTotal ?? 0) - Number(tb.dataset.ttShown ?? 0);
  if (count) count.textContent = tn("table.rows", Math.max(0, base - hidden));
}

/** Unregister a host — ownership is explicit (WIN-FIX1). */
export function removeEmDataHost(host: EmDataHost): void {
  const i = hosts.indexOf(host);
  if (i >= 0) hosts.splice(i, 1);
}

// ── per-window state ────────────────────────────────────────────────────────
interface TableState extends FacetSelection {
  sheet: TableView;
  view: "rows" | "cards";
}

const VIEWS: TableView[] = ["Units", "Epochs", "Claims", "Authors", "Documents",
                            "Chron", "Issues", "Models", "ToDraw", "Resources", "Interpretations", "Combiners", "Notes"];
const isLedger = (v: TableView): v is LedgerSheet => (LEDGER_SHEETS as string[]).includes(v);
/** MICRO-3DTILES-LOD · a sheet that is no more, and where it went: the «US view»
 *  was the Units with the first epoch (the Units have it now) */
const RETIRED_SHEETS: Record<string, TableView> = { US: "Units" };
const noWin: TableState = { sheet: "Units", view: "rows", q: "", f: {} };

function stateOf(win?: Win): TableState {
  if (!win) return { ...noWin, sheet: defaultSheet };
  const raw = winCurrent(win, "table.sheet") as string | null;
  const sheet = (raw && RETIRED_SHEETS[raw]) || (raw as TableView | null);
  const view = winCurrent(win, "table.view");
  const q = winCurrent(win, "table.q");
  const f = winCurrent(win, "table.f");
  return {
    sheet: sheet && VIEWS.includes(sheet) ? sheet : defaultSheet,
    view: view === "cards" ? "cards" : "rows",
    q: typeof q === "string" ? q : "",
    f: f && typeof f === "object" ? (f as Record<string, string[]>) : {},
  };
}

function patchState(win: Win | undefined, patch: Partial<TableState>): void {
  if (!win) {
    if (patch.sheet) defaultSheet = patch.sheet;
    return;
  }
  if (patch.sheet !== undefined) setWinCurrent(win, "table.sheet", patch.sheet);
  if (patch.view !== undefined) setWinCurrent(win, "table.view", patch.view);
  if (patch.q !== undefined) setWinCurrent(win, "table.q", patch.q || null);
  if (patch.f !== undefined)
    setWinCurrent(win, "table.f", Object.values(patch.f).some((v) => v.length) ? patch.f : null);
}

const hostOf = (win?: Win): EmDataHost | undefined =>
  hosts.find((h) => h.win && win && h.win.id === win.id);

/** HDR1 · the text filter of a table window (the header box is gone: the text
 *  box is the filter bar's first field). */
export function emDataFilter(win?: Win): string {
  return stateOf(win).q;
}

/** MICRO-VIEWER-UNICO p.6 · a window's facets chosen (the bar's ▾), and both cleared at once */
export function hasEmDataFacets(win?: Win): boolean {
  return Object.values(stateOf(win).f).some((v) => v.length);
}
export function clearEmDataFilters(win?: Win): void {
  patchState(win, { q: "", f: {} });
  closePop();
  renderEmData();
}

export function setEmDataFilter(q: string, win?: Win): void {
  if (q === stateOf(win).q) return;
  patchState(win, { q });
  renderEmData();
}

/** The sheet a table window shows. */
export function currentSheetKey(win?: Win): TableView {
  return stateOf(win).sheet;
}

export function setSheet(key: TableView, win?: Win): void {
  const st = stateOf(win);
  // a new sheet starts unfiltered: its facets are not the old sheet's
  patchState(win, { sheet: key, f: {}, view: CARD_VIEWS.includes(key) ? st.view : "rows" });
  defaultSheet = key;
  try { localStorage.setItem(LS_SHEET, key); } catch { /* not fatal */ }
  closePop();
  renderEmData();
}

export function tableViewOf(win: Win): "rows" | "cards" {
  return stateOf(win).view;
}

export function setTableView(win: Win, view: "rows" | "cards"): void {
  patchState(win, { view });
  renderEmData();
}

/** NIGHT-SPAZIO · how many rows a sheet shows, unfiltered — the number beside
 *  its name in the sheet menu. The SAME builders the drawing uses. */
export function sheetRowCount(sheet: TableView): number | null {
  const store = getStore();
  const ctx = getCtx();
  if (!store || !ctx) return null;
  if (sheet === "Chron") return chronRows(ctx, indexOf(ctx), null).length;
  if (sheet === "Issues") return ctx.issues.length;
  if (sheet === "Notes") return notesOf(ctx.doc).length;
  // MICRO-LG12 · the units to draw, as s3Dgraphy last answered (null: not yet)
  if (sheet === "ToDraw") { const s = toDrawFor(store); return s.status === "ok" ? s.rows.length : null; }
  if (isLedger(sheet)) return ledgerIds(store.doc, sheet).size;
  if (sheet === "Models") {
    const sp = getSpace();
    // the rows, not the table: building the HTML to count it was the first cost
    // of opening a large document (the sheet menu asks at every header repaint)
    if (!sp) return null;
    const rows = modelsRows(sp.space, sp.units);
    return rows.rm.length + rows.proxy.length;
  }
  return buildTable(store, sheet as SheetKey, volatileProvider).rows.length;
}

/**
 * MICRO-PROVA-DEV48 p.4 · the sheets that have a row for a record, in the
 * order a table goes to look for it: the editable sheets first, then «Modelli e
 * proxy» and the datings. The warnings are not a record's place.
 */
export const SHEET_SEARCH: TableView[] = ["Units", "Models", "Epochs", "Documents", "Authors", "Claims", "Chron",
  // MICRO-VIEWER-UNICO p.6 · a resource, an extractor, a combiner: their sheets
  "Resources", "Interpretations", "Combiners", "Notes"];
export function sheetsHolding(id: string): TableView[] {
  const store = getStore();
  const ctx = getCtx();
  if (!store || !ctx) return [];
  return SHEET_SEARCH.filter((sheet) => {
    if (isLedger(sheet)) return ledgerIds(store.doc, sheet).has(id);
    if (sheet === "Chron") return chronRows(ctx, indexOf(ctx), null).some((r) => r.node.id === id);
    if (sheet === "Notes") return notesOf(ctx.doc).some((r) => r.id === id);
    if (sheet === "Models") {
      const sp = getSpace();
      if (!sp) return false;
      const rows = modelsRows(sp.space, sp.units);
      return rows.proxy.includes(id) || rows.rm.some((r) => r.rmId === id || r.epochId === id && r.rmId === null);
    }
    return buildTable(store, sheet as SheetKey, volatileProvider).rows.some((r) => r.id === id);
  });
}

/** Add a row to the sheet on screen — the `Righe ▸` menu's own path. */
export function addEmDataRow(store: DocumentStore, win?: Win): string | null {
  const sheet = stateOf(win).sheet;
  if (sheet === "Chron" || sheet === "Issues" || sheet === "Models" || sheet === "ToDraw" || sheet === "Notes" || isLedger(sheet)) return null;
  const id = addRow(store, sheet);
  if (id) renderEmData();
  return id;
}

/** Open/close the claim form of the Claims sheet. */
export function toggleEmDataClaimForm(store: DocumentStore, win?: Win): boolean {
  if (stateOf(win).sheet !== "Claims") return false;
  toggleClaimForm(store, hostOf(win)?.body ?? document.body);
  return true;
}

let onDeleted: ((name: string, store: DocumentStore) => void) | null = null;
/** SPAZIO · the «Modelli e proxy» view: the graph's 3D, read by `space.ts` */
let getSpace: () => { space: Space; units: string[]; ctx: ModelsCtx } | null = () => null;
let getLedgerCtx: () => LedgerCtx | null = () => null;
let onOpenDoc: (docId: string, from: HTMLElement) => void = () => {};
let onShowInMatrix: (id: string) => void = () => {};
/** MICRO-PT145 · what the Notes sheet and a warning's «+ note» ask the page */
export interface NotesTools {
  export(fmt: "xlsx" | "csv", state: string | null): void;
  hidden(): boolean;
  hide(on: boolean): void;
  toggle(id: string): void;
  fromIssue(issueId: string, x: number, y: number): void;
}
let notesTools: NotesTools | null = null;
/** MICRO-PT147 p.5 · one line under the sentence of the warnings when a part of
 *  them is not looked for here (a node's page: s3Dgraphy's); null, nothing */
let issuesElsewhere: () => string | null = () => null;
export function initEmData(opts: {
  notesTools?: NotesTools;
  issuesElsewhere?: () => string | null;
  getStore: () => DocumentStore | null;
  getCtx?: () => ViewCtx | null;
  currentRow?: () => string | null;
  setCurrentRow?: (id: string | null) => void;
  onRowPicked?: (id: string) => void;
  runIssueAction?: (issueId: string) => void;
  runIssueFix?: (issueId: string, value: string) => void;
  /** CATENA · the bulk fix of the rows on screen */
  runIssueBulk?: (key: string, nodes: string[]) => void;
  /** MICRO-RITOCCHI-CHIARI p.2b · a verb on the rows picked by hand («Assegna autore…») */
  runIssuesPicked?: (verb: string, nodes: string[]) => void;
  /** AUDIT N11 · a row went: say which, and give it back («Annulla») */
  onDeleted?: (name: string, store: DocumentStore) => void;
  /** SPAZIO · the space of the graph, for «Modelli e proxy» */
  getSpace?: () => { space: Space; units: string[]; ctx: ModelsCtx } | null;
  /** SPAZIO · «Apri» on an RM: its document, in the service window */
  onOpenDoc?: (docId: string, from: HTMLElement) => void;
  /** DEV30 U4 · «Show in the Matrix» on a document's card */
  onShowInMatrix?: (id: string) => void;
  /** MICRO-VIEWER-UNICO p.6 · what the three new sheets ask the app (where a file is, the AI state) */
  getLedgerCtx?: () => LedgerCtx | null;
  /** MICRO-CRONO-MULTIPLA p.2 · the selected nodes, and the Log line of an edit made on several */
  getSelection?: () => string[];
  onMultiLog?: (msg: string, ids: string[], store: DocumentStore) => void;
  onRowMenu?: (id: string, x: number, y: number) => void;
}): void {
  if (opts.notesTools) notesTools = opts.notesTools;
  if (opts.issuesElsewhere) issuesElsewhere = opts.issuesElsewhere;
  if (opts.onRowMenu) onRowMenu = opts.onRowMenu;
  if (opts.getSelection) getSelection = opts.getSelection;
  if (opts.onMultiLog) onMultiLog = opts.onMultiLog;
  if (opts.getLedgerCtx) getLedgerCtx = opts.getLedgerCtx;
  if (opts.onShowInMatrix) onShowInMatrix = opts.onShowInMatrix;
  if (opts.onDeleted) onDeleted = opts.onDeleted;
  if (opts.getSpace) getSpace = opts.getSpace;
  if (opts.onOpenDoc) onOpenDoc = opts.onOpenDoc;
  getStore = opts.getStore;
  if (opts.getCtx) getCtx = opts.getCtx;
  if (opts.currentRow) currentRowOf = opts.currentRow;
  if (opts.setCurrentRow) setCurrentRow = opts.setCurrentRow;
  if (opts.onRowPicked) onRowPicked = opts.onRowPicked;
  if (opts.runIssueAction) runIssueAction = opts.runIssueAction;
  if (opts.runIssueFix) runIssueFix = opts.runIssueFix;
  if (opts.runIssueBulk) runIssueBulk = opts.runIssueBulk;
  if (opts.runIssuesPicked) runIssuesPicked = opts.runIssuesPicked;
  // MICRO-cronologia · an answer from the bridge redraws the tables
  onChronologyUpdate(() => renderEmData());
  try {
    const stored = localStorage.getItem(LS_SHEET);
    const saved = ((stored && RETIRED_SHEETS[stored]) || stored) as TableView | null;
    if (saved && VIEWS.includes(saved)) defaultSheet = saved;
  } catch { /* private mode */ }
  renderEmData();
}

// MICRO-PF1 · one rebuild per arrangement change. `renderTiles` asked the
// tables three times in one go (the headers, itself, the surfaces' refresh):
// on the Basilica (2817 rows, 151 000 elements) each rebuild is ~1 s. Inside a
// batch the asks are noted and the tables rebuilt ONCE when it ends — still
// synchronously, so whoever called the batch finds them drawn.
let batchDepth = 0;
let batchAsked = false;
export function batchEmData<T>(fn: () => T): T {
  batchDepth++;
  try { return fn(); } finally {
    if (--batchDepth === 0 && batchAsked) { batchAsked = false; renderEmData(); }
  }
}

/** Rebuild the visible tables from the store. */
export function renderEmData(): void {
  if (batchDepth) { batchAsked = true; return; }
  for (const h of hosts) {
    if (!h.enabled()) continue;
    // AUDIT N0 · a cell being written keeps its table until the focus leaves it
    if (heldBy(h.body, () => renderEmDataInto(h))) continue;
    renderEmDataInto(h);
  }
  drawPop();
  // MICRO-SPAZIO-3D-3 p.15 · the tables were drawn: the selection marks its rows
  document.dispatchEvent(new CustomEvent("emdata:rendered"));
}

// ── the filter bar ──────────────────────────────────────────────────────────
function filterBarHtml(host: EmDataHost, st: TableState, defs: FacetDef[],
                       count: number): string {
  const key = host.win?.id ?? "";
  const btns = defs.map((d) => {
    const n = (st.f[d.key] ?? []).length;
    const open = pop && pop.win === key && pop.key === d.key;
    return `<button class="fbtn${n ? " on" : ""}" type="button" data-fpop="${escapeAttr(d.key)}" ` +
      `aria-haspopup="listbox" aria-expanded="${open ? "true" : "false"}">` +
      `${escapeHtml(t(d.labelKey))}${n ? ` <b>${n}</b>` : ""} <span class="car">▾</span></button>`;
  }).join("");
  const toks = selectionTokens(st, defs).map((tk) =>
    `<button class="ftok" type="button" data-ftok="${escapeAttr(tk.key)}|${escapeAttr(tk.v)}">` +
    (tk.v === "*" ? `${escapeHtml(t(tk.label))}: ${tk.count}` : escapeHtml(tk.label)) +
    ` <span>×</span></button>`).join("");
  const any = st.q || defs.some((d) => (st.f[d.key] ?? []).length);
  // MICRO-PANNELLI-OVERLAY-TABULAR p.2 · one row: the field, the facets, «Clear
  // filters» only while a filter is set (the column filters too), the count
  return `<div class="fbar" data-any="${any ? "1" : "0"}" data-count="${count}">` +
    `<input class="fq" type="search" data-fq="1" value="${escapeAttr(st.q)}" ` +
    `placeholder="${escapeAttr(t(defs.length ? "table.filterTokens" : "table.filter"))}" ` +
    `aria-label="${escapeAttr(t("table.filter"))}">` +
    btns + toks +
    `<button class="fclear" type="button" data-fclear="1"${any ? "" : " hidden"}>${escapeHtml(t("table.clear"))}</button>` +
    `<span class="fgrow"></span>` +
    `<span class="fcount">${escapeHtml(tn("table.rows", Number(count)))}</span>` +
    `</div>`;
}

// ── the facet popover (one at a time, over everything) ─────────────────────
let pop: { win: string; key: string; q: string } | null = null;

function closePop(): void {
  pop = null;
  document.querySelector(".fpop")?.remove();
}

function drawPop(): void {
  document.querySelector(".fpop")?.remove();
  if (!pop) return;
  const host = hosts.find((h) => (h.win?.id ?? "") === pop!.win);
  const ctx = getCtx();
  const btn = (host?.bar ?? host?.body)?.querySelector<HTMLElement>(`[data-fpop="${CSS.escape(pop.key)}"]`);
  if (!host || !ctx || !btn) { pop = null; return; }
  const st = stateOf(host.win);
  const ix = indexOf(ctx);
  const def = facetsFor(st.sheet, ctx, ix).find((d) => d.key === pop!.key);
  if (!def) { pop = null; return; }
  const vals = def.values();
  const rows = [...rowsForCounts(st.sheet, ctx, ix).values()];
  const cnt = facetCounts(rows, st, def.key, labelOfFor(st.sheet, ctx, ix));
  const q = pop.q.toLowerCase();
  const shown = vals.filter((v) => !q || v.label.toLowerCase().includes(q) ||
                                   v.v.toLowerCase().includes(q));
  const sel = new Set(st.f[def.key] ?? []);
  const r = btn.getBoundingClientRect();
  const el = document.createElement("div");
  el.className = "fpop";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", t(def.labelKey));
  el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 300))}px`;
  el.style.top = `${r.bottom + 4}px`;
  // never past the bottom of the app: the list scrolls inside instead
  el.style.maxHeight = `${Math.max(180, Math.min(innerHeight * 0.6, innerHeight - r.bottom - 12))}px`;
  el.innerHTML =
    (vals.length > 6
      ? `<input class="fpq" type="search" value="${escapeAttr(pop.q)}" ` +
        `placeholder="${escapeAttr(t("table.findIn", { f: t(def.labelKey).toLowerCase() }))}">`
      : "") +
    `<div class="fpl" role="listbox" aria-multiselectable="true">` +
    (shown.length
      ? shown.map((v) =>
          `<label style="padding-left:${12 + (q ? 0 : (v.depth ?? 0) * 18)}px">` +
          `<input type="checkbox" data-fval="${escapeAttr(v.v)}"${sel.has(v.v) ? " checked" : ""}>` +
          `<span class="l">${escapeHtml(v.label)}</span>` +
          (v.hint ? `<span class="h">${escapeHtml(v.hint)}</span>` : "") +
          `<span class="c">${cnt.get(v.v) ?? 0}</span></label>`).join("")
      : `<p class="fpnone">${escapeHtml(t("strip.noResults"))}</p>`) +
    `</div><div class="fpf">` +
    `<button type="button" data-fall="1">${escapeHtml(t("table.all"))}</button>` +
    `<button type="button" data-fall="0">${escapeHtml(t("table.none"))}</button></div>`;
  document.body.appendChild(el);
  el.addEventListener("pointerdown", (e) => e.stopPropagation());
  // MICRO-SEG13 · a press outside, Esc, its column's button: `floating` (redrawn: the
  // button by selector)
  floating(el, {
    close: () => { closePop(); renderEmData(); }, name: "facet",
    opener: () => document.querySelector<HTMLElement>(`[data-fpop="${CSS.escape(def.key)}"]`),
    openerSel: `[data-fpop="${CSS.escape(def.key)}"]`,
  });
  const pq = el.querySelector<HTMLInputElement>(".fpq");
  if (pq) {
    pq.addEventListener("input", () => {
      pop!.q = pq.value;
      const pos = pq.selectionStart ?? pq.value.length;
      drawPop();
      const again = document.querySelector<HTMLInputElement>(".fpop .fpq");
      again?.focus();
      again?.setSelectionRange(pos, pos);
    });
  }
  el.querySelectorAll<HTMLInputElement>("[data-fval]").forEach((cb) => {
    cb.addEventListener("change", () => {
      const v = vals.find((x) => x.v === cb.dataset.fval);
      if (!v) return;
      const next = toggleValue(stateOf(host.win), def.key, v, cb.checked);
      patchState(host.win, { f: next.f });
      renderEmData();
    });
  });
  el.querySelectorAll<HTMLButtonElement>("[data-fall]").forEach((b) => {
    b.addEventListener("click", () => {
      const f = { ...stateOf(host.win).f, [def.key]: b.dataset.fall === "1" ? shown.map((x) => x.v) : [] };
      patchState(host.win, { f });
      renderEmData();
    });
  });
}

// (MICRO-SEG13 · a press outside and Esc close it: `floating`)

// ── rows for filtering and counting ─────────────────────────────────────────
function rowsForCounts(sheet: TableView, ctx: ViewCtx, ix: ReturnType<typeof indexOf>):
    Map<string, FacetRow> {
  return factsFor(sheet, ctx, ix);
}

function labelOfFor(sheet: TableView, ctx: ViewCtx, ix: ReturnType<typeof indexOf>):
    (key: string, v: string) => string {
  const defs = facetsFor(sheet, ctx, ix);
  const cache = new Map<string, Map<string, string>>();
  return (key, v) => {
    let m = cache.get(key);
    if (!m) {
      m = new Map((defs.find((d) => d.key === key)?.values() ?? []).map((x) => [x.v, x.label]));
      cache.set(key, m);
    }
    return m.get(v) ?? v;
  };
}

// ── MICRO-PT111 · the rows that wait ───────────────────────────────────────
interface Slices {
  tbody: HTMLTableSectionElement;
  /** the head as the renderer wrote it (the cell editors read their column's
   *  name in it, before table-tools dresses it) */
  head: HTMLTableSectionElement | null;
  rest: string[];
  next: number;
  total: number;
  more: HTMLElement | null;
  io: IntersectionObserver | null;
  wire: (part: HTMLElement) => void;
}
const slicesOf = new WeakMap<HTMLElement, Slices>();

function moreHtml(shown: number, total: number): string {
  return `<div class="emdata-more" data-more="1" role="status">` +
    `<span>${escapeHtml(t("table.slices", { n: String(shown), total: String(total) }))}</span> ` +
    `<button type="button" data-more-all="1">${escapeHtml(t("table.slicesAll", { total: String(total) }))}</button></div>`;
}
function hasSlices(body: HTMLElement): boolean {
  const s = slicesOf.get(body);
  return !!s && s.next < s.rest.length;
}
function forgetSlices(body: HTMLElement): void {
  const s = slicesOf.get(body);
  if (!s) return;
  s.io?.disconnect();
  slicesOf.delete(body);
}
function holdSlices(host: EmDataHost, sl: RowSlices, wire: (part: HTMLElement) => void): void {
  const body = host.body;
  const tbody = body.querySelectorAll<HTMLTableSectionElement>("tbody")[sl.tbodyIndex];
  const more = body.querySelector<HTMLElement>(":scope > .emdata-more, .emdata-more");
  if (!tbody) return;
  const head = tbody.closest("table")?.tHead?.cloneNode(true) as HTMLTableSectionElement | undefined;
  const s: Slices = { tbody, head: head ?? null, rest: sl.rest, next: 0, total: sl.total, more, io: null, wire };
  slicesOf.set(body, s);
  more?.querySelector<HTMLButtonElement>("[data-more-all]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    addAllSlices(body);
  });
  // the end of the rows near the window's bottom: the next slice
  if (more && typeof IntersectionObserver !== "undefined") {
    s.io = new IntersectionObserver((entries) => {
      if (!entries.some((en) => en.isIntersecting) || slicesOf.get(body) !== s) return;
      addSlice(s, SLICE_CHUNK);
      // still in sight after the slice: asked again (an observer says only changes)
      if (s.io && s.more?.isConnected) { s.io.unobserve(s.more); s.io.observe(s.more); }
    }, { root: body, rootMargin: "0px 0px 600px 0px" });
    s.io.observe(more);
  }
}
/** add `n` more of the waiting rows (wired before they enter the page) */
function addSlice(s: Slices, n: number): void {
  if (s.next >= s.rest.length || !s.tbody.isConnected) return;
  const upTo = Math.min(s.rest.length, s.next + n);
  const table = s.tbody.closest("table")!;
  const tmp = document.createElement("table");
  tmp.className = table.className;
  tmp.innerHTML = `<tbody>${s.rest.slice(s.next, upTo).join("")}</tbody>`;
  if (s.head) tmp.prepend(s.head.cloneNode(true));
  s.wire(tmp);
  const rows = [...tmp.tBodies[0].rows];
  s.tbody.append(...rows);
  s.next = upTo;
  // table-tools takes them into its order and its filters
  table.dispatchEvent(new CustomEvent("tt:rows"));
  if (s.next >= s.rest.length) {
    s.io?.disconnect();
    s.io = null;
    s.more?.remove();
    s.more = null;
  } else {
    const span = s.more?.querySelector("span");
    if (span) span.textContent = t("table.slices", { n: String(s.total - (s.rest.length - s.next)), total: String(s.total) });
  }
}
function addAllSlices(body: HTMLElement): void {
  const s = slicesOf.get(body);
  if (s) addSlice(s, s.rest.length);
}
/**
 * MICRO-PT111 · the row of `id` written in every table that keeps it waiting —
 * before a lookup by `data-row` / `data-id` (the selection's mark, «Zoom to
 * selection», the focus in the tables). Rows up to it, by whole slices.
 */
export function emdataRowFor(id: string): void {
  for (const h of hosts) {
    const s = slicesOf.get(h.body);
    if (!s || s.next >= s.rest.length) continue;
    const i = restIndexOf(s.rest.slice(s.next), id, escapeAttr);
    if (i >= 0) addSlice(s, Math.ceil((i + 1) / SLICE_CHUNK) * SLICE_CHUNK);
  }
}

// ── drawing ─────────────────────────────────────────────────────────────────
function renderEmDataInto(host: EmDataHost): void {
  const body = host.body;
  const wasAt = body.scrollTop || host.place?.recall() || 0;
  if (body.scrollTop) host.place?.remember(body.scrollTop);
  const keepScroll = (): void => {
    if (!wasAt) return;
    // MICRO-PT111 · the reading position further down than the rows written
    const sl = slicesOf.get(body);
    while (sl && sl.next < sl.rest.length && body.scrollHeight < wasAt + body.clientHeight) addSlice(sl, SLICE_CHUNK);
    body.scrollTop = wasAt;
    if (body.scrollTop !== wasAt) requestAnimationFrame(() => { body.scrollTop = wasAt; });
    host.place?.remember(wasAt);
  };
  const countEl = host.count;
  if (host.actions) host.actions.innerHTML = "";

  const store = getStore();
  const ctx = getCtx();
  if (!store || !ctx) {
    if (host.bar) host.bar.innerHTML = "";
    body.innerHTML = `<div class="emdata-empty">${escapeHtml(t("table.empty"))}</div>`;
    if (countEl) countEl.textContent = "";
    return;
  }
  // keep the focus in the text box across the rebuild (a keystroke re-renders)
  const barEl = host.bar ?? null;
  const hadFocus = (document.activeElement?.closest?.(".tile-tablebody") === body ||
                    (!!barEl && barEl.contains(document.activeElement))) &&
                   (document.activeElement as HTMLElement).matches(".fq");
  const caret = hadFocus ? (document.activeElement as HTMLInputElement).selectionStart : null;

  const st = stateOf(host.win);
  const ix = indexOf(ctx);
  const defs = facetsFor(st.sheet, ctx, ix);
  const facts = factsFor(st.sheet, ctx, ix);
  const labelOf = labelOfFor(st.sheet, ctx, ix);
  const passes = (id: string, fallbackText: string): boolean => {
    const r = facts.get(id);
    return passRow(r ?? { text: fallbackText.toLowerCase(), fx: {} }, st, labelOf);
  };

  let content = "";
  let count = 0;
  const cards = st.view === "cards" && CARD_VIEWS.includes(st.sheet);

  if (st.sheet === "Chron") {
    // asked of s3Dgraphy through the bridge when the view is drawn and the
    // document changed; the answer lives in memory, the document gets nothing
    const cs = chronologyFor(store.doc, () => store.toJSON(), store);
    const rows = chronRows(ctx, ix, cs.status === "ok" ? cs.map : null)
      .filter((r) => passes(r.node.id, String(r.node.name)));
    count = rows.length;
    content = cards ? chronCardsHtml(rows, cs) : chronTableHtml(rows, cs);
  } else if (isLedger(st.sheet)) {
    const lc = getLedgerCtx();
    if (lc) {
      const r = ledgerTableHtml(store.doc, st.sheet, lc, (id, text) => passes(id, text));
      count = r.count;
      content = r.html;
    }
  } else if (st.sheet === "Notes") {
    // MICRO-PT145 · the working notes: read here, written in the graph
    const all = notesOf(ctx.doc);
    const rows = all.filter((r) => passes(r.id, r.text));
    count = rows.length;
    content = notesTableHtml(rows, all.length);
  } else if (st.sheet === "ToDraw") {
    // MICRO-LG12 · «Da disegnare»: s3Dgraphy's to_draw, asked of the bridge
    const r = toDrawTableHtml(store, (id, text) => passes(id, text));
    count = r.count;
    content = r.html;
  } else if (st.sheet === "Models") {
    const sp = getSpace();
    if (sp) {
      const r = modelsTableHtml(sp.space, sp.units, sp.ctx, (id, text) => passes(id, text));
      count = r.count;
      content = r.html;
    }
  } else if (st.sheet === "Issues") {
    // MICRO-PT11 · the tabs above (the Review's: Warnings · Proposals), when
    // the page gives them; another than the first is drawn by the page
    const outer = issuesOuter?.(host.win) ?? null;
    if (outer && outer.draw && outer.current !== outer.tabs[0]?.key) {
      if (barEl) barEl.innerHTML = "";
      if (countEl) countEl.textContent = "";
      body.innerHTML = outerTabsHtml(outer) + `<div class="rv-pane" data-review-pane="${escapeAttr(outer.current)}"></div>`;
      wireOuterTabs(body, outer);
      outer.draw(body.querySelector<HTMLElement>(".rv-pane")!);
      keepScroll();
      return;
    }
    // TRADUZIONI · two tabs: «To do» (with how many wait to be verified) and
    // «Verified» (what, by whom, when)
    const tab = host.win && winCurrent(host.win, "table.issuesTab") === "done" ? "done" : "todo";
    const toVerify = ctx.issues.filter((i) => i.rule === "verify").length;
    const verified = ctx.verified ?? [];
    const tabs = (outer ? outerTabsHtml(outer) : "") + `<div class="tv-tabs seg" role="group">` +
      `<button type="button" data-issues-tab="todo" aria-pressed="${tab === "todo"}">${escapeHtml(toVerify ? t("issues.tab.todoN", { n: String(toVerify) }) : t("issues.tab.todo"))}</button>` +
      `<button type="button" data-issues-tab="done" aria-pressed="${tab === "done"}">${escapeHtml(t("issues.tab.done", { n: String(verified.length) }))}</button></div>`;
    if (tab === "done") {
      const rows = verified.filter((r) => passes(r.node, `${r.name} ${r.what} ${r.by} ${r.orcid ?? ""}`));
      count = rows.length;
      content = verifiedTableHtml(rows, tabs);
    } else {
      const rows = ctx.issues.filter((i) => passes(i.id, i.txt));
      count = rows.length;
      content = issuesTableHtml(rows, ctx, ix, tabs);
    }
  } else if (cards && st.sheet === "Units") {
    const ids = new Set([...facts.keys()].filter((id) => passes(id, id)));
    const cs = unitCards(ctx, ix, ids);
    count = cs.length;
    content = unitCardsHtml(cs);
  } else if (cards && st.sheet === "Documents") {
    const ids = new Set(ctx.nodes.filter((n) => n.node_type === "document" &&
      passes(n.id, [n.name, n.id, n.description].join(" "))).map((n) => n.id));
    const cs = docCards(ctx, ix, ids);
    count = cs.length;
    content = docCardsHtml(cs, store.doc.graph);
  } else {
    const r = emdbTableHtml(store, st.sheet as SheetKey, passes);
    count = r.count;
    content = r.html;
  }
  // the count lives in the filter bar, next to what it counts
  if (countEl) countEl.textContent = "";

  // MICRO-PT111 · a long sheet arrives in slices (row-slices.ts): the first
  // rows now, the others when they are needed
  forgetSlices(body);
  const sl = sliceRows(content);
  if (sl) content = sl.html + moreHtml(sl.total - sl.rest.length, sl.total);
  if (barEl) {
    barEl.innerHTML = filterBarHtml(host, st, defs, count);
    body.innerHTML = content;
  } else body.innerHTML = filterBarHtml(host, st, defs, count) + content;
  const memo: { sheetRows?: Set<string> } = {};
  wireBody(host, store, st, undefined, memo);
  if (sl) holdSlices(host, sl, (part) => wireBody(host, store, st, part, memo));
  syncColumnFilters(host);
  if (hadFocus) {
    const f = (barEl ?? body).querySelector<HTMLInputElement>(".fq");
    f?.focus();
    if (f && caret != null) f.setSelectionRange(caret, caret);
  }
  keepScroll();
}

/** The EDITABLE sheets, as they were — filtered by the facets now. */
function emdbTableHtml(store: DocumentStore, sheet: SheetKey,
                       passes: (id: string, text: string) => boolean): { html: string; count: number } {
  const table = buildTable(store, sheet, volatileProvider);
  const rows = table.rows.filter((r) =>
    passes(r.id, [r.id, ...Object.values(r.cells)].join(" ")));
  const claimForm = sheet === "Claims" ? '<div class="emdata-claimform-slot"></div>' : "";
  // R2 · the Documents sheet shows where each document's files are: a column of
  // the VIEW, read from the one resolver's answers — not a column of the sheet
  const g = store.doc.graph;
  const files = sheet === "Documents"
    ? (id: string): string => `<td class="emdata-ro fs-files-cell">${docFilesHtml(filesOfDocument(g, id), (x) => describeFile(g, x))}</td>`
    : null;
  // MICRO-PL25 · the plugins' computed columns, read only, as text
  const plugCols = pluginColumns(sheet);
  const head = `<tr><th class="emdata-gutter-head" title="${escapeAttr(t("table.pickHint"))}"></th>` +
    // MICRO-PANNELLI-OVERLAY-TABULAR p.3 · in the interface's language (the key
    // is the column's, the English label the fallback)
    table.columns.map((c) => `<th data-col="${escapeAttr(c.key)}">${escapeHtml(t(`emdb.col.${c.key}`, undefined, c.label))}</th>`).join("") +
    plugCols.map((c) => `<th class="plg-col" data-plg-col="${escapeAttr(c.key)}" title="${escapeAttr(c.title)}">${escapeHtml(c.label)}</th>`).join("") +
    (files ? `<th>${escapeHtml(t("dcard.files"))}</th>` : "") + `<th></th></tr>`;
  const rowsHtml = rows.map((row) => {
    const cells = table.columns.map((col, ci) =>
      renderCell(row.readonly ? { ...col, editor: { kind: "readonly" } } : col,
                 row.id, row.cells[col.key] ?? "", ci === 0 ? row.depth ?? 0 : 0, row.meta?.[col.key])).join("");
    const del = row.readonly ? `<td class="emdata-rowop"></td>`
      : `<td class="emdata-rowop"><button data-del="${escapeAttr(row.id)}" title="${escapeAttr(t("table.delete"))}">✕</button></td>`;
    const cur = row.id === currentRowOf() ? " emdata-current" : "";
    const gutter = `<td class="emdata-gutter"><button class="emdata-pick" data-pick="${escapeAttr(
      row.id)}" title="${escapeAttr(t("table.pickRow"))}" tabindex="-1">▸</button></td>`;
    return `<tr class="${row.volatile ? "emdata-vol" : ""}${row.readonly ? " emdata-ro-row" : ""}${cur}" ` +
      `data-row="${escapeAttr(row.id)}">${gutter}${cells}` +
      plugCols.map((c) => `<td class="emdata-ro plg-col" data-plg-col="${escapeAttr(c.key)}">${escapeHtml(c.cell(row.id))}</td>`).join("") +
      `${files ? files(row.id) : ""}${del}</tr>`;
  }).join("");
  return {
    count: rows.length,
    html: claimForm + `<table class="emdata-table"><thead>${head}</thead><tbody>${rowsHtml}</tbody></table>`,
  };
}

const nm = (n: { name?: unknown; id: string; node_type?: string; description?: unknown } | undefined | null): string =>
  n ? nodeTitle(n) : "—";
const link = (n: { name?: unknown; id: string } | undefined | null): string =>
  n ? `<button class="tv-link" type="button" data-go="${escapeAttr(n.id)}">${escapeHtml(nm(n))}</button>` : "—";

type ChronRowT = ReturnType<typeof chronRows>[number];

/** The pieces both chronology renderers share: one reading of each cell. */
function chronCells(cs: ChronState) {
  const ix = getCtx() ? indexOf(getCtx()!) : null;
  const byName = (id?: string | null): string => (id && ix ? nm(ix.byId.get(id)) : "");
  const ruleLabel = (r: ChronRule | null): string => (r ? t(`table.rule.${r}`) : "");
  const dim = (s: string): string => `<span class="tv-d">${escapeHtml(s)}</span>`;
  // the provenance of a propagated bound IS the relation it arrived along
  // (E.D., 29 set): «≥ 1100 · is_after USM101», «≥ 100 · contenuti · RSF100b ←
  // SF100», «≤ 1300 · epoca · Medioevo», «≥ 180 · scritta»
  const why = (e: ChronEntry, side: "start" | "end"): string => {
    const rule = side === "start" ? e.start_rule : e.end_rule;
    const src = byName(side === "start" ? e.start_source : e.end_source);
    const rel = side === "start" ? e.start_relation : e.end_relation;
    if (rule === "written") return ruleLabel(rule);   // the unit's own date
    if (rule === "contained" && e.contained)
      return `${ruleLabel(rule)} · ${byName(e.contained.source)}` +
        (e.contained.original ? " ← " + byName(e.contained.original) : "");
    // the limit of an epoch is not an end (MICRO-C-CORREZIONI-ED): a bound
    // born on an epoch says so — «is_after USV101 · limite dell'epoca II A.D.»
    const root = side === "start" ? e.start_root : e.end_root;
    const limit = root && (root.rule === "epoch" || root.rule === "sub_epoch")
      ? ` · ${t("insp.time.rootLimit", { epoch: byName(root.source) })}` : "";
    if (rule === "tpq" || rule === "taq") return `${rel ?? ruleLabel(rule)} ${src}${limit}`;
    if (rule === "epoch" || rule === "sub_epoch") return t("insp.time.rootLimit", { epoch: src });
    if (rule === "successor") return t("insp.time.successor", { node: src });
    if (rule === "event") return t("insp.time.event", { node: src });   // MICRO-PT144
    return `${ruleLabel(rule)}${src ? " · " + src : ""}`;
  };
  const bound = (e: ChronEntry, side: "start" | "end"): string => {
    const v = side === "start" ? e.start : e.end;
    if (v == null) return "";
    return `${side === "start" ? "≥" : "≤"} ${v} ` + dim(`· ${why(e, side)}`);
  };
  const stale = cs.stale ? " " + dim(t("table.chronStale")) : "";
  const prop = (r: ChronRowT): string => {
    if (r.chron) {
      const parts = [bound(r.chron, "start"), bound(r.chron, "end")].filter(Boolean);
      return (parts.join("<br>") || "—") + stale;
    }
    switch (cs.status) {
      case "ok": return "—";
      case "off": return dim(t("table.chronOff"));
      case "error": return dim(t("table.chronError", { x: cs.error ?? "" }));
      default: return dim(t("table.chronLoading"));
    }
  };
  // the rule from the contents: s3Dgraphy's when the bridge answered, the TS
  // preview (marked) when it did not
  const finds = (r: ChronRowT): string => {
    if (cs.status === "ok") {
      const c = r.chron?.contained;
      return c
        ? `≥ ${c.start} ${dim(t("table.tpqFrom", { x: byName(c.source) }) +
            (c.original ? " ← " + byName(c.original) : ""))}`
        : "—";
    }
    return r.finds
      ? `≥ ${r.finds.v} ${dim(t("table.tpqFrom", { x: byName(r.finds.via) }) +
          (r.finds.origin ? " ← " + byName(r.finds.origin) : "") +
          (r.finds.fromEpoch ? " · " + t("table.byEpoch") : ""))} ` +
        `<span class="tv-tag">${escapeHtml(t("table.preview"))}</span>`
      : "—";
  };
  // what surrounds the table: how to start the bridge, and what s3Dgraphy said
  const notes = (): string => {
    if (cs.status === "off")
      return `<p class="tv-lead"><b>${escapeHtml(t("table.chronOff"))}.</b> ` +
        `${escapeHtml(t("table.chronOffHow"))}</p>`;
    if (cs.status === "ok" && cs.warnings.length)
      return `<details class="tv-lead"><summary>${escapeHtml(
        t("table.chronWarnings", { n: String(cs.warnings.length) }))}</summary><ul>` +
        cs.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("") + `</ul></details>`;
    return "";
  };
  return { prop, finds, notes };
}

function chronTableHtml(rows: ChronRowT[], cs: ChronState): string {
  const c = chronCells(cs);
  return `<div class="tv-pad"><p class="tv-lead">${escapeHtml(t("table.chronLead"))}</p>${c.notes()}` +
    `<table class="emdata-table tv-table"><thead><tr><th>${escapeHtml(t("table.col.unit"))}</th>` +
    `<th>${escapeHtml(t("table.col.epoch"))}</th><th>${escapeHtml(t("table.col.written"))}</th>` +
    `<th>${escapeHtml(t("table.col.finds"))}</th><th>${escapeHtml(t("table.col.propagated"))}</th></tr></thead><tbody>` +
    rows.map((r) => `<tr data-id="${escapeAttr(r.node.id)}"${r.node.id === currentRowOf() ? ' class="emdata-current"' : ""}>` +
      `<td class="tv-id">${escapeHtml(nm(r.node))}</td><td>${escapeHtml(r.epoch || "—")}</td>` +
      `<td class="tv-num tv-w">${r.written ?? `<span class="tv-d">${escapeHtml(t("table.nothing"))}</span>`}</td>` +
      `<td class="tv-num">${c.finds(r)}</td><td class="tv-num">${c.prop(r)}</td></tr>`).join("") +
    `</tbody></table></div>`;
}

function chronCardsHtml(rows: ChronRowT[], cs: ChronState): string {
  const c = chronCells(cs);
  return `<div class="tv-pad"><p class="tv-lead">${escapeHtml(t("table.chronLead"))}</p>${c.notes()}<div class="tv-cols">` +
    rows.map((r) => `<div class="tv-card" data-id="${escapeAttr(r.node.id)}"><h3>${escapeHtml(nm(r.node))}</h3>` +
      `<div class="tv-f"><span>${escapeHtml(t("table.col.written"))}</span><span class="tv-num">${r.written ?? escapeHtml(t("table.nothing"))}</span></div>` +
      `<div class="tv-f"><span>${escapeHtml(t("table.col.finds"))}</span><span class="tv-num">${c.finds(r)}</span></div>` +
      `<div class="tv-f"><span>${escapeHtml(t("table.col.propagated"))}</span><span class="tv-num">${c.prop(r)}</span></div></div>`).join("") +
    `</div></div>`;
}

function chainHtml(c: Chain): string {
  return `<div class="tv-chain"><div><span class="tv-tag">${escapeHtml(String(c.prop.name || ""))}</span>` +
    `<b>${escapeHtml(c.value || "—")}</b></div>` +
    (c.combiner ? `<div><span class="tv-ar">←</span>${link(c.combiner)}</div>` : "") +
    (c.extractors.length ? `<div><span class="tv-ar">←</span>${c.extractors.map(link).join(" · ")}` +
      (c.authors.length ? ` <span class="tv-d">${escapeHtml(c.authors.map(nm).join(", "))}</span>` : "") + `</div>` : "") +
    (c.docs.length ? `<div><span class="tv-ar">←</span>${c.docs.map(link).join(" · ")}</div>` : "") +
    `</div>`;
}

function unitCardsHtml(cs: ReturnType<typeof unitCards>): string {
  return `<div class="tv-pad"><p class="tv-lead">${escapeHtml(t("table.provLead"))}</p><div class="tv-cols">` +
    cs.map((c) => `<div class="tv-card" data-id="${escapeAttr(c.node.id)}"><h3>${escapeHtml(nm(c.node))}</h3>` +
      `<div class="tv-meta"><span class="tv-tag">${escapeHtml(c.node.node_type)}</span>` +
      `<span class="tv-tag">${escapeHtml(c.epoch || "—")}</span>${c.hasPd ? '<span class="tv-tag pd">PD</span>' : ""}</div>` +
      (c.chains.length ? c.chains.map(chainHtml).join("")
        : `<p class="tv-d">${escapeHtml(t("table.noProps"))}</p>`) + `</div>`).join("") +
    `</div></div>`;
}

function docCardsHtml(cs: ReturnType<typeof docCards>, g: DocumentStore["doc"]["graph"]): string {
  // R2 · each card says where its document's files are, file by file
  const files = (id: string): string => {
    const ids = filesOfDocument(g, id);
    return ids.length ? `<div class="tv-f fs-files-card"><span>${escapeHtml(t("dcard.files"))}</span>` +
      `<span>${docFilesHtml(ids, (x) => describeFile(g, x))}</span></div>` : "";
  };
  return `<div class="tv-pad"><p class="tv-lead">${escapeHtml(t("table.docsLead"))}</p><div class="tv-cols">` +
    cs.map((c) => `<div class="tv-card" data-id="${escapeAttr(c.node.id)}"><h3>${escapeHtml(nm(c.node))} ` +
      `<span class="tv-tag">${escapeHtml(t("table.master"))}</span></h3>` +
      `<p class="tv-desc">${escapeHtml(String(c.node.description ?? ""))}</p>` + files(c.node.id) +
      `<div class="tv-eyebrow">${escapeHtml(t("table.uses", { n: String(c.uses) }))}</div>` +
      // DEV30 U4 · from the card to the node: select it and centre it in the Matrix
      `<button class="tv-act" type="button" data-show-matrix="${escapeAttr(c.node.id)}">${escapeHtml(t("table.showInMatrix"))}</button>` +
      c.owners.map((o, i) => `<div class="tv-chain"><div><span class="tv-tag">${escapeHtml(t("table.instance", { n: String(i + 1) }))}</span>` +
        `${link(o.unit)} <span class="tv-d">· ${escapeHtml(o.extractors.map(nm).join(", "))}</span></div></div>`).join("") +
      `</div>`).join("") + `</div></div>`;
}

/** CAMPAGNA · the correction of one warning, as the issue describes it: a menu,
 *  a field with its button, or one button. Its controls never pick the row. */
function fixHtml(i: ViewCtx["issues"][number]): string {
  const f = i.fix;
  if (!f) return "";
  const id = escapeAttr(i.id);
  if (f.kind === "pick") {
    const groups = [...new Set(f.options.map((o) => o.group ?? ""))];
    const opt = (o: { value: string; label: string }) => `<option value="${escapeAttr(o.value)}">${escapeHtml(o.label)}</option>`;
    const body = groups.length > 1 || groups[0]
      ? groups.map((g) => `<optgroup label="${escapeAttr(g)}">${f.options.filter((o) => (o.group ?? "") === g).map(opt).join("")}</optgroup>`).join("")
      : f.options.map(opt).join("");
    return `<span class="wfix"><select data-issue-fix="${id}"><option value="">${escapeHtml(f.placeholder)}</option>${body}</select></span>`;
  }
  if (f.kind === "rename")
    return `<span class="wfix"><input data-issue-fixin="${id}" value="${escapeAttr(f.value)}" aria-label="${escapeAttr(t("issues.fixNewName"))}">` +
      `<button class="tv-act" type="button" data-issue-fixbtn="${id}">${escapeHtml(f.label)}</button></span>`;
  return `<span class="wfix"><button class="tv-act" type="button" data-issue-fixbtn="${id}">${escapeHtml(f.label)}</button></span>`;
}

/** TRADUZIONI · «Verificati»: the signatures, newest first. A row picks the
 *  node (for a translation, the node it translates). */
function verifiedTableHtml(rows: NonNullable<ViewCtx["verified"]>, tabs: string): string {
  return `<div class="tv-pad">${tabs}<p class="tv-lead">${escapeHtml(t("issues.doneLead"))}</p>` +
    `<table class="emdata-table tv-table tv-verified"><thead><tr><th>${escapeHtml(t("table.col.node"))}</th>` +
    `<th>${escapeHtml(t("issues.col.what"))}</th><th>${escapeHtml(t("issues.col.by"))}</th><th>${escapeHtml(t("issues.col.at"))}</th></tr></thead><tbody>` +
    (rows.length ? rows.map((r) =>
      `<tr class="tv-issue" data-id="${escapeAttr(r.of ?? r.node)}" data-verified="${escapeAttr(r.node)}">` +
      `<td class="tv-id">${escapeHtml(r.name)}</td><td>${escapeHtml(r.what)}</td>` +
      `<td class="tv-num">${escapeHtml(r.by)}${r.orcid ? ` <a href="https://orcid.org/${escapeAttr(r.orcid)}" target="_blank" rel="noreferrer noopener" data-orcid>${escapeHtml(r.orcid)}</a>` : ""}</td>` +
      `<td class="tv-num">${escapeHtml(r.at.slice(0, 16).replace("T", " "))}</td></tr>`).join("")
      : `<tr><td colspan="4" class="tv-ok">${escapeHtml(t("issues.doneNone"))}</td></tr>`) +
    `</tbody></table></div>`;
}

/** W2 · the groups the reader has opened (rule + message), kept across redraws */
const openIssueGroups = new Set<string>();
/** W2 · a row's message with its node's name taken out: «USM05: no documented
 *  property» and «USM07: no documented property» are the same sentence */
function issueSentence(i: ViewCtx["issues"][number], ix: ReturnType<typeof indexOf>): string {
  const name = i.node ? nm(ix.byId.get(i.node)) : "";
  let txt = i.txt;
  if (name && name !== "—") txt = txt.split(name).join("…");
  return txt.replace(/^…\s*[:·—-]\s*/, "").trim();
}
/** W2 · rows that say the same thing under the same rule, grouped from this many */
const GROUP_FROM = 3;

/** MICRO-PT145 · the notes: the text, what it speaks of, who, when, the state */
function notesTableHtml(rows: NoteRow[], all: number): string {
  const act = (what: string, label: string, on = true): string =>
    `<button class="tv-act" type="button" data-notes-act="${what}"${on ? "" : " disabled"}>${escapeHtml(label)}</button>`;
  const bar = `<span class="tv-bulkbar">` +
    `<label class="tv-check"><input type="checkbox" data-notes-act="hide"${notesTools?.hidden() ? " checked" : ""}> ${escapeHtml(t("note.hideResolved"))}</label>` +
    act("xlsx", t("note.export", { fmt: "xlsx" }), all > 0) + act("csv", t("note.export", { fmt: "csv" }), all > 0) + `</span>`;
  const about = (r: NoteRow): string =>
    [...r.about.map((a) => `<button class="tv-link" type="button" data-go="${escapeAttr(a.id)}">${escapeHtml(a.name)}</button>` +
      (a.epochs.length && a.node_type !== "EpochNode" ? ` <span class="tv-d">${escapeHtml(a.epochs.map((e) => e.name).join(", "))}</span>` : "")),
     ...r.elsewhere.map((l) => escapeHtml(`${l.graph_id} / ${l.node_id}`)),
     ...r.removed.map((a) => `<span class="tv-d">${escapeHtml(t("note.wasAbout", { name: a.name }))}</span>`)].join("<br>")
    || `<span class="tv-d">${escapeHtml(t("note.loose"))}</span>`;
  const body = rows.map((r) => `<tr data-id="${escapeAttr(r.id)}" data-note-state="${r.state}">` +
    `<td class="tv-msg tv-notetext">${escapeHtml(r.text || t("note.empty"))}</td><td>${about(r)}</td>` +
    `<td>${escapeHtml(r.authors.map((a) => a.name).join(", ") || "—")}</td><td class="tv-num">${escapeHtml(r.date ?? "—")}</td>` +
    `<td>${escapeHtml(t(`note.state.${r.state}`))}</td>` +
    `<td class="tv-fix"><button class="tv-act" type="button" data-note-toggle="${escapeAttr(r.id)}">${escapeHtml(t(r.state === "open" ? "note.resolve" : "note.reopen"))}</button></td></tr>`);
  return `<div class="tv-pad"><div class="tv-leadrow"><p class="tv-lead">${escapeHtml(t("table.note.Notes"))}</p>${bar}</div>` +
    `<table class="emdata-table tv-table tv-notes"><thead><tr>` +
    ["note.text", "note.about", "table.fx.author", "note.date", "table.fx.state"].map((k) => `<th>${escapeHtml(t(k))}</th>`).join("") +
    `<th>${escapeHtml(t("note.action"))}</th></tr></thead><tbody>` +
    (body.join("") || `<tr><td colspan="6" class="tv-ok">${escapeHtml(t(all ? "note.noneHere" : "note.none"))}</td></tr>`) + `</tbody></table></div>`;
}

function issuesTableHtml(rows: ViewCtx["issues"], ctx: ViewCtx, ix: ReturnType<typeof indexOf>, tabs = ""): string {
  void ctx;
  const ico = sevIcon;
  // CATENA · «Verifica tutti» over the rows ON SCREEN (the filters decide which)
  const bulkRows = rows.filter((i) => i.bulk && i.node);
  const bulkKeys = [...new Set(bulkRows.map((i) => i.bulk!.key))];
  const bulkBtns = bulkKeys.map((k) => {
    const rs = bulkRows.filter((i) => i.bulk!.key === k);
    const nodes = [...new Set(rs.map((i) => i.node))].join(" ");
    return rs.length > 1 ? `<button class="tv-act" type="button" data-issue-bulk="${escapeAttr(k)}" data-nodes="${escapeAttr(nodes)}">${escapeHtml(rs[0].bulk!.label(rs.length))}</button>` : "";
  }).join(" ");
  // W1 · the warnings first, then the hints (stable inside each severity)
  const rank = (s: string): number => (s === "error" ? 0 : s === "warn" ? 1 : 2);
  const sorted = rows.map((r, k) => ({ r, k })).sort((a, b) => rank(a.r.sev) - rank(b.r.sev) || a.k - b.k).map((x) => x.r);
  const ruleLabel = (rule: string): string =>
    t(`issues.rule.${rule}`) === `issues.rule.${rule}` ? rule : t(`issues.rule.${rule}`);
  const rowHtml = (i: ViewCtx["issues"][number], group = ""): string =>
    `<tr class="tv-issue${group ? " tv-grouped" : ""}"${i.node ? ` data-id="${escapeAttr(i.node)}"` : ""} data-rule="${escapeAttr(i.rule)}"` +
    `${group ? ` data-group="${escapeAttr(group)}"${openIssueGroups.has(group) ? "" : " hidden"}` : ""}${i.node && pickedIssueNodes.has(i.node) ? ` aria-selected="true"` : ""}>` +
    `<td class="tv-pick">${i.node ? `<input type="checkbox" data-issue-pick="${escapeAttr(i.node)}"${pickedIssueNodes.has(i.node) ? " checked" : ""} aria-label="${escapeAttr(t("issues.pickRow"))}">` : ""}</td>` +
    `<td><span class="sevtag ${i.sev}">${ico(i.sev)} ${escapeHtml(t(`issues.sev.${i.sev}`))}</span></td>` +
    `<td class="tv-rule">${escapeHtml(ruleLabel(i.rule))}</td>` +
    `<td class="tv-id">${i.node ? escapeHtml(nm(ix.byId.get(i.node))) : "—"}</td>` +
    `<td class="tv-msg">${escapeHtml(i.txt)}</td>` +
    `<td class="tv-fix">${i.action ? `<button class="tv-act" type="button" data-issue-act="${escapeAttr(i.id)}">${escapeHtml(i.action.label)}</button>` : ""}${fixHtml(i)}` +
    `${i.rule === "note" || !notesTools ? "" : `<button class="tv-act tv-addnote" type="button" data-issue-note="${escapeAttr(i.id)}" title="${escapeAttr(t("note.fromIssue"))}">+ ${escapeHtml(t("note.one"))}</button>`}</td></tr>`;
  // W2 · the same sentence under the same rule, many times: ONE row that says
  // how many, opened on request, with the one gesture for all when there is one
  const groups = new Map<string, ViewCtx["issues"]>();
  for (const i of sorted) {
    const key = `${i.sev}|${i.rule}|${issueSentence(i, ix)}`;
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  const done = new Set<string>();
  const body: string[] = [];
  for (const i of sorted) {
    const key = `${i.sev}|${i.rule}|${issueSentence(i, ix)}`;
    const g = groups.get(key)!;
    if (g.length < GROUP_FROM) { body.push(rowHtml(i)); continue; }
    if (done.has(key)) continue;
    done.add(key);
    const open = openIssueGroups.has(key);
    const bulk = g.filter((x) => x.bulk && x.node);
    const all = bulk.length > 1
      ? ` <button class="tv-act" type="button" data-issue-bulk="${escapeAttr(bulk[0].bulk!.key)}" data-nodes="${escapeAttr([...new Set(bulk.map((x) => x.node))].join(" "))}">${escapeHtml(bulk[0].bulk!.label(bulk.length))}</button>`
      : "";
    const gNodes = [...new Set(g.map((x) => x.node).filter(Boolean))];
    const gAll = gNodes.length > 0 && gNodes.every((x) => pickedIssueNodes.has(x));
    body.push(`<tr class="tv-issue-group" data-group="${escapeAttr(key)}">` +
      `<td class="tv-pick">${gNodes.length ? `<input type="checkbox" data-issue-pick-many="${escapeAttr(gNodes.join(" "))}"${gAll ? " checked" : ""} aria-label="${escapeAttr(t("issues.pickGroup"))}">` : ""}</td>` +
      `<td><span class="sevtag ${i.sev}">${ico(i.sev)} ${escapeHtml(t(`issues.sev.${i.sev}`))}</span></td>` +
      `<td class="tv-rule">${escapeHtml(ruleLabel(i.rule))}</td>` +
      `<td class="tv-id" colspan="2"><button class="tv-group-toggle" type="button" data-issue-group="${escapeAttr(key)}" aria-expanded="${open}">` +
      `${open ? "▾" : "▸"} ${escapeHtml(t("issues.groupOf", { n: String(g.length), what: issueSentence(i, ix) }))}</button></td>` +
      `<td class="tv-fix">${all}</td></tr>`);
    for (const x of g) body.push(rowHtml(x, key));
  }
  // MICRO-RITOCCHI-CHIARI p.2b · picked by hand: a bar of verbs over them
  const shownNodes = [...new Set(rows.map((i) => i.node).filter(Boolean))];
  for (const id of [...pickedIssueNodes]) if (!ix.byId.has(id)) pickedIssueNodes.delete(id);
  const picked = [...pickedIssueNodes];
  const allShown = shownNodes.length > 0 && shownNodes.every((x) => pickedIssueNodes.has(x));
  const pickBar = picked.length
    ? `<div class="tv-pickbar" data-issue-pickbar="${picked.length}"><span>${escapeHtml(t("issues.picked", { n: String(picked.length) }))}</span>` +
      `<button class="tv-act" type="button" data-issues-verb="author">${escapeHtml(t("issues.assignAuthor"))}</button>` +
      `<button class="tv-act" type="button" data-issues-verb="select">${escapeHtml(t("issues.selectPicked"))}</button>` +
      `<button class="tv-act" type="button" data-issues-verb="clear">${escapeHtml(t("issues.unpick"))}</button></div>`
    : "";
  // MICRO-UX6 (E.D., p.64: «Verify all» «va qui con gli altri pulsanti») · the
  // gestures for all in ONE group beside the sentence: inside the sentence's
  // 76ch they wrapped, the last one alone on the next line
  const bulkBar = bulkBtns.trim() ? `<span class="tv-bulkbar" data-issue-bulkbar>${bulkBtns}</span>` : "";
  return `<div class="tv-pad">${tabs}<div class="tv-leadrow"><p class="tv-lead">${escapeHtml(t("issues.lead"))}</p>${bulkBar}</div>` +
    `${issuesElsewhere() ? `<p class="tv-lead" data-issues-elsewhere>${escapeHtml(issuesElsewhere()!)}</p>` : ""}${pickBar}` +
    `<table class="emdata-table tv-table tv-issues"><thead><tr>` +
    `<th class="tv-pick"><input type="checkbox" data-issue-pick-many="${escapeAttr(shownNodes.join(" "))}"${allShown ? " checked" : ""} aria-label="${escapeAttr(t("issues.pickAll"))}" title="${escapeAttr(t("issues.pickAll"))}"></th>` +
    `<th>${escapeHtml(t("table.fx.sev"))}</th>` +
    `<th>${escapeHtml(t("table.fx.rule"))}</th><th>${escapeHtml(t("table.col.node"))}</th>` +
    `<th>${escapeHtml(t("table.col.msg"))}</th><th>${escapeHtml(t("issues.fixCol"))}</th></tr></thead><tbody>` +
    (rows.length ? body.join("")
      : `<tr><td colspan="6" class="tv-ok">${escapeHtml(t("issues.none"))}</td></tr>`) +
    `</tbody></table></div>`;
}

// ── wiring ──────────────────────────────────────────────────────────────────
/** `part`: MICRO-PT111 · the rows of a slice added later (`addSlice`), wired
 *  before they enter the page — the bar, the tabs and the hint are the
 *  first drawing's, and the sheet's rows (`memo`) are read once per drawing */
function wireBody(host: EmDataHost, store: DocumentStore, st: TableState,
                  part?: HTMLElement, memo: { sheetRows?: Set<string> } = {}): void {
  const scope: HTMLElement = part ?? host.body;
  if (!part) wireBar(host, st);
  wireRows(host, store, st, scope, !part, memo);
}
function wireBar(host: EmDataHost, st: TableState): void {
  const body = host.body;
  const win = host.win;
  // the filter row: in the window's bar, or at the top of the body
  const fb = host.bar ?? body;
  const fq = fb.querySelector<HTMLInputElement>(".fq");
  fq?.addEventListener("input", () => setEmDataFilter(fq.value, win));
  fq?.addEventListener("pointerdown", (e) => e.stopPropagation());
  // the arrows move the rows (p.4), not the caret: inside the field they stay the field's
  fq?.addEventListener("keydown", (e) => e.stopPropagation());
  fb.querySelectorAll<HTMLButtonElement>("[data-fpop]").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const key = b.dataset.fpop!;
      const same = pop && pop.win === (win?.id ?? "") && pop.key === key;
      pop = same ? null : { win: win?.id ?? "", key, q: "" };
      renderEmData();
      document.querySelector<HTMLInputElement>(".fpop .fpq")?.focus();
    }));
  fb.querySelectorAll<HTMLButtonElement>("[data-ftok]").forEach((b) =>
    b.addEventListener("click", () => {
      const [key, v] = b.dataset.ftok!.split("|");
      const f = { ...st.f, [key]: v === "*" ? [] : (st.f[key] ?? []).filter((x) => x !== v) };
      patchState(win, { f });
      renderEmData();
    }));
  fb.querySelector<HTMLButtonElement>("[data-fclear]")?.addEventListener("click", () => {
    // the column filters of this window's tables too (table-tools keeps them)
    for (const c of columnFiltersOn(body) as Array<HTMLInputElement | HTMLSelectElement>) {
      c.value = "";
      c.dispatchEvent(new Event(c instanceof HTMLSelectElement ? "change" : "input"));
    }
    patchState(win, { q: "", f: {} });
    closePop();
    renderEmData();
  });
}
function wireRows(host: EmDataHost, store: DocumentStore, st: TableState, scope: HTMLElement,
                  whole: boolean, memo: { sheetRows?: Set<string> }): void {
  const body = host.body;
  const win = host.win;
  // a node named anywhere in a view (a card, a link, a computed row) is a pick
  scope.querySelectorAll<HTMLElement>("[data-go]").forEach((el) =>
    el.addEventListener("click", (e) => { e.stopPropagation(); onRowPicked(el.dataset.go!); }));
  // MICRO-VIEWER-UNICO p.6 · a combiner's «n interpretations»: the Interpretations
  // sheet of THIS window, filtered on that combiner (the column filter, as by hand)
  scope.querySelectorAll<HTMLElement>("[data-ledger-show]").forEach((el) =>
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const name = el.dataset.ledgerShow!;
      setSheet("Interpretations", win);
      const at = (tries: number) => requestAnimationFrame(() => {
        const tb = host.body.querySelector<HTMLTableElement>("table.ledger-int");
        if (tb?.dataset.tt === "1") setColumnFilter(tb, t("ledger.col.combiner"), name);
        else if (tries > 0) at(tries - 1);
      });
      at(10);
    }));
  // MICRO-PT145 · the notes: export, hide the resolved, resolve or reopen one; a warning's «+ note»
  scope.querySelectorAll<HTMLElement>("[data-notes-act]").forEach((el) => {
    el.addEventListener("click", (e) => e.stopPropagation());
    if (el.dataset.notesAct === "hide") el.addEventListener("change", () => notesTools?.hide((el as HTMLInputElement).checked));
    else el.addEventListener("click", () => notesTools?.export(el.dataset.notesAct as "xlsx" | "csv", st.f.state?.length === 1 ? st.f.state[0] : null));
  });
  scope.querySelectorAll<HTMLElement>("[data-note-toggle]").forEach((el) =>
    el.addEventListener("click", (e) => { e.stopPropagation(); notesTools?.toggle(el.dataset.noteToggle!); }));
  scope.querySelectorAll<HTMLElement>("[data-issue-note]").forEach((el) =>
    el.addEventListener("click", (e) => { e.stopPropagation(); notesTools?.fromIssue(el.dataset.issueNote!, e.clientX, e.clientY); }));
  scope.querySelectorAll<HTMLElement>("[data-show-matrix]").forEach((el) =>
    el.addEventListener("click", (e) => { e.stopPropagation(); onShowInMatrix(el.dataset.showMatrix!); }));
  // MICRO-SPAZIO-COMPATTO p.8 / p.10 · the models' eye, «solo con proxy»
  if (scope.querySelector("[data-mdl-eye], [data-only-proxy]")) {
    const mctx = getSpace()?.ctx;
    scope.querySelectorAll<HTMLElement>("[data-mdl-eye]").forEach((el) =>
      el.addEventListener("click", (e) => { e.stopPropagation(); mctx?.toggleEye?.(el.dataset.mdlEye!); }));
    scope.querySelectorAll<HTMLInputElement>("[data-only-proxy]").forEach((el) => {
      el.addEventListener("click", (e) => e.stopPropagation());
      el.addEventListener("change", () => mctx?.setOnlyWithProxy?.(el.checked));
    });
  }
  scope.querySelectorAll<HTMLElement>("[data-open-doc]").forEach((el) =>
    el.addEventListener("click", (e) => { e.stopPropagation(); onOpenDoc(el.dataset.openDoc!, el); }));
  scope.querySelectorAll<HTMLElement>("[data-id]").forEach((el) =>
    el.addEventListener("click", (e) => {
      if (el.matches("tr.tv-issue") && !el.dataset.verified && (e.metaKey || e.ctrlKey || e.shiftKey)
          && !(e.target as HTMLElement).closest("button, a, input, select")) {
        const id = el.dataset.id!;
        if (pickedIssueNodes.has(id)) pickedIssueNodes.delete(id); else pickedIssueNodes.add(id);
        renderEmData();
        return;
      }
      setCurrentRow(el.dataset.id!);
      onRowPicked(el.dataset.id!);
    }));
  // MICRO-PT11 · the Review's tabs above the warnings
  {
    const outer = whole && st.sheet === "Issues" ? issuesOuter?.(win) ?? null : null;
    if (outer) wireOuterTabs(body, outer);
  }
  scope.querySelectorAll<HTMLButtonElement>("[data-issues-tab]").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      if (win) setWinCurrent(win, "table.issuesTab", b.dataset.issuesTab === "done" ? "done" : null);
      renderEmData();
    }));
  scope.querySelectorAll<HTMLAnchorElement>("a[data-orcid]").forEach((a) =>
    a.addEventListener("click", (e) => e.stopPropagation()));
  scope.querySelectorAll<HTMLButtonElement>("[data-issue-act]").forEach((b) =>
    b.addEventListener("click", (e) => { e.stopPropagation(); runIssueAction(b.dataset.issueAct!); }));
  // CAMPAGNA · the Fix column: its controls are not a pick of the row
  scope.querySelectorAll<HTMLElement>(".wfix").forEach((el) => {
    el.addEventListener("click", (e) => e.stopPropagation());
    el.addEventListener("pointerdown", (e) => e.stopPropagation());
  });
  scope.querySelectorAll<HTMLSelectElement>("select[data-issue-fix]").forEach((sel) =>
    sel.addEventListener("change", () => { if (sel.value) runIssueFix(sel.dataset.issueFix!, sel.value); }));
  scope.querySelectorAll<HTMLButtonElement>("[data-issue-fixbtn]").forEach((b) =>
    b.addEventListener("click", () => {
      const id = b.dataset.issueFixbtn!;
      const input = body.querySelector<HTMLInputElement>(`input[data-issue-fixin="${CSS.escape(id)}"]`);
      runIssueFix(id, input ? input.value : "");
    }));
  scope.querySelectorAll<HTMLInputElement>("input[data-issue-fixin]").forEach((inp) =>
    inp.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); runIssueFix(inp.dataset.issueFixin!, inp.value); }
    }));
  // W2 · open / close a group of the same sentence
  scope.querySelectorAll<HTMLButtonElement>("[data-issue-group]").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const key = b.dataset.issueGroup!;
      if (openIssueGroups.has(key)) openIssueGroups.delete(key); else openIssueGroups.add(key);
      renderEmData();
    }));
  // MICRO-RITOCCHI-CHIARI p.2b · pick rows by hand (a box, a group's box, all
  // the rows on screen; ⌘/Shift-click on a row), then a verb over them
  scope.querySelectorAll<HTMLInputElement>("[data-issue-pick], [data-issue-pick-many]").forEach((cb) => {
    cb.addEventListener("click", (e) => e.stopPropagation());
    cb.addEventListener("change", () => {
      const ids = cb.dataset.issuePick ? [cb.dataset.issuePick] : (cb.dataset.issuePickMany ?? "").split(" ").filter(Boolean);
      for (const id of ids) if (cb.checked) pickedIssueNodes.add(id); else pickedIssueNodes.delete(id);
      renderEmData();
    });
  });
  scope.querySelectorAll<HTMLButtonElement>("[data-issues-verb]").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const verb = b.dataset.issuesVerb!;
      if (verb === "clear") { pickedIssueNodes.clear(); renderEmData(); return; }
      runIssuesPicked(verb, [...pickedIssueNodes]);
    }));
  scope.querySelectorAll<HTMLButtonElement>("[data-issue-bulk]").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      runIssueBulk(b.dataset.issueBulk!, (b.dataset.nodes ?? "").split(" ").filter(Boolean));
    }));

  // the editable sheets: cell editors, row selection, delete
  const sheet = st.sheet as SheetKey;
  // MICRO-CRONO-MULTIPLA p.2 · with ⌘/Alt the cell's edit goes to every selected
  // node that is a row of this sheet (the others are skipped and counted)
  const edits = scope.querySelectorAll<HTMLElement>("[data-edit]");
  const sheetRows = edits.length
    ? (memo.sheetRows ??= new Set(buildTable(store, sheet, volatileProvider).rows.map((r) => r.id)))
    : new Set<string>();
  const isRow = (n: { id: string }): boolean => sheetRows.has(n.id);
  const scopeOf = (rowId: string): MultiScope => {
    const sel = getSelection().filter((id) => !!store.node(id));
    return { store, active: rowId, selection: sel.includes(rowId) ? sel : [rowId],
             log: (msg, ids) => onMultiLog?.(msg, ids, store) };
  };
  if (edits.length && whole) {
    const active = getSelection().find((id) => sheetRows.has(id));
    const h = active ? multiHint(scopeOf(active), isRow) : null;
    if (h) { h.classList.add("emdata-multi-hint"); body.prepend(h); }
  }
  edits.forEach((el) => {
    const rowId = el.getAttribute("data-row")!;
    const colKey = el.getAttribute("data-col")!;
    const colLabel = el.closest("table")?.querySelector(`th[data-col="${CSS.escape(colKey)}"]`)?.textContent?.trim() || colKey;
    const commit = (): void => {
      const value = (el as HTMLInputElement | HTMLSelectElement).value;
      if (NOT_MULTI_COLUMNS.has(colKey)) applyEdit(store, sheet, rowId, colKey, value);
      else commitField(scopeOf(rowId), rowId, colLabel, isRow, (id) => { applyEdit(store, sheet, id, colKey, value); });
    };
    el.addEventListener("change", commit);
    if (!NOT_MULTI_COLUMNS.has(colKey)) {
      el.dataset.multiField = colLabel;
      confirmOnMultiEnter(el as HTMLInputElement | HTMLSelectElement, commit);
    }
    if (el.tagName !== "SELECT")
      el.addEventListener("keydown", (e) => {
        if ((e as KeyboardEvent).key === "Enter") (el as HTMLInputElement).blur();
      });
  });
  const markCurrent = (rowId: string | null): void => {
    setCurrentRow(rowId);
    body.querySelectorAll("tr.emdata-current").forEach((r) => r.classList.remove("emdata-current"));
    if (rowId) body.querySelector(`tr[data-row="${CSS.escape(rowId)}"]`)?.classList.add("emdata-current");
  };
  scope.querySelectorAll<HTMLTableRowElement>("tr[data-row]").forEach((tr) => {
    tr.addEventListener("mousedown", () => markCurrent(tr.getAttribute("data-row")));
    tr.addEventListener("contextmenu", (e) => {
      const id = tr.getAttribute("data-row");
      if (!onRowMenu || !id || (e.target as HTMLElement).closest("input, select, textarea")) return;
      e.preventDefault();
      onRowMenu(id, e.clientX, e.clientY);
    });
  });
  // MICRO-VIEWER-UNICO p.6 · the three read-only sheets: a click on a row (not
  // on one of its buttons) selects its node — the Viewer and the Inspector follow
  scope.querySelectorAll<HTMLTableRowElement>("table.ledger-table tr[data-row]").forEach((tr) =>
    tr.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).closest("button, a, input, select")) return;
      onRowPicked(tr.dataset.row!);
    }));
  scope.querySelectorAll<HTMLButtonElement>("[data-pick]").forEach((btn) => {
    const rowId = btn.getAttribute("data-pick")!;
    btn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      // p.4 · the gutter's pick gives the table the keyboard (↑ ↓), not the button
      body.focus({ preventScroll: true });
      markCurrent(rowId);
      onRowPicked(rowId);
    });
    btn.addEventListener("click", (e) => e.preventDefault());
  });
  scope.querySelectorAll<HTMLButtonElement>("[data-del]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.getAttribute("data-del")!;
      const name = String(store.node(id)?.name || id);
      deleteRow(store, id);
      onDeleted?.(name, store);
    };
  });
}

function renderCell(col: Column, rowId: string, value: string, depth = 0, meta?: CellMeta): string {
  const e = col.editor;
  const pad = depth ? ` style="padding-left:${10 + depth * 20}px"` : "";
  const lead = depth ? `<span class="tv-d">└ </span>` : "";
  const common = `data-edit data-row="${escapeAttr(rowId)}" data-col="${escapeAttr(col.key)}"`;
  // MICRO-A-PROPRIO-EREDITATO · own in plain ink, inherited in orange with «da <nodo>»
  if (meta)
    return `<td class="emdata-ro tv-prov${meta.inherited ? " tv-prov-inherited" : ""}" title="${escapeAttr(meta.title)}" data-prov-level="${escapeAttr(meta.level)}" data-prov-origin="${escapeAttr(meta.origin)}">${escapeHtml(value)}${meta.inherited && value ? ` <span class="tv-prov-from">${escapeHtml(meta.from)}</span>` : ""}</td>`;
  if (e.kind === "readonly")
    return `<td class="emdata-ro"${pad}>${lead}${escapeHtml(value)}</td>`;
  if (e.kind === "select") {
    const opts = e.options.map((o) =>
      `<option value="${escapeAttr(o.value)}"${o.value === value ? " selected" : ""}>${escapeHtml(o.label)}</option>`).join("");
    return `<td${pad}>${lead}<select ${common}>${opts}</select></td>`;
  }
  return `<td${pad}>${lead}<input ${common} type="${e.kind === "number" ? "number" : "text"}" value="${escapeAttr(value)}" /></td>`;
}

// ── add-claim affordance (Claims sheet) ─────────────────────────────────────
function toggleClaimForm(store: DocumentStore, root: HTMLElement): void {
  const slot = root.querySelector<HTMLElement>(".emdata-claimform-slot");
  if (!slot) return;
  if (slot.firstChild) {
    slot.innerHTML = "";
    return;
  }
  const units = store.doc.graph.nodes.filter(
    (n) =>
      n.node_type &&
      (n.node_type === "EpochNode" ||
        n.node_type === "epoch" ||
        /^(US|USV|USD|USN|SF|SE|VSF|RSF|UL|BR|ser)/.test(n.node_type)),
  );
  const opts = units
    .map((u) => `<option value="${escapeAttr(u.id)}">${escapeHtml(String(u.name ?? u.id))}</option>`)
    .join("");
  // AUDIT C · no ids: with two tables open the form appeared twice and
  // `#cf-add` found the first one; each form's fields are read inside it
  slot.innerHTML = `<div class="emdata-claimform">
    <label>${escapeHtml(t("claim.target"))} <select data-cf="target">${opts}</select></label>
    <label>${escapeHtml(t("claim.property"))} <input data-cf="prop" placeholder="${escapeAttr(t("claim.propertyEg"))}" /></label>
    <label>${escapeHtml(t("claim.value"))} <input data-cf="value" placeholder="${escapeAttr(t("claim.valueEg"))}" /></label>
    <button data-cf="add">${escapeHtml(t("claim.add"))}</button>
  </div>`;
  const cf = <T extends HTMLElement>(k: string) => slot.querySelector<T>(`[data-cf="${k}"]`);
  cf<HTMLButtonElement>("add")!.onclick = () => {
    const target = cf<HTMLSelectElement>("target")?.value;
    const prop = cf<HTMLInputElement>("prop")?.value.trim();
    const value = cf<HTMLInputElement>("value")?.value.trim();
    if (!target || !prop) return;
    addQualiaClaim(store, target, prop, value ?? "");
    slot.innerHTML = "";
  };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
function escapeAttr(s: string): string {
  return escapeHtml(s);
}
