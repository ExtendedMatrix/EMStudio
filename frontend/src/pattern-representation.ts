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

/** MICRO-PT10 · «frame»: a pattern whose representation is only DERIVED from
 *  its sub-patterns is drawn as a light dashed outline around them, and does
 *  not hide them (E.D., 7 Dec 2026: the City took the Temple's place too soon) */
export type RepForm = "members" | "volume" | "areal" | "point" | "frame";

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
  /** MICRO-PT10 · a declared areal with NOTHING under it (no member drawn, no
   *  sub-pattern): «members» would draw nothing, so close up it keeps its areal
   *  (intra / extra moenia from «Clip with…») */
  bare?: boolean;
  /** MICRO-PT10 · nothing declared and sub-patterns below: its place is
   *  DERIVED from them — a frame around them, never hiding them, a point only
   *  once their points gather (`gathered`) */
  derivedFrame?: boolean;
  /** MICRO-PT10 · its extent on the screen is under the distance at which
   *  the points of its sub-patterns are gathered (the cluster of PT8) */
  gathered?: boolean;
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
    // MICRO-PT10 · a representation DERIVED from the sub-patterns: a frame
    // around them while they are legible (they are visited), the point of the
    // container only when their points gather; a DECLARED one follows PT7's thresholds
    if (n.derivedFrame && !n.gathered) {
      if (n.share != null && repFormFor(n.share, null, r) !== "members") out.set(id, "frame");
      for (const c of n.children) visit(c);
      return;
    }
    if (n.derivedFrame && n.gathered) {
      out.set(id, "point");
      const st0 = [...n.children];
      while (st0.length) { const c = st0.pop()!; if (seen.has(c)) continue; seen.add(c); st0.push(...(nodes.get(c)?.children ?? [])); }
      return;
    }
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
    if (f === "members" && n.bare && n.declaredAreal) f = "areal";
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

/** MICRO-PT10 p.12 · an areal with holes: the outer ring first, then the inner
 *  ones → `<CRS> POLYGON ((outer), (hole), …)`, every ring closed */
export function polygonRingsWkt(crs: string, rings: number[][][]): string {
  const close = (ring: number[][]) => { const r = ring.slice(); if (r.length && (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1])) r.push(r[0]); return r; };
  return `<${iriOf(crs)}> POLYGON (${rings.map((ring) => `(${close(ring).map((q) => `${fmt(q[0])} ${fmt(q[1])}`).join(", ")})`).join(", ")})`;
}
/** MICRO-PT10 p.12 · is the point inside the ring (even-odd)? */
export function inRing(p: number[], ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ── MICRO-PT8 · the automatic point, the clusters, the scale from the size ───
// (E.D., 7 Dec 2026: «Serve qualche automatismo se la resa di un sito come un
// punto nel paesaggio quando è troppo piccolo»). Rules: visual rules 1.6.54
// `pattern.representation.derived` / `.cluster` / `.scale_from_size`.

export interface RepPt8Rules {
  derived: { opacity: number; borderStyle: string };
  cluster: { overlapPx: number; minCount: number };
  scaleBounds: Array<[string, number]>;
  scaleAbove: string;
}
let cache8: RepPt8Rules | null = null;
export function repPt8Rules(): RepPt8Rules {
  if (cache8) return cache8;
  type Raw = { derived?: { opacity?: number; border_style?: string }; cluster?: { overlap_px?: number; min_count?: number };
    scale_from_size?: { bounds?: Array<[string, number]>; above?: string } };
  const ns = (rules as unknown as { node_styles?: Record<string, { pattern?: { representation?: Raw } }> }).node_styles ?? {};
  const r: Raw = ns.FunctionalUnitNodeGroup?.pattern?.representation ?? {};
  const num = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
  const bounds = Array.isArray(r.scale_from_size?.bounds) && r.scale_from_size!.bounds!.length
    ? r.scale_from_size!.bounds!.map(([s, b]) => [String(s), Number(b)] as [string, number])
    : [["component", 5], ["room", 30], ["building", 150], ["complex", 1000], ["settlement", 5000], ["territory", 30000]] as Array<[string, number]>;
  cache8 = {
    derived: { opacity: num(r.derived?.opacity, 0.55), borderStyle: r.derived?.border_style ?? "dotted" },
    cluster: { overlapPx: num(r.cluster?.overlap_px, 28), minCount: num(r.cluster?.min_count, 2) },
    scaleBounds: bounds, scaleAbove: r.scale_from_size?.above ?? "region",
  };
  return cache8;
}

/** the scale a geometry of `diagM` metres PROPOSES (never imposes); null for a
 *  point or an unknown size. The twin of s3Dgraphy `scale_from_size`. */
export function repScaleFromSize(diagM: number | null | undefined, r: RepPt8Rules = repPt8Rules()): string | null {
  if (diagM == null || !Number.isFinite(diagM) || diagM <= 0) return null;
  for (const [s, top] of r.scaleBounds) if (diagM <= top) return s;
  return r.scaleAbove;
}

/** a pattern as the automatic point sees it: its own place (a point in three's
 *  axes, from a declared one, from its members' proxies, or s3Dgraphy's derived
 *  point), its sub-patterns */
export interface RepPlace { id: string; children: string[]; own: [number, number, number] | null }
/** THE AUTOMATIC POINT, climbing up: a pattern with no place of its own gets the
 *  barycentre of the places of its sub-patterns (their own, else their
 *  automatic one, recursively) — `from` the sub-patterns used, `spread` the
 *  points it gathers (for its extent). [scelta PT8] A pattern under which only
 *  ONE sub-pattern has a place takes no point of its own (`single`: the
 *  sub-pattern speaks, the two would sit on one spot). A network: a cycle is cut. */
export function repAutoPoints(places: Map<string, RepPlace>): Map<string, { point: [number, number, number]; from: string[]; spread: Array<[number, number, number]>; single: boolean }> {
  const out = new Map<string, { point: [number, number, number]; from: string[]; spread: Array<[number, number, number]>; single: boolean }>();
  const memo = new Map<string, Array<[number, number, number]> | null>();
  const leaves = (id: string, path: Set<string>): Array<[number, number, number]> | null => {
    if (memo.has(id)) return memo.get(id)!;
    const p = places.get(id);
    if (!p) return null;
    if (p.own) { memo.set(id, [p.own]); return [p.own]; }
    const pts: Array<[number, number, number]> = [];
    const from: string[] = [];
    for (const c of p.children) {
      if (path.has(c)) continue;
      const sub = leaves(c, new Set([...path, c]));
      if (sub && sub.length) { pts.push(...sub); from.push(c); }
    }
    if (!pts.length) { memo.set(id, null); return null; }
    const n = pts.length;
    const point: [number, number, number] = [pts.reduce((s, q) => s + q[0], 0) / n, pts.reduce((s, q) => s + q[1], 0) / n, pts.reduce((s, q) => s + q[2], 0) / n];
    out.set(id, { point, from, spread: pts, single: from.length < 2 });
    memo.set(id, pts);
    return pts;
  };
  for (const id of places.keys()) leaves(id, new Set([id]));
  return out;
}

/** a point drawn on the screen */
export interface RepScreenPoint { id: string; x: number; y: number }
/** THE POINTS NEAR: points whose centres are closer than `overlapPx` gather.
 *  Greedy, in the order given (the larger patterns first is the caller's
 *  choice). Each group of at least `minCount`: into the pattern that contains
 *  them all when there is one (`into`, the nearest common container among
 *  `parentsOf`), else a cluster with their number (`into` null). */
export function repClusters(points: RepScreenPoint[], parentsOf: (id: string) => string[],
                            r: RepPt8Rules = repPt8Rules()): Array<{ ids: string[]; x: number; y: number; into: string | null }> {
  const R2 = r.cluster.overlapPx * r.cluster.overlapPx;
  const left = points.slice();
  const groups: Array<{ ids: string[]; x: number; y: number; into: string | null }> = [];
  while (left.length) {
    const seed = left.shift()!;
    const g = [seed];
    // grow: any point near ANY of the group's (a chain of near points is one place on the screen)
    for (let grew = true; grew;) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const q = left[i];
        if (g.some((p) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 < R2)) { g.push(q); left.splice(i, 1); i--; grew = true; }
      }
    }
    if (g.length < r.cluster.minCount) continue;
    const anc = (id: string): Map<string, number> => {
      const d = new Map<string, number>();
      const todo: Array<[string, number]> = parentsOf(id).map((p) => [p, 1]);
      while (todo.length) { const [p, k] = todo.shift()!; if (d.has(p)) continue; d.set(p, k); for (const q of parentsOf(p)) todo.push([q, k + 1]); }
      return d;
    };
    const maps = g.map((p) => anc(p.id));
    let into: string | null = null, best = Infinity;
    for (const c of maps[0].keys()) {
      if (!maps.every((m) => m.has(c))) continue;
      const depth = Math.max(...maps.map((m) => m.get(c)!));
      if (depth < best) { best = depth; into = c; }
    }
    groups.push({ ids: g.map((p) => p.id), x: g.reduce((s, p) => s + p.x, 0) / g.length, y: g.reduce((s, p) => s + p.y, 0) / g.length, into });
  }
  return groups;
}

/** the diagonal in metres of a ring (open or closed) in a projected CRS */
export function repRingDiag(ring: number[][]): number {
  if (!ring.length) return 0;
  const xs = ring.map((q) => q[0]), ys = ring.map((q) => q[1]);
  return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}

/** MICRO-PT28 C · the words beside a cluster's number: the pattern of the
 *  current scale that holds every point (`labelOf`, its name `label`), or the
 *  first names (each once) and «+N» for the rest. Pure: the checks call it. */
export function repClusterLabel(items: Array<{ id: string; name: string; labelOf?: string; label?: string }>, first = 2): string {
  if (!items.length) return "";
  const heads = new Set(items.map((i) => i.labelOf ?? i.id));
  if (heads.size === 1) return items[0].label ?? items[0].name;
  const names: string[] = [];
  const seenHead = new Set<string>();
  for (const i of items) {
    const h = i.labelOf ?? i.id;
    if (seenHead.has(h)) continue;
    seenHead.add(h);
    names.push(i.label ?? i.name);
  }
  const shown = names.slice(0, first);
  return names.length > first ? `${shown.join(" · ")} +${names.length - first}` : shown.join(" · ");
}
