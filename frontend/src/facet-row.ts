/**
 * MICRO-PT86 (E.D., 20 Dec 2026, F1–F4) · «GUARDA COME:» — THE ROW OF THE FACETS
 * at the top of the graph window, without exploding it.
 *
 * A facet is a way of looking at the one graph: which families of nodes count,
 * by which rule they are laid out. It is also a RULE (the Matrix wants units in
 * an epoch and a chain of `is_after`; the HDT wants the HC1–HC2 chain), so each
 * facet knows HOW FULL the graph makes it — the same idea as the mapper's
 * coverage (covered / all): a bar and a word or a number beside its name. An
 * empty facet opens all the same, with one line that says what is missing and
 * the gesture to begin (F3); the selection stays when the facet changes (F4).
 *
 * The facets of this build:
 *   · public: Matrix, Graph, HDT (the HDT-O chain is public in s3Dgraphy and
 *     drawn by the Graph since PT80), DTC (MICRO-PT143: the facets above the
 *     views — the chain of digital making, its fullness counted in passages);
 *   · EMBARGO (the lab only, `LAB` + `featureOn`): Work (`functional-matrix`:
 *     the works in time, the Graph filtered on the works and their units, the
 *     crown — work-facet.ts, main.ts pt86PickFacet) and Landscape
 *     (`landscape-matrix`). MICRO-PT88 (20 Dec) had made Work public;
 *     MICRO-PT106 (E.D., 23 Dec 2026: «i work sono sotto embargo e il manuale
 *     non ne parla adesso») puts it back. Their definitions are written inside
 *     `LAB ? … : []` and their words in the `LAB_TEXTS` blocks of i18n.ts: the
 *     community build has neither (`check-doors.mjs`, embargo-guard).
 *
 * Pure but for the DOM builders at the end: the fullness is a READING of the
 * em.json (families from `filters.ts`, the datamodel's classes from
 * `rules.ts`), nothing of s3Dgraphy is re-implemented.
 */
import type { FacetId, GestureId } from "./em-path";
import { LAB, featureOn } from "./features";
import { tn } from "./i18n";
import { isNote } from "./notes";
import { edgeFamilyOf, nodeFamilyOf } from "./filters";
import { ancestorsOf, classOf, isDtcChainEdge, isDtcNodeType } from "./rules";
import { worksOf } from "./work-facet";
import { WORKS_ON } from "./works-embargo";

type T = (key: string, vars?: Record<string, string | number>) => string;

interface NodeLike { id: string; node_type?: string; name?: unknown; data?: unknown; [k: string]: unknown }
interface EdgeLike { source: string; target: string; edge_type?: string; [k: string]: unknown }
interface DocLike { graph?: { nodes?: NodeLike[]; edges?: EdgeLike[] } }

/** MICRO-PT119 · the word beside a facet's bar, its plural from the count («1 unit», «2 units») */
export function facetWordOf(f: Pick<FacetFill, "word" | "vars" | "count">, tr: (k: string, v?: Record<string, string | number>) => string): string {
  return f.count !== undefined ? tn(f.word, f.count, f.vars, tr) : tr(f.word, f.vars);
}

export interface FacetFill {
  id: FacetId;
  /** 0…1, the bar */
  fill: number;
  /** the word or number beside the bar: an i18n key and its values */
  word: string;
  vars?: Record<string, string | number>;
  /** MICRO-PT119 · a count: `word` is then a family of plurals (`.one` / `.other`) */
  count?: number;
  /** nothing of this facet is in the graph */
  empty: boolean;
  /** when empty (or wanting): the one line of what is missing, and its gesture */
  missing: string | null;
  missingVars?: Record<string, string | number>;
  gesture: GestureId | null;
}

export interface FacetDef {
  id: FacetId;
  /** i18n key of its name */
  label: string;
  /** computes how full the graph makes it */
  fill(doc: DocLike): FacetFill;
}

const removed = (x: { data?: unknown; [k: string]: unknown }): boolean =>
  !!((x.data as Record<string, unknown> | undefined)?.removed) || !!x.removed;
const isA = (t: string | undefined, cls: string): boolean => classOf(t) === cls || ancestorsOf(t).includes(cls);
const UNIT_FAMILIES = new Set(["units_real", "units_virtual", "special_finds"]);

function nodesOf(doc: DocLike): NodeLike[] { return (doc.graph?.nodes ?? []).filter((n) => !removed(n)); }
function edgesOf(doc: DocLike): EdgeLike[] { return (doc.graph?.edges ?? []).filter((e) => !removed(e)); }

/** «HC3» of an HDT-O heritage entity (its class code), «HC1» for the generic one */
export function heritageCode(n: NodeLike | undefined): string {
  const m = String(n?.node_type ?? "").match(/HC\d+/);
  return m ? m[0] : "HC1";
}
/** the heritage entities of the graph (HC1 and its subclasses) */
export function heritageEntities(doc: DocLike): NodeLike[] {
  return nodesOf(doc).filter((n) => isA(n.node_type, "HeritageEntityNode"));
}

// ── the public facets ───────────────────────────────────────────────────────

function matrixFill(doc: DocLike): FacetFill {
  const units = nodesOf(doc).filter((n) => UNIT_FAMILIES.has(nodeFamilyOf(n.node_type)));
  const he = heritageEntities(doc)[0];
  if (!units.length) {
    return { id: "matrix", fill: 0, word: "facet.word.empty", empty: true,
             missing: he ? "facet.miss.matrixOnHdt" : "facet.miss.matrix",
             missingVars: he ? { hc: heritageCode(he), name: String(he.name ?? "") } : undefined, gesture: "first-unit" };
  }
  const ids = new Set(units.map((u) => u.id));
  const dated = new Set<string>();
  const chained = new Set<string>();
  for (const e of edgesOf(doc)) {
    const f = edgeFamilyOf(e.edge_type);
    if (f === "epochs" && ids.has(e.source)) dated.add(e.source);
    if (f === "chronology" || f === "stratigraphic") {
      if (ids.has(e.source)) chained.add(e.source);
      if (ids.has(e.target)) chained.add(e.target);
    }
  }
  const fill = 0.5 * (dated.size / units.length) + 0.5 * (units.length === 1 ? (dated.size ? 1 : 0) : chained.size / units.length);
  const wanting = dated.size < units.length ? "facet.miss.matrixEpochs" : null;
  return { id: "matrix", fill, word: "facet.word.units", vars: { n: units.length }, count: units.length, empty: false,
           missing: wanting, missingVars: wanting ? { n: units.length - dated.size } : undefined, gesture: null };
}

function graphFill(doc: DocLike): FacetFill {
  const n = nodesOf(doc).filter((x) => !isNote(x)).length;   // MICRO-PT145 · a working note is counted nowhere
  return { id: "graph", fill: n ? 1 : 0, word: n ? "facet.word.nodes" : "facet.word.empty", vars: { n }, ...(n ? { count: n } : {}),
           empty: !n, missing: n ? null : "facet.miss.graph", gesture: n ? null : "open-graph" };
}

function hdtFill(doc: DocLike): FacetFill {
  const he = heritageEntities(doc);
  const twins = nodesOf(doc).filter((n) => isA(n.node_type, "HDTNode"));
  // MICRO-PT92 · F2 · a work valued as heritage (an HC10 valuation `values` a
  // work: the crown, s3Dgraphy heritage.crowned_works) fills the facet too
  const valued = new Set(edgesOf(doc).filter((e) => e.edge_type === "values"
    && isA(nodesOf(doc).find((n) => n.id === e.source)?.node_type, "HeritageValuationNode")).map((e) => e.target));
  if (WORKS_ON && !he.length && !twins.length && valued.size) {   // MICRO-PT119 · «crowned»: the lab's word
    return { id: "hdt", fill: 1, word: "pt92.word.crowned", vars: { n: valued.size }, empty: false, missing: null, gesture: null };
  }
  if (!he.length && !twins.length) {
    // MICRO-PT92 · F3 · the gesture that fills it: «crown a work» when the
    // graph has works (the HDT is a crowned work), else open an HDT
    // MICRO-PT106 · …in the lab only: the community has no work to crown
    const works = WORKS_ON ? worksOf(doc).length : 0;
    return works
      ? { id: "hdt", fill: 0, word: "facet.word.empty", empty: true, missing: "pt92.missHdtWorks", missingVars: { n: works }, gesture: "crown-work" }
      : { id: "hdt", fill: 0, word: "facet.word.empty", empty: true, missing: "facet.miss.hdt", gesture: "pick-hdt" };
  }
  const heIds = new Set(he.map((n) => n.id)), twinIds = new Set(twins.map((n) => n.id));
  const linked = edgesOf(doc).some((e) => (heIds.has(e.source) && twinIds.has(e.target)) || (heIds.has(e.target) && twinIds.has(e.source)));
  const fill = (he.length ? 0.5 : 0) + (twins.length ? (linked ? 0.5 : 0.25) : 0);
  const word = fill >= 1 ? "facet.word.complete" : !twins.length ? "facet.word.noTwin" : !he.length ? "facet.word.noEntity" : "facet.word.unlinked";
  return { id: "hdt", fill, word, empty: false,
           missing: fill >= 1 ? null : !twins.length ? "facet.miss.hdtTwin" : !he.length ? "facet.miss.hdtEntity" : "facet.miss.hdtLink",
           gesture: fill >= 1 ? null : "pick-hdt" };
}

/** MICRO-PT143 (E.D., 28 Dec 2026, «la DTC ha la sua misura di riempimento
 *  (passaggi)») · the DTC's fullness: its PASSAGES are the chain relations of the
 *  datamodel (`rules.isDtcChainEdge`: an input, an output, a derivation — one
 *  step from a thing to the next); the bar is the share of the DTC nodes (a
 *  `dtc_nodes` class, or a node stamped with a DTC kind, as views/dtc.ts reads
 *  them) that at least one passage reaches. */
function dtcFill(doc: DocLike): FacetFill {
  const dtc = nodesOf(doc).filter((n) => isDtcNodeType(n.node_type) || !!(n.data as Record<string, unknown> | undefined)?.dtc_kind);
  if (!dtc.length) {
    return { id: "dtc", fill: 0, word: "facet.word.empty", empty: true, missing: "facet.miss.dtc", gesture: null };
  }
  const ids = new Set(dtc.map((n) => n.id));
  const reached = new Set<string>();
  let passages = 0;
  for (const e of edgesOf(doc)) {
    if (!isDtcChainEdge(e.edge_type)) continue;
    passages++;
    if (ids.has(e.source)) reached.add(e.source);
    if (ids.has(e.target)) reached.add(e.target);
  }
  const fill = reached.size / dtc.length;
  return { id: "dtc", fill, word: "facet.word.passages", vars: { n: passages }, count: passages, empty: false,
           missing: passages ? null : "facet.miss.dtcPassages", gesture: null };
}

const PUBLIC: readonly FacetDef[] = [
  { id: "matrix", label: "facet.matrix", fill: matrixFill },
  { id: "graph", label: "facet.graph", fill: graphFill },
  { id: "hdt", label: "facet.hdt", fill: hdtFill },
  { id: "dtc", label: "facet.dtc", fill: dtcFill },
];

// ── EMBARGO · the lab's facets ──────────────────────────────────────────────

const LAB_FACETS: readonly FacetDef[] = LAB ? [
  // MICRO-PT88 · the works (the types drawn as a pattern): how many —
  // MICRO-PT106 · under embargo again (functional-matrix)
  { id: "work", label: "facet.work", fill: (doc: DocLike): FacetFill => {
    const n = worksOf(doc).length;
    return n
      ? { id: "work", fill: 1, word: "facet.word.n", vars: { n }, empty: false, missing: null, gesture: null }
      : { id: "work", fill: 0, word: "facet.word.empty", empty: true, missing: "facet.miss.work", gesture: "first-unit" };
  } },
  { id: "landscape", label: "facet.landscape", fill: (doc: DocLike): FacetFill => {
    const places = nodesOf(doc).filter((n) => isA(n.node_type, "LocationNodeGroup"));
    return places.length
      ? { id: "landscape", fill: 1, word: "facet.word.n", vars: { n: places.length }, empty: false, missing: null, gesture: null }
      : { id: "landscape", fill: 0, word: "facet.word.empty", empty: true, missing: "facet.miss.landscape", gesture: "open-space" };
  } },
] : [];
/** which function of the register each lab facet belongs to */
const LAB_FEATURE: Record<string, string> = LAB ? { work: "functional-matrix", landscape: "landscape-matrix" } : {};

/** The facets this build shows, in the row's order (the lab's only with their switch on). */
export function facetsHere(): FacetDef[] {
  return [...PUBLIC, ...LAB_FACETS.filter((f) => featureOn(LAB_FEATURE[f.id] ?? ""))];
}
/** every facet's fullness, in the row's order */
export function facetFills(doc: DocLike | null | undefined): FacetFill[] {
  return facetsHere().map((f) => f.fill(doc ?? {}));
}

// ── the DOM ─────────────────────────────────────────────────────────────────

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

export interface FacetRowActions {
  t: T;
  /** the facet chosen */
  pick(id: FacetId): void;
  /** the gesture of an empty facet's line */
  gesture(g: GestureId): void;
  /** the one-line box closed (until the facet or the document changes) */
  dismiss?(): void;
}

/** MICRO-PT92 · F1 · under this width the row is a drop-down menu */
export const FACET_ROW_COMPACT_PX = 560;

/** The row «Look as: Matrix ▬ 12 US · Graph ▬ 212 nodes · HDT ▬ complete · DTC ▬ 9 passages».
 *  MICRO-PT92 · F1: the FIRST ROW of the window's head, in the flow (it pushes
 *  the commands down, it never covers them); `compact` (a narrow window): a
 *  drop-down menu. F3: an empty facet stays visible, DASHED, its gesture in
 *  its title (and in the one-line box when chosen); the lab's Landscape has a
 *  dotted border (style.css).
 *  MICRO-PT143 · `"both"`: the facets IN the window's bar (the head's first
 *  row), the chips and the drop-down menu built together — the bar's fitting
 *  (`fitHeader`, main.ts) shows the menu when the window is narrow, by the
 *  class it gives a head that does not fit (`hdr-compact`), never by a width
 *  guessed here. */
export function renderFacetRow(host: HTMLElement, fills: FacetFill[], active: FacetId | null, a: FacetRowActions,
                               compact: boolean | "both" = false): HTMLElement {
  host.textContent = "";
  host.classList.add("facet-row");
  host.classList.toggle("facet-row-compact", compact === true);
  host.dataset.facetRow = compact === true ? "compact" : compact === "both" ? "head" : "1";
  const k = el("span", "facet-row-k", a.t("facet.lookAs"));
  // MICRO-PT143 · in the bar, «Look as:» is the first word to go (level 2)
  if (compact === "both") { k.dataset.hdrCompact = "2"; k.dataset.hdrHide = "1"; }
  host.appendChild(k);
  if (compact !== false) {
    const sel = document.createElement("select");
    sel.className = "facet-select";
    sel.dataset.facetSelect = active ?? "";
    sel.setAttribute("aria-label", a.t("facet.lookAs"));
    for (const f of fills) {
      const def = facetsHere().find((x) => x.id === f.id);
      const o = new Option(`${a.t(def?.label ?? f.id)} · ${facetWordOf(f, a.t)}${f.empty && f.gesture ? ` — ${a.t(`fgo.${f.gesture}`)}` : ""}`, f.id);
      o.dataset.facet = f.id;
      if (f.empty) o.dataset.empty = "1";
      if (f.id === active) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener("change", () => a.pick(sel.value as FacetId));
    sel.addEventListener("pointerdown", (e) => e.stopPropagation());
    sel.addEventListener("click", (e) => e.stopPropagation());
    host.appendChild(sel);
    if (compact === true) return host;
  }
  for (const f of fills) {
    const b = el("button", `facet-chip${f.id === active ? " on" : ""}${f.empty ? " empty" : ""}`) as HTMLButtonElement;
    b.type = "button";
    b.dataset.facet = f.id;
    b.dataset.fill = f.fill.toFixed(2);
    b.setAttribute("aria-pressed", f.id === active ? "true" : "false");
    const def = facetsHere().find((x) => x.id === f.id);
    const word = facetWordOf(f, a.t);
    b.title = `${a.t(def?.label ?? f.id)} · ${word}${f.missing ? `\n${a.t(f.missing, f.missingVars)}` : ""}${f.empty && f.gesture ? `\n→ ${a.t(`fgo.${f.gesture}`)}` : ""}`;
    b.setAttribute("aria-label", `${a.t(def?.label ?? f.id)} · ${word}`);
    if (f.empty && f.gesture) b.dataset.facetFills = f.gesture;
    // MICRO-PT147 p.11 · the name keeps the room of its bold (the chosen facet's):
    // choosing one moves none (style.css, `.facet-name::after`)
    const nm = el("span", "facet-name", a.t(def?.label ?? f.id));
    nm.dataset.name = nm.textContent ?? "";
    b.appendChild(nm);
    const bar = el("span", "facet-bar");
    const inner = el("span", "facet-bar-in");
    inner.style.width = `${Math.round(Math.max(0, Math.min(1, f.fill)) * 100)}%`;
    bar.appendChild(inner);
    b.appendChild(bar);
    const w = el("span", "facet-word", word);
    w.dataset.facetWord = f.id;
    // MICRO-PT147 p.12 · no room: the numbers leave before the row becomes a menu
    // (they stay in the title and for a screen reader); «empty» leaves last, its
    // dashed chip and pale name still say it
    if (compact === "both") { w.dataset.hdrCompact = f.empty ? "6.8" : "6.5"; w.dataset.hdrHide = "1"; }
    b.appendChild(w);
    b.addEventListener("click", (e) => { e.stopPropagation(); a.pick(f.id); });
    host.appendChild(b);
  }
  return host;
}

/** F3 · the one-line box of an empty (or wanting) facet: what is missing, and
 *  the gesture that begins it. Null when the facet wants nothing. */
export function renderFacetEmpty(host: HTMLElement, f: FacetFill | undefined, a: FacetRowActions): HTMLElement | null {
  host.textContent = "";
  if (!f || !f.missing) { host.classList.add("hidden"); return null; }
  host.classList.remove("hidden");
  host.classList.add("facet-empty");
  host.dataset.facetEmpty = f.id;
  const def = facetsHere().find((x) => x.id === f.id);
  const head = el("b", "", a.t(f.empty ? "facet.emptyHead" : "facet.wantHead", { facet: a.t(def?.label ?? f.id) }));
  host.appendChild(head);
  host.appendChild(document.createTextNode(" "));
  host.appendChild(el("span", "", a.t(f.missing, f.missingVars)));
  if (f.gesture) {
    const g = f.gesture;
    const go = el("button", "facet-empty-go", a.t(`fgo.${g}`)) as HTMLButtonElement;
    go.type = "button";
    go.dataset.facetGesture = g;
    go.addEventListener("click", (e) => { e.stopPropagation(); a.gesture(g); });
    host.appendChild(document.createTextNode(" "));
    host.appendChild(go);
  }
  if (a.dismiss) {
    const x = el("button", "facet-empty-x", "×") as HTMLButtonElement;
    x.type = "button";
    x.title = a.t("facet.dismiss");
    x.dataset.facetDismiss = "1";
    x.addEventListener("click", (e) => { e.stopPropagation(); a.dismiss?.(); });
    host.appendChild(x);
  }
  return host;
}
