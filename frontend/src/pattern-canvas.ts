// MICRO-PT3 (E.D. 5–6 Dec 2026) · the pattern in a graph drawn by its NODES —
// the Matrix canvas, community and lab alike. Until PT3 a FunctionalUnitNodeGroup
// there was the `circle` of its style stretched over the 90×32 box of a unit (an
// ellipse, every pattern the same size). Now it is the symbol of the visual
// rules (`node_styles.FunctionalUnitNodeGroup`, em_visual_rules 1.6.52) as the
// Pattern view draws it: a CIRCLE whose radius grows with its members, the
// number of members inside, the border the strength of the source, the double
// border of a pattern of comparison (type / variety / variant: the inner line
// solid / dashed / dotted), «?» and no fill when the content is not known, the
// name under it. em-core gives it the box (`pattern.canvas_box`): the circle at
// the top centre, the name in the band under it.
//
// Not under embargo: the symbol is the language's (s3Dgraphy), and the canvas of
// the community build draws a pattern the same way.
import { patternRules, patternRole } from "./pattern-rules";
import { nodeStyle } from "./palette";
import { ancestorsOf } from "./rules";
import rules from "./assets/em_visual_rules.json";
import { drawGlyph, glyphByKey } from "./glyphs";

/**
 * MICRO-PT43 (E.D., 11 Dec 2026) · THE CROWN on a work, set on the top of the
 * circle. The crown is COMPUTED (s3Dgraphy `heritage.crowned_works`, through
 * the bridge), never written: whoever knows it says it here (`setCrownOf`,
 * main.ts in the lab build with the HDT panel on); nobody sets it in the
 * community build, and nothing is drawn.
 *
 * MICRO-PT45 (E.D., 12 Dec 2026, d.4) · its SIGN is the datamodel's
 * (`render_modes.work_crown`, visual rules 1.6.65): the PEDIMENT of the HC1
 * façade, FULL (`2d_glyphs.crown`) when at least one valuation in force is of a
 * kind in `full_when_any_kind` (community, institution), «IN ATTESA»
 * (`2d_glyphs.crown:pending`, `crown:researcher` until visual rules 1.6.67) when the only ones in force are researcher's
 * proposals (or say no kind) — dashed in PT45, an outline since MICRO-PT48, approved in MICRO-PT50. Until PT45 the whole HC1 glyph; with a datamodel
 * older than 1.6.65 it still is.
 */
let crownOf: ((id: string) => string[] | null) | null = null;
/** who knows the crown: the kinds of the valuations in force that crown the
 *  work, or null when it is not crowned */
export function setCrownOf(fn: ((id: string) => string[] | null) | null): void { crownOf = fn; }
export function crowned(id: string | undefined): boolean { return !!id && !!crownOf && crownOf(id) !== null; }
export function crownKinds(id: string | undefined): string[] | null { return id && crownOf ? crownOf(id) : null; }
interface WorkCrownRule { glyph_full?: string; glyph_pending?: string; glyph_dashed?: string; full_when_any_kind?: string[] }
const CROWN_RULE: WorkCrownRule =
  ((rules as unknown as { render_modes?: { work_crown?: WorkCrownRule } }).render_modes?.work_crown) ?? {};
const strip = (k: string | undefined): string => (k ?? "").replace(/^2d_glyphs\./, "");
/** the glyph key of the crown before PT45, and the fallback: the HC1's (`heritage_entity`) */
export const CROWN_GLYPH = "heritage_entity";
/** MICRO-PT45 · the glyph key of the crown for the kinds in force: full or «in attesa»
 *  (MICRO-PT48: the pending crown is the full pediment as an OUTLINE, no longer dashed;
 *  MICRO-PT50: the rule is `glyph_pending`, `glyph_dashed` its alias until visual rules 1.7.0) */
export function crownGlyphKey(kinds: readonly string[] | null | undefined): string {
  const full = CROWN_RULE.full_when_any_kind ?? ["community", "institution"];
  const isFull = (kinds ?? []).some((k) => full.includes(k));
  const key = strip(isFull ? CROWN_RULE.glyph_full : (CROWN_RULE.glyph_pending ?? CROWN_RULE.glyph_dashed));
  return key && glyphByKey(key) ? key : CROWN_GLYPH;
}
/** is the crown for these kinds the full one? (the probes, the legend) */
export function crownIsFull(kinds: readonly string[] | null | undefined): boolean {
  const full = CROWN_RULE.full_when_any_kind ?? ["community", "institution"];
  return (kinds ?? []).some((k) => full.includes(k));
}
/** the crown's side, from the circle's radius (world units): small, never
 *  larger than the circle */
export function crownSize(r: number): number { return Math.max(9, Math.min(16, r * 0.75)); }
/** the crown's box for a side `size`: as wide as `size`, as tall as its aspect
 *  says (the pediment is twice as wide as tall; the old HC1 glyph is square) */
export function crownBox(key: string, size: number): { w: number; h: number } {
  const g = glyphByKey(key);
  const a = g && g.aspect > 0 ? g.aspect : 1;
  return a >= 1 ? { w: size * Math.min(a, 1.4), h: (size * Math.min(a, 1.4)) / a } : { w: size * a, h: size };
}
/** draw the crown centred on (cx, top): its lower third over the rim */
export function drawCrown(ctx: CanvasRenderingContext2D, cx: number, top: number, size: number, screenPx?: number,
                          kinds?: readonly string[] | null): void {
  const key = crownGlyphKey(kinds);
  const g = glyphByKey(key);
  if (!g) return;
  const { w, h } = crownBox(key, size);
  drawGlyph(ctx, g, cx - w / 2, top - h * 0.66, w, h, null, screenPx);
}

export type PatternEvidence = "stratigraphic" | "documentary" | "reconstructive" | "symbol";

/** What the canvas needs of one pattern, computed from the document (nothing
 *  saved): its member units (through its sub-patterns, distinct), its direct
 *  sources (members + sub-patterns: the radius, as em-core counts them), the
 *  strongest evidence, the role as written, «content not known». */
export interface PatternFacts {
  units: number;
  sources: number;
  subs: number;
  evidence: PatternEvidence;
  role: string | null;
  unknown: boolean;
}

interface Raw {
  pattern?: { canvas_box?: { members_edge?: string; label_band?: number; min_width?: number } };
}
const RAW = ((rules as unknown as { node_styles?: Record<string, Raw> }).node_styles ?? {});

/** The node types drawn as a pattern in the canvas: the styles that declare a
 *  `pattern.canvas_box` (read from the rules, no type named here). */
export function isPatternType(nodeType: string | undefined): boolean {
  return !!nodeType && !!RAW[nodeType]?.pattern?.canvas_box?.members_edge;
}
function membersEdge(nodeType: string): string {
  return RAW[nodeType]?.pattern?.canvas_box?.members_edge ?? "is_in_functional_unit";
}
/** MICRO-PT88 · the edge that makes a unit a member of a pattern of this type
 *  (the rules' `pattern.canvas_box.members_edge`): the public Work facet reads it */
export function patternMembersEdge(nodeType: string): string { return membersEdge(nodeType); }
export function labelBand(nodeType: string): number {
  const v = RAW[nodeType]?.pattern?.canvas_box?.label_band;
  return typeof v === "number" && v >= 0 ? v : 14;
}

export function patternMinWidth(nodeType: string): number {
  const v = RAW[nodeType]?.pattern?.canvas_box?.min_width;
  return typeof v === "number" && v >= 0 ? v : 90;
}

/** the degree a member gives (s3dgraphy.functional_units.evidence_of_unit) */
function evidenceOfUnit(nodeType: string | undefined): PatternEvidence | null {
  const anc = ancestorsOf(nodeType);
  if (!anc.includes("StratigraphicNode")) return null;
  if (anc.some((c) => c === "ContinuityNode" || c === "StratigraphicEventNode" || c === "UnknownNode")) return null;
  if (anc.includes("VirtualStratigraphicUnit") || anc.includes("VirtualSpecialFindUnit")
      || anc.some((c) => c.startsWith("SeriesOf") && c.includes("Virtual"))) return "reconstructive";
  if (anc.includes("DocumentaryStratigraphicUnit") || anc.includes("SeriesOfDocumentaryStratigraphicUnit")) return "documentary";
  return "stratigraphic";
}
const ORDER: PatternEvidence[] = ["stratigraphic", "documentary", "reconstructive"];

type Doc = { graph: { nodes: Array<{ id: string; node_type?: string; data?: unknown }>; edges: Array<{ source: string; target: string; edge_type?: string }> } };

/** The facts of every pattern of the document. */
export function patternFactsOf(doc: Doc): Map<string, PatternFacts> {
  const out = new Map<string, PatternFacts>();
  const byId = new Map(doc.graph.nodes.map((n) => [n.id, n]));
  const pats = doc.graph.nodes.filter((n) => isPatternType(n.node_type));
  if (!pats.length) return out;
  const into = new Map<string, string[]>();
  const edgeOf = new Map<string, string>(pats.map((p) => [p.id, membersEdge(p.node_type!)]));
  for (const e of doc.graph.edges) {
    const want = edgeOf.get(e.target);
    if (!want || e.edge_type !== want) continue;
    const a = into.get(e.target);
    if (a) a.push(e.source); else into.set(e.target, [e.source]);
  }
  for (const p of pats) {
    const direct = into.get(p.id) ?? [];
    const subs = direct.filter((s) => isPatternType(byId.get(s)?.node_type)).length;
    // the member units, through the sub-patterns (a network: distinct)
    const units = new Set<string>();
    const seen = new Set<string>([p.id]);
    const todo = [...direct];
    while (todo.length) {
      const id = todo.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const n = byId.get(id);
      if (!n) continue;
      if (isPatternType(n.node_type)) todo.push(...(into.get(id) ?? []));
      else if (evidenceOfUnit(n.node_type)) units.add(id);
    }
    const found = new Set([...units].map((u) => evidenceOfUnit(byId.get(u)?.node_type)));
    const evidence = ORDER.find((d) => found.has(d)) ?? "symbol";
    const data = (p.data ?? {}) as { pattern_role?: unknown };
    const role = typeof data.pattern_role === "string" && data.pattern_role.trim() ? data.pattern_role.trim() : null;
    out.set(p.id, { units: units.size, sources: direct.length, subs, evidence, role, unknown: units.size === 0 && subs === 0 });
  }
  return out;
}

/** the radius of the circle for `n` sources (the rules' formula, as em-core) */
export function patternRadius(n: number): number {
  const r = patternRules().radius;
  return Math.max(r.min, Math.min(r.max, r.base + r.perSqrtMember * Math.sqrt(Math.max(0, n))));
}

/** The circle inside a pattern's box: at the top centre of the box em-core gave
 *  (`canvas_box`), the radius the rules give for its sources. A box laid out by
 *  an older build (90×32) gets the same circle centred in it. */
export function patternCircle(n: { x: number; y: number; w: number; h: number; node: { node_type?: string } }, facts: PatternFacts | undefined): { cx: number; cy: number; r: number; captionY: number } {
  const band = labelBand(n.node.node_type ?? "");
  const want = patternRadius(facts?.sources ?? 0);
  const fits = Math.abs(n.h - band - 2 * want) < 0.75;
  const r = fits ? want : Math.max(4, Math.min(want, (n.h - band) / 2, n.w / 2));
  const cx = n.x + n.w / 2;
  const cy = fits ? n.y + r : n.y + Math.max(r, (n.h - band) / 2);
  return { cx, cy, r, captionY: cy + r + 2 };
}

/** the border colour of a degree (`evidence_modifiers`: the border of US / USD /
 *  USVs, the symbol grey) */
export function patternColour(ev: PatternEvidence): string {
  const pr = patternRules();
  const m = pr.evidence[ev];
  if (m?.from) return nodeStyle(m.from).border;
  if (m?.color) return m.color.toLowerCase();
  return pr.symbolGrey;
}

/** the dash of a line style of the rules, in world units at `scale` */
function dashOf(style: string | null | undefined, scale: number): number[] {
  const k = 1 / Math.max(0.35, Math.min(2, scale));
  if (style === "dotted") return [1.5 * k, 2.6 * k];
  if (style === "dashed") return [4.5 * k, 3 * k];
  return [];
}

/** MICRO-PT3 · how the inner line of a role is drawn (`role_modifiers.<role>.
 *  inner_style`, em_visual_rules 1.6.52: type solid, variety dashed, variant
 *  dotted). A role the rules do not list is an exemplar (one line). */
export function roleInnerStyle(role: string | null): string | null {
  return role && patternRole(role).line === "double" ? patternRole(role).style : null;
}

/** Draw a pattern node (world coordinates; the caller has set the transform). */
export function drawPatternNode(
  ctx: CanvasRenderingContext2D,
  n: { id?: string; x: number; y: number; w: number; h: number; node: { node_type?: string; name?: string | null } },
  facts: PatternFacts | undefined,
  opt: { scale: number; label: string | null; ink: string; muted: string; font: (w: number, px: number) => string;
         mono?: boolean; selected?: boolean; hover?: boolean; accent: string; soft: string; paper: string },
): void {
  const pr = patternRules();
  const f = facts ?? { units: 0, sources: 0, subs: 0, evidence: "symbol" as PatternEvidence, role: null, unknown: true };
  const { cx, cy, r, captionY } = patternCircle(n, f);
  const col = opt.mono ? "#000000" : patternColour(f.evidence);
  const sym = pr.evidence[f.evidence]?.style ?? null;
  ctx.save();
  // the body: a veil of the border colour (closed, the content gathered) or
  // nothing (the content not known)
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  if (!f.unknown) {
    ctx.globalAlpha = pr.closedFillOpacity;
    ctx.fillStyle = col;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = col;
  ctx.lineWidth = Math.max(pr.borderWidth, 1.2 / opt.scale);
  ctx.setLineDash(dashOf(sym, opt.scale));
  ctx.stroke();
  // the role: a second circle inside, its line the distance from the type
  const rl = patternRole(f.role);
  if (rl.line === "double" && r > rl.gap + 3) {
    ctx.beginPath();
    ctx.arc(cx, cy, r - rl.gap, 0, Math.PI * 2);
    ctx.lineWidth = Math.max(rl.width, 0.9 / opt.scale);
    ctx.setLineDash(dashOf(roleInnerStyle(f.role) ?? sym, opt.scale));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // the number of members inside, or «?» (the content not known)
  const inside = f.unknown ? pr.unknownLabel : String(f.units);
  ctx.fillStyle = f.unknown ? opt.muted : opt.ink;
  ctx.font = opt.font(700, Math.max(8, Math.min(r * 0.9, 16)));
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(inside, cx, cy + 0.5);
  // the name under the circle, in the band em-core reserved
  if (opt.label) {
    ctx.fillStyle = opt.ink;
    ctx.font = opt.font(600, 10);
    ctx.textBaseline = "top";
    const max = Math.max(n.w, 2 * r) + 6;
    let text = opt.label;
    if (ctx.measureText(text).width > max) {
      while (text.length > 2 && ctx.measureText(text + "…").width > max) text = text.slice(0, -1);
      text += "…";
    }
    // a light plate: the edges leaving the box's bottom do not cross the name
    const tw = ctx.measureText(text).width;
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = opt.paper;
    ctx.fillRect(cx - tw / 2 - 2, captionY - 1, tw + 4, 12);
    ctx.restore();
    ctx.fillText(text, cx, captionY);
  }
  // MICRO-PT43 · a crowned work: the crown, small, on its top (PT45: full or dashed; PT48: full or «in attesa», an outline)
  const nid = (n as { id?: string }).id;
  if (crowned(nid)) drawCrown(ctx, cx, cy - r, crownSize(r), crownSize(r) * opt.scale, crownKinds(nid));
  if (opt.selected || opt.hover) {
    ctx.beginPath();
    ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
    ctx.strokeStyle = opt.selected ? opt.accent : opt.soft;
    ctx.lineWidth = (opt.selected ? 2.6 : 1.8) / opt.scale;
    ctx.stroke();
  }
  ctx.restore();
}
