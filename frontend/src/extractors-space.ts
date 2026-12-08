/**
 * MICRO-PT14 · EMBARGO (lab) · THE EXTRACTORS IN THE SPACE: lit, filtered,
 * modelled on (E.D., 8 Dec 2026: «estraggo da un carotaggio una serie di punti
 * che sono interpretati; questi punti sono posizionati nello spazio. Dovrei
 * poterli accendere come oggetti tridimensionali per poterci modellare sopra.
 * Non è roba di representation model»).
 *
 * Pure: what the bridge read in the graph (`/graph/extractors-space`,
 * s3dgraphy.extractors_space.placed_extractors) turned into what the Space
 * draws and the Outliner lists — the filters (the same rule as s3Dgraphy's
 * `matches`), the colours by kind (em_visual_rules.render_modes
 * .extractors_in_space, the palette its `kind_palette` names), the eyes at
 * every level (campaign, document, extractor), the tree, the nearest point a
 * drawing tool snaps to. Nothing of the grammar is decided here.
 */

import { glyphByKey, glyphSvg } from "./glyphs";

export type V3 = [number, number, number];

export interface ExtRefersTo {
  from?: unknown; to?: unknown; from_epoch?: string | null; to_epoch?: string | null;
  uncertainty?: { from: number | null; to: number | null } | null;
  set_by?: string | null; note?: string | null;
  /** the bounds in years (the years written, else the epochs'); null = open */
  years: [number | null, number | null];
}
export interface ExtItem {
  extractor: string; name: string; description?: string | null;
  frame: "world" | "model"; crs: string | null; region: string | null; on: string | null;
  /** MICRO-PT18: the tract along the axis of a sounding (top, bottom), derived */
  track?: number[][] | null;
  kind: string | null; family: string | null; code: string | null; category: string | null;
  /** MICRO-PT16: the concepts the code and the category resolve to in their
   *  vocabularies (the mapped import writes them): a profile's .emc keyed by
   *  concept colours them */
  code_concept?: string | null; category_concept?: string | null;
  vertices: number[][];
  /** a world region carried into the scene's CRS by the bridge ([X, Y, Z]); null: not placed */
  scene?: number[][] | null;
  top: number | null; bottom: number | null;
  document: string | null; document_name: string | null;
  document_date: [number | null, number | null];
  campaign: { id: string; name: string; kind?: string | null } | null;
  act: [number | null, number | null];
  refers_to: ExtRefersTo | null;
  linked: boolean; properties: string[]; units: string[]; own?: string[];
}
export interface ExtRules {
  default?: string; size_px?: number; outline_px?: number; outline?: string; stroke_px?: number;
  label?: string; snap_px?: number; kind_palette?: string; palette?: string[];
  colour_from?: { node_style?: string; key?: string };
  /** MICRO-PT16 · visual rules 1.6.60: how the extractors are drawn, chosen in the overlay */
  colour_by?: string; colour_by_options?: string[];
  draw_as?: { options?: string[]; default?: string; aliases?: Record<string, string>;
    glyph?: { size_px?: number }; circle?: { size_px?: number };
    extruded?: { radius_m?: number; min_px?: number; flat_m?: number; opacity?: number } };
  /** MICRO-PT19 · visual rules 1.6.61: THE FORM, the language's pictogram (2d_glyphs[key]) */
  glyph?: { key?: string; node_style?: string; source?: string; colours?: string };
  colour_on?: string[];
}
export interface ExtAnswer {
  ok: boolean; items: ExtItem[];
  documents: Array<{ id: string | null; name: string | null; date: [number | null, number | null]; campaign: string | null; count: number }>;
  campaigns: Array<{ id: string; name: string; kind?: string | null; documents: string[]; count: number }>;
  kinds: Array<{ kind: string | null; family: string | null; count: number }>;
  rules?: ExtRules; scene_crs?: string | null; unplaced?: number; error?: string;
}

/** The filters of a view (saved with the Space's window). A key absent or
 *  empty does not filter. */
export interface ExtFilters {
  campaigns?: string[];
  documents?: string[];
  kinds?: string[];
  codes?: string[];
  categories?: string[];
  /** the epoch the extractor REFERS TO meets the epoch in front of the Space */
  epoch?: boolean;
  /** …or meets these years (when `epoch` is off) */
  refers?: [number | null, number | null] | null;
  /** the date of the document between these years */
  docDate?: [number | null, number | null] | null;
  /** already linked to a property (true), not yet (false), both (null) */
  linked?: boolean | null;
}

/** Does the interval [from, to] (null = open), widened by its uncertainty,
 *  meet [start, end]? (s3dgraphy.extractors_space.overlaps) */
export function overlaps(years: [number | null, number | null], start: number | null, end: number | null,
                         unc?: { from: number | null; to: number | null } | null): boolean {
  let [y0, y1] = years;
  if (y0 != null && unc?.from) y0 -= unc.from;
  if (y1 != null && unc?.to) y1 += unc.to;
  if (y0 != null && y1 != null && y0 > y1) [y0, y1] = [y1, y0];
  if (end != null && y0 != null && y0 > end) return false;
  if (start != null && y1 != null && y1 < start) return false;
  return true;
}

/** Does an extractor pass the filters? `epochBounds`: the epoch in front
 *  (used when `f.epoch`). The same rule as s3dgraphy.extractors_space.matches. */
export function extMatches(it: ExtItem, f: ExtFilters | null | undefined,
                           epochBounds?: [number | null, number | null] | null): boolean {
  if (!f) return true;
  if (f.campaigns?.length && !f.campaigns.includes(it.campaign?.id ?? "")) return false;
  if (f.documents?.length && !f.documents.includes(it.document ?? "")) return false;
  if (f.kinds?.length && !f.kinds.includes(it.kind ?? "")) return false;
  if (f.codes?.length && !f.codes.includes(it.code ?? "")) return false;
  if (f.categories?.length && !f.categories.includes(it.category ?? "")) return false;
  if (f.linked != null && !!it.linked !== f.linked) return false;
  const rf = f.epoch ? epochBounds ?? null : f.refers ?? null;
  if (f.epoch || (rf && (rf[0] != null || rf[1] != null))) {
    if (!it.refers_to) return false;
    if (rf && !overlaps(it.refers_to.years, rf[0], rf[1], it.refers_to.uncertainty)) return false;
  }
  const dd = f.docDate;
  if (dd && (dd[0] != null || dd[1] != null)) {
    const y = it.document_date?.[0] ?? it.document_date?.[1] ?? null;
    if (y == null) return false;
    if ((dd[0] != null && y < dd[0]) || (dd[1] != null && y > dd[1])) return false;
  }
  return true;
}

/** Is any filter set? */
export function filtersOn(f: ExtFilters | null | undefined): boolean {
  if (!f) return false;
  return !!(f.campaigns?.length || f.documents?.length || f.kinds?.length || f.codes?.length || f.categories?.length
    || f.epoch || (f.refers && (f.refers[0] != null || f.refers[1] != null))
    || (f.docDate && (f.docDate[0] != null || f.docDate[1] != null)) || f.linked != null);
}

/** The eye keys of an extractor, from the widest: its campaign, its document, itself. */
export const extEyeKeys = (it: ExtItem): string[] => [
  ...(it.campaign ? [`extc:${it.campaign.id}`] : []),
  ...(it.document ? [`extd:${it.document}`] : []),
  `ext:${it.extractor}`,
];
/** lit by its eyes: none of them closed */
export const extEyeOpen = (it: ExtItem, hidden: ReadonlySet<string>): boolean => extEyeKeys(it).every((k) => !hidden.has(k));

/** The colour key of an extractor: a reading's code (PQ5), else its kind (a
 *  package's em_kind, a drawing tool's point type), else none ("") */
export const colourKey = (it: ExtItem): string => it.code ?? it.kind ?? "";

/** MICRO-PT16, corrected by MICRO-PT19 · the two ways of drawing an extractor in
 *  the Space (visual rules 1.6.61 `draw_as`): its EM GLYPH of screen size (with the
 *  thin stroke to its bottom), or a tube from max to min WITH the EM glyph on top.
 *  PT16's «circle» was a form the language does not have: it is read as "glyph". */
export type ExtDrawAs = "glyph" | "extruded";
/** …and what colours the stroke and the tube (never the glyph): its kind (a reading's code) or its category */
export type ExtColourBy = "kind" | "category";
export interface ExtDrawChoice { drawAs: ExtDrawAs; colourBy: ExtColourBy }
/** a saved or declared way of drawing → one the rules have ("circle" of PT16 → "glyph") */
export function drawAsOf(v: unknown, rules?: ExtRules | null): ExtDrawAs | null {
  if (typeof v !== "string") return null;
  const a = rules?.draw_as?.aliases?.[v] ?? (v === "circle" ? "glyph" : v);
  return a === "glyph" || a === "extruded" ? a : null;
}
/** the choice of a view, from what was saved (anything else: the rule's defaults) */
export function drawChoice(raw: unknown, rules: ExtRules | null | undefined): ExtDrawChoice {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const defDraw = drawAsOf(rules?.draw_as?.default, rules) ?? "glyph";
  const defBy = rules?.colour_by === "category" ? "category" : "kind";
  return {
    drawAs: drawAsOf(r.drawAs, rules) ?? defDraw,
    colourBy: r.colourBy === "category" || r.colourBy === "kind" ? (r.colourBy as ExtColourBy) : defBy,
  };
}
/** MICRO-PT19 · the glyph KEY the rules name for an extractor in the Space (2d_glyphs) */
export const extGlyphKey = (rules?: ExtRules | null): string => rules?.glyph?.key || "extractor";
/** MICRO-PT19 · the markup of the extractor's EM glyph for the Space: the paths of
 *  `2d_glyphs[key]` as they are in the visual rules, canonical colours (no theme, no
 *  colour of the kind: its `ground` is not recolourable), sized by the caller's CSS.
 *  "" when the rules carry no such glyph (the caller then draws nothing of its own). */
export function extGlyphHtml(rules?: ExtRules | null, px?: number): string {
  const g = glyphByKey(extGlyphKey(rules));
  return g ? glyphSvg(g, null, px) : "";
}
/** MICRO-PT19 · its size on the screen (px): the rule's, never under the legibility of the pictogram */
export const extGlyphPx = (rules?: ExtRules | null): number =>
  Number(rules?.draw_as?.glyph?.size_px ?? rules?.size_px ?? 16);

/** the colour key of an extractor for a choice: its category, or as `colourKey` */
export const colourKeyBy = (it: ExtItem, by: ExtColourBy): string => (by === "category" ? it.category ?? "" : colourKey(it));
/** the concept a key stands for (a profile's .emc is keyed by concept) */
export const conceptBy = (it: ExtItem, by: ExtColourBy): string | null => (by === "category" ? it.category_concept ?? null : it.code_concept ?? null);
/** the colours of the keys present: a key whose CONCEPT a profile colours takes
 *  that colour (`profile`: concept IRI → hex), the others the palette in order of
 *  their names, the extractor without a key `base` */
export function colourMap(items: readonly ExtItem[], by: ExtColourBy, palette: readonly string[], base: string,
                          profile?: ReadonlyMap<string, string> | null): Map<string, string> {
  const out = by === "kind" && !profile?.size ? kindColours(items, palette, base) : null;
  if (out) return out;
  const fromProfile = new Map<string, string>();
  for (const it of items) {
    const k = colourKeyBy(it, by), c = conceptBy(it, by);
    if (k && c && profile?.has(c) && !fromProfile.has(k)) fromProfile.set(k, profile.get(c)!);
  }
  const keys = [...new Set(items.map((it) => colourKeyBy(it, by)).filter((k) => k && !fromProfile.has(k)))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const pal = palette.length ? palette : ["#E41A1C", "#377EB8", "#4DAF4A", "#984EA3", "#FF7F00", "#A65628"];
  const m = new Map<string, string>([["", base]]);
  keys.forEach((k, i) => m.set(k, pal[i % pal.length]));
  for (const [k, c] of fromProfile) m.set(k, c);
  return m;
}
/** the radius of a tube in metres: the rule's, never under `minPx` on the screen
 *  (`mPerPx`: the metres one pixel spans at the tube's distance) */
export const tubeRadius = (radiusM: number, minPx: number, mPerPx: number): number =>
  Math.max(radiusM, Number.isFinite(mPerPx) && mPerPx > 0 ? minPx * mPerPx : 0);

/** The colours of the kinds present, in order of their names (so the same kinds
 *  keep the same colours), from the palette; the extractor without a kind
 *  takes `base` (the EXT node style's colour). */
export function kindColours(items: readonly ExtItem[], palette: readonly string[], base: string): Map<string, string> {
  const keys = [...new Set(items.map(colourKey).filter((k) => k))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const pal = palette.length ? palette : ["#E41A1C", "#377EB8", "#4DAF4A", "#984EA3", "#FF7F00", "#A65628"];
  const out = new Map<string, string>([["", base]]);
  keys.forEach((k, i) => out.set(k, pal[i % pal.length]));
  return out;
}

/** The words of a filter set, short («PQ5, PQ6 · Età imperiale · non collegati») */
export function filterSummary(f: ExtFilters | null | undefined, w: {
  epoch: string; linked: string; unlinked: string; docDate: (a: string, b: string) => string;
  refers: (a: string, b: string) => string; campaigns: (n: number) => string; documents: (n: number) => string;
}): string {
  if (!f) return "";
  const parts: string[] = [];
  const yr = (v: number | null | undefined) => (v == null ? "…" : String(v));
  if (f.campaigns?.length) parts.push(w.campaigns(f.campaigns.length));
  if (f.documents?.length) parts.push(w.documents(f.documents.length));
  const kinds = [...(f.codes ?? []), ...(f.categories ?? []), ...(f.kinds ?? [])];
  if (kinds.length) parts.push(kinds.length > 4 ? `${kinds.slice(0, 3).join(", ")} +${kinds.length - 3}` : kinds.join(", "));
  if (f.epoch) parts.push(w.epoch);
  else if (f.refers && (f.refers[0] != null || f.refers[1] != null)) parts.push(w.refers(yr(f.refers[0]), yr(f.refers[1])));
  if (f.docDate && (f.docDate[0] != null || f.docDate[1] != null)) parts.push(w.docDate(yr(f.docDate[0]), yr(f.docDate[1])));
  if (f.linked === true) parts.push(w.linked);
  if (f.linked === false) parts.push(w.unlinked);
  return parts.join(" · ");
}

/** Every PQ code from `a` to `b` («PQ5», «PQ8» → PQ5…PQ8), for a range typed
 *  or picked; codes without a number are kept as they are. */
export function codesBetween(a: string, b: string): string[] {
  const m = /^(\D*)(\d+)$/.exec(a.trim()), n = /^(\D*)(\d+)$/.exec(b.trim());
  if (!m || !n || m[1].toUpperCase() !== n[1].toUpperCase()) return [a, b].filter(Boolean);
  const lo = Math.min(+m[2], +n[2]), hi = Math.max(+m[2], +n[2]);
  return Array.from({ length: hi - lo + 1 }, (_, i) => `${m[1].toUpperCase()}${lo + i}`);
}

/** The tree of the Outliner's section: campaign (or «no campaign») → document
 *  → extractors, each level with its eye key and its count «lit / all». Only the
 *  extractors that pass the filters are listed; `lit` counts those whose eyes
 *  are open. */
export interface ExtTreeNode { key: string; eye: string; label: string; id?: string; lit: number; all: number; kids?: ExtTreeNode[]; item?: ExtItem }
export function extTree(items: readonly ExtItem[], pass: (it: ExtItem) => boolean, hidden: ReadonlySet<string>,
                        words: { noCampaign: string; noDocument: string }): ExtTreeNode[] {
  const camps = new Map<string, { label: string; id?: string; docs: Map<string, { label: string; id?: string; items: ExtItem[] }> }>();
  for (const it of items) {
    if (!pass(it)) continue;
    const ck = it.campaign?.id ?? "";
    const c = camps.get(ck) ?? camps.set(ck, { label: it.campaign?.name ?? words.noCampaign, ...(it.campaign ? { id: it.campaign.id } : {}), docs: new Map() }).get(ck)!;
    const dk = it.document ?? "";
    const d = c.docs.get(dk) ?? c.docs.set(dk, { label: it.document_name ?? it.document ?? words.noDocument, ...(it.document ? { id: it.document } : {}), items: [] }).get(dk)!;
    d.items.push(it);
  }
  const coll = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  const out: ExtTreeNode[] = [];
  for (const [ck, c] of [...camps].sort((a, b) => (a[0] === "" ? 1 : b[0] === "" ? -1 : coll(a[1].label, b[1].label)))) {
    const docs: ExtTreeNode[] = [];
    for (const [dk, d] of [...c.docs].sort((a, b) => coll(a[1].label, b[1].label))) {
      const kids = d.items.slice().sort((a, b) => coll(a.name, b.name)).map((it) => ({
        key: `ext:${it.extractor}`, eye: `ext:${it.extractor}`, label: it.name, id: it.extractor,
        lit: extEyeOpen(it, hidden) ? 1 : 0, all: 1, item: it }));
      docs.push({ key: `extd:${ck}/${dk}`, eye: dk ? `extd:${dk}` : `extd:-${ck}`, label: d.label, ...(d.id ? { id: d.id } : {}),
        lit: kids.reduce((s, x) => s + x.lit, 0), all: kids.length, kids });
    }
    out.push({ key: `extc:${ck || "-"}`, eye: ck ? `extc:${ck}` : "extc:-", label: c.label, ...(c.id ? { id: c.id } : {}),
      lit: docs.reduce((s, x) => s + x.lit, 0), all: docs.reduce((s, x) => s + x.all, 0), kids: docs });
  }
  return out;
}

/** The nearest snap point to the pointer (page pixels), within `px`: an
 *  extractor's glyph (its top) or the other end of its stroke. */
export interface SnapCandidate { id: string; end: "top" | "bottom"; p: V3; sx: number; sy: number }
export function nearestSnap(cands: readonly SnapCandidate[], x: number, y: number, px: number): SnapCandidate | null {
  let best: SnapCandidate | null = null, bd = px;
  for (const c of cands) {
    const d = Math.hypot(c.sx - x, c.sy - y);
    if (d <= bd) { bd = d; best = c; }
  }
  return best;
}

/** The time an extractor refers to, in words («950 ± 50 – 1700», «Medioevo»), or "" */
export function refersWords(r: ExtRefersTo | null | undefined, epochName: (id: string) => string): string {
  if (!r) return "";
  const side = (y: unknown, ep: string | null | undefined, u: number | null | undefined, resolved: number | null) => {
    if (y != null && y !== "") return `${y}${u ? ` ± ${u}` : ""}`;
    if (ep) return epochName(ep);
    return resolved != null ? String(resolved) : "…";
  };
  const a = side(r.from, r.from_epoch, r.uncertainty?.from, r.years[0]);
  const b = side(r.to, r.to_epoch, r.uncertainty?.to, r.years[1]);
  if (r.from_epoch && r.to_epoch && r.from_epoch === r.to_epoch && (r.from == null || r.from === "") && (r.to == null || r.to === "")) return a;
  return `${a} – ${b}`;
}

/** The value of `data.refers_to` written by hand (node datamodel 1.6.66), from
 *  the fields of the dialog; null = cleared. The same shape as
 *  s3dgraphy.extractors_space.set_refers_to writes. */
export function refersValue(f: { from?: number | null; to?: number | null; fromEpoch?: string | null; toEpoch?: string | null;
                                 uFrom?: number | null; uTo?: number | null; note?: string | null }, setBy: "hand" | "import" = "hand"): Record<string, unknown> | null {
  const v: Record<string, unknown> = {};
  if (f.from != null && Number.isFinite(f.from)) v.from = f.from;
  if (f.to != null && Number.isFinite(f.to)) v.to = f.to;
  if (f.fromEpoch) v.from_epoch = f.fromEpoch;
  if (f.toEpoch) v.to_epoch = f.toEpoch;
  if (!Object.keys(v).length) return null;
  const uf = f.uFrom != null && Number.isFinite(f.uFrom) && f.uFrom > 0 ? f.uFrom : null;
  const ut = f.uTo != null && Number.isFinite(f.uTo) && f.uTo > 0 ? f.uTo : null;
  if (uf != null || ut != null) v.uncertainty = uf === ut ? uf : { from: uf, to: ut };
  v.set_by = setBy;
  if (f.note && f.note.trim()) v.note = f.note.trim();
  return v;
}

/** Resolve `data.refers_to` as written into years, with the epochs' bounds
 *  (the same rule as s3dgraphy.extractors_space.refers_to_of) — for an
 *  extractor edited here before the bridge reads it again. */
export function resolveRefers(raw: unknown, bounds: (id: string) => [number | null, number | null] | null): ExtRefersTo | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const has = (k: string) => r[k] != null && r[k] !== "";
  if (!["from", "to", "from_epoch", "to_epoch"].some(has)) return null;
  const num = (v: unknown): number | null => {
    if (v == null || v === "") return null;
    const n = typeof v === "number" ? v : parseFloat(String(v));
    return Number.isFinite(n) ? n : null;
  };
  let y0 = num(r.from), y1 = num(r.to);
  const fe = has("from_epoch") ? String(r.from_epoch) : !has("from") && has("to_epoch") ? String(r.to_epoch) : null;
  const te = has("to_epoch") ? String(r.to_epoch) : !has("to") && has("from_epoch") ? String(r.from_epoch) : null;
  if (y0 == null && fe) y0 = bounds(fe)?.[0] ?? null;
  if (y1 == null && te) y1 = bounds(te)?.[1] ?? null;
  const u = r.uncertainty;
  const unc = u && typeof u === "object" ? { from: num((u as Record<string, unknown>).from), to: num((u as Record<string, unknown>).to) }
    : { from: num(u), to: num(u) };
  return { from: r.from, to: r.to, from_epoch: (r.from_epoch as string) ?? null, to_epoch: (r.to_epoch as string) ?? null,
    uncertainty: unc, set_by: (r.set_by as string) ?? null, note: (r.note as string) ?? null, years: [y0, y1] };
}
