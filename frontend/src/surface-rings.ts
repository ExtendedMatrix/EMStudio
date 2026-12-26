/**
 * MICRO-PT129 (E.D., 26 Dec 2026) · the RINGS of an areal, as s3Dgraphy 1.6.0.dev245
 * reads them (node datamodel 1.6.93, MICRO-RIP5): a surface region may carry
 * `data.rings`, every ring of an areal joined from several pieces — islands
 * counter-clockwise and holes clockwise around the surface's normal, which is
 * the VECTOR AREA (Newell) of the largest ring. `data.coords` is the first ring.
 *
 * Pure: the twin of `annotation_region_node._analyse_rings` / `check_rings`
 * (the same sentences' cases: a degenerate ring, a ring edge-on to the normal,
 * two rings that cross within `coords.ring_cross_tolerance`, a hole in no
 * island), the order WKT writes (islands from the largest, each followed by its
 * holes from the largest), the region's data key for key as `place_reading`
 * writes it, its id (`reading._region_key` through uuid5), and the rings of a
 * mesh (each island's border loops: the outer one, its holes). The tolerances
 * are the datamodel's, never constants here (ADR-001).
 */
import nodeDatamodel from "./assets/s3Dgraphy_node_datamodel.json";
import { uuid5 } from "./commands";
import { pyFixed } from "./reading-glb";
import { meshBorder, meshIslands, simplifyRing, subMesh, type PlainMesh } from "./surface-annotation";

export type R3 = [number, number, number];
export type Ring = R3[];

interface CoordsSpec { stitch_tolerance?: number; ring_cross_tolerance?: number; inline_max_vertices?: number }
function coordsSpec(): CoordsSpec {
  return ((nodeDatamodel as unknown as { visualization_nodes?: { AnnotationRegionNode?: { coords?: CoordsSpec } } })
    .visualization_nodes?.AnnotationRegionNode?.coords) ?? {};
}
/** `coords.stitch_tolerance` (1e-6 m): two vertices nearer are one */
export const stitchTolerance = (): number => { const v = Number(coordsSpec().stitch_tolerance); return Number.isFinite(v) && v > 0 ? v : 1e-6; };
/** `coords.ring_cross_tolerance` (0.01 m): two rings that cut each other nearer than this along the normal cross */
export const ringCrossTolerance = (): number => { const v = Number(coordsSpec().ring_cross_tolerance); return Number.isFinite(v) && v > 0 ? v : 0.01; };
/** `coords.inline_max_vertices` (500): more vertices go to a file the browser cannot write here */
export const inlineMax = (): number => { const v = Number(coordsSpec().inline_max_vertices); return Number.isFinite(v) && v > 0 ? v : 500; };
/** does the datamodel declare `rings` on AnnotationRegionNode (1.6.93)? */
export function datamodelHasRings(): boolean {
  const p = (nodeDatamodel as unknown as { visualization_nodes?: { AnnotationRegionNode?: { properties?: Record<string, unknown> } } })
    .visualization_nodes?.AnnotationRegionNode?.properties;
  return !!p && "rings" in p;
}

const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: number[], b: number[]): R3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** Python's math.dist for 3 numbers (the same summation order) */
const dist = (a: number[], b: number[]) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
function unitOf(v: number[]): R3 | null {
  const l = Math.sqrt(dot(v, v));
  return l > 0 ? [v[0] / l, v[1] / l, v[2] / l] : null;
}

/** `ring_vector_area` (Newell): normal to the ring's best plane, as long as its area, counter-clockwise seen from its tip */
export function ringVectorArea(r: Ring): R3 {
  const n = r.length;
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1, z1] = r[i], [x2, y2, z2] = r[(i + 1) % n];
    sx += (y1 - y2) * (z1 + z2);
    sy += (z1 - z2) * (x1 + x2);
    sz += (x1 - x2) * (y1 + y2);
  }
  return [0.5 * sx, 0.5 * sy, 0.5 * sz];
}
export const ringArea = (r: Ring): number => (r.length < 3 ? 0 : Math.sqrt(ringVectorArea(r).reduce((s, c) => s + c * c, 0)));
export function ringPerimeter(r: Ring): number {
  if (r.length < 2) return 0;
  let l = 0;
  for (let i = 1; i < r.length; i++) l += dist(r[i - 1], r[i]);
  return l + dist(r[r.length - 1], r[0]);
}

/** `_plane_basis`: u × v = normal */
function planeBasis(n: R3): [R3, R3] {
  const [nx, ny, nz] = n;
  const h = Math.abs(nx) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = unitOf([h[1] * nz - h[2] * ny, h[2] * nx - h[0] * nz, h[0] * ny - h[1] * nx])!;
  const v: R3 = [ny * u[2] - nz * u[1], nz * u[0] - nx * u[2], nx * u[1] - ny * u[0]];
  return [u, v];
}
function inside(pt: number[], poly: number[][]): boolean {
  const [x, y] = pt;
  let inn = false;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
    if ((y1 > y) !== (y2 > y)) { const xc = x1 + (y - y1) * (x2 - x1) / (y2 - y1); if (xc > x) inn = !inn; }
  }
  return inn;
}
const orient = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const d2 = (a: number[], b: number[]) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2);
function firstCrossing(ra: Ring, rb: Ring, pa: number[][], pb: number[][], n: R3, tol: number, eps: number): [number, number, number] | null {
  for (let i = 0; i < ra.length; i++) {
    const a1 = pa[i], a2 = pa[(i + 1) % ra.length];
    const ax0 = Math.min(a1[0], a2[0]) - eps, ax1 = Math.max(a1[0], a2[0]) + eps, ay0 = Math.min(a1[1], a2[1]) - eps, ay1 = Math.max(a1[1], a2[1]) + eps;
    for (let j = 0; j < rb.length; j++) {
      const b1 = pb[j], b2 = pb[(j + 1) % rb.length];
      if (Math.max(b1[0], b2[0]) < ax0 || Math.min(b1[0], b2[0]) > ax1 || Math.max(b1[1], b2[1]) < ay0 || Math.min(b1[1], b2[1]) > ay1) continue;
      const q1 = orient(a1, a2, b1), q2 = orient(a1, a2, b2), q3 = orient(b1, b2, a1), q4 = orient(b1, b2, a2);
      const sa = d2(a1, a2) || 1, sb = d2(b1, b2) || 1;
      if (!((q1 > eps * sa && q2 < -eps * sa) || (q1 < -eps * sa && q2 > eps * sa))) continue;
      if (!((q3 > eps * sb && q4 < -eps * sb) || (q3 < -eps * sb && q4 > eps * sb))) continue;
      const t = q3 / (q3 - q4), w = q1 / (q1 - q2);
      const p = [0, 1, 2].map((k) => ra[i][k] + t * (ra[(i + 1) % ra.length][k] - ra[i][k]));
      const q = [0, 1, 2].map((k) => rb[j][k] + w * (rb[(j + 1) % rb.length][k] - rb[j][k]));
      const depth = Math.abs(dot(sub(p, q), n));
      if (depth <= tol) return [i, j, depth];
    }
  }
  return null;
}

export interface RingAnalysis { area: number[]; normal: R3 | null; roles: Array<"outer" | "hole" | null>; parent: Array<number | null>; problems: string[] }
/** `_analyse_rings`: the problems in s3Dgraphy's words (empty: one surface) */
export function analyseRings(rings: Ring[]): RingAnalysis {
  const tol = stitchTolerance();
  const problems: string[] = [];
  const vec = rings.map(ringVectorArea);
  const mag = vec.map((v) => Math.sqrt(dot(v, v)));
  const per = rings.map(ringPerimeter);
  rings.forEach((r, k) => {
    const distinct: Ring = [];
    for (const p of r) if (!distinct.some((q) => dist(p, q) <= tol)) distinct.push(p);
    if (distinct.length < 3) problems.push(`ring ${k} is degenerate: ${distinct.length} distinct vertices (a ring needs at least 3)`);
    else if (mag[k] <= tol * Math.max(per[k], tol)) problems.push(`ring ${k} is degenerate: it encloses no area (its vertices are on one line)`);
  });
  let ref = 0;
  for (let k = 1; k < rings.length; k++) if (mag[k] > mag[ref]) ref = k;
  const normal = rings.length ? unitOf(vec[ref]) : null;
  const out: RingAnalysis = { area: mag, normal, roles: [], parent: [], problems };
  if (!normal || problems.length) return out;
  const roles: Array<"outer" | "hole" | null> = [];
  for (let k = 0; k < rings.length; k++) {
    const along = dot(vec[k], normal);
    if (Math.abs(along) <= tol * Math.max(per[k], tol) || Math.abs(along) < 1e-3 * mag[k]) {
      problems.push(`ring ${k} turns neither way around the surface's normal: its winding cannot say island or hole`);
      roles.push(null);
    } else roles.push(along > 0 ? "outer" : "hole");
  }
  out.roles = roles;
  if (problems.length) return out;
  const [u, v] = planeBasis(normal);
  const flat = rings.map((r) => r.map((p) => [dot(p, u), dot(p, v)]));
  const size = Math.max(Math.max(...per), tol);
  const eps = 1e-9 * size;
  const ct = ringCrossTolerance();
  for (let a = 0; a < rings.length; a++) for (let b = a + 1; b < rings.length; b++) {
    const hit = firstCrossing(rings[a], rings[b], flat[a], flat[b], normal, ct, eps);
    if (hit) problems.push(`rings ${a} and ${b} cross (side ${hit[0]} of ring ${a} cuts side ${hit[1]} of ring ${b}, ${hit[2].toFixed(4)} m apart along the normal)`);
  }
  if (problems.length) return out;
  out.parent = rings.map((_, k) => {
    if (roles[k] !== "hole") return null;
    const holders = rings.map((__, o) => o).filter((o) => roles[o] === "outer" && mag[o] > mag[k] && inside(flat[k][0], flat[o]));
    if (!holders.length) { problems.push(`ring ${k} is a hole (clockwise) that lies in no island`); return null; }
    return holders.reduce((m, o) => (mag[o] < mag[m] ? o : m), holders[0]);
  });
  return out;
}
/** `ring_problems`: what is wrong with these rings as ONE surface, or [] */
export const ringProblems = (rings: Ring[]): string[] => (rings.length < 2 ? [] : analyseRings(rings).problems);
/** `check_rings`' ORDER (only the order: never a vertex, never a winding); null when they are not one surface */
export function orderRings(rings: Ring[]): Ring[] | null {
  if (rings.length < 2) return rings.map((r) => r.map((p) => [...p] as R3));
  const a = analyseRings(rings);
  if (a.problems.length) return null;
  const by = (ks: number[]) => ks.sort((x, y) => (a.area[y] - a.area[x]) || (x - y));
  const out: Ring[] = [];
  for (const o of by(rings.map((_, k) => k).filter((k) => a.roles[k] === "outer"))) {
    out.push(rings[o]);
    for (const h of by(rings.map((_, k) => k).filter((k) => a.parent[k] === o))) out.push(rings[h]);
  }
  return out;
}
/** `rings_area`: the islands less the holes */
export function ringsArea(rings: Ring[]): number {
  if (rings.length < 2) return rings.length ? ringArea(rings[0]) : 0;
  const a = analyseRings(rings);
  return a.area.reduce((s, x, k) => s + (a.roles[k] === "outer" ? x : -x), 0);
}
export const ringsPerimeter = (rings: Ring[]): number => rings.reduce((s, r) => s + ringPerimeter(r), 0);

/** a ring with no repeated last vertex and no two consecutive vertices within the stitch tolerance */
function opened(r: Ring): Ring {
  const tol = stitchTolerance();
  const out: Ring = [];
  for (const p of r) if (!out.length || dist(out[out.length - 1], p) > tol) out.push([p[0], p[1], p[2]]);
  while (out.length > 1 && dist(out[0], out[out.length - 1]) <= tol) out.pop();
  return out;
}

/**
 * The rings of an areal's MESH (scene frame): per island its border loops —
 * the one enclosing most (the outer), the others its holes when they enclose a
 * real area (at least `minHole` m² and a thousandth of the island; a seam's
 * sliver is not a hole) — simplified at `tol` (5 mm, the contours of PT126),
 * wound by role around `facing` (the largest ring counter-clockwise), in
 * s3Dgraphy's order. With more vertices than `inlineMax()` the tolerance
 * doubles until they fit (a reading over the threshold is a file, which a
 * browser writing through `place_reading` in the client cannot write).
 */
export function meshRings(m: PlainMesh, facing: R3 | null, opts: { tol?: number; minHole?: number; max?: number } = {}):
    { rings: Ring[]; tol: number; holes: number } {
  const max = opts.max ?? inlineMax();
  const minHole = opts.minHole ?? 1e-4;
  const isl = meshIslands(m);
  const raw: Array<{ outer: Ring; holes: Ring[] }> = [];
  for (let k = 0; k < isl.count; k++) {
    const tris: number[] = [];
    for (let t = 0; t < isl.of.length; t++) if (isl.of[t] === k) tris.push(t);
    const loops = meshBorder(subMesh(m, tris)).map((l) => l.map((p) => [p[0], p[1], p[2]] as R3));
    if (!loops.length) continue;
    const areas = loops.map(ringArea);
    let o = 0;
    for (let i = 1; i < loops.length; i++) if (areas[i] > areas[o]) o = i;
    raw.push({ outer: loops[o], holes: loops.filter((_, i) => i !== o && areas[i] >= Math.max(minHole, 1e-3 * areas[o])) });
  }
  let tol = opts.tol ?? 0.005;
  for (let guard = 0; guard < 12; guard++) {
    const simp = (r: Ring) => opened(simplifyRing(r, tol) as Ring);
    const list: Array<{ ring: Ring; hole: boolean }> = [];
    for (const x of raw) {
      list.push({ ring: simp(x.outer), hole: false });
      for (const h of x.holes) { const s = simp(h); if (s.length >= 3) list.push({ ring: s, hole: true }); }
    }
    const total = list.reduce((s, x) => s + x.ring.length, 0);
    if (total <= max || guard === 11) {
      const rings = windRings(list, facing);
      return { rings, tol, holes: list.filter((x) => x.hole).length };
    }
    tol *= 2;
  }
  return { rings: [], tol, holes: 0 };
}

/** wound by role: the largest counter-clockwise around `facing` (when known), the other islands the same way, the holes the other; then ordered */
export function windRings(list: Array<{ ring: Ring; hole: boolean }>, facing: R3 | null): Ring[] {
  if (!list.length) return [];
  const mags = list.map((x) => ringArea(x.ring));
  let big = 0;
  for (let i = 1; i < list.length; i++) if (!list[i].hole && (list[big].hole || mags[i] > mags[big])) big = i;
  let first = list[big].ring;
  if (facing && dot(ringVectorArea(first), facing) < 0) first = [...first].reverse();
  const n = unitOf(ringVectorArea(first));
  const out: Ring[] = list.map((x, i) => {
    if (i === big) return first;
    if (!n) return x.ring;
    const along = dot(ringVectorArea(x.ring), n);
    return (x.hole ? along > 0 : along < 0) ? [...x.ring].reverse() : x.ring;
  });
  // the largest first (its vector area is the normal), then s3Dgraphy's order
  return orderRings(out) ?? [out[big], ...out.filter((_, i) => i !== big)];
}

/**
 * What can be written of these rings: all of them when they are one surface;
 * else without the holes; else the first only — and why (s3Dgraphy's
 * sentences). Never a ring s3Dgraphy's reader would refuse.
 */
export function writableRings(rings: Ring[]): { rings: Ring[]; dropped: number; why: string[] } {
  if (rings.length < 2) return { rings, dropped: 0, why: [] };
  const why = ringProblems(rings);
  if (!why.length) return { rings: orderRings(rings)!, dropped: 0, why: [] };
  const a = analyseRings(rings);
  const islands = rings.filter((_, k) => a.roles[k] !== "hole");
  if (islands.length > 1 && islands.length < rings.length && !ringProblems(islands).length)
    return { rings: orderRings(islands)!, dropped: rings.length - islands.length, why };
  return { rings: [rings[0]], dropped: rings.length - 1, why };
}

/** the rings a surface region holds: `data.rings`, else `[data.coords]`; null when it holds none */
export function regionRings(d: Record<string, unknown> | null | undefined): Ring[] | null {
  if (!d || d.geometry_kind !== "surface") return null;
  const ok = (r: unknown): r is Ring => Array.isArray(r) && r.length >= 3 && r.every((p) => Array.isArray(p) && p.length === 3 && p.every((v) => typeof v === "number" && Number.isFinite(v)));
  if (Array.isArray(d.rings) && d.rings.length && d.rings.every(ok)) return (d.rings as Ring[]).map((r) => r.map((p) => [p[0], p[1], p[2]] as R3));
  return ok(d.coords) ? [(d.coords as Ring).map((p) => [p[0], p[1], p[2]] as R3)] : null;
}

/** `reading._region_key` for a surface (its other rings part of the place since 1.6.93) */
export function surfaceRegionKey(onId: string | null, rings: Ring[]): string {
  const enc = (r: Ring) => r.map((p) => p.map((v) => pyFixed(v, 6)).join(",")).join(";");
  let coords = enc(rings[0]);
  if (rings.length > 1) coords += "|" + rings.slice(1).map(enc).join("|");
  return `surface|${onId ?? ""}|${coords}`;
}
/** s3dgraphy `annotation.paradata._ANNOT_NAMESPACE` (= paradata-chain's ANNOT_NAMESPACE) */
const ANNOT_NS = uuid5("6ba7b811-9dad-11d1-80b4-00c04fd430c8", "https://w3id.org/em/annotation");
export const surfaceRegionId = (onId: string | null, rings: Ring[]): string => uuid5(ANNOT_NS, surfaceRegionKey(onId, rings));

/**
 * The region's data as `place_reading` writes it for a surface, key for key:
 * `geometry_kind`, `coords` (the first ring), `rings` (only with two or more),
 * `vertex_count`, `area`, `perimeter`, `unit`, `area_unit`, `crs`, `resource_id`.
 */
export function surfaceRegionData(onId: string | null, rings0: Ring[]): Record<string, unknown> {
  const rings = rings0.map((r) => r.map((p) => [Number(p[0]), Number(p[1]), Number(p[2])] as R3));
  const many = rings.length > 1;
  return { geometry_kind: "surface", coords: rings[0], ...(many ? { rings } : {}),
    vertex_count: rings.reduce((s, r) => s + r.length, 0),
    area: many ? ringsArea(rings) : ringArea(rings[0]), perimeter: many ? ringsPerimeter(rings) : ringPerimeter(rings[0]),
    unit: "m", area_unit: "m2", crs: "local", ...(onId ? { resource_id: onId } : {}) };
}
