/**
 * MICRO-PT7 (E.D., 7 Dec 2026: «nel momento in cui ho i pattern questi devono
 * avere anche dei loro proxy specifici… più che un proxy penso a una
 * rappresentazione. Il tempio da lontano è un punto») · THE REPRESENTATION OF
 * A PATTERN IN SPACE: VOLUME, AREAL, POINT. Never «proxy»: a proxy is the
 * geometry of a unit of matter.
 *
 * Pure (checked in node by `scripts/check-pattern-representation.mjs`): the
 * rules, the choice of the form by the share of the view's diagonal a pattern
 * fills on the screen, the nesting, the WKT of a declared one. The drawing is
 * `scene3d.ts` (the `patterns` option); the wiring `main.ts` (`ptRep*`).
 *
 *   · the RULES are s3Dgraphy's (`em_visual_rules.json` 1.6.53, node_styles.
 *     FunctionalUnitNodeGroup.pattern.representation): no number of them is
 *     written here but the defaults of an older rule file;
 *   · the SHARE is the one of the scale from the distance (PT3,
 *     `__spaceFootprints`) and of «Hide when far» (SP6): the diagonal of the
 *     pattern's box on the screen over the view's diagonal;
 *   · DERIVED: the hull in plan of the members' proxies and their heights (the
 *     Space computes it from what it draws, in its own frame — the same
 *     computation as s3Dgraphy's functional_cube `symbols[].ring` + `z_range`,
 *     whose ring is in the graph's frame); DECLARED: the quale `footprint` on
 *     the pattern (qualia 1.6.23), a POINT or a POLYGON in the graph's CRS —
 *     the declared wins.
 */
import rules from "./assets/em_visual_rules.json";

export type RepForm = "members" | "volume" | "areal" | "point";

export interface RepRules {
  volumeFrom: number; arealFrom: number; pointFrom: number; hysteresis: number; membersMin: number;
  volume: { fillOpacity: number; edgeWidth: number };
  areal: { fillOpacity: number; outlineWidth: number };
  point: { icon: string; size: number; declaredFrom: number };
  declaredStyle: string;
}

let cache: RepRules | null = null;
export function repRules(): RepRules {
  if (cache) return cache;
  type Raw = { volume_from?: number; areal_from?: number; point_from?: number; hysteresis?: number; members_min_opacity?: number;
    volume?: { fill_opacity?: number; edge_width?: number }; areal?: { fill_opacity?: number; outline_width?: number };
    point?: { icon?: string; size?: number; declared_point_from?: number }; declared?: { border_style?: string } };
  const ns = (rules as unknown as { node_styles?: Record<string, { pattern?: { representation?: Raw } }> }).node_styles ?? {};
  const r: Raw = ns.FunctionalUnitNodeGroup?.pattern?.representation ?? {};
  const num = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
  cache = {
    volumeFrom: num(r.volume_from, 0.25), arealFrom: num(r.areal_from, 0.1), pointFrom: num(r.point_from, 0.03),
    hysteresis: num(r.hysteresis, 0.1), membersMin: num(r.members_min_opacity, 0.15),
    volume: { fillOpacity: num(r.volume?.fill_opacity, 0.22), edgeWidth: num(r.volume?.edge_width, 1.6) },
    areal: { fillOpacity: num(r.areal?.fill_opacity, 0.32), outlineWidth: num(r.areal?.outline_width, 2) },
    point: { icon: r.point?.icon ?? "FunctionalUnitNodeGroup", size: num(r.point?.size, 22), declaredFrom: num(r.point?.declared_point_from, 0.015) },
    declaredStyle: r.declared?.border_style ?? "dashed",
  };
  return cache;
}

/** the form of a pattern whose extent fills `share` of the view's diagonal;
 *  `current` the form drawn now (a threshold is passed by `hysteresis` before
 *  the form changes back); null share (nothing measurable) → point.
 *  The twin of s3Dgraphy's `pattern_representation.form_for_share`. */
export function repFormFor(share: number | null, current: RepForm | null = null, r: RepRules = repRules()): RepForm {
  if (share == null || !Number.isFinite(share)) return "point";
  const steps: Array<[RepForm, number]> = [["members", r.volumeFrom], ["volume", r.arealFrom], ["areal", r.pointFrom], ["point", 0]];
  const plain = steps.find(([, lo]) => share >= lo)![0];
  if (!current || current === plain) return plain;
  const ci = steps.findIndex(([f]) => f === current), pi = steps.findIndex(([f]) => f === plain);
  if (pi > ci) return share >= steps[ci][1] * (1 - r.hysteresis) ? current : plain;
  return share < steps[ci - 1][1] * (1 + r.hysteresis) ? current : plain;
}

/** the opacity of the members' proxies of a pattern at `share` (1 → the
 *  minimum between volume_from and areal_from, 0 under) */
export function repMembersOpacity(share: number | null, r: RepRules = repRules()): number {
  if (share == null || !Number.isFinite(share)) return 0;
  if (share >= r.volumeFrom) return 1;
  if (share < r.arealFrom) return 0;
  return Math.round((r.membersMin + ((1 - r.membersMin) * (share - r.arealFrom)) / (r.volumeFrom - r.arealFrom)) * 1000) / 1000;
}

// ── the nesting ──────────────────────────────────────────────────────────────

export interface RepNode {
  id: string;
  /** sub-patterns (ids) */
  children: string[];
  /** the share of its extent (derived and declared together), null = none measurable */
  share: number | null;
  /** a declared POINT and nothing measurable under it: always a point */
  pointOnly?: boolean;
  /** a declared POINT (no extent of its own): never a volume nor an areal —
   *  `share` (its members' extent) says only how far it is; a point under
   *  `point.declared_point_from`, else its sub-patterns speak */
  declaredPoint?: boolean;
  /** a declared AREAL (a polygon, no height of its own): never a volume —
   *  where its extent would ask for one, the areal is drawn */
  declaredAreal?: boolean;
}

/** TOP-DOWN: a pattern drawn in one of the three forms stands for its
 *  sub-patterns (they are not drawn); a pattern whose members are read lets
 *  its sub-patterns be measured on their own. A pattern with nothing to draw
 *  (no share, no point) passes the turn to its children. A network, not a
 *  tree: a pattern reached twice is decided once (the first parent's turn).
 *  `prev` the forms drawn now (hysteresis). → id → form, only the patterns
 *  that draw something (members = nothing of its own). */
export function repChoose(nodes: Map<string, RepNode>, roots: string[], prev: Map<string, RepForm> = new Map(),
                          r: RepRules = repRules()): Map<string, RepForm> {
  const out = new Map<string, RepForm>();
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const n = nodes.get(id);
    if (!n) return;
    if (n.share == null && !n.pointOnly) { for (const c of n.children) visit(c); return; }
    let f: RepForm;
    if (n.share == null) f = "point";
    else if (n.declaredPoint) {
      // after its sub-patterns have become points: the temple a point first, then the city
      const lo = r.point.declaredFrom * (prev.get(id) === "point" ? 1 + r.hysteresis : 1);
      f = n.share < lo ? "point" : "members";
    } else {
      // the hysteresis of a declared areal is the volume's: it never draws one
      const was = prev.get(id) ?? null;
      f = repFormFor(n.share, n.declaredAreal && was === "areal" && n.share >= r.arealFrom ? "volume" : was, r);
      if (n.declaredAreal && f === "volume") f = "areal";
    }
    if (f === "members") { for (const c of n.children) visit(c); return; }
    out.set(id, f);
    // its sub-patterns are inside it: not drawn, never measured on their own now
    const stack = [...n.children];
    while (stack.length) { const c = stack.pop()!; if (seen.has(c)) continue; seen.add(c); stack.push(...(nodes.get(c)?.children ?? [])); }
  };
  for (const id of roots) visit(id);
  return out;
}

// ── the declared one (WKT, the graph's CRS) ─────────────────────────────────

const EPSG_IRI = "http://www.opengis.net/def/crs/EPSG/0/";
export type Wkt = { crs: string | null; point: number[] } | { crs: string | null; polygons: number[][][][] };

function crsOfIri(iri: string | undefined): string | null {
  if (!iri) return null;
  return iri.startsWith(EPSG_IRI) ? `EPSG:${iri.slice(EPSG_IRI.length)}` : iri.endsWith("#LocalSceneFrame") ? "local" : iri;
}

/** `<CRS> POINT (x y)` / `POINT Z (x y z)` / `POLYGON ((…))` / `MULTIPOLYGON (((…)))` → numbers; null otherwise */
export function parseWkt(lit: string | null | undefined): Wkt | null {
  const m = /^\s*(?:<([^>]*)>\s*)?([A-Za-z]+)\s*(Z)?\s*\((.*)\)\s*$/s.exec(lit ?? "");
  if (!m) return null;
  const crs = crsOfIri(m[1]);
  const shape = m[2].toUpperCase();
  const nums = (s: string) => s.trim().split(/\s+/).map(Number);
  if (shape === "POINT") {
    const p = nums(m[4]);
    return p.length >= 2 && p.every(Number.isFinite) ? { crs, point: p } : null;
  }
  if (shape !== "POLYGON" && shape !== "MULTIPOLYGON") return null;
  const body = shape === "POLYGON" ? `(${m[4]})` : m[4];
  const polygons: number[][][][] = [];
  // each polygon: ((ring), (ring)) — split on the depth of the parentheses
  let depth = 0, start = -1;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "(") { if (depth === 0) start = i; depth++; }
    else if (ch === ")") {
      depth--;
      if (depth === 0 && start >= 0) {
        const inner = body.slice(start + 1, i);
        const rings = [...inner.matchAll(/\(([^()]*)\)/g)].map((x) => x[1].split(",").map(nums));
        if (rings.length) polygons.push(rings);
        start = -1;
      }
    }
  }
  return polygons.length && polygons.every((p) => p.every((ring) => ring.every((q) => q.length >= 2 && q.every(Number.isFinite)))) ? { crs, polygons } : null;
}

const fmt = (v: number): string => (Math.round(v * 1000) / 1000).toString();
const iriOf = (crs: string): string => { const m = /^EPSG:(\d+)$/i.exec(crs); return m ? `${EPSG_IRI}${m[1]}` : "https://w3id.org/em/ontology#LocalSceneFrame"; };
export function pointWkt(crs: string, p: number[]): string {
  return `<${iriOf(crs)}> POINT${p.length === 3 ? " Z" : ""} (${p.map(fmt).join(" ")})`;
}
/** one ring (open or closed) → `<CRS> POLYGON ((…))`, closed */
export function polygonWkt(crs: string, ring: number[][]): string {
  const r = ring.slice();
  if (r.length && (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1])) r.push(r[0]);
  return `<${iriOf(crs)}> POLYGON ((${r.map((q) => `${fmt(q[0])} ${fmt(q[1])}`).join(", ")}))`;
}
