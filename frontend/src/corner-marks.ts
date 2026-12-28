/**
 * MICRO-PT79 (E.D., 19 Dec 2026) · THE SIGN INSIDE A UNIT'S FRAME.
 *
 * A unit drawn as a frame may carry a small pictogram in a CORNER of it
 * (visual rules 1.6.73, `2d_render_glyph_types.corner_marks`, drafts): the
 * hammer of the working unit (UL, `by_type`), the brush of the PICTORIAL US
 * (`by_variant` US:pictorial). The frame, its colour and its label stay the
 * unit's; the sign is drawn after them, at `placement`.
 *
 * The pictorial US is COMPUTED, never written (twin of
 * `s3dgraphy.pictorial.is_pictorial`): a property (`has_property`) of a quale
 * the rule names (`when_property.qualia`) whose term (`data.concept`) is one
 * the rule lists (`when_property.concepts`), or whose value is one of
 * `when_property.values`. MICRO-PT81 (E.D., 19 Dec 2026, visual rules 1.6.74):
 * the quale is EM's `layer_nature` (the nature of the layer), the term
 * `pictorial` — no community term in the rule; the signs are approved, and
 * below a frame `placement.min_height_px` (16) high on screen the sign is not
 * drawn (`cornerMarkVisible`). Pure: the document in, `node id → mark key` out.
 */
import rules from "./assets/em_visual_rules.json";
import { rangeShown } from "./value-range";

interface WhenProperty { qualia?: string[]; concepts?: string[]; values?: string[] }
interface VariantSpec { of?: string; corner_mark?: string; when_property?: WhenProperty }
interface CornerMarks {
  placement?: { corner?: string; size?: number; inset?: number; min_height_px?: number };
  by_type?: Record<string, string>;
  by_variant?: Record<string, string>;
}

const TABLE = (rules as unknown as { "2d_render_glyph_types"?: Record<string, unknown> })["2d_render_glyph_types"] ?? {};
const MARKS = (TABLE.corner_marks ?? {}) as CornerMarks;
const VARIANTS = (TABLE.variant_glyphs ?? {}) as Record<string, VariantSpec>;

export const PICTORIAL = "US:pictorial";

/** the placement of a sign: a square of side `size × h`, `inset × h` from the
 *  top and the right edge of the drawn frame */
export function cornerPlacement(): { size: number; inset: number } {
  const p = MARKS.placement ?? {};
  return { size: Number(p.size ?? 0.42), inset: Number(p.inset ?? 0.1) };
}

/** MICRO-PT81 · whether a sign is drawn in a frame `screenH` px high on
 *  screen: not below `placement.min_height_px` (16) — at that size it is a dot */
export function cornerMarkVisible(screenH: number): boolean {
  return screenH >= Number(MARKS.placement?.min_height_px ?? 16);
}

/** the square a sign takes in a frame at (x, y, w, h) — top right */
export function cornerBox(x: number, y: number, w: number, h: number): { x: number; y: number; s: number } {
  const { size, inset } = cornerPlacement();
  const s = h * size;
  return { x: x + w - h * inset - s, y: y + h * inset, s };
}

type DocLike = { graph: { nodes: Array<{ id: string; node_type?: string; name?: unknown; value?: unknown; data?: Record<string, unknown> | null; property_type?: string }>;
                          edges: Array<{ from?: string; to?: string; source?: string; target?: string; edge_type?: string; type?: string }> } };

function conceptOf(n: { data?: Record<string, unknown> | null }): string | null {
  const c = n.data?.concept as unknown;
  const iri = c && typeof c === "object" ? (c as Record<string, unknown>).concept ?? (c as Record<string, unknown>).uri : c;
  const s = typeof iri === "string" ? iri.trim() : "";
  return s || null;
}

function valueOf(n: { data?: Record<string, unknown> | null; value?: unknown }): string | null {
  const r = rangeShown(n as never);   // MICRO-PT144 · a range: its text
  if (r != null) return r;
  const v = (n as { value?: unknown }).value ?? n.data?.value;
  const s = typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
  return s || null;
}

function qualeOf(n: { property_type?: string; data?: Record<string, unknown> | null; name?: unknown }): string | null {
  const q = n.property_type ?? (n.data?.property_type as string | undefined) ?? (typeof n.name === "string" ? n.name : null);
  return q ? String(q) : null;
}

/** the listed terms the unit's properties carry (empty: not pictorial) */
export function pictorialTerms(doc: DocLike, unitId: string, spec: VariantSpec = VARIANTS[PICTORIAL] ?? {}): string[] {
  const qualia = new Set(spec.when_property?.qualia ?? []);
  const concepts = new Set(spec.when_property?.concepts ?? []);
  const values = new Set(spec.when_property?.values ?? []);
  if (!qualia.size || !(concepts.size || values.size)) return [];
  const byId = new Map(doc.graph.nodes.map((n) => [n.id, n]));
  const out: string[] = [];
  for (const e of doc.graph.edges) {
    const type = e.edge_type ?? e.type;
    const from = e.from ?? e.source;
    if (type !== "has_property" || from !== unitId) continue;
    const p = byId.get(String(e.to ?? e.target));
    if (!p || !qualia.has(qualeOf(p) ?? "")) continue;
    const c = conceptOf(p);
    const v = valueOf(p);
    const hit = c && concepts.has(c) ? c : v && values.has(v) ? v : null;
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return out;
}

/** node id → the key of the sign its frame carries (`mark:brush`, `mark:hammer`) */
export function cornerMarksOf(doc: DocLike): Map<string, string> {
  const out = new Map<string, string>();
  const byType = MARKS.by_type ?? {};
  const byVariant = MARKS.by_variant ?? {};
  const pict = VARIANTS[PICTORIAL];
  for (const n of doc.graph.nodes) {
    const nt = String(n.node_type ?? "");
    if (pict && byVariant[PICTORIAL] && nt === (pict.of ?? "US") && pictorialTerms(doc, n.id, pict).length) {
      out.set(n.id, byVariant[PICTORIAL]);
      continue;
    }
    if (byType[nt]) out.set(n.id, byType[nt]);
  }
  return out;
}
