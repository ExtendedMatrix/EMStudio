/**
 * MICRO-PT86 (E.D., 20 Dec 2026, I1–I2) · «ISPEZIONA» — what there is.
 *
 * Separated from the study (design «Extended Matrix come linguaggio», §2): the
 * inspector says WHAT IS THERE, on any graph; the study is an act of an author
 * (study-frame.ts). One card per graph loaded — a file, the mapper, a room, the
 * Cloud — with where it comes from, how many things per family (with the
 * family's glyph), how full each facet is; under the cards, the candidates to
 * MAIN OBJECT computed from the graph (the heritage entities it holds; in the
 * lab also the crowned works and the works of the highest scale, handed in by
 * main.ts), each with «Confirm».
 *
 * Pure: the counts are a READING of the em.json (families from filters.ts);
 * the glyphs and the gestures are handed in.
 */
import type { FacetFill } from "./facet-row";
import { facetWordOf, facetsHere, heritageCode, heritageEntities } from "./facet-row";
import { nodeFamilyOf } from "./filters";
import { tn } from "./i18n";

type T = (key: string, vars?: Record<string, string | number>) => string;

interface NodeLike { id: string; node_type?: string; name?: unknown; data?: unknown; [k: string]: unknown }
interface EdgeLike { source: string; target: string; edge_type?: string; [k: string]: unknown }
interface DocLike { graph?: { graph_id?: string; name?: unknown; nodes?: NodeLike[]; edges?: EdgeLike[] } }

export type GraphOrigin = "file" | "mapper" | "room" | "new";

export interface InspectGraph {
  id: string;
  name: string;
  origin: GraphOrigin;
  /** the file's name or the room's title, said after the origin */
  where: string | null;
  doc: DocLike;
  active: boolean;
}

export interface FamilyCount { family: string; n: number; /** the most frequent type: its glyph */ type: string }

/** Counts per family, the most numerous first; «other» last. */
export function familyCounts(doc: DocLike): FamilyCount[] {
  const by = new Map<string, Map<string, number>>();
  for (const n of doc.graph?.nodes ?? []) {
    if ((n.data as Record<string, unknown> | undefined)?.removed) continue;
    const f = nodeFamilyOf(n.node_type);
    const m = by.get(f) ?? new Map<string, number>();
    m.set(String(n.node_type ?? ""), (m.get(String(n.node_type ?? "")) ?? 0) + 1);
    by.set(f, m);
  }
  const out: FamilyCount[] = [];
  for (const [family, types] of by) {
    let n = 0, top = "", topN = -1;
    for (const [t, k] of types) { n += k; if (k > topN) { topN = k; top = t; } }
    out.push({ family, n, type: top });
  }
  return out.sort((a, b) => (a.family === "other" ? 1 : 0) - (b.family === "other" ? 1 : 0) || b.n - a.n || a.family.localeCompare(b.family));
}

export interface Candidate {
  id: string;
  name: string;
  /** why it is proposed: i18n key + values */
  why: string;
  whyVars?: Record<string, string | number>;
  /** the graph it is in */
  graph: string;
  /** already the study's main object */
  chosen: boolean;
}

/** The candidates the graph proposes as main object: its heritage entities
 *  (HC1 and subclasses), the one already chosen marked. */
export function heritageCandidates(g: InspectGraph, chosen: ReadonlySet<string>): Candidate[] {
  return heritageEntities(g.doc).map((n) => ({
    id: n.id, name: String(n.name ?? n.id), why: "inspect.why.heritage",
    whyVars: { hc: heritageCode(n) }, graph: g.id, chosen: chosen.has(n.id),
  }));
}

function el(tag: string, cls?: string, text?: string): HTMLElement {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

export interface InspectActions {
  t: T;
  /** the glyph of a node type (type-icons.ts) */
  glyph(nodeType: string): HTMLElement;
  /** facets' fullness of a document (facet-row.ts) */
  fills(doc: DocLike): FacetFill[];
  /** bring a graph to the front */
  open(graphId: string): void;
  /** «Confirm» a candidate as the study's main object */
  confirm(c: Candidate): void;
  /** show a candidate in the graph */
  show(c: Candidate): void;
  /** MICRO-PT88 · the page of the EMStudio 1.6 guide on Inspect */
  guide?(): void;
  close(): void;
}

/** MICRO-PT88 · the page of the EMStudio 1.6 guide (EMStudio-doc, branch 1.6)
 *  that the panel and the site's door «Inspect a graph» point to */
export const INSPECT_DOC_PATH = "reference/inspect.html";
export function inspectDocUrl(lang: string): string {
  return `https://docs.extendedmatrix.org/projects/emstudio-doc/${lang.startsWith("it") ? "it" : "en"}/1.6/${INSPECT_DOC_PATH}`;
}

/** The whole panel: the cards, then the candidates. */
export function renderInspect(root: HTMLElement, graphs: InspectGraph[], candidates: Candidate[], a: InspectActions): HTMLElement {
  root.textContent = "";
  root.classList.add("inspect");
  root.dataset.inspect = String(graphs.length);
  const head = el("div", "inspect-head");
  head.appendChild(el("b", "", tn("inspect.title", graphs.length, undefined, a.t)));
  if (a.guide) {
    const g = el("button", "insp-btn inspect-guide", a.t("inspect.guide")) as HTMLButtonElement;
    g.type = "button";
    g.dataset.inspectGuide = "1";
    g.title = a.t("inspect.guideTitle");
    g.addEventListener("click", () => a.guide!());
    head.appendChild(g);
  }
  const x = el("button", "doors-x", "×") as HTMLButtonElement;
  x.type = "button";
  x.dataset.inspectClose = "1";
  x.title = a.t("doors.close");
  x.addEventListener("click", () => a.close());
  head.appendChild(x);
  root.appendChild(head);
  if (!graphs.length) root.appendChild(el("div", "doors-none", a.t("inspect.none")));
  for (const g of graphs) {
    const card = el("div", `inspect-card${g.active ? " on" : ""}`);
    card.dataset.inspectGraph = g.id;
    const h = el("div", "inspect-card-head");
    const name = el("button", "inspect-name", g.name) as HTMLButtonElement;
    name.type = "button";
    name.title = a.t("inspect.openTitle");
    name.addEventListener("click", () => a.open(g.id));
    h.appendChild(name);
    const o = el("span", "inspect-origin", a.t(`inspect.origin.${g.origin}`));
    o.dataset.inspectOrigin = g.origin;
    if (g.where) o.title = g.where;
    h.appendChild(o);
    card.appendChild(h);
    const fams = el("div", "inspect-fams");
    for (const f of familyCounts(g.doc)) {
      const c = el("span", "inspect-fam");
      c.dataset.inspectFamily = f.family;
      c.title = a.t(`fam.n.${f.family}`);
      c.appendChild(a.glyph(f.type));
      c.appendChild(el("span", "inspect-fam-n", `${a.t(`fam.n.${f.family}`)} ${f.n}`));
      fams.appendChild(c);
    }
    if (!fams.childNodes.length) fams.appendChild(el("span", "doors-none", a.t("inspect.emptyGraph")));
    card.appendChild(fams);
    const fr = el("div", "inspect-facets");
    for (const f of a.fills(g.doc)) {
      const def = facetsHere().find((d) => d.id === f.id);
      const s = el("span", `inspect-facet${f.empty ? " empty" : ""}`);
      s.dataset.inspectFacet = f.id;
      s.dataset.fill = f.fill.toFixed(2);
      s.appendChild(el("span", "", a.t(def?.label ?? f.id)));
      const bar = el("span", "facet-bar");
      const inner = el("span", "facet-bar-in");
      inner.style.width = `${Math.round(f.fill * 100)}%`;
      bar.appendChild(inner);
      s.appendChild(bar);
      s.appendChild(el("span", "facet-word", facetWordOf(f, a.t)));
      fr.appendChild(s);
    }
    card.appendChild(fr);
    root.appendChild(card);
  }
  const ch = el("div", "doors-k", a.t("inspect.candidates"));
  root.appendChild(ch);
  const list = el("div", "inspect-cands");
  list.dataset.inspectCandidates = String(candidates.length);
  if (!candidates.length) list.appendChild(el("div", "doors-none", a.t("inspect.candidatesNone")));
  for (const c of candidates) {
    const row = el("div", `inspect-cand${c.chosen ? " chosen" : ""}`);
    row.dataset.inspectCandidate = c.id;
    const n = el("button", "inspect-cand-name", c.name) as HTMLButtonElement;
    n.type = "button";
    n.addEventListener("click", () => a.show(c));
    row.appendChild(n);
    row.appendChild(el("span", "inspect-cand-why", a.t(c.why, c.whyVars)));
    if (c.chosen) row.appendChild(el("span", "inspect-cand-ok", a.t("inspect.chosen")));
    else {
      const b = el("button", "insp-btn", a.t("inspect.confirm")) as HTMLButtonElement;
      b.type = "button";
      b.dataset.inspectConfirm = c.id;
      b.addEventListener("click", () => a.confirm(c));
      row.appendChild(b);
    }
    list.appendChild(row);
  }
  root.appendChild(list);
  return root;
}
