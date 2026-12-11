/**
 * MICRO-PT35 p.4 (E.D., 11 Dec 2026, PT34 d.6: «ok») · THE FOOTPRINTS OF THE
 * LANDSCAPE UNITS IN THE SPACE.
 *
 * EMBARGO (MICRO-SEG30): reached only with the Landscape or the Functional
 * Matrix on (`LM_ON || FM_ON`, lab); no text of its own.
 *
 * A `LandscapeUnitNode` — the UT, the −UT (UT0), the district — has its extent
 * as the quale `footprint`: a PropertyNode (`has_property`, name `footprint`)
 * whose value is a WKT literal in the CRS of the project (s3Dgraphy
 * `gis.footprint.write_footprint`; «Read as…» writes it from a sketch, PT34).
 * This module reads it from the document and gives the Space what to draw:
 * the rings in three's axes, and the look of the type AS THE VISUAL RULES SAY
 * IT (`em_visual_rules.json` node_styles «UT», «UT0», «district»: border
 * colour, fill, border style, shape) — nothing is invented here. The glyph on
 * the centroid is the type's SHAPE in those colours (the rules give the UT no
 * path glyph in `2d_glyphs`: it is a hexagon of node_styles), as the Landscape
 * Matrix draws its rows.
 */
import { parseWkt } from "./pattern-representation";
import type { NodeStyle } from "./palette";
import type { SceneLandFootprints } from "./scene3d";
import type { EmDocument } from "./types";

/** the node types of the landscape units drawn by their footprint */
export const LAND_FOOTPRINT_TYPES: ReadonlySet<string> = new Set(["UT", "UT0", "district"]);

/** The shape of a node style as a small inline <svg> (24 × 24): hexagon,
 *  rounded rectangle, ellipse, else a rectangle — border colour, width and
 *  style, fill, as the rules give them. */
export function shapeGlyphSvg(st: Pick<NodeStyle, "shape" | "fill" | "border" | "borderStyle" | "borderWidth">): string {
  const w = Math.max(1, Math.min(3, (st.borderWidth ?? 2) * 0.6));
  const dash = st.borderStyle === "dashed" ? ` stroke-dasharray="4 2.5"` : st.borderStyle === "dotted" ? ` stroke-dasharray="1 2.2" stroke-linecap="round"` : "";
  const paint = `fill="${st.fill}" stroke="${st.border}" stroke-width="${w.toFixed(2)}"${dash}`;
  const shape = String(st.shape ?? "rectangle");
  let body: string;
  if (shape === "hexagon") body = `<polygon points="6,3 18,3 23,12 18,21 6,21 1,12" ${paint}/>`;
  else if (shape === "rounded_rectangle" || shape === "roundrectangle") body = `<rect x="2" y="4" width="20" height="16" rx="4" ${paint}/>`;
  else if (shape === "ellipse" || shape === "circle") body = `<ellipse cx="12" cy="12" rx="10" ry="8" ${paint}/>`;
  else body = `<rect x="2" y="4" width="20" height="16" ${paint}/>`;
  return `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
}

export interface LandFootprintDeps {
  /** is this CRS the frame's own (null: the WKT names none) */
  sameCrs(crs: string | null): boolean;
  /** a point of the project's CRS → three's (x, z) */
  toThree(x: number, y: number): [number, number];
  /** the type's style in the visual rules */
  style(nodeType: string): NodeStyle;
  selected: string | null;
}

/** The footprints of the landscape units of a document (null: none). A
 *  `sig` that changes only when what is drawn changes. Units with a WKT in
 *  another CRS are counted in `otherCrs`, not drawn. */
export function landFootprints(doc: EmDocument, d: LandFootprintDeps): (SceneLandFootprints & { otherCrs: number }) | null {
  const gone = (x: { data?: unknown; attributes?: unknown }) =>
    !!(x.data as Record<string, unknown> | undefined)?.removed || !!(x.attributes as Record<string, unknown> | undefined)?.removed;
  const byId = new Map(doc.graph.nodes.filter((n) => !gone(n)).map((n) => [n.id, n]));
  const units = [...byId.values()].filter((n) => LAND_FOOTPRINT_TYPES.has(String(n.node_type)));
  if (!units.length) return null;
  const want = new Set(units.map((u) => u.id));
  const wktOf = new Map<string, string>();
  for (const e of doc.graph.edges) {
    if (e.edge_type !== "has_property" || !want.has(e.source) || wktOf.has(e.source) || gone(e as { data?: unknown; attributes?: unknown })) continue;
    const p = byId.get(e.target);
    if (!p || p.node_type !== "property") continue;
    const pd = (p.data ?? {}) as Record<string, unknown>;
    if (String(p.name ?? "") !== "footprint" && pd.property_type !== "footprint") continue;
    const v = pd.value ?? (p as { value?: unknown }).value;
    if (typeof v === "string" && v.trim()) wktOf.set(e.source, v);
  }
  const items: SceneLandFootprints["items"] = [];
  let otherCrs = 0;
  for (const u of units) {
    const w = parseWkt(wktOf.get(u.id));
    if (!w || !("polygons" in w)) continue;
    if (w.crs && !d.sameCrs(w.crs)) { otherCrs++; continue; }
    // a MULTIPOLYGON by its largest part (as the patterns' areal, scelta PT7)
    const area = (r: number[][]) => Math.abs(r.reduce((s, q, i) => { const n = r[(i + 1) % r.length]; return s + q[0] * n[1] - n[0] * q[1]; }, 0)) / 2;
    const big = w.polygons.slice().sort((a, b) => area(b[0]) - area(a[0]))[0];
    const open = (r: number[][]) => r.slice(0, r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? -1 : undefined)
      .map((q) => d.toThree(q[0], q[1]));
    const rings = big.map(open).filter((r) => r.length >= 3);
    if (!rings.length) continue;
    const type = String(u.node_type);
    const st = d.style(type);
    const style = st.borderStyle === "dashed" || st.borderStyle === "dotted" ? st.borderStyle : "solid";
    items.push({ id: u.id, name: String(u.name ?? u.id), type, rings, border: st.border, fill: st.fill, style,
      glyphHtml: shapeGlyphSvg(st), selected: d.selected === u.id });
  }
  if (!items.length && !otherCrs) return null;
  const sig = items.map((i) => `${i.id}:${i.name}:${i.selected ? 1 : 0}:${i.rings.map((r) => r.map((q) => `${q[0].toFixed(2)},${q[1].toFixed(2)}`).join(";")).join("|")}`).join("#");
  return { sig, items, otherCrs };
}
