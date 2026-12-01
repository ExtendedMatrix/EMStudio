/**
 * MICRO-TR1 · the models' footprint in plan, for the terrain's cut.
 *
 * The globe's terrain is cut under the site so the 30 m surface does not
 * pierce the survey (`globe3d.ts`). It was cut on the models' box aligned to
 * the scene's axes: a model that is a rotated strip (the Basilica: 204 × 182 m
 * of box) left the box's corners with nothing under them, and the page's
 * background showed through. Here the cut becomes the models' CONVEX outline
 * in plan (three's x/z), simplified to a few edges, each edge a clipping plane:
 * three already cuts the intersection of planes (`clipIntersection`), the same
 * shader code in every browser — no stencil, no shader of ours.
 *
 * Pure: checked in node (`scripts/check-footprint.mjs`).
 */

export type P2 = [number, number];

/** the convex hull (Andrew's monotone chain), counter-clockwise in (x, z) seen
 *  with x right and z DOWN the page — i.e. positive signed area in x/z; collinear
 *  points dropped. Fewer than 3 distinct points: what there is. */
export function convexHull(pts: readonly P2[]): P2[] {
  const p = pts.filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1])).slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const u: P2[] = [];
  for (const q of p) if (!u.length || u[u.length - 1][0] !== q[0] || u[u.length - 1][1] !== q[1]) u.push(q);
  if (u.length < 3) return u;
  const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: P2[] = [];
  for (const q of u) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  const hi: P2[] = [];
  for (let i = u.length - 1; i >= 0; i--) { const q = u[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  lo.pop(); hi.pop();
  return lo.concat(hi);
}

export function polygonArea(poly: readonly P2[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

/** one edge as a line with its OUTWARD unit normal: n·x = d on the edge, n·x > d outside */
export interface Edge { nx: number; nz: number; d: number }

export function edgesOf(poly: readonly P2[]): Edge[] {
  const s = polygonArea(poly) >= 0 ? 1 : -1;
  const out: Edge[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const L = Math.hypot(ex, ez);
    if (!(L > 1e-9)) continue;
    // positive area (x right, z down the page ⇒ counter-clockwise in x/z): the outside is at (ez, −ex)
    const nx = (s * ez) / L, nz = (-s * ex) / L;
    out.push({ nx, nz, d: nx * a[0] + nz * a[1] });
  }
  return out;
}

/** a convex polygon brought to at most `max` vertices (Visvalingam: the vertex
 *  whose triangle with its neighbours is smallest goes first), and how far the
 *  original's vertices now stand OUTSIDE it (m): the cut is pushed out by that
 *  much, so the simplified outline still covers every model point */
export function simplifyConvex(poly: readonly P2[], max: number): { poly: P2[]; outside: number } {
  const keep = poly.slice() as P2[];
  const tri = (i: number) => {
    const n = keep.length, a = keep[(i - 1 + n) % n], b = keep[i], c = keep[(i + 1) % n];
    return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  };
  while (keep.length > Math.max(3, max)) {
    let k = 0, best = Infinity;
    for (let i = 0; i < keep.length; i++) { const t = tri(i); if (t < best) { best = t; k = i; } }
    keep.splice(k, 1);
  }
  const E = edgesOf(keep);
  let outside = 0;
  for (const p of poly) for (const e of E) outside = Math.max(outside, e.nx * p[0] + e.nz * p[1] - e.d);
  return { poly: keep, outside };
}

export interface FootprintCut {
  /** the outline as cut (before the margin), x/z */
  poly: P2[];
  /** its edges pushed out by margin + simplification: a point is cut when n·x < d for ALL */
  edges: Edge[];
  /** the cut's box (x0 z0 x1 z1), the margin included */
  box: [number, number, number, number];
  /** metres the simplification added (the original's farthest vertex outside the simplified outline) */
  simplifiedBy: number;
  /** the outline's area and its box's, m² (how much tighter than the box) */
  area: number;
  boxArea: number;
}

/** the cut of a cloud of plan points: their hull, simplified to `maxEdges`,
 *  every edge pushed out by `margin` metres; null when the points do not make an
 *  area (fewer than 3, all on a line) */
export function footprintCut(pts: readonly P2[], margin: number, maxEdges = 16): FootprintCut | null {
  const h = convexHull(pts);
  if (h.length < 3 || Math.abs(polygonArea(h)) < 1e-6) return null;
  const { poly, outside } = simplifyConvex(h, maxEdges);
  const push = Math.max(0, margin) + outside;
  const edges = edgesOf(poly).map((e) => ({ nx: e.nx, nz: e.nz, d: e.d + push }));
  // the box of the pushed polygon: each vertex moves out along its two edges' normals
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const n = edges.length;
  for (let i = 0; i < n; i++) {
    const a = edges[(i - 1 + n) % n], b = edges[i];
    const det = a.nx * b.nz - a.nz * b.nx;
    if (Math.abs(det) < 1e-12) continue;
    const x = (a.d * b.nz - a.nz * b.d) / det, z = (a.nx * b.d - a.d * b.nx) / det;
    x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z);
  }
  let bx0 = Infinity, bz0 = Infinity, bx1 = -Infinity, bz1 = -Infinity;
  for (const p of h) { bx0 = Math.min(bx0, p[0]); bz0 = Math.min(bz0, p[1]); bx1 = Math.max(bx1, p[0]); bz1 = Math.max(bz1, p[1]); }
  return { poly, edges, box: [x0, z0, x1, z1], simplifiedBy: outside, area: Math.abs(polygonArea(h)), boxArea: (bx1 - bx0) * (bz1 - bz0) };
}

/** the polygon of a ring of edges (each vertex where two consecutive edges meet):
 *  the cut's outline as drawn, the margin included — where the pit's wall stands */
export function outlineOf(edges: readonly Edge[]): P2[] {
  const out: P2[] = [];
  const n = edges.length;
  for (let i = 0; i < n; i++) {
    const a = edges[(i - 1 + n) % n], b = edges[i];
    const det = a.nx * b.nz - a.nz * b.nx;
    if (Math.abs(det) < 1e-12) continue;
    out.push([(a.d * b.nz - a.nz * b.d) / det, (a.nx * b.d - a.d * b.nx) / det]);
  }
  return out;
}

/** points along a closed outline every `step` metres at most (each corner kept) */
export function alongOutline(poly: readonly P2[], step: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.max(1, Math.ceil(L / Math.max(0.1, step)));
    for (let j = 0; j < k; j++) out.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  }
  return out;
}

/** is a plan point cut (inside every pushed edge)? — the shader's rule, for the probes */
export function insideCut(edges: readonly Edge[], x: number, z: number): boolean {
  return edges.length >= 3 && edges.every((e) => e.nx * x + e.nz * z < e.d);
}

/** the box's cut as edges (the fallback: the footprint could not be read) */
export function boxEdges(b: [number, number, number, number]): Edge[] {
  return [{ nx: 1, nz: 0, d: b[2] }, { nx: -1, nz: 0, d: -b[0] }, { nx: 0, nz: 1, d: b[3] }, { nx: 0, nz: -1, d: -b[1] }];
}

/** a cloud thinned for its hull: a grid of `cols` columns in x, each keeping its
 *  lowest and highest z (and the cloud's leftmost and rightmost points). A hull
 *  vertex lost by the thinning lies between its column's extremes, so the
 *  thinned hull is within one column's width of the true one: `tol` (m), which
 *  the cut adds to its margin */
export function thinForHull(xs: Float64Array, zs: Float64Array, n: number, cols = 1024): { idx: number[]; tol: number } {
  if (n <= cols * 2) return { idx: Array.from({ length: n }, (_, i) => i), tol: 0 };
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < n; i++) { const x = xs[i]; if (x < x0) x0 = x; if (x > x1) x1 = x; }
  const w = (x1 - x0) / cols || 1;
  const lo = new Int32Array(cols).fill(-1), hi = new Int32Array(cols).fill(-1);
  for (let i = 0; i < n; i++) {
    const c = Math.min(cols - 1, Math.max(0, Math.floor((xs[i] - x0) / w)));
    if (lo[c] < 0 || zs[i] < zs[lo[c]]) lo[c] = i;
    if (hi[c] < 0 || zs[i] > zs[hi[c]]) hi[c] = i;
  }
  const out: number[] = [];
  for (let c = 0; c < cols; c++) { if (lo[c] >= 0) out.push(lo[c]); if (hi[c] >= 0 && hi[c] !== lo[c]) out.push(hi[c]); }
  return { idx: out, tol: w };
}
